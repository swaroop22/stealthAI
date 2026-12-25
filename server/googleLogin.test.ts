// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, open, POST, seal } from "../api/google";

const SITE = "https://site.example";
const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const post = (action: string, headers: Record<string, string> = {}) => POST(new Request(`${SITE}/api/google?action=${action}`, { method: "POST", headers: { origin: SITE, ...headers } }));
const get = (query = "", cookie = "") => GET(new Request(`${SITE}/api/google${query}`, { headers: { cookie } }));
const google = (status: number, body: object) => {
  const mock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", mock);
  return mock;
};
const loginCookie = () => `__Host-drive_login=${seal("refresh-1")}`;

beforeEach(() => vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-secret"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("api/google", () => {
  it("is off until the secret is set", async () => {
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    expect([(await get()).status, (await post("token")).status]).toEqual([501, 501]);
  });

  it("encrypts the login, and rejects a changed or foreign cookie", () => {
    const sealed = seal("refresh-1");
    expect(sealed).not.toContain("refresh");
    expect(open(sealed)).toBe("refresh-1");
    expect(open(`${sealed.slice(0, -2)}AA`)).toBeNull();
    expect(open("junk")).toBeNull();
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "other");
    expect(open(sealed)).toBeNull();
  });

  it("signs in, and stores the login only in a protected cookie", async () => {
    const start = await get();
    const target = new URL(start.headers.get("location")!);
    expect(target.host).toBe("accounts.google.com");
    expect(target.searchParams.get("redirect_uri")).toBe(`${SITE}/api/google`);
    const state = target.searchParams.get("state")!;

    google(200, { refresh_token: "refresh-1", access_token: "a", scope: SCOPE });
    const done = await get(`?code=c&state=${state}`, `__Host-drive_state=${state}`);
    expect(done.headers.get("location")).toBe("/?view=recordings");
    const cookie = done.headers.getSetCookie().find((c) => c.startsWith("__Host-drive_login="))!;
    expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Strict/);
    expect(cookie).not.toContain("refresh-1");
  });

  it("refuses a sign-in this browser did not start", async () => {
    const mock = google(200, { refresh_token: "r", scope: SCOPE });
    for (const cookie of ["", "__Host-drive_state=different"]) {
      const res = await get("?code=c&state=attacker", cookie);
      expect(res.headers.get("location")).toContain("drive=failed");
      expect(res.headers.getSetCookie().join()).not.toContain("drive_login");
    }
    expect(mock).not.toHaveBeenCalled();
  });

  it("renews access for this site only", async () => {
    google(200, { access_token: "fresh" });
    const res = await post("token", { cookie: loginCookie() });
    expect(await res.json()).toEqual({ accessToken: "fresh" });
    expect((await post("token", { cookie: loginCookie(), origin: "https://evil.example" })).status).toBe(403);
    expect((await post("token")).status).toBe(401);
  });

  it("forgets a login Google has ended, but keeps it through an outage", async () => {
    google(400, { error: "invalid_grant" });
    expect((await post("token", { cookie: loginCookie() })).headers.getSetCookie()[0]).toContain("Max-Age=0");
    google(503, {});
    const outage = await post("token", { cookie: loginCookie() });
    expect([outage.status, outage.headers.getSetCookie()]).toEqual([502, []]);
  });

  it("revokes the login on disconnect", async () => {
    const mock = google(200, {});
    const res = await post("disconnect", { cookie: loginCookie() });
    expect(mock.mock.calls[0][0]).toContain("/revoke");
    expect(res.headers.getSetCookie()[0]).toContain("Max-Age=0");
  });
});
