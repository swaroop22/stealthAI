import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchJobPost, parseJobText } from "../../services/jobPostService";

describe("jobPostService", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads a Greenhouse job", async () => {
    const fetchMock = vi.fn(async (_url: string) =>
      Response.json({
        company_name: "GitLab",
        title: "Engineer",
        content: "&lt;h2&gt;About&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;Ship &amp;amp; test&lt;/li&gt;&lt;/ul&gt;"
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    const job = await fetchJobPost("https://job-boards.greenhouse.io/gitlab/jobs/123?gh_src=x");
    expect(fetchMock.mock.calls[0][0]).toBe("https://boards-api.greenhouse.io/v1/boards/gitlab/jobs/123");
    expect(job).toEqual({ company: "GitLab", role: "Engineer", jobDescription: "About\n- Ship & test" });
  });

  it("reads a Lever job", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      Response.json({ text: "Designer", descriptionPlain: "Intro", lists: [{ text: "You will", content: "<li>Draw</li>" }] })
    ));
    const job = await fetchJobPost("https://jobs.lever.co/acme-labs/abc-1");
    expect(job).toEqual({ company: "Acme Labs", role: "Designer", jobDescription: "Intro\n\nYou will\n- Draw" });
  });

  it("asks for the text instead of inventing details for other sites", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchJobPost("https://www.linkedin.com/jobs/view/1")).rejects.toThrow(/copy its text/);
    await expect(fetchJobPost("https://greenhouse.io.evil.example/a/jobs/1")).rejects.toThrow(/copy its text/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("explains closed posts and network failures", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    await expect(fetchJobPost("https://boards.greenhouse.io/a/jobs/1")).rejects.toThrow(/not found/);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    await expect(fetchJobPost("https://boards.greenhouse.io/a/jobs/1")).rejects.toThrow(/Could not reach/);
  });

  it.each([
    ["Data Engineer at Acme\nDo things", "Acme", "Data Engineer"],
    ["Acme - Full-Stack Engineer\nDo things", "Acme", "Full-Stack Engineer"],
    ["Full-stack role with great pay", "", ""]
  ])("parses %j", (text, company, role) => {
    expect(parseJobText(text)).toEqual({ company, role, jobDescription: text });
  });
});
