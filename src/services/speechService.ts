import type { SpeakerType, TranscriptItem } from "../types";
import { AIEngine } from "./aiEngine";

export type SpeechCallback = (item: TranscriptItem) => void;
export type InterimCallback = (text: string) => void;

export class SpeechService {
  private static recognition: any = null;
  private static isListening: boolean = false;
  private static activeSpeaker: SpeakerType = "Interviewer";
  private static mediaStream: MediaStream | null = null;
  private static audioCtx: AudioContext | null = null;
  private static analyser: AnalyserNode | null = null;
  private static dataArray: Uint8Array | null = null;
  private static restartTimer: any = null;
  private static watchdogTimer: any = null;
  private static vadInterval: any = null;

  // Audio Recorder & VAD for Electron and offline fallback
  private static mediaRecorder: MediaRecorder | null = null;
  private static recordedChunks: Blob[] = [];
  private static isRecordingAudio: boolean = false;
  private static silenceCounter: number = 0;
  private static speechDurationCounter: number = 0;
  private static apiKey: string = "";
  private static aiConfig: any = null;
  private static webSpeechDisabled: boolean = false;
  private static hasNotifiedFallback: boolean = false;

  /** Browser speech recognition uploads audio to the browser vendor, so local-only mode rules it out. */
  private static get webSpeechOff(): boolean {
    return this.webSpeechDisabled || AIEngine.isLocalOnly();
  }

  // Stored callbacks
  private static storedOnFinal: SpeechCallback | null = null;
  private static storedOnInterim: InterimCallback | null = null;
  private static storedOnError: ((err: string) => void) | null = null;
  private static nativeSpeechUnsubscribe: (() => void) | null = null;
  private static usingNativeSpeech: boolean = false;
  private static nativeAudioLevel: number = 0;
  private static nativeRestartAttempts: number = 0;
  private static nativeWatchdogInterval: any = null;
  private static lastNativeActivityTime: number = 0;

  public static isSupported(): boolean {
    return Boolean(
      typeof window !== "undefined" &&
      ((window as any).electronAPI?.startNativeSpeech ||
        "webkitSpeechRecognition" in window ||
        "SpeechRecognition" in window ||
        navigator.mediaDevices?.getUserMedia)
    );
  }

  public static setApiKey(keyOrConfig: any) {
    if (typeof keyOrConfig === "string") {
      this.apiKey = keyOrConfig;
      this.aiConfig = keyOrConfig;
    } else if (keyOrConfig && typeof keyOrConfig === "object") {
      this.apiKey = keyOrConfig.apiKey || "";
      this.aiConfig = keyOrConfig;
    }
  }

  public static setAIConfig(config: any) {
    this.setApiKey(config);
  }

  public static setSpeaker(speaker: SpeakerType) {
    this.activeSpeaker = speaker;
  }

  public static getSpeaker(): SpeakerType {
    return this.activeSpeaker;
  }

  public static getAudioLevel(): number {
    if (this.usingNativeSpeech && this.nativeAudioLevel > 0) {
      return this.nativeAudioLevel;
    }
    if (!this.analyser || !this.dataArray) return 0;
    this.analyser.getByteFrequencyData(this.dataArray as any);
    let sum = 0;
    for (let i = 0; i < this.dataArray.length; i++) {
      sum += this.dataArray[i];
    }
    const avg = sum / this.dataArray.length;
    return Math.min(1, avg / 128);
  }

