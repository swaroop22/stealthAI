import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto'

// Keeps the user signed in to Google Drive (read-only) on the website.
// The long-lived refresh token is encrypted into an HttpOnly cookie, so page scripts never see it
// and nothing is stored on the server. Needs GOOGLE_CLIENT_SECRET; without it every call returns 501.

const CLIENT_ID = process.env.VITE_GOOGLE_CLIENT_ID || '423447521280-dm57c8o0gf3qjq2ak73bmaujf2ehtaai.apps.googleusercontent.com'
const SCOPE = 'https://www.googleapis.com/auth/drive.readonly'
const PAGE = '/?view=recordings'
const LOGIN_COOKIE = '__Host-drive_login'
const STATE_COOKIE = '__Host-drive_state'
const LOGIN_MAX_AGE = 400 * 24 * 60 * 60 // The longest browsers allow
const STATE_MAX_AGE = 10 * 60

const secret = () => process.env.GOOGLE_CLIENT_SECRET?.trim() ?? ''
const encryptionKey = () => Buffer.from(hkdfSync('sha256', secret(), '', 'stealthai drive login cookie', 32))

export function seal(text: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')
}

export function open(sealed: string): string | null {
  try {
    const data = Buffer.from(sealed, 'base64url')
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), data.subarray(0, 12), { authTagLength: 16 })
    decipher.setAuthTag(data.subarray(12, 28))
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}

const setCookie = (name: string, value: string, maxAge: number, sameSite: 'Strict' | 'Lax') =>
  `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=${sameSite}`

function readCookie(request: Request, name: string): string {
  const entry = (request.headers.get('cookie') ?? '').split('; ').find((part) => part.startsWith(`${name}=`))
  return entry ? entry.slice(name.length + 1) : ''
}

function reply(status: number, body: object, cookies: string[] = []): Response {
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  cookies.forEach((cookie) => headers.append('Set-Cookie', cookie))
  return new Response(JSON.stringify(body), { status, headers })
}

function redirect(location: string, cookies: string[]): Response {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' })
  cookies.forEach((cookie) => headers.append('Set-Cookie', cookie))
  return new Response(null, { status: 302, headers })
}

const callGoogle = (params: Record<string, string>) =>
  fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: secret(), ...params }),
  })

const same = (a: string, b: string) => a.length > 0 && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

/** Starts the sign-in, and is also where Google sends the browser back to. */
export async function GET(request: Request): Promise<Response> {
  if (!secret()) return reply(501, { error: 'not_configured' })
  const url = new URL(request.url)
  const redirectUri = `${url.origin}/api/google`
  const clearState = setCookie(STATE_COOKIE, '', 0, 'Lax')

  if (url.searchParams.has('error')) return redirect(`${PAGE}&drive=denied`, [clearState])

  const code = url.searchParams.get('code')
  if (!code) {
    const state = randomBytes(24).toString('base64url')
    const query = new URLSearchParams({
      client_id: CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: SCOPE,
      state,
      access_type: 'offline',
      prompt: 'consent', // Google only returns a long-lived login when it asks for consent
    })
    return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${query}`, [setCookie(STATE_COOKIE, state, STATE_MAX_AGE, 'Lax')])
  }

  // The state must match this browser, or another site could sign it in to someone else's Drive
  if (!same(url.searchParams.get('state') ?? '', readCookie(request, STATE_COOKIE))) return redirect(`${PAGE}&drive=failed`, [clearState])
  const res = await callGoogle({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }).catch(() => null)
  const tokens: any = res?.ok ? await res.json() : null
  if (!tokens?.refresh_token) {
    console.error('Google sign-in failed:', res?.status ?? 'network error')
    return redirect(`${PAGE}&drive=failed`, [clearState])
  }
  if (!String(tokens.scope).split(' ').includes(SCOPE)) return redirect(`${PAGE}&drive=denied`, [clearState])
  return redirect(PAGE, [clearState, setCookie(LOGIN_COOKIE, seal(tokens.refresh_token), LOGIN_MAX_AGE, 'Strict')])
}

/** ?action=token gives the page a one-hour access token. ?action=disconnect signs out. */
export async function POST(request: Request): Promise<Response> {
  if (!secret()) return reply(501, { error: 'not_configured' })
  const url = new URL(request.url)
  if (request.headers.get('origin') !== url.origin) return reply(403, { error: 'not_allowed' })

  const clearLogin = setCookie(LOGIN_COOKIE, '', 0, 'Strict')
  const cookie = readCookie(request, LOGIN_COOKIE)
  const refreshToken = cookie && open(cookie)

  if (url.searchParams.get('action') === 'disconnect') {
    if (refreshToken) {
      await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: refreshToken }) }).catch(() => {})
    }
    return reply(200, {}, [clearLogin])
  }
  if (url.searchParams.get('action') !== 'token') return reply(400, { error: 'bad_request' })
  if (!refreshToken) return reply(401, { error: 'signed_out' }, cookie ? [clearLogin] : [])

  const res = await callGoogle({ grant_type: 'refresh_token', refresh_token: refreshToken }).catch(() => null)
  const body: any = await res?.json().catch(() => null)
  if (res?.ok && body?.access_token) {
    // Renew the cookie too, so regular use never runs into its age limit
    return reply(200, { accessToken: body.access_token }, [setCookie(LOGIN_COOKIE, cookie, LOGIN_MAX_AGE, 'Strict')])
  }
  // Only a refused login is final. Keep the cookie through outages.
  if (body?.error === 'invalid_grant') return reply(401, { error: 'signed_out' }, [clearLogin])
  return reply(502, { error: 'google_unavailable' })
}
