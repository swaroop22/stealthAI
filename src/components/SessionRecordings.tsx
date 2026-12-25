import { useCallback, useEffect, useState } from "react";
import { usePolling } from "../hooks/usePolling";
import { fetchDriveRecordings, fetchRecordings, findSession, REFRESH_MS, type Recording } from "../services/recordingsService";
import type { CallSession } from "../types";
import { RecordingTranscript } from "./RecordingTranscript";

/** For a session with no saved captions: the transcripts of its audio recordings. */
export function SessionRecordings({ session }: { session: CallSession }) {
  const [recordings, setRecordings] = useState<Recording[] | null>(null);
  const [isConnected, setIsConnected] = useState(true);

  const load = useCallback(async () => {
    // This computer's own recordings, or on the website the ones in Google Drive
    const all = await fetchRecordings().catch(() => fetchDriveRecordings());
    const found = (all ?? []).filter((r) => findSession(r, [session])).reverse();
    setIsConnected(all !== null);
    setRecordings((prev) => (JSON.stringify(prev) === JSON.stringify(found) ? prev : found));
  }, [session]);

  useEffect(() => {
    load().catch(() => setRecordings([]));
  }, [load]);
  usePolling(load, REFRESH_MS);

  if (!recordings) return <p className="transcript-status">Looking for recordings…</p>;
  if (recordings.length === 0) {
    return (
      <div className="empty-state-notice">
        <p>
          {isConnected
            ? "No captions were saved for this session, and no recording of it was found yet."
            : "To see this session's recording and transcript, connect Google Drive on the Recordings page."}
        </p>
      </div>
    );
  }
  return (
    <div className="session-recordings">
      <p className="transcript-status">No live captions were saved here, but this session has audio.</p>
      {recordings.map((recording) => (
        <section key={recording.fileName}>
          <h4>Recording from {new Date(recording.startedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</h4>
          <RecordingTranscript
            recording={recording}
            onTranscribed={(transcriptFile) =>
              setRecordings((prev) => prev?.map((r) => (r.fileName === recording.fileName ? { ...r, transcriptFile } : r)) ?? null)
            }
          />
        </section>
      ))}
    </div>
  );
}
