import { useEffect, useRef, useState, type CSSProperties } from "react";
import { AudioLines, Download, ExternalLink, FileText, Pause, Play, RotateCcw, RotateCw, X } from "lucide-react";
import { driveFileLink, DriveSignInExpired, fetchDriveFile, signOut } from "../services/driveService";
import { fetchDriveRecordings, fetchRecordings, findSession, recordingUrl, REFRESH_MS, type Recording } from "../services/recordingsService";
import { usePolling } from "../hooks/usePolling";
import type { CallSession } from "../types";
import { DriveConnect } from "./DriveConnect";
import { RecordingTranscript } from "./RecordingTranscript";

const SPEEDS = [1, 1.25, 1.5, 2];
const timeOfDay = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** 65 -> "1:05", 5874 -> "1:37:54" */
export function formatLength(totalSeconds: number): string {
  const total = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

function formatTotal(totalSeconds: number): string {
  const minutes = Math.round(totalSeconds / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} hr ${minutes % 60} min` : `${minutes} min`;
}

export function dayLabel(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric"
  });
}

function groupByDay(recordings: Recording[]): [string, Recording[]][] {
  const groups = new Map<string, Recording[]>();
  for (const recording of recordings) {
    const label = dayLabel(recording.startedAt);
    groups.set(label, [...(groups.get(label) ?? []), recording]);
  }
  return [...groups];
}

export function RecordingsView({ sessions, onOpenSession }: { sessions: CallSession[]; onOpenSession: (session: CallSession) => void }) {
  const [recordings, setRecordings] = useState<Recording[] | null>(null);
  // The website has no local recordings, so it offers Google Drive instead
  const [needsDrive, setNeedsDrive] = useState(false);
  const [isDrive, setIsDrive] = useState(false);
  const [driveNotice, setDriveNotice] = useState("");
  const [openTranscript, setOpenTranscript] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement>(null);
  const [driveSrc, setDriveSrc] = useState("");
  const [current, setCurrent] = useState<Recording | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [position, setPosition] = useState(0);
  const [length, setLength] = useState(0);
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    fetchRecordings()
      .then(setRecordings)
      .catch(() => setNeedsDrive(true));
  }, []);

  // New recordings and transcripts appear without reloading the page
  usePolling(
    async () => {
      const latest = await (isDrive ? fetchDriveRecordings() : fetchRecordings());
      // Keep the same list when nothing changed, so an open transcript is not loaded again
      if (latest) setRecordings((prev) => (!prev || JSON.stringify(prev) === JSON.stringify(latest) ? prev : latest));
    },
    REFRESH_MS,
    recordings !== null
  );

  const showDriveConnect = (notice = "") => {
    setCurrent(null);
    setRecordings(null);
    setDriveNotice(notice);
    setNeedsDrive(true);
  };

  const disconnectDrive = async () => {
    // Finish first: the connect form reuses any sign-in that still exists
    await signOut();
    showDriveConnect();
  };

  // Drive needs a sign-in header, which an audio element cannot send, so download the file first
  useEffect(() => {
    if (!current?.driveId) return;
    let active = true;
    let objectUrl = "";
    fetchDriveFile(current.driveId)
      .then((res) => res.blob())
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setDriveSrc(objectUrl);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DriveSignInExpired) showDriveConnect(err.message);
        else setHasFailed(true);
      });
    return () => {
      active = false;
      setDriveSrc("");
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [current]);

  const handleTranscribed = (fileName: string, transcriptFile: string) =>
    setRecordings((prev) => prev?.map((r) => (r.fileName === fileName ? { ...r, transcriptFile } : r)) ?? null);

  const toggle = (recording: Recording) => {
    if (recording.fileName !== current?.fileName) {
      setCurrent(recording);
      setIsReady(false);
      setIsPlaying(false);
      setHasFailed(false);
      setPosition(0);
      setLength(recording.durationSeconds);
      return;
    }
    const audio = audioRef.current;
    if (!audio || !isReady) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  };

  const seek = (seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !isReady) return;
    audio.currentTime = Math.min(Math.max(0, seconds), length);
    setPosition(audio.currentTime);
  };

  const start = (audio: HTMLAudioElement) => {
    setLength(audio.duration);
    setIsReady(true);
    audio.playbackRate = speed;
    audio.play().catch(() => {});
  };

  // These files carry no length, so seeking only works after the browser has jumped to the end once
  const handleLoadedMetadata = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (Number.isFinite(audio.duration)) {
      start(audio);
      return;
    }
    audio.addEventListener(
      "seeked",
      () => {
        audio.addEventListener("seeked", () => start(audio), { once: true });
        audio.currentTime = 0;
      },
      { once: true }
    );
    audio.currentTime = 1e7;
  };

  const changeSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const audioSrc = current?.driveId ? driveSrc : current ? recordingUrl(current.fileName) : "";
  const total = recordings?.reduce((sum, r) => sum + r.durationSeconds, 0) ?? 0;

  return (
    <div className="recordings-view">
      <header className="recordings-header">
        <h1 className="dashboard-page-title">Recordings</h1>
        {recordings && recordings.length > 0 && (
          <p className="dashboard-page-subtitle">
            {recordings.length} {recordings.length === 1 ? "recording" : "recordings"}, {formatTotal(total)} in total
            {recordings[0].driveId && (
              <button className="recording-link drive-disconnect" onClick={disconnectDrive}>
                Disconnect Google Drive
              </button>
            )}
          </p>
        )}
      </header>

      {needsDrive && (
        <DriveConnect
          notice={driveNotice}
          onConnected={(found) => {
            setRecordings(found);
            setIsDrive(true);
            setNeedsDrive(false);
          }}
        />
      )}
      {!needsDrive && !recordings && <p className="recordings-loading">Loading recordings…</p>}
      {recordings?.length === 0 && (
        <div className="recordings-empty">
          <AudioLines size={28} />
          <h2>No recordings yet</h2>
          <p>Audio is saved here when the microphone is on and auto-record is enabled.</p>
        </div>
      )}

      {groupByDay(recordings ?? []).map(([day, items]) => (
        <section key={day} className="recordings-day" aria-label={day}>
          <h2>{day}</h2>
          <ul>
            {items.map((recording) => {
              const session = findSession(recording, sessions);
              const isCurrent = recording.fileName === current?.fileName;
              const time = timeOfDay(recording.startedAt);
              const isOpen = openTranscript === recording.fileName;
              const isActive = isCurrent && isPlaying;
              return (
                <li key={recording.fileName} className={`recording-row ${isCurrent ? "current" : ""}`}>
                  <button
                    className="recording-play"
                    onClick={() => toggle(recording)}
                    aria-label={`${isActive ? "Pause" : "Play"} recording from ${day}, ${time}`}
                  >
                    {isActive ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
                  </button>
                  <div className="recording-name">
                    <span className="recording-time">{time}</span>
                    {session && (
                      <button className="recording-link" onClick={() => onOpenSession(session)} title="View session">
                        {session.company}, {session.role}
                      </button>
                    )}
                    <button
                      className="recording-link"
                      aria-expanded={isOpen}
                      onClick={() => setOpenTranscript(isOpen ? null : recording.fileName)}
                    >
                      <FileText size={13} /> {isOpen ? "Hide transcript" : "Transcript"}
                    </button>
                  </div>
                  <span className="recording-length">{formatLength(recording.durationSeconds)}</span>
                  <span className="recording-size">{(recording.sizeBytes / 1e6).toFixed(1)} MB</span>
                  {recording.driveId ? (
                    <a className="recording-icon" href={driveFileLink(recording.driveId)} target="_blank" rel="noopener noreferrer" aria-label={`Open recording from ${day}, ${time} in Google Drive`} title="Open in Google Drive">
                      <ExternalLink size={16} />
                    </a>
                  ) : (
                    <a className="recording-icon" href={recordingUrl(recording.fileName)} download={recording.fileName} aria-label={`Download recording from ${day}, ${time}`} title="Download">
                      <Download size={16} />
                    </a>
                  )}
                  {isOpen && (
                    <div className="recording-transcript">
                      <RecordingTranscript recording={recording} onTranscribed={(file) => handleTranscribed(recording.fileName, file)} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {current && (
        <div className="recordings-player" role="region" aria-label="Player">
          <audio
            key={current.fileName}
            ref={audioRef}
            src={audioSrc || undefined}
            preload="metadata"
            onLoadedMetadata={handleLoadedMetadata}
            onTimeUpdate={(e) => isReady && setPosition(e.currentTarget.currentTime)}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onError={() => setHasFailed(true)}
          />
          <div className="player-title">
            <strong>{timeOfDay(current.startedAt)}</strong>
            <span>{current.driveId && !audioSrc && !hasFailed ? "Downloading…" : dayLabel(current.startedAt)}</span>
          </div>
          {hasFailed ? (
            <p className="player-error" role="alert">This file could not be played. It may be incomplete.</p>
          ) : (
            <>
              <div className="player-controls">
                <button className="recording-icon" onClick={() => seek(position - 15)} disabled={!isReady} aria-label="Back 15 seconds" title="Back 15 seconds">
                  <RotateCcw size={17} />
                </button>
                <button className="recording-play" onClick={() => toggle(current)} disabled={!isReady} aria-label={isPlaying ? "Pause" : "Play"}>
                  {isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
                </button>
                <button className="recording-icon" onClick={() => seek(position + 15)} disabled={!isReady} aria-label="Forward 15 seconds" title="Forward 15 seconds">
                  <RotateCw size={17} />
                </button>
              </div>
              <span className="player-time">{formatLength(position)}</span>
              <input
                className="player-seek"
                type="range"
                min={0}
                max={length || 1}
                step={0.1}
                value={position}
                disabled={!isReady}
                onChange={(e) => seek(Number(e.target.value))}
                aria-label="Position"
                aria-valuetext={`${formatLength(position)} of ${formatLength(length)}`}
                style={{ "--played": `${(position / (length || 1)) * 100}%` } as CSSProperties}
              />
              <span className="player-time">{formatLength(length)}</span>
              <button className="player-speed" onClick={changeSpeed} aria-label={`Speed ${speed}x`} title="Playback speed">
                {speed}×
              </button>
            </>
          )}
          <button className="recording-icon" onClick={() => setCurrent(null)} aria-label="Close player" title="Close">
            <X size={17} />
          </button>
        </div>
      )}
    </div>
  );
}
