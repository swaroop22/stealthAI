import { useEffect, useState } from "react";
import { fetchRecordings, findSession, type Recording } from "../services/recordingsService";
import type { CallSession } from "../types";
import { RecordingTranscript } from "./RecordingTranscript";

/** For a session with no saved captions: the transcripts of its audio recordings. */
export function SessionRecordings({ session }: { session: CallSession }) {
  const [recordings, setRecordings] = useState<Recording[] | null>(null);

  useEffect(() => {
    let active = true;
    fetchRecordings()
      .catch(() => [])
      .then((all) => active && setRecordings(all.filter((r) => findSession(r, [session])).reverse()));
    return () => {
      active = false;
    };
  }, [session]);

  if (!recordings) return <p className="transcript-status">Looking for recordings…</p>;
  if (recordings.length === 0) {
    return (
      <div className="empty-state-notice">
        <p>No captions were saved for this session, and no recording of it was found.</p>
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
