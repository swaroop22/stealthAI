// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readSyncFolder, syncRecordings } from "../electron/recordingSync.cjs";

let root: string, source: string, target: string;
const put = (dir: string, name: string, text: string, ageSeconds = 60) => {
  fs.writeFileSync(path.join(dir, name), text);
  const time = Date.now() / 1000 - ageSeconds;
  fs.utimesSync(path.join(dir, name), time, time);
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "sync-"));
  [source, target] = ["source", "target"].map((n) => path.join(root, n));
  fs.mkdirSync(source);
  fs.mkdirSync(target);
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("syncRecordings", () => {
  it("copies only the app's finished files, keeping originals and times", async () => {
    put(source, "StealthAI_Session_a.webm", "audio");
    put(source, "StealthAI_Session_a_transcript.txt", "text");
    put(source, "StealthAI_Session_now.webm", "part");
    put(source, "private.pdf", "x");
    expect((await syncRecordings(source, "StealthAI_Session_now.webm", target)).sort()).toEqual(["StealthAI_Session_a.webm", "StealthAI_Session_a_transcript.txt"]);
    expect(fs.readdirSync(source)).toHaveLength(4);
    const times = [source, target].map((d) => Math.round(fs.statSync(path.join(d, "StealthAI_Session_a.webm")).mtimeMs / 1000));
    expect(times[0]).toBe(times[1]);
    expect(await syncRecordings(source, null, target)).toEqual(["StealthAI_Session_now.webm"]);
    expect(await syncRecordings(source, null, target)).toEqual([]);
  });

  it("completes a partial copy, keeps edited transcripts, and waits for fresh files when unsure", async () => {
    put(source, "StealthAI_Session_a.webm", "whole audio");
    put(target, "StealthAI_Session_a.webm", "whole");
    put(source, "StealthAI_Session_a_transcript.txt", "original");
    put(target, "StealthAI_Session_a_transcript.txt", "corrected by hand");
    put(source, "StealthAI_Session_b.webm", "recording", 0);
    expect(await syncRecordings(source, undefined, target)).toEqual(["StealthAI_Session_a.webm"]);
    expect(fs.readFileSync(path.join(target, "StealthAI_Session_a_transcript.txt"), "utf8")).toBe("corrected by hand");
  });

  it("does nothing when the folder is missing or not configured", async () => {
    put(source, "StealthAI_Session_a.webm", "audio");
    const gone = path.join(root, "gone");
    expect(await syncRecordings(source, null, gone)).toEqual([]);
    expect(fs.existsSync(gone)).toBe(false);
    expect(readSyncFolder(path.join(root, "none.json"))).toBeNull();
  });
});