  public static async startListening(
    onFinal: SpeechCallback,
    onInterim: InterimCallback,
    onError: (err: string) => void
  ): Promise<boolean> {
    this.storedOnFinal = onFinal;
    this.storedOnInterim = onInterim;
    this.storedOnError = onError;
    this.isListening = true;

    // 1. Try Native macOS On-Device Speech Recognizer via Electron API first (0ms delay, word-by-word streaming)
    const electron = (window as any).electronAPI;
    if (electron?.startNativeSpeech && electron?.onNativeSpeech && electron.platform === "darwin") {
      try {
        if (this.nativeSpeechUnsubscribe) {
          this.nativeSpeechUnsubscribe();
          this.nativeSpeechUnsubscribe = null;
        }

        this.nativeSpeechUnsubscribe = electron.onNativeSpeech((data: any) => {
          if (!this.isListening) return;
          this.lastNativeActivityTime = Date.now();

          if (data.type === "interim") {
            if (this.storedOnInterim && data.text) {
              this.storedOnInterim(data.text);
            }
          } else if (data.type === "final") {
            if (this.storedOnFinal && data.text && data.text.trim().length > 0) {
              this.storedOnFinal({
                id: crypto.randomUUID(),
                timestamp: new Intl.DateTimeFormat("en-US", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                }).format(new Date()),
                speaker: this.activeSpeaker,
                text: data.text.trim(),
              });
              if (this.storedOnInterim) {
                this.storedOnInterim("");
              }
            }
          } else if (data.type === "level") {
            this.nativeAudioLevel = typeof data.level === "number" ? data.level : 0;
          } else if (data.type === "stopped") {
            if (this.isListening) {
              console.warn("Native speech helper stopped, auto-restarting...");
              setTimeout(() => {
                if (this.isListening) {
                  electron.startNativeSpeech({ localOnly: AIEngine.isLocalOnly() });
                }
              }, 400);
            }
          } else if (data.type === "unsupported") {
            this.stopListening();
            this.storedOnError?.(data.message);
          } else if (data.type === "error") {
            console.warn("Native speech helper notice:", data.message);
            setTimeout(() => {
              if (this.isListening) {
                electron.startNativeSpeech({ localOnly: AIEngine.isLocalOnly() });
              }
            }, 800);
          }
        });

        electron.startNativeSpeech({ localOnly: AIEngine.isLocalOnly() });
        this.usingNativeSpeech = true;
        this.startNativeWatchdog();
        return true;
      } catch (nativeErr) {
        console.warn("Native speech start failed, falling back:", nativeErr);
      }
    }

