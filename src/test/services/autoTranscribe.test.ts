import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { transcribeRecordingsSoon } from "../../services/autoTranscribe";

vi.mock("../../utils/wav", () => ({ decodeToWav: vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(4) })) }));

describe("transcribeRecordingsSoon", () => {
  const api = {
    listUntranscribed: vi.fn(async () => ["b.webm", "a.webm"]),
    readRecording: vi.fn(async () => new ArrayBuffer(1)),
    transcribeRecording: vi.fn(async (_name: string) => {})
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    (window as any).electronAPI = api;
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (window as any).electronAPI;
  });

  it("transcribes each recording, continuing after a failure", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    api.transcribeRecording.mockRejectedValueOnce(new Error("bad audio"));
    transcribeRecordingsSoon(() => false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.transcribeRecording.mock.calls.map(([name]) => name)).toEqual(["b.webm", "a.webm"]);
  });

  it("does nothing while a recording is running, or outside the desktop app", async () => {
    transcribeRecordingsSoon(() => true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.readRecording).not.toHaveBeenCalled();
    delete (window as any).electronAPI;
    transcribeRecordingsSoon(() => false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.listUntranscribed).toHaveBeenCalledTimes(1);
  });
});
