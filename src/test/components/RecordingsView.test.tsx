import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { dayLabel, formatLength, RecordingsView } from "../../components/RecordingsView";
import { SessionRecordings } from "../../components/SessionRecordings";
import { findSession, parseTranscript, type Recording } from "../../services/recordingsService";
import { encodeWav } from "../../utils/wav";
import type { CallSession } from "../../types";

const recording: Recording = { fileName: "StealthAI_Session_2026-01-02_10-05-00.webm", startedAt: "2026-01-02T10:05:00Z", durationSeconds: 65, sizeBytes: 2e6, transcriptFile: null };
const session = (over: Partial<CallSession>) => ({ id: "a", company: "Acme", role: "Dev", status: "Ended", createdAt: "2026-01-02T10:00:00Z", endedAt: "2026-01-02T10:30:00Z", ...over }) as CallSession;

afterEach(() => vi.unstubAllGlobals());

describe("<RecordingsView />", () => {
  it("matches a recording only to a session that was open at the time", () => {
    expect(findSession(recording, [session({})])?.company).toBe("Acme");
    expect(findSession(recording, [session({ endedAt: "2026-01-02T10:01:00Z" })])).toBeUndefined();
    expect(findSession(recording, [session({ createdAt: "2026-01-02T11:00:00Z" })])).toBeUndefined();
    expect(findSession(recording, [session({ endedAt: undefined, status: "Ready" })])).toBeUndefined();
  });

  it("formats lengths and days", () => {
    expect([formatLength(7), formatLength(65), formatLength(5874)]).toEqual(["0:07", "1:05", "1:37:54"]);
    const now = new Date(2026, 0, 2, 9);
    expect(dayLabel(new Date(2026, 0, 2, 1).toISOString(), now)).toBe("Today");
    expect(dayLabel(new Date(2026, 0, 1, 23).toISOString(), now)).toBe("Yesterday");
    expect(dayLabel(new Date(2025, 11, 30).toISOString(), now)).toContain("2025");
  });

  it("lists recordings, opens the session and shows a player", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([recording]))));
    const onOpen = vi.fn();
    const { container } = render(<RecordingsView sessions={[session({})]} onOpenSession={onOpen} />);
    fireEvent.click(await screen.findByTitle("View session"));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
    fireEvent.click(screen.getByRole("button", { name: /Play recording/ }));
    expect(container.querySelector("audio")?.getAttribute("src")).toBe(`/api/recordings/${recording.fileName}`);
  });

  it("does not match a session left open for days", () => {
    const live = { endedAt: undefined, status: "Live" as const };
    expect(findSession(recording, [session(live)])).toBeDefined();
    expect(findSession(recording, [session({ ...live, createdAt: "2025-12-20T10:00:00Z" })])).toBeUndefined();
  });

  it("reads timed transcripts and leaves other formats alone", () => {
    expect(parseTranscript("[0:03] Hello\n[1:02:03] Bye [ok]\n")).toEqual([{ time: "0:03", text: "Hello" }, { time: "1:02:03", text: "Bye [ok]" }]);
    expect(parseTranscript("# Notes\n[0:03] Hello")).toBeNull();
  });

  it("writes a valid mono WAV", async () => {
    const view = new DataView(await encodeWav(new Float32Array([0, 1, -1])).arrayBuffer());
    expect(view.byteLength).toBe(50);
    expect([view.getUint32(24, true), view.getUint32(40, true)]).toEqual([16000, 6]);
    expect([44, 46, 48].map((i) => view.getInt16(i, true))).toEqual([0, 32767, -32767]);
  });

  it("shows a recording's transcript in a session that has no captions", async () => {
    const withText = { ...recording, transcriptFile: "StealthAI_Session_2026-01-02_10-05-00_transcript.txt" };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(url === "/api/recordings" ? JSON.stringify([withText]) : "[0:03] Hello there\n")));
    render(<SessionRecordings session={session({})} />);
    expect(await screen.findByText("Hello there")).toBeInTheDocument();
  });

  it("shows a transcript that arrives later without reloading", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let list = [recording];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(url === "/api/recordings" ? JSON.stringify(list) : "[0:03] Arrived\n")));
    render(<RecordingsView sessions={[]} onOpenSession={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Transcript" }));
    expect(screen.queryByText("Arrived")).not.toBeInTheDocument();
    list = [{ ...recording, transcriptFile: "StealthAI_Session_2026-01-02_10-05-00_transcript.txt" }];
    await vi.advanceTimersByTimeAsync(16_000);
    expect(await screen.findByText("Arrived")).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("shows a session's transcript from Google Drive on the website", async () => {
    localStorage.setItem("stealthai_drive_folder", "folder-id");
    const base = "StealthAI_Session_2026-01-02_10-05-00";
    const startedAt = new Date(2026, 0, 2, 10, 5);
    const modifiedTime = new Date(startedAt.getTime() + 60_000).toISOString();
    const files = [{ id: "audio", name: `${base}.webm`, size: "960000", modifiedTime }, { id: "text", name: `${base}_transcript.txt`, modifiedTime }];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/recordings") return new Response("", { status: 404 });
      if (url.startsWith("/api/google")) return new Response(JSON.stringify({ accessToken: "t" }));
      return new Response(url.includes("alt=media") ? "[0:03] From Drive\n" : JSON.stringify({ files }));
    }));
    const at = (minutes: number) => new Date(startedAt.getTime() + minutes * 60_000).toISOString();
    render(<SessionRecordings session={session({ createdAt: at(-1), endedAt: at(5) })} />);
    expect(await screen.findByText("From Drive")).toBeInTheDocument();
    localStorage.removeItem("stealthai_drive_folder");
  });
});
