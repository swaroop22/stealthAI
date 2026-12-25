import { useEffect, useState, type FormEvent } from "react";
import { listDriveRecordings, loadGoogleSignIn, parseFolderId, savedFolderId, saveFolderId, signIn } from "../services/driveService";
import type { Recording } from "../services/recordingsService";

/** Asks for the Drive folder and a Google sign-in, then hands over the recordings found there. */
export function DriveConnect({ notice, onConnected }: { notice: string; onConnected: (recordings: Recording[]) => void }) {
  const [folder, setFolder] = useState(savedFolderId);
  const [error, setError] = useState("");
  const [isWorking, setIsWorking] = useState(false);

  // Load early: the sign-in window must open directly from the click, or browsers block it
  useEffect(() => {
    loadGoogleSignIn().catch(() => {});
  }, []);

  const connect = async (event: FormEvent) => {
    event.preventDefault();
    const folderId = parseFolderId(folder);
    if (!folderId) {
      setError("Paste the link to your Google Drive folder.");
      return;
    }
    setIsWorking(true);
    setError("");
    try {
      await signIn();
      const recordings = await listDriveRecordings(folderId);
      saveFolderId(folderId);
      onConnected(recordings);
    } catch (err: any) {
      setError(err.message);
      setIsWorking(false);
    }
  };

  return (
    <form className="recordings-empty drive-connect" onSubmit={connect}>
      <h2>Open your recordings from Google Drive</h2>
      <p>Sign in with the Google account that owns the folder. Access is read-only and ends when you close this page.</p>
      <label htmlFor="drive-folder">Folder link</label>
      <input
        id="drive-folder"
        value={folder}
        onChange={(e) => setFolder(e.target.value)}
        placeholder="https://drive.google.com/drive/folders/…"
        autoComplete="off"
      />
      {(error || notice) && <p className="transcript-status error" role="alert">{error || notice}</p>}
      <button className="transcript-create" disabled={isWorking}>
        {isWorking ? "Connecting…" : "Connect Google Drive"}
      </button>
    </form>
  );
}
