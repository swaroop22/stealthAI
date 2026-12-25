import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { SpeechService } from "../../services/speechService";
import { AIEngine } from "../../services/aiEngine";
import type { SpeakerType } from "../../types";

describe("SpeechService", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("checks platform speech support", () => {
    const supported = SpeechService.isSupported();
    expect(typeof supported).toBe("boolean");
  });

  it("updates and retrieves active speaker", () => {
    SpeechService.setSpeaker("Interviewer");
    expect(SpeechService.getSpeaker()).toBe("Interviewer");

    SpeechService.setSpeaker("Candidate");
    expect(SpeechService.getSpeaker()).toBe("Candidate");

    SpeechService.setSpeaker("System");
    expect(SpeechService.getSpeaker()).toBe("System");
  });

  it("configures API key and AI config without throwing", () => {
    expect(() => {
      SpeechService.setApiKey("test-api-key");
      SpeechService.setAIConfig({ provider: "gemini", apiKey: "test-api-key" });
    }).not.toThrow();
  });

  it("returns 0 audio level when idle or without active analyser", () => {
    const level = SpeechService.getAudioLevel();
    expect(level).toBe(0);
  });

  it("handles stopListening safely when not actively listening", async () => {
    expect(() => {
      SpeechService.stopListening();
    }).not.toThrow();
  });

  describe("capture paths", () => {
    const originalMedia = navigator.mediaDevices;
    const setMedia = (value: any) => Object.defineProperty(navigator, "mediaDevices", { value, configurable: true, writable: true });

    afterEach(() => {
      SpeechService.stopListening();
      AIEngine.setLocalOnly(false);
      setMedia(originalMedia);
      delete (window as any).electronAPI;
      delete (window as any).webkitSpeechRecognition;
      vi.useRealTimers();
    });

    const native = () => {
      let emit: (data: any) => void = () => {};
      const api = {
        platform: "darwin",
        startNativeSpeech: vi.fn(),
        stopNativeSpeech: vi.fn(),
        onNativeSpeech: (cb: any) => {
          emit = cb;
          return vi.fn();
        }
      };
      (window as any).electronAPI = api;
      return { api, emit: (data: any) => emit(data) };
    };

    it("uses the macOS helper and forwards its events", async () => {
      vi.useFakeTimers();
      const { api, emit } = native();
      const onFinal = vi.fn();
      const onInterim = vi.fn();
      expect(await SpeechService.startListening(onFinal, onInterim, vi.fn())).toBe(true);
      expect(api.startNativeSpeech).toHaveBeenCalledWith({ localOnly: false });
      emit({ type: "interim", text: "hel" });
      emit({ type: "final", text: " hello " });
      emit({ type: "level", level: 0.5 });
      expect(onInterim).toHaveBeenCalledWith("hel");
      expect(onFinal).toHaveBeenCalledWith(expect.objectContaining({ text: "hello" }));
      expect(SpeechService.getAudioLevel()).toBe(0.5);

      emit({ type: "stopped" });
      vi.advanceTimersByTime(500);
      expect(api.startNativeSpeech).toHaveBeenCalledTimes(2);

      SpeechService.stopListening();
      expect(api.stopNativeSpeech).toHaveBeenCalled();
      vi.advanceTimersByTime(20000);
      expect(api.startNativeSpeech).toHaveBeenCalledTimes(2);
    });

    it("tells the helper about local-only, and stops if the Mac cannot do it", async () => {
      AIEngine.setLocalOnly(true);
      const { api, emit } = native();
      const onError = vi.fn();
      await SpeechService.startListening(vi.fn(), vi.fn(), onError);
      expect(api.startNativeSpeech).toHaveBeenCalledWith({ localOnly: true });
      emit({ type: "unsupported", message: "no on-device support" });
      expect(onError).toHaveBeenCalledWith("no on-device support");
      expect(SpeechService.getListeningStatus()).toBe(false);
    });

    it("local-only never opens the microphone for cloud captions", async () => {
      AIEngine.setLocalOnly(true);
      const getUserMedia = vi.fn();
      setMedia({ getUserMedia });
      const onError = vi.fn();
      SpeechService.setAIConfig({ provider: "gemini", apiKey: "test-key-123" });
      expect(await SpeechService.startListening(vi.fn(), vi.fn(), onError)).toBe(false);
      expect(onError).toHaveBeenCalledWith(expect.stringContaining("Local-only"));
      expect(getUserMedia).not.toHaveBeenCalled();
    });

    it("releases the microphone if stopped while permission was pending", async () => {
      const track = { stop: vi.fn() };
      let grant: (stream: any) => void = () => {};
      setMedia({ getUserMedia: () => new Promise((resolve) => (grant = resolve)) });
      const starting = SpeechService.startListening(vi.fn(), vi.fn(), vi.fn());
      SpeechService.stopListening();
      grant({ getTracks: () => [track] });
      expect(await starting).toBe(false);
      expect(track.stop).toHaveBeenCalled();
    });

    it("reports a denied microphone", async () => {
      setMedia({ getUserMedia: vi.fn().mockRejectedValue(Object.assign(new Error(), { name: "NotAllowedError" })) });
      const onError = vi.fn();
      expect(await SpeechService.startListening(vi.fn(), vi.fn(), onError)).toBe(false);
      expect(onError).toHaveBeenCalledWith(expect.stringContaining("denied"));
    });

    it("forwards browser speech results, then falls back when the service is unavailable", async () => {
      let recognition: any;
      (window as any).webkitSpeechRecognition = class {
        constructor() {
          recognition = this;
        }
        start() {}
        stop() {}
        abort() {}
      };
      setMedia({ getUserMedia: async () => ({ getTracks: () => [] }) });
      const onFinal = vi.fn();
      const onInterim = vi.fn();
      const onError = vi.fn();
      await SpeechService.startListening(onFinal, onInterim, onError);
      const result = (transcript: string, isFinal: boolean) => Object.assign([{ transcript }], { isFinal });
      recognition.onresult({ resultIndex: 0, results: [result("done ", true), result("more", false)] });
      expect(onFinal).toHaveBeenCalledWith(expect.objectContaining({ text: "done" }));
      expect(onInterim).toHaveBeenCalledWith("more");
      recognition.onerror({ error: "no-speech" });
      expect(onError).not.toHaveBeenCalled();
      recognition.onerror({ error: "network" });
      expect(onError).toHaveBeenCalledTimes(1);
    });
  });
});
