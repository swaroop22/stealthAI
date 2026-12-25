import type { CallSession } from "../types";
import { decodeToWav } from "../utils/wav";
import { fetchDriveFile, isSignedIn, listDriveRecordings, restoreSignIn, savedFolderId } from "./driveService";

export interface Recording {
  fileName: string;
  startedAt: string;
  durationSeconds: number;
  sizeBytes: number;
  transcriptFile: string | null;
  /** Set when the recording comes from Google Drive instead of this computer. */
  driveId?: string;
  driveTranscriptId?: string;
}

export interface TranscriptLine {
  time: string;
  text: string;
}

/** How often open pages look for new recordings and transcripts. */
export const REFRESH_MS = 15_000;

// A session still marked "Live" long after it started was most likely never ended
const MAX_OPEN_SESSION_MS = 12 * 60 * 60 * 1000;

export const recordingUrl = (name: string) => `/api/recordings/${encodeURIComponent(name)}`;

export async function fetchRecordings(): Promise<Recording[]> {
  const res = await fetch("/api/recordings");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Recordings from the connected Drive folder, or null when Drive is not connected. */
export async function fetchDriveRecordings(): Promise<Recording[] | null> {
  const folderId = savedFolderId();
  if (!folderId || !(isSignedIn() || (await restoreSignIn()))) return null;
  return listDriveRecordings(folderId);
}

/** The session that was open when the recording started, if this browser has it. */
export function findSession(recording: Recording, sessions: CallSession[]): CallSession | undefined {
  const start = Date.parse(recording.startedAt);
  return sessions
    .filter((s) => {
      const opened = Date.parse(s.createdAt);
      if (opened > start) return false;
      return s.endedAt ? Date.parse(s.endedAt) >= start : s.status === "Live" && start - opened < MAX_OPEN_SESSION_MS;
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
}

/** Reads "[1:05] text" lines. Returns null for a transcript in any other format. */
export function parseTranscript(text: string): TranscriptLine[] | null {
  const lines = text.split("\n").filter((line) => line.trim());
  const parsed = lines.map((line) => /^\[((?:\d+:)?\d+:\d\d)\] (.*)$/.exec(line));
  return parsed.length > 0 && parsed.every(Boolean) ? parsed.map((m) => ({ time: m![1], text: m![2] })) : null;
}

export async function fetchTranscript(recording: Recording): Promise<string> {
  const res = recording.driveTranscriptId ? await fetchDriveFile(recording.driveTranscriptId) : await fetch(recordingUrl(recording.transcriptFile!));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/** Transcribes on this computer and returns the name of the saved transcript. */
export async function transcribeRecording(recording: Recording): Promise<string> {
  const audio = await fetch(recordingUrl(recording.fileName));
  if (!audio.ok) throw new Error("The recording could not be read.");
  const wav = await decodeToWav(await audio.arrayBuffer()).catch(() => {
    throw new Error("This browser could not read the audio. The file may be incomplete.");
  });
  const res = await fetch(`${recordingUrl(recording.fileName)}/transcribe`, {
    method: "POST",
    headers: { "Content-Type": "audio/wav" },
    body: wav
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.transcriptFile) throw new Error(body?.error || "Transcription failed.");
  return body.transcriptFile;
}