    const started = await this.startBrowserFallback(onFinal, onInterim, onError);
    if (!started) this.isListening = false;
    return started;
  }

  private static startNativeWatchdog() {
    if (this.nativeWatchdogInterval) clearInterval(this.nativeWatchdogInterval);
    this.lastNativeActivityTime = Date.now();
    this.nativeWatchdogInterval = setInterval(() => {
      if (!this.isListening) return;
      const electron = (window as any).electronAPI;
      if (electron?.startNativeSpeech && electron.platform === "darwin") {
        const quietMs = Date.now() - this.lastNativeActivityTime;
        if (quietMs > 6000) {
          // If no activity or level observed in 6s, ensure native speech helper process is running
          electron.startNativeSpeech({ localOnly: AIEngine.isLocalOnly() });
        }
      }
    }, 3000);
  }

  private static async startBrowserFallback(
    onFinal: SpeechCallback,
    onInterim: InterimCallback,
    onError: (err: string) => void
  ): Promise<boolean> {
    if (AIEngine.isLocalOnly() && !AIEngine.isRequestAllowed(AIEngine.normalizeConfig(this.aiConfig || this.apiKey))) {
      onError("Local-only mode is on, and live captions here need a cloud service. Use the macOS app or a localhost model.");
      return false;
    }

    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        if (!this.mediaStream) {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          // Stopped while the permission prompt was open: do not leave the mic on
          if (!this.isListening) {
            stream.getTracks().forEach((t) => t.stop());
            return false;
          }
          this.mediaStream = stream;

          try {
            const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
            if (AudioContextClass) {
              this.audioCtx = new AudioContextClass();
              const source = this.audioCtx.createMediaStreamSource(stream);
              this.analyser = this.audioCtx.createAnalyser();
              this.analyser.fftSize = 64;
              this.dataArray = new Uint8Array(this.analyser.frequencyBinCount);
              source.connect(this.analyser);
            }
          } catch (e) {
            console.warn("AudioContext analyser init:", e);
          }
        }
      }
    } catch (micErr: any) {
      if (micErr.name === "NotAllowedError" || micErr.name === "PermissionDeniedError") {
        onError("Microphone permission was denied. Please allow microphone access in system preferences.");
        return false;
      }
      console.warn("getUserMedia error:", micErr);
    }

    this.startVADRecording();

    if (!this.webSpeechOff && ("webkitSpeechRecognition" in window || "SpeechRecognition" in window)) {
      this.createAndStartRecognition();
      this.startWatchdog();
    }

    return true;
  }

  private static createAndStartRecognition() {
    if (!this.isListening || this.webSpeechOff) return;

    try {
      if (this.recognition) {
        try {
          this.recognition.onstart = null;
          this.recognition.onresult = null;
          this.recognition.onerror = null;
          this.recognition.onend = null;
          this.recognition.abort();
        } catch (e) {}
        this.recognition = null;
      }

      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = true;
      this.recognition.interimResults = true;
      this.recognition.lang = "en-US";

      this.recognition.onstart = () => {
        // Recognition started smoothly
      };

      this.recognition.onresult = (event: any) => {
        let interimText = "";
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const result = event.results[i];
          const transcriptText = result[0].transcript;
          if (result.isFinal) {
            if (this.storedOnFinal && transcriptText.trim().length > 0) {
              this.storedOnFinal({
                id: crypto.randomUUID(),
                timestamp: new Intl.DateTimeFormat("en-US", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                }).format(new Date()),
                speaker: this.activeSpeaker,
                text: transcriptText.trim(),
              });
            }
          } else {
            interimText += transcriptText;
          }
        }
        if (this.storedOnInterim) {
          this.storedOnInterim(interimText);
        }
      };

      this.recognition.onerror = (event: any) => {
        // "no-speech" is normal pause between questions
        if (event.error === "no-speech") {
          return;
        }

        if (event.error === "not-allowed") {
          if (this.storedOnError) {
            this.storedOnError("Microphone access blocked. Please allow microphone permissions in Settings.");
          }
          this.isListening = false;
          return;
        }

        // In Electron desktop apps, Chromium lacks Google Chrome's private Speech API keys,
        // which triggers event.error = "network".
        // Instead of error looping, smoothly disable Web Speech and switch to native VAD + AI audio transcription.
        if (event.error === "network") {
          console.warn("WebSpeech recognition network unavailable in this runtime. Switching to Voice Audio & AI Transcriber.");
          this.webSpeechDisabled = true;
          if (this.recognition) {
            try {
              this.recognition.abort();
            } catch (e) {}
            this.recognition = null;
          }
          if (!this.hasNotifiedFallback) {
            this.hasNotifiedFallback = true;
            if (this.storedOnError) {
              this.storedOnError("Desktop App Mode: Live microphone active. Capturing audio turns with AI processing.");
            }
          }
          return;
        }
      };

      this.recognition.onend = () => {
        if (this.isListening && !this.webSpeechOff) {
          if (this.restartTimer) clearTimeout(this.restartTimer);
          this.restartTimer = setTimeout(() => {
            if (this.isListening && !this.webSpeechOff) {
              this.createAndStartRecognition();
            }
          }, 120);
        }
      };

      this.recognition.start();
    } catch (e: any) {
      if (this.isListening && !this.webSpeechOff) {
        if (this.restartTimer) clearTimeout(this.restartTimer);
        this.restartTimer = setTimeout(() => {
          if (this.isListening && !this.webSpeechOff) {
            this.createAndStartRecognition();
          }
        }, 300);
      }
    }
  }

  // Voice Activity Detection (VAD) audio loop
  private static startVADRecording() {
    if (!this.mediaStream) return;

    if (this.vadInterval) clearInterval(this.vadInterval);

    this.vadInterval = setInterval(async () => {
      if (!this.isListening || !this.mediaStream) return;

      const level = this.getAudioLevel();

      // Threshold: speech detected (responsive threshold)
      if (level > 0.05) {
        this.silenceCounter = 0;
        this.speechDurationCounter++;

        if (!this.isRecordingAudio) {
          this.startAudioChunk();
        }

        if (this.storedOnInterim && this.webSpeechOff) {
          this.storedOnInterim("🎤 Listening... (speech detected)");
        }
      } else if (this.isRecordingAudio) {
        this.silenceCounter++;

        // After ~0.4 second of silence (4 ticks * 100ms) after speech
        if (this.silenceCounter >= 4) {
          const durationTicks = this.speechDurationCounter;
          this.stopAudioChunk(durationTicks);
        }
      }
    }, 100);
  }

  private static startAudioChunk() {
    if (!this.mediaStream) return;
    try {
      this.recordedChunks = [];
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";

      this.mediaRecorder = mimeType
        ? new MediaRecorder(this.mediaStream, { mimeType })
        : new MediaRecorder(this.mediaStream);

      this.mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          this.recordedChunks.push(e.data);
        }
      };

      this.mediaRecorder.start(200);
      this.isRecordingAudio = true;
      this.silenceCounter = 0;
      this.speechDurationCounter = 0;
    } catch (e) {
      console.warn("MediaRecorder start error:", e);
    }
  }

  private static async stopAudioChunk(durationTicks: number) {
    if (!this.mediaRecorder || !this.isRecordingAudio) return;

    this.isRecordingAudio = false;
    this.silenceCounter = 0;
    this.speechDurationCounter = 0;

    const recorder = this.mediaRecorder;
    recorder.onstop = async () => {
      const mimeType = recorder.mimeType || "audio/webm";
      const audioBlob = new Blob(this.recordedChunks, { type: mimeType });
      this.recordedChunks = [];

      // Process if speech was sustained (> 0.3 seconds)
      if (durationTicks >= 3 && audioBlob.size > 1024) {
        if (this.webSpeechOff) {
          const cfg = AIEngine.normalizeConfig(this.aiConfig || this.apiKey);
          const hasApiKey = Boolean(cfg.apiKey && cfg.apiKey.trim().length > 5);
          if (hasApiKey) {
            if (this.storedOnInterim) {
              this.storedOnInterim(`⚡ Transcribing audio with ${cfg.provider.toUpperCase()}...`);
            }
            try {
              const transcribed = await AIEngine.transcribeAudio(audioBlob, cfg);
              if (this.storedOnInterim) this.storedOnInterim("");
              if (transcribed && transcribed.trim().length > 0 && this.storedOnFinal) {
                this.storedOnFinal({
                  id: crypto.randomUUID(),
                  timestamp: new Intl.DateTimeFormat("en-US", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  }).format(new Date()),
                  speaker: this.activeSpeaker,
                  text: transcribed.trim(),
                });
              }
            } catch (err) {
              console.warn("Gemini audio transcription error:", err);
              if (this.storedOnInterim) this.storedOnInterim("");
            }
          } else {
            if (this.storedOnInterim) {
              this.storedOnInterim("⚠️ Speech heard! Add your free Gemini API Key in Settings to transcribe.");
              setTimeout(() => {
                if (this.storedOnInterim) this.storedOnInterim("");
              }, 4000);
            }
          }
        }
      } else {
        if (this.storedOnInterim && this.webSpeechOff) {
          this.storedOnInterim("");
        }
      }
    };

    try {
      recorder.stop();
    } catch (e) {}
  }

  private static startWatchdog() {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = setInterval(() => {
      if (this.isListening && !this.webSpeechOff && !this.recognition) {
        this.createAndStartRecognition();
      }
    }, 2500);
  }

  public static stopListening() {
    this.isListening = false;
    this.nativeRestartAttempts = 0;
    this.nativeAudioLevel = 0;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    if (this.vadInterval) clearInterval(this.vadInterval);
    if (this.nativeWatchdogInterval) {
      clearInterval(this.nativeWatchdogInterval);
      this.nativeWatchdogInterval = null;
    }

    if (this.usingNativeSpeech) {
      const electron = (window as any).electronAPI;
      if (electron?.stopNativeSpeech) {
        electron.stopNativeSpeech();
      }
      if (this.nativeSpeechUnsubscribe) {
        this.nativeSpeechUnsubscribe();
        this.nativeSpeechUnsubscribe = null;
      }
      this.usingNativeSpeech = false;
    }

    if (this.mediaRecorder && this.isRecordingAudio) {
      try {
        this.mediaRecorder.stop();
      } catch (e) {}
    }
    this.mediaRecorder = null;
    this.isRecordingAudio = false;

    if (this.recognition) {
      try {
        this.recognition.onstart = null;
        this.recognition.onresult = null;
        this.recognition.onerror = null;
        this.recognition.onend = null;
        this.recognition.stop();
      } catch (e) {}
      this.recognition = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }

    if (this.audioCtx) {
      try {
        this.audioCtx.close();
      } catch (e) {}
      this.audioCtx = null;
      this.analyser = null;
      this.dataArray = null;
    }
  }

  public static getListeningStatus(): boolean {
    return this.isListening;
  }
}
