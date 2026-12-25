import { useCallback, useEffect, useRef, useState } from "react";
import type { TranscriptItem } from "../types";
import { AIEngine } from "../services/aiEngine";
import { SpeechService } from "../services/speechService";
import { AudioRecordingService, type RecordingState } from "../services/audioRecordingService";
import type { ShowToast } from "./useToast";

interface CaptureHandlers {
  onFinal: (item: TranscriptItem) => void;
  onInterim: (text: string) => void;
  onStop: () => void;
}

const LOCAL_ONLY_KEY = "stealthai_local_only";
const LEGACY_LOCAL_ONLY_KEY = "stealthai_consent";

function loadLocalOnly(): boolean {
  try {
    const saved = localStorage.getItem(LOCAL_ONLY_KEY);
    if (saved !== null) return saved === "true";
    return Boolean(JSON.parse(localStorage.getItem(LEGACY_LOCAL_ONLY_KEY) || "{}")?.localOnlyMode);
  } catch {
    return false;
  }
}

/** Owns live captions, audio recording and the local-only setting. The microphone is off until the user turns it on. */
export function useCapture(showToast: ShowToast, handlers: CaptureHandlers) {
  // Callbacks stay current without restarting the microphone
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  const [localOnlyMode, setLocalOnlyState] = useState<boolean>(() => {
    const saved = loadLocalOnly();
    AIEngine.setLocalOnly(saved);
    return saved;
  });

  // Applies at once (not on the next render), because requests check it immediately
  const setLocalOnlyMode = useCallback((enabled: boolean) => {
    AIEngine.setLocalOnly(enabled);
    setLocalOnlyState(enabled);
  }, []);

  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [interimText, setInterimText] = useState<string>("");

  // Audio Recording to Computer (Default: Enabled)
  const [isAutoRecordEnabled, setIsAutoRecordEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem("stealthai_autorecord");
    return saved !== "false";
  });
  const [recordingState, setRecordingState] = useState<RecordingState>({
    isRecording: false,
    seconds: 0
  });

  useEffect(() => {
    localStorage.setItem(LOCAL_ONLY_KEY, String(localOnlyMode));
    localStorage.removeItem(LEGACY_LOCAL_ONLY_KEY);
  }, [localOnlyMode]);

  // Explicit speech start/stop helpers (only captures during active calls or manual trigger)
  // SpeechService already receives speaker and AI config changes as they happen.
  const startListening = useCallback(async () => {
    const success = await SpeechService.startListening(
      (item) => {
        handlersRef.current.onFinal(item);
        setInterimText("");
      },
      (interim) => {
        setInterimText(interim);
        handlersRef.current.onInterim(interim);
      },
      (err) => {
        console.warn("Speech init notice:", err);
        showToast(err, "info");
        setIsCapturing(SpeechService.getListeningStatus());
      }
    );
    setIsCapturing(Boolean(success));
    return Boolean(success);
  }, [showToast]);

  const stopListening = useCallback(() => {
    SpeechService.stopListening();
    setIsCapturing(false);
    setInterimText("");
    handlersRef.current.onStop();
  }, []);

  const stopAllCapture = useCallback(() => {
    stopListening();
    AudioRecordingService.stopRecording();
  }, [stopListening]);

  // Restart active captions when local-only changes, so the audio path changes with it
  const appliedLocalOnlyRef = useRef<boolean>(localOnlyMode);
  useEffect(() => {
    if (appliedLocalOnlyRef.current === localOnlyMode) return;
    appliedLocalOnlyRef.current = localOnlyMode;
    if (SpeechService.getListeningStatus()) {
      stopListening();
      startListening();
    }
  }, [localOnlyMode, startListening, stopListening]);

  // Sync auto-record setting and listen for recording state changes
  useEffect(() => {
    localStorage.setItem("stealthai_autorecord", String(isAutoRecordEnabled));
  }, [isAutoRecordEnabled]);

  useEffect(() => {
    const unsubscribe = AudioRecordingService.addListener((state) => {
      setRecordingState(state);
    });
    return () => unsubscribe();
  }, []);

  // Auto-record to disk while the microphone is on. A recording started by hand is left alone.
  useEffect(() => {
    if (!isAutoRecordEnabled || !isCapturing) return;
    AudioRecordingService.startRecording();
    return () => {
      AudioRecordingService.stopRecording();
    };
  }, [isAutoRecordEnabled, isCapturing]);

  useEffect(
    () => () => {
      AudioRecordingService.stopRecording();
    },
    []
  );

  // Audio capture handler
  const handleToggleCapture = useCallback(async () => {
    if (isCapturing) {
      stopListening();
      showToast("Captions paused.", "info");
    } else {
      const ok = await startListening();
      if (ok) {
        showToast(isAutoRecordEnabled ? "Microphone on. Audio is also being recorded." : "Microphone on.", "success");
      }
    }
  }, [isAutoRecordEnabled, isCapturing, showToast, startListening, stopListening]);

  // Audio recording handlers (save to computer disk)
  const handleToggleRecording = useCallback(async () => {
    if (recordingState.isRecording) {
      const savedPath = await AudioRecordingService.stopRecording();
      showToast(savedPath ? `Session audio saved: ${savedPath.split("/").pop()}` : "Audio recording stopped.", "info");
    } else {
      const ok = await AudioRecordingService.startRecording();
      if (ok) {
        showToast("Recording session audio to computer drive.", "success");
      }
    }
  }, [recordingState.isRecording, showToast]);

  const handleOpenRecordingsFolder = useCallback(async () => {
    await AudioRecordingService.openFolder();
    showToast("Opened Recordings folder in ~/Documents/StealthAI_Recordings", "info");
  }, [showToast]);

  return {
    localOnlyMode,
    setLocalOnlyMode,
    stopAllCapture,
    isCapturing,
    interimText,
    clearInterim: () => setInterimText(""),
    startListening,
    recordingState,
    isAutoRecordEnabled,
    setIsAutoRecordEnabled,
    handleToggleCapture,
    handleToggleRecording,
    handleOpenRecordingsFolder
  };
}
