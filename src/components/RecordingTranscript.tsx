import { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { fetchTranscript, parseTranscript, transcribeRecording, type Recording } from "../services/recordingsService";

/** Shows a recording's transcript, or a button that creates one on this computer. */
export function RecordingTranscript({ recording, onTranscribed }: { recording: Recording; onTranscribed: (transcriptFile: string) => void }) {
  const { transcriptFile } = recording;
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [isWorking, setIsWorking] = useState(false);

  useEffect(() => {
    if (!recording.transcriptFile) return;
    let active = true;
    fetchTranscript(recording)
      .then((loaded) => active && setText(loaded))
      .catch(() => active && setError("The transcript could not be loaded."));
    return () => {
      active = false;
    };
  }, [recording]);

  const transcribe = async () => {
    setIsWorking(true);
    setError("");
    try {
      onTranscribed(await transcribeRecording(recording));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsWorking(false);
    }
  };

  if (error) return <p className="transcript-status error" role="alert">{error}</p>;
  if (!transcriptFile && recording.driveId) {
    return <p className="transcript-status">No transcript yet. The desktop app makes one within a few minutes of the recording ending. Keep the app open on your Mac, then refresh this page.</p>;
  }
  if (!transcriptFile) {
    return (
      <div className="transcript-status">
        {isWorking ? (
          <span role="status">
            Transcribing on this Mac… {recording.durationSeconds > 600 ? "Long recordings can take a few minutes." : ""}
          </span>
        ) : (
          <button className="transcript-create" onClick={transcribe}>
            <FileText size={14} /> Create transcript
          </button>
        )}
      </div>
    );
  }
  if (text === null) return <p className="transcript-status">Loading transcript…</p>;

  const lines = parseTranscript(text);
  if (!lines) return <pre className="transcript-raw">{text}</pre>;
  return (
    <ol className="transcript-lines">
      {lines.map((line, index) => (
        <li key={index}>
          <span className="transcript-time">{line.time}</span>
          <span>{line.text}</span>
        </li>
      ))}
    </ol>
  );
}
