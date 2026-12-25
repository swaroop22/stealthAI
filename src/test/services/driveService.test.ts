import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DriveSignInExpired, fetchDriveFile, listDriveRecordings, parseFolderId, signIn, toRecordings } from "../../services/driveService";

const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const stubGoogle = (response: object) => {
  (window as any).google = {
    accounts: { oauth2: { initTokenClient: ({ callback }: any) => ({ requestAccessToken: () => callback(response) }) } }
  };
};

beforeEach(() => stubGoogle({ access_token: "token-1", scope: SCOPE }));
afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as any).google;
});

describe("driveService", () => {
  it("reads folder links and IDs, and rejects anything else", () => {
    const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";
    expect(parseFolderId(`https://drive.google.com/drive/folders/${id}?usp=drive_link`)).toBe(id);
    expect(parseFolderId(` ${id} `)).toBe(id);
    expect(parseFolderId("https://example.com")).toBe("");
    expect(parseFolderId("x' or trashed = true")).toBe("");
  });

  it("keeps only recordings, pairs transcripts, and ignores time zone shifts in the length", () => {
    const name = "StealthAI_Session_2026-01-02_10-00-00";
    const start = new Date(2026, 0, 2, 10).getTime();
    const file = (hours: number) => ({ id: "a", name: `${name}.webm`, size: String(16000 * 100), modifiedTime: new Date(start + 100_000 + hours * 3_600_000).toISOString() });
    const [found, ...rest] = toRecordings([file(0), { id: "t", name: `${name}_transcript.txt`, modifiedTime: "" }, { id: "z", name: "private.pdf", modifiedTime: "" }]);
    expect(rest).toEqual([]);
    expect(found).toMatchObject({ driveId: "a", driveTranscriptId: "t", durationSeconds: 100 });
    expect(toRecordings([file(-5.5)])[0].durationSeconds).toBe(100);
  });

  it("signs in, follows every page, and sends the token only as a header", async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (!url.includes("?q=")) return new Response("{}");
      return new Response(JSON.stringify(url.includes("pageToken=next") ? { files: [] } : { files: [], nextPageToken: "next" }));
    });
    vi.stubGlobal("fetch", fetchMock);
    await signIn();
    await listDriveRecordings("folder-id");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).not.toContain("token-1");
      expect((init!.headers as any).Authorization).toBe("Bearer token-1");
    }
  });

  it("reports refused access and an expired sign-in", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 401 })));
    await expect(fetchDriveFile("a")).rejects.toBeInstanceOf(DriveSignInExpired);
    stubGoogle({ access_token: "token-2", scope: "openid" });
    await expect(signIn()).rejects.toThrow("not granted");
  });
});
