export interface JobPost {
  company: string;
  role: string;
  jobDescription: string;
}

const PASTE_INSTEAD = "Open the job post, copy its text and paste that here instead.";

/** Job boards return HTML; the parsed document is inert, so nothing in it runs or loads. */
function htmlToText(html: string): string {
  const spaced = html.replace(/<(\/p|\/div|\/h\d|\/li|br)[^>]*>/gi, "$&\n").replace(/<li[^>]*>/gi, "$&- ");
  const text = new DOMParser().parseFromString(spaced, "text/html").body.textContent ?? "";
  return text.replace(/\u00a0/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function getJson(url: string): Promise<any> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  } catch {
    throw new Error(`Could not reach the job board. ${PASTE_INSTEAD}`);
  }
  if (!response.ok) throw new Error(`That job post was not found; it may have closed. ${PASTE_INSTEAD}`);
  return response.json();
}

const titleCase = (slug: string) => slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Fetches a real job post. Greenhouse and Lever have public APIs that browsers may call.
 * Other sites (LinkedIn included) block this, so the caller is told to paste the text.
 */
export async function fetchJobPost(link: string): Promise<JobPost> {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new Error("That link is not valid.");
  }
  const [org, ...rest] = url.pathname.split("/").filter(Boolean);

  if (/^(job-)?boards(\.eu)?\.greenhouse\.io$/.test(url.hostname) && rest[0] === "jobs" && /^\d+$/.test(rest[1] ?? "")) {
    const job = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(org)}/jobs/${rest[1]}`);
    // Greenhouse escapes its HTML, so decode once to get markup and again to get text
    const html = new DOMParser().parseFromString(job.content ?? "", "text/html").body.textContent ?? "";
    return { company: job.company_name || titleCase(org), role: job.title ?? "", jobDescription: htmlToText(html) };
  }

  if (url.hostname === "jobs.lever.co" && org && rest[0]) {
    const job = await getJson(
      `https://api.lever.co/v0/postings/${encodeURIComponent(org)}/${encodeURIComponent(rest[0])}?mode=json`
    );
    const sections = (job.lists ?? []).map((l: any) => `${l.text}\n${htmlToText(l.content ?? "")}`);
    return {
      company: titleCase(org),
      role: job.text ?? "",
      jobDescription: [job.descriptionPlain, ...sections, job.additionalPlain].filter(Boolean).join("\n\n").trim()
    };
  }

  throw new Error(`This site can't be imported from a link. ${PASTE_INSTEAD}`);
}

/** Reads "Role at Company" or "Company - Role" from the first line; anything unclear stays blank. */
export function parseJobText(text: string): JobPost {
  const firstLine = text.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  let company = "";
  let role = "";
  if (firstLine.length <= 120) {
    const at = firstLine.match(/^(.+?)\s+at\s+(.+)$/i);
    const dash = firstLine.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (at) [, role, company] = at;
    else if (dash) [, company, role] = dash;
  }
  return { company, role, jobDescription: text.trim() };
}
