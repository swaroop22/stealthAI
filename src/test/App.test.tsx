import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from "vitest";
import { act, render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import App from "../App";
import { AIEngine } from "../services/aiEngine";
import { SpeechService } from "../services/speechService";
import { ScreenCaptureService } from "../services/screenService";
import { SessionService } from "../services/sessionService";
import { buildSessionLink } from "../utils/sessionLink";
import { AudioRecordingService } from "../services/audioRecordingService";

describe("<App />", () => {
  let listen: MockInstance<typeof SpeechService.startListening>;
  let record: MockInstance<typeof AudioRecordingService.startRecording>;

  beforeEach(() => {
    localStorage.clear();
    listen = vi.spyOn(SpeechService, "startListening").mockResolvedValue(true);
    record = vi.spyOn(AudioRecordingService, "startRecording").mockResolvedValue(true);
    (window as any).electronAPI = { platform: "darwin" };
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    AIEngine.setLocalOnly(false);
    delete (window as any).electronAPI;
  });

  it("captures nothing at launch", async () => {
    render(<App />);
    await new Promise((r) => setTimeout(r, 200));
    expect(listen).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("starts captions and recording straight from the mic button, and stops both", async () => {
    const stop = vi.spyOn(AudioRecordingService, "stopRecording").mockResolvedValue(null as any);
    render(<App />);
    fireEvent.click(screen.getByTitle("Start Listening"));
    await waitFor(() => expect(record).toHaveBeenCalledTimes(1));
    expect(listen).toHaveBeenCalledTimes(1);
    stop.mockClear();
    fireEvent.click(screen.getByTitle(/Microphone Active/));
    await waitFor(() => expect(stop).toHaveBeenCalled());
  });

  it("does not turn the mic on for a session opened by a link", async () => {
    let open: (url: string) => void = () => {};
    (window as any).electronAPI = { platform: "darwin", onDeepLink: (cb: typeof open) => { open = cb; return () => {}; } };
    render(<App />);
    act(() => open("stealthai://start-session?id=x&company=Acme"));
    await waitFor(() => expect(SessionService.getAllSessions().some((s) => s.company === "Acme" && s.status === "Live")).toBe(true));
    await new Promise((r) => setTimeout(r, 100));
    expect(listen).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("uses the website session's details and resume without changing the saved resume", async () => {
    let open: (url: string) => void = () => {};
    (window as any).electronAPI = { platform: "darwin", onDeepLink: (cb: typeof open) => { open = cb; return () => {}; } };
    const mine = { name: "Saved Person", primaryLanguages: ["Java"], resumeText: "Saved resume", resumeFileName: "mine.pdf" };
    localStorage.setItem("stealthai_profile", JSON.stringify(mine));
    const generate = vi.spyOn(AIEngine, "generateStreamingResponse").mockResolvedValue();
    vi.spyOn(ScreenCaptureService, "captureScreen").mockResolvedValue({ id: "s", dataUrl: "", timestamp: "" });
    const link = buildSessionLink({
      ...SessionService.createSession({
        sessionType: "Mock",
        company: "Acme",
        role: "Data Engineer",
        jobDescription: "Build pipelines",
        resumeText: "Jane Doe\nSkills: Python, SQL",
        resumeFileName: "jane.pdf"
      }),
      id: "from-website"
    });
    localStorage.removeItem("stealthai_call_sessions");
    render(<App />);
    act(() => open(link));
    act(() => open(link));
    await screen.findByText("Opened session for Acme with jane.pdf.");
    fireEvent.click(screen.getByTitle(/Capture Screen|Screen Captured/));

    await waitFor(() => expect(generate).toHaveBeenCalled());
    const [, , profile, , , , , context] = generate.mock.calls[0];
    expect(profile).toMatchObject({ name: "Jane Doe", primaryLanguages: ["Python", "SQL"], resumeFileName: "jane.pdf" });
    expect(context).toMatchObject({ company: "Acme", role: "Data Engineer", jobDescription: "Build pipelines", sessionType: "Mock" });
    expect(SessionService.getAllSessions().map((s) => s.id)).toEqual(["from-website"]);
    expect(JSON.parse(localStorage.getItem("stealthai_profile")!)).toMatchObject(mine);
  });

  it("ends a session left live on the website", () => {
    delete (window as any).electronAPI;
    const session = SessionService.createSession({ sessionType: "Interview", company: "Coke", role: "Dev", jobDescription: "" });
    SessionService.updateSession(session.id, { status: "Live" });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "End Session" }));

    expect(SessionService.getSession(session.id)?.status).toBe("Ended");
    expect(screen.queryByRole("button", { name: "End Session" })).not.toBeInTheDocument();
  });

  it("saves the session when the desktop app is closed from the toolbar", async () => {
    let open: (url: string) => void = () => {};
    const closeWindow = vi.fn();
    (window as any).electronAPI = { closeWindow, onDeepLink: (cb: typeof open) => { open = cb; return () => {}; } };
    render(<App />);
    act(() => open("stealthai://start-session?id=x&company=Coke"));
    await screen.findByText("End Call");
    fireEvent.click(screen.getByTitle(/Click to End App/));

    expect(SessionService.getSession("x")?.status).toBe("Ended");
    expect(closeWindow).toHaveBeenCalled();
  });

  it("applies a local-only preference saved by an older version, even when an API key is saved", () => {
    localStorage.setItem("stealthai_consent", JSON.stringify({ localOnlyMode: true }));
    localStorage.setItem("stealthai_gemini_key", "test-key-123");
    render(<App />);
    expect(AIEngine.isLocalOnly()).toBe(true);
  });

  it("stops the previous answer's spinner, and sends the new screenshot", async () => {
    const generate = vi.spyOn(AIEngine, "generateStreamingResponse").mockResolvedValue();
    const shot = (id: string) => ({ id, dataUrl: `data:image/png;base64,${id}`, timestamp: "", note: "" });
    const capture = vi.spyOn(ScreenCaptureService, "captureScreen");
    render(<App />);
    for (const id of ["first", "second"]) {
      capture.mockResolvedValueOnce(shot(id));
      fireEvent.click(screen.getByTitle(/Capture Screen|Screen Captured/));
      await waitFor(() => expect(generate).toHaveBeenLastCalledWith(
        expect.anything(), "coding", expect.anything(), expect.objectContaining({ id }), expect.anything(), expect.anything(), undefined, undefined
      ));
    }
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("keeps the API key out of localStorage when the desktop app can encrypt it", async () => {
    localStorage.setItem("stealthai_gemini_key", "test-key-123");
    const save = vi.fn().mockResolvedValue(true);
    (window as any).electronAPI = { getStoredConfig: vi.fn().mockResolvedValue(null), saveStoredConfig: save };
    render(<App />);
    await waitFor(() => expect(localStorage.getItem("stealthai_gemini_key")).toBeNull());
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ apiKey: "test-key-123" }));
    expect(JSON.stringify({ ...localStorage })).not.toContain("test-key-123");
  });

  it("runs a browser session from creation to the end", async () => {
    delete (window as any).electronAPI;
    const session = SessionService.createSession({ sessionType: "Interview", company: "Acme", role: "Dev", jobDescription: "JD" });
    localStorage.setItem("stealthai_preferred_platform", "browser");
    render(<App />);
    fireEvent.click(screen.getByTitle("Options"));
    fireEvent.click(screen.getByText("Launch / Resume Session"));
    await waitFor(() => expect(listen).toHaveBeenCalled());
    fireEvent.click(screen.getAllByRole("button", { name: /End/i })[0]);
    expect(SessionService.getSession(session.id)?.status).toBe("Ended");
  });
});
