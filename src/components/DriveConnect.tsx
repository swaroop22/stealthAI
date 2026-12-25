import { useEffect, useRef, useState, type FormEvent } from "react";
import { DriveSignInExpired, listDriveRecordings, loadGoogleSignIn, parseFolderId, savedFolderId, restoreSignIn, saveFolderId, signIn } from "../services/driveService";
import type { Recording } from "../services/recordingsService";

/** Asks for the Drive folder and a Google sign-in, then hands over the recordings found there. */
export function DriveConnect({ notice, onConnected }: { notice: string; onConnected: (recordings: Recording[]) => void }) {
  const [folder, setFolder] = useState(savedFolderId);
  const [error, setError] = useState(() => {
    const result = new URLSearchParams(window.location.search).get("drive");
    if (result === "denied") return "Google Drive access was not granted.";
    return result === "failed" ? "Google sign-in did not finish. Try again." : "";
  });
  const [isRestoring, setIsRestoring] = useState(true);
  const [isWorking, setIsWorking] = useState(false);

  // Load early: the sign-in window must open directly from the click, or browsers block it
  useEffect(() => {
    loadGoogleSignIn().catch(() => {});
  }, []);

  const onConnectedRef = useRef(onConnected);
  useEffect(() => {
    onConnectedRef.current = onConnected;
  });

  // Reconnect without asking when this browser is already signed in
  useEffect(() => {
    let active = true;
    const restore = async () => {
      const isSignedIn = await restoreSignIn();
      const folderId = savedFolderId();
      if (!isSignedIn || !folderId) return;
      const recordings = await listDriveRecordings(folderId);
      if (active) onConnectedRef.current(recordings);
    };
    restore()
      .catch((err) => active && !(err instanceof DriveSignInExpired) && setError(err.message))
      .finally(() => active && setIsRestoring(false));
    return () => {
      active = false;
    };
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
      saveFolderId(folderId); // First, because signing in may leave this page
      await signIn();
      const recordings = await listDriveRecordings(folderId);
      onConnected(recordings);
    } catch (err: any) {
      setError(err.message);
      setIsWorking(false);
    }
  };

  if (isRestoring) return <p className="recordings-loading">Loading recordings…</p>;

  return (
    <form className="recordings-empty drive-connect" onSubmit={connect}>
      <h2>Open your recordings from Google Drive</h2>
      <p>Sign in with the Google account that owns the folder. Access is read-only.</p>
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
