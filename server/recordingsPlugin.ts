import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pipeline } from 'node:stream/promises'

const fromElectron = createRequire(path.join(process.cwd(), 'package.json'))
const { syncRecordings } = fromElectron('./electron/recordingSync.cjs')
const { transcribe } = fromElectron('./electron/transcripts.cjs')

const DEFAULT_DIR = path.join(os.homedir(), 'Documents', 'StealthAI_Recordings')
// Only the app's own files, by exact name: this also rules out path traversal
const FILE_NAME = /^StealthAI_Session_(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)(\.webm|_transcript\.(?:md|txt))$/

export function listRecordings(dir = DEFAULT_DIR) {
  if (!fs.existsSync(dir)) return []
  const names = fs.readdirSync(dir)
  return names
    .flatMap((fileName) => {
      const match = FILE_NAME.exec(fileName)
      if (!match || match[7] !== '.webm') return []
      const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number)
      const startedAt = new Date(year, month - 1, day, hour, minute, second)
      const stat = fs.statSync(path.join(dir, fileName))
      const base = fileName.slice(0, -'.webm'.length)
      const transcriptFile = [`${base}_transcript.md`, `${base}_transcript.txt`].find((name) => names.includes(name)) ?? null
      return [
        {
          fileName,
          startedAt: startedAt.toISOString(),
          // The file is last written when recording stops
          durationSeconds: Math.max(0, Math.round((stat.mtimeMs - startedAt.getTime()) / 1000)),
          sizeBytes: stat.size,
          transcriptFile,
        },
      ]
    })
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
}

// One at a time: each job holds a long recording in the speech recognizer
let queue: Promise<unknown> = Promise.resolve()

/** Saves "<recording>_transcript.txt" from a WAV copy of the recording sent by the page. */
async function handleTranscribe(req: any, res: any, dir: string, fileName: string) {
  const reply = (status: number, body: object) => {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(body))
  }
  // Only this page may start a job, not another website open in the same browser
  if (req.headers.origin !== `http://${req.headers.host}`) return reply(403, { error: 'Not allowed.' })
  const recording = listRecordings(dir).find((r) => r.fileName === fileName)
  if (!recording) return reply(404, { error: 'Recording not found.' })
  if (recording.transcriptFile) return reply(200, { transcriptFile: recording.transcriptFile })

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stealthai-'))
  try {
    const wavPath = path.join(tempDir, 'audio.wav')
    await pipeline(req, fs.createWriteStream(wavPath))
    const job = queue.then(() => transcribe(wavPath))
    queue = job.catch(() => {})
    const text = await job
    if (!text) return reply(422, { error: 'No speech was found in this recording.' })
    const transcriptFile = fileName.replace(/\.webm$/, '_transcript.txt')
    // wx: never replace a transcript that already exists
    fs.writeFileSync(path.join(dir, transcriptFile), text, { flag: 'wx' })
    void syncRecordings(dir)
    reply(200, { transcriptFile })
  } catch (error: any) {
    reply(500, { error: error?.message || 'Transcription failed.' })
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
}

/** Dev server only: lists, plays and transcribes the recordings saved on this computer. */
export function recordingsPlugin(dir = DEFAULT_DIR) {
  return {
    name: 'recordings-plugin',
    configureServer(server: any) {
      void syncRecordings(dir)
      server.middlewares.use('/api/recordings', (req: any, res: any) => {
        // Other websites must not be able to embed or read these
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Cache-Control', 'no-store')
        const fail = (status: number) => {
          res.statusCode = status
          res.end()
        }
        try {
          const name = decodeURIComponent((req.url || '/').split('?')[0].slice(1))
          if (req.method === 'POST' && name.endsWith('/transcribe')) {
            void handleTranscribe(req, res, dir, name.slice(0, -'/transcribe'.length))
            return
          }
          if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405)
          if (!name) {
            res.setHeader('Content-Type', 'application/json')
            return res.end(JSON.stringify(listRecordings(dir)))
          }
          const filePath = path.join(dir, name)
          if (!FILE_NAME.test(name) || !fs.existsSync(filePath)) return fail(404)

          const { size } = fs.statSync(filePath)
          res.setHeader('Content-Type', name.endsWith('.webm') ? 'audio/webm' : 'text/plain; charset=utf-8')
          res.setHeader('Accept-Ranges', 'bytes')
          let start = 0
          let end = size - 1
          const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '')
          if (range && (range[1] || range[2])) {
            if (range[1]) {
              start = Number(range[1])
              if (range[2]) end = Math.min(Number(range[2]), end)
            } else {
              start = Math.max(0, size - Number(range[2]))
            }
            if (start > end) {
              res.setHeader('Content-Range', `bytes */${size}`)
              return fail(416)
            }
            res.statusCode = 206
            res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
          }
          res.setHeader('Content-Length', size === 0 ? 0 : end - start + 1)
          if (req.method === 'HEAD' || size === 0) return res.end()
          const stream = fs.createReadStream(filePath, { start, end })
          stream.on('error', () => res.destroy())
          res.on('close', () => stream.destroy())
          stream.pipe(res)
        } catch {
          fail(400)
        }
      })
    },
  }
}
