import type { AssistantMode, CallSession, CreateSessionInput, SessionType } from "../types";

// Links open the desktop app from the website: stealthai://start-session?id=...&company=...&data=...
// Any website can create one, so everything read from a link is checked and shortened.

const SESSION_TYPES: SessionType[] = ["Interview", "Regular", "Mock"];
const MODES: AssistantMode[] = ["coding", "behavioral", "system_design", "meeting_notes"];
const WINDOWS_MAX_LENGTH = 2000;

export interface LinkedSession {
  id: string;
  /** Missing when the link has no company, so only a session already saved here can open. */
  input?: CreateSessionInput;
}

function encode(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decode(value: string): Record<string, unknown> {
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    const parsed = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

const text = (value: unknown, maxLength: number) =>
  typeof value === "string" && value.trim() ? value.slice(0, maxLength) : undefined;

export function buildSessionLink(session: CallSession, isWindows = /Windows/.test(navigator.userAgent)): string {
  const { id, company, sessionType, role, jobDescription, resumeFileName, resumeText, documentName, preferences } = session;
  const details = {
    sessionType,
    role,
    jobDescription: text(jobDescription, 10_000),
    documentName,
    mode: preferences?.mode,
    autoAnswer: preferences?.autoAnswer,
    customInstructions: text(preferences?.customInstructions, 4_000)
  };
  const base = `stealthai://start-session?id=${encodeURIComponent(id)}&company=${encodeURIComponent(company)}`;
  const full = `${base}&data=${encode({ ...details, resumeFileName, resumeText: text(resumeText, 30_000) })}`;
  // Windows drops long links, so send as much as fits
  if (!isWindows || full.length <= WINDOWS_MAX_LENGTH) return full;
  const withoutResume = `${base}&data=${encode(details)}`;
  return withoutResume.length <= WINDOWS_MAX_LENGTH ? withoutResume : base;
}

export function parseSessionLink(url: string): LinkedSession | null {
  const params = new URLSearchParams(url.split("?")[1] ?? "");
  const id = text(params.get("id"), 100);
  if (!id) return null;
  const company = text(params.get("company"), 200);
  if (!company) return { id };

  const data = decode(params.get("data") ?? "");
  const resumeText = text(data.resumeText, 30_000);
  return {
    id,
    input: {
      company,
      sessionType: SESSION_TYPES.find((type) => type === data.sessionType) ?? "Interview",
      role: text(data.role, 200) ?? "Live Call",
      jobDescription: text(data.jobDescription, 10_000) ?? "",
      resumeText,
      resumeFileName: resumeText && (text(data.resumeFileName, 200) ?? "Resume"),
      documentName: text(data.documentName, 200),
      preferences: {
        mode: MODES.find((mode) => mode === data.mode),
        autoAnswer: typeof data.autoAnswer === "boolean" ? data.autoAnswer : undefined,
        customInstructions: text(data.customInstructions, 4_000)
      }
    }
  };
}
