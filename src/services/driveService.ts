import type { Recording } from "./recordingsService";

/**
 * Reads recordings from the user's own Google Drive, read-only.
 * The site's server part (api/google.ts) keeps the sign-in. Where that is not set up, a one-hour
 * sign-in is kept for this tab instead.
 */

const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const API = "https://www.googleapis.com/drive/v3/files";
const SESSION_API = "/api/google";
const TAB_TOKEN_KEY = "stealthai_drive_token";
const FOLDER_KEY = "stealthai_drive_folder";
const RECORDING_NAME = /^StealthAI_Session_(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)\.webm$/;
const BYTES_PER_SECOND = 16000; // The app records at about 128 kbit/s
const QUARTER_HOUR = 900;

interface DriveFile {
  id: string;
  name: string;
  size?: string;
  modifiedTime: string;
}

// A public identifier, not a secret: Google only accepts it from the sites registered for it.
// A fork needs its own, set with VITE_GOOGLE_CLIENT_ID.
const DEFAULT_CLIENT_ID = "423447521280-dm57c8o0gf3qjq2ak73bmaujf2ehtaai.apps.googleusercontent.com";
export const driveClientId = (): string => import.meta.env.VITE_GOOGLE_CLIENT_ID || DEFAULT_CLIENT_ID;

let accessToken = "";
let hasServer = false;
let scriptLoading: Promise<void> | null = null;

export class DriveSignInExpired extends Error {
  constructor() {
    super("Your Google sign-in has expired. Connect again.");
  }
}

export const savedFolderId = () => localStorage.getItem(FOLDER_KEY) ?? "";
export const saveFolderId = (id: string) => localStorage.setItem(FOLDER_KEY, id);

/** Accepts a folder link or a bare folder ID. Returns "" when it is neither. */
export function parseFolderId(input: string): string {
  const text = input.trim();
  return /\/folders\/([\w-]{10,})/.exec(text)?.[1] ?? (/^[\w-]{20,}$/.test(text) ? text : "");
}

export function loadGoogleSignIn(): Promise<void> {
  if ((window as any).google?.accounts?.oauth2) return Promise.resolve();
  scriptLoading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptLoading = null;
      script.remove();
      reject(new Error("Google sign-in could not be loaded. Check your connection or ad blocker."));
    };
    document.head.append(script);
  });
  return scriptLoading;
}

async function renewFromServer(): Promise<"ready" | "signed-out" | "no-server"> {
  const res = await fetch(`${SESSION_API}?action=token`, { method: "POST" }).catch(() => null);
  const body = await res?.json().catch(() => null);
  if (res?.ok && body?.accessToken) {
    accessToken = body.accessToken;
    return "ready";
  }
  if (body?.error === "google_unavailable") throw new Error("Google could not be reached. Reload the page to try again.");
  return body?.error === "signed_out" ? "signed-out" : "no-server";
}

/** Picks up an earlier sign-in without asking. Returns false when the user has to connect. */
export async function restoreSignIn(): Promise<boolean> {
  const state = await renewFromServer();
  hasServer = state !== "no-server";
  if (hasServer) return state === "ready";
  accessToken = sessionStorage.getItem(TAB_TOKEN_KEY) ?? "";
  return Boolean(accessToken);
}

export const isSignedIn = () => Boolean(accessToken);

/** Opens Google's sign-in window. Call it from a click, or the browser blocks the window. */
export async function signIn(): Promise<void> {
  if (hasServer) {
    // Leaves this page. Google returns the browser here, signed in.
    window.location.assign(SESSION_API);
    return new Promise(() => {});
  }
  await loadGoogleSignIn();
  accessToken = await new Promise<string>((resolve, reject) => {
    const client = (window as any).google.accounts.oauth2.initTokenClient({
      client_id: driveClientId(),
      scope: SCOPE,
      callback: (response: any) =>
        response.access_token && String(response.scope).split(" ").includes(SCOPE)
          ? resolve(response.access_token)
          : reject(new Error("Google Drive access was not granted.")),
      error_callback: (error: any) =>
        reject(new Error(error?.type === "popup_failed_to_open" ? "Your browser blocked the Google sign-in window." : "Google sign-in was closed."))
    });
    client.requestAccessToken();
  });
  sessionStorage.setItem(TAB_TOKEN_KEY, accessToken);
}

function forgetToken() {
  accessToken = "";
  sessionStorage.removeItem(TAB_TOKEN_KEY);
}

export async function signOut(): Promise<void> {
  if (hasServer) await fetch(`${SESSION_API}?action=disconnect`, { method: "POST" }).catch(() => {});
  else if (accessToken) (window as any).google?.accounts?.oauth2?.revoke?.(accessToken);
  forgetToken();
}

async function driveFetch(url: string): Promise<Response> {
  const request = () => fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  let res = await request();
  // Access tokens last an hour; the server can renew them without asking the user
  if (res.status === 401 && hasServer && (await renewFromServer()) === "ready") res = await request();
  if (res.status === 401) {
    forgetToken();
    throw new DriveSignInExpired();
  }
  if (res.status === 404) throw new Error("That folder or file was not found. Check the link and the Google account you signed in with.");
  if (!res.ok) throw new Error(`Google Drive returned an error (HTTP ${res.status}).`);
  return res;
}

export function toRecordings(files: DriveFile[]): Recording[] {
  return files
    .flatMap((file) => {
      const match = RECORDING_NAME.exec(file.name);
      if (!match) return [];
      const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
      const startedAt = new Date(year, month - 1, day, hour, minute, second);
      const sizeBytes = Number(file.size ?? 0);
      // Names hold the Mac's local time. Elsewhere the difference is off by the time zone, a multiple of
      // 15 minutes, so use the size to work out which multiple to remove.
      const elapsed = (Date.parse(file.modifiedTime) - startedAt.getTime()) / 1000;
      const shift = Math.round((elapsed - sizeBytes / BYTES_PER_SECOND) / QUARTER_HOUR) * QUARTER_HOUR;
      const base = file.name.slice(0, -".webm".length);
      const transcript = [`${base}_transcript.md`, `${base}_transcript.txt`].map((name) => files.find((f) => f.name === name)).find(Boolean);
      return [
        {
          fileName: file.name,
          startedAt: startedAt.toISOString(),
          durationSeconds: Math.max(0, Math.round(elapsed - shift)),
          sizeBytes,
          transcriptFile: transcript?.name ?? null,
          driveId: file.id,
          driveTranscriptId: transcript?.id
        }
      ];
    })
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function listDriveRecordings(folderId: string): Promise<Recording[]> {
  // A wrong folder ID gives an empty list rather than an error, so check the folder itself first
  await driveFetch(`${API}/${encodeURIComponent(folderId)}?fields=id&supportsAllDrives=true`);
  const files: DriveFile[] = [];
  let pageToken = "";
  do {
    const query = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      fields: "nextPageToken,files(id,name,size,modifiedTime)",
      pageSize: "1000",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
      ...(pageToken && { pageToken })
    });
    const page = await (await driveFetch(`${API}?${query}`)).json();
    files.push(...page.files);
    pageToken = page.nextPageToken ?? "";
  } while (pageToken);
  return toRecordings(files);
}

export const fetchDriveFile = (id: string) => driveFetch(`${API}/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`);
export const driveFileLink = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
