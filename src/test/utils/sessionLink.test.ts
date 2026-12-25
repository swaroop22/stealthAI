import { beforeEach, describe, expect, it } from "vitest";
import { SessionService } from "../../services/sessionService";
import { buildSessionLink, parseSessionLink } from "../../utils/sessionLink";

const linkWith = (data: unknown) => `stealthai://start-session?id=x&company=Acme&data=${btoa(JSON.stringify(data))}`;

describe("session links", () => {
  beforeEach(() => localStorage.clear());

  const input = {
    sessionType: "Regular" as const,
    company: "Café & Co",
    role: "Engineer",
    jobDescription: "Build → ship\n5+ years",
    resumeFileName: "résumé.pdf",
    resumeText: "Zoë 李 ".repeat(500),
    documentName: "notes.pdf",
    documentText: "Launch date: 5 March",
    preferences: { mode: "behavioral" as const, autoAnswer: false, customInstructions: "Be brief" }
  };

  it("carries every detail, including non-English text", () => {
    const session = SessionService.createSession(input);
    expect(parseSessionLink(buildSessionLink(session, false))).toEqual({ id: session.id, input });
  });

  it("leaves out the resume when the link would be too long for Windows", () => {
    const link = buildSessionLink(SessionService.createSession(input), true);
    expect(link.length).toBeLessThanOrEqual(2000);
    expect(parseSessionLink(link)?.input).toMatchObject({ role: "Engineer", resumeText: undefined });
  });

  it("ignores values of the wrong kind and limits lengths", () => {
    const parsed = parseSessionLink(
      linkWith({ sessionType: "Bad", role: { a: 1 }, jobDescription: "x".repeat(50_000), mode: "bad", autoAnswer: "yes", resumeText: 5 })
    );
    expect(parsed?.input).toMatchObject({ sessionType: "Interview", role: "Live Call", resumeText: undefined });
    expect(parsed?.input?.jobDescription).toHaveLength(10_000);
    expect(parsed?.input?.preferences).toEqual({ mode: undefined, autoAnswer: undefined, customInstructions: undefined });
  });

  it("still opens older and damaged links", () => {
    expect(parseSessionLink("stealthai://start-session?id=x&company=Acme")?.input?.company).toBe("Acme");
    expect(parseSessionLink("stealthai://start-session?id=x&company=Acme&data=%%%")?.input?.company).toBe("Acme");
    expect(parseSessionLink("stealthai://start-session")).toBeNull();
  });
});
