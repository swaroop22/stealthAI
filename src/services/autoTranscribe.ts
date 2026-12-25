import { decodeToWav } from "../utils/wav";

const SETTLE_MS = 5000;

let timer: ReturnType<typeof setTimeout> | undefined;
let isWorking = false;

/**
 * Desktop app: writes transcripts for recent recordings that have none, in the background.
 * Waits a moment first, and stops as soon as a new recording starts, so it never competes with live captions.
 */
export function transcribeRecordingsSoon(isRecording: () => boolean, delay = SETTLE_MS): void {
  const electron = (window as any).electronAPI;
  if (!electron?.listUntranscribed) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (isWorking) return transcribeRecordingsSoon(isRecording, delay);
    isWorking = true;
    try {
      for (const name of (await electron.listUntranscribed()) as string[]) {
        if (isRecording()) return;
        try {
          const wav = await decodeToWav(await electron.readRecording(name));
          if (isRecording()) return;
          await electron.transcribeRecording(name, await wav.arrayBuffer());
        } catch (err) {
          console.warn(`Could not transcribe ${name}:`, err);
        }
      }
    } finally {
      isWorking = false;
    }
  }, delay);
}
