import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { CallSessionsDashboard } from "../../components/ParakeetDashboard/CallSessionsDashboard";
import { CreateSessionModal } from "../../components/ParakeetDashboard/CreateSessionModal";
import { SessionCard } from "../../components/ParakeetDashboard/SessionCard";
import {  } from "../../services/sessionService";
import type { CallSession } from "../../types";

const TEST_MOCK_SESSION: CallSession = {
  id: "session-test-lumen",
  sessionType: "Interview",
  company: "Lumen",
  role: "Senior Database Engineer",
  jobDescription: "Architect, optimize, and maintain PostgreSQL databases.",
  resumeFileName: "Samatha_D.pdf",
  date: "SEP 9, 2026",
  createdAt: "2026-09-09T14:15:00Z",
  endedAt: "2026-09-09T15:23:38Z",
  status: "Ended",
  duration: "1h 8m 38s",
  durationSeconds: 4118,
  transcript: [
    {
      id: "tr-test-1",
      timestamp: "02:15 PM",
      speaker: "Interviewer",
      text: "Diagnose PostgreSQL latency"
    }
  ],
  responses: [],
  preferences: {
    mode: "system_design",
    autoAnswer: true
  }
};

const TEST_BEACON_SESSION: CallSession = {
  id: "session-test-beacon",
  sessionType: "Interview",
  company: "Beacon",
  role: "ETL Data Engineer",
  jobDescription: "Pipelines with Kafka and Snowflake",
  resumeFileName: "Samatha_D.pdf",
  date: "SEP 9, 2026",
  createdAt: "2026-09-09T09:30:00Z",
  endedAt: "2026-09-09T09:39:04Z",
  status: "Ended",
  duration: "9m 4s",
  durationSeconds: 544,
  transcript: [],
  responses: [],
  preferences: {
    mode: "coding",
    autoAnswer: true
  }
};

describe("Stealth AI Call Sessions Components", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe("<SessionCard />", () => {
    it("renders company, role, badges, and duration", () => {
      const onViewTranscript = vi.fn();
      const onStartSession = vi.fn();
      const onDeleteSession = vi.fn();
      const onExportSession = vi.fn();

      render(
        <SessionCard
          session={TEST_MOCK_SESSION}
          onViewTranscript={onViewTranscript}
          onStartSession={onStartSession}
          onEndSession={vi.fn()}
          onDeleteSession={onDeleteSession}
          onExportSession={onExportSession}
        />
      );

      expect(screen.getByText("Lumen")).toBeInTheDocument();
      expect(screen.getByText("Senior Database Engineer")).toBeInTheDocument();
      expect(screen.getByText("1h 8m 38s")).toBeInTheDocument();
      expect(screen.getByText("View Transcript")).toBeInTheDocument();

      fireEvent.click(screen.getByText("View Transcript"));
      expect(onViewTranscript).toHaveBeenCalledWith(TEST_MOCK_SESSION);
    });
  });

  describe("<CreateSessionModal />", () => {
    it("renders modal header, session type buttons, and form inputs", () => {
      const onClose = vi.fn();
      const onCreate = vi.fn();
      const onOpenResume = vi.fn();
      const showToast = vi.fn();

      render(
        <CreateSessionModal
          isOpen={true}
          onClose={onClose}
          onCreateSession={onCreate}
          onOpenResumeModal={onOpenResume}
          showToast={showToast}
        />
      );

      expect(screen.getByText("Create Interview Session")).toBeInTheDocument();
      expect(screen.getByText("Interview")).toBeInTheDocument();
      expect(screen.getByText("Regular")).toBeInTheDocument();
      expect(screen.getByText("Mock")).toBeInTheDocument();
      expect(screen.getByPlaceholderText("Enter company name")).toBeInTheDocument();
      expect(screen.getByPlaceholderText("Enter job description")).toBeInTheDocument();
    });

    it("displays validation tooltip when Next is clicked with empty inputs", () => {
      const onClose = vi.fn();
      const onCreate = vi.fn();
      const onOpenResume = vi.fn();
      const showToast = vi.fn();

      render(
        <CreateSessionModal
          isOpen={true}
          onClose={onClose}
          onCreateSession={onCreate}
          onOpenResumeModal={onOpenResume}
          showToast={showToast}
        />
      );

      const nextBtn = screen.getByRole("button", { name: /next/i });
      fireEvent.click(nextBtn);

      expect(screen.getByText("Please fill out this field.")).toBeInTheDocument();
      expect(onCreate).not.toHaveBeenCalled();
    });

    it("advances to Preferences step when valid details are provided", () => {
      const onClose = vi.fn();
      const onCreate = vi.fn();
      const onOpenResume = vi.fn();
      const showToast = vi.fn();

      render(
        <CreateSessionModal
          isOpen={true}
          onClose={onClose}
          onCreateSession={onCreate}
          onOpenResumeModal={onOpenResume}
          showToast={showToast}
        />
      );

      fireEvent.change(screen.getByPlaceholderText("Enter company name"), {
        target: { value: "Amazon" }
      });
      fireEvent.change(screen.getByPlaceholderText("Enter job description"), {
        target: { value: "AWS Lambda and serverless event processing" }
      });

      const nextBtn = screen.getByRole("button", { name: /next/i });
      fireEvent.click(nextBtn);

      expect(screen.getByText("Session Preferences")).toBeInTheDocument();
      expect(screen.getByText("Coding & Algorithms")).toBeInTheDocument();
      expect(screen.getByText("Start Session")).toBeInTheDocument();

      fireEvent.click(screen.getByText("Start Session"));
      expect(onCreate).toHaveBeenCalled();
    });

    it("displays 'No resume uploaded' option and allows uploading new resume", () => {
      render(
        <CreateSessionModal
          isOpen={true}
          onClose={vi.fn()}
          onCreateSession={vi.fn()}
          onOpenResumeModal={vi.fn()}
          showToast={vi.fn()}
        />
      );

      expect(screen.getByText("No resume uploaded")).toBeInTheDocument();
      expect(screen.getByText("+ Upload New Resume...")).toBeInTheDocument();
      expect(screen.queryByText("Samatha_D.pdf")).not.toBeInTheDocument();
      expect(screen.queryByText("Alex_Morgan_Systems.pdf")).not.toBeInTheDocument();
    });

    it("attaches an uploaded document's text to the session", async () => {
      localStorage.clear();
      const onCreate = vi.fn();
      const { container } = render(
        <CreateSessionModal isOpen={true} onClose={vi.fn()} onCreateSession={onCreate} onOpenResumeModal={vi.fn()} showToast={vi.fn()} />
      );
      const file = new File(["x"], "notes.txt");
      file.text = async () => "Launch date: 5 March";
      fireEvent.change(container.querySelectorAll("input[type=file]")[1], { target: { files: [file] } });
      await screen.findByRole("option", { name: "notes.txt" });
      fireEvent.change(screen.getByPlaceholderText("Enter company name"), { target: { value: "Acme" } });
      fireEvent.change(screen.getByPlaceholderText("Enter job description"), { target: { value: "Role" } });
      fireEvent.click(screen.getByRole("button", { name: /next/i }));
      fireEvent.click(container.querySelector("#btn-create-session-launch, .btn-modal-create, .modal-footer-actions button:last-child")!);

      expect(onCreate.mock.calls[0][0]).toMatchObject({ documentName: "notes.txt", documentText: "Launch date: 5 March" });
    });
  });

  describe("<CallSessionsDashboard />", () => {
    const testSessions = [TEST_MOCK_SESSION, TEST_BEACON_SESSION];

    it("labels a session that has not been started", () => {
      render(
        <CallSessionsDashboard
          sessions={[{ ...TEST_MOCK_SESSION, status: "Ready" }, TEST_BEACON_SESSION]}
          activeSession={null}
          onCreateSession={vi.fn()}
          onStartSession={vi.fn()}
          onEndSession={vi.fn()}
          onDeleteSession={vi.fn()}
          onExportSession={vi.fn()}
          onSwitchToHUD={vi.fn()}
          onOpenSettings={vi.fn()}
          onOpenResumeModal={vi.fn()}
          resumesPage={null}
          showToast={vi.fn()}
        />
      );
      expect(screen.getAllByText("Not started")).toHaveLength(1);
      expect(screen.getAllByText("Ended")).toHaveLength(1);
    });

    it("lists only pages that exist, and shows Resumes without opening a modal", () => {
      const onOpenResumeModal = vi.fn();
      render(
        <CallSessionsDashboard
          sessions={testSessions}
          activeSession={null}
          onCreateSession={vi.fn()}
          onStartSession={vi.fn()}
          onEndSession={vi.fn()}
          onDeleteSession={vi.fn()}
          onExportSession={vi.fn()}
          onSwitchToHUD={vi.fn()}
          onOpenSettings={vi.fn()}
          onOpenResumeModal={onOpenResumeModal}
          resumesPage={<p>Resumes page</p>}
          showToast={vi.fn()}
        />
      );
      const items = within(screen.getByRole("navigation")).getAllByRole("button");
      expect(items.map((item) => item.querySelector(".nav-label")?.textContent)).toEqual([
        "Call Sessions",
        "Recordings",
        "Resumes",
        "Desktop App"
      ]);
      fireEvent.click(screen.getByRole("button", { name: "Resumes" }));

      expect(screen.getByText("Resumes page")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Call Sessions" })).not.toBeInTheDocument();
      expect(onOpenResumeModal).not.toHaveBeenCalled();
    });

    it("renders top bar with Stealth AI brand and Call Sessions header", () => {
      const onCreate = vi.fn();
      const onStart = vi.fn();
      const onDelete = vi.fn();
      const onExport = vi.fn();
      const onSwitchToHUD = vi.fn();
      const onOpenSettings = vi.fn();
      const onOpenResume = vi.fn();
      const showToast = vi.fn();

      render(
        <CallSessionsDashboard
          sessions={testSessions}
          activeSession={null}
          onCreateSession={onCreate}
          onStartSession={onStart}
          onEndSession={vi.fn()}
          onDeleteSession={onDelete}
          onExportSession={onExport}
          onSwitchToHUD={onSwitchToHUD}
          onOpenSettings={onOpenSettings}
          resumesPage={<p>Resumes page</p>}
          onOpenResumeModal={onOpenResume}
          showToast={showToast}
        />
      );

      expect(screen.getAllByText("Stealth").length).toBeGreaterThan(0);
      expect(screen.getByRole("heading", { name: "Call Sessions" })).toBeInTheDocument();
      expect(screen.getByText("Prepare for calls and review past sessions.")).toBeInTheDocument();
      expect(screen.getByText("Lumen")).toBeInTheDocument();
      expect(screen.getByText("Beacon")).toBeInTheDocument();
    });

    it("renders clean empty state with 'No Call Sessions Yet' when sessions list is empty", () => {
      render(
        <CallSessionsDashboard
          sessions={[]}
          activeSession={null}
          onCreateSession={vi.fn()}
          onStartSession={vi.fn()}
          onEndSession={vi.fn()}
          onDeleteSession={vi.fn()}
          onExportSession={vi.fn()}
          onSwitchToHUD={vi.fn()}
          onOpenSettings={vi.fn()}
          resumesPage={<p>Resumes page</p>}
          onOpenResumeModal={vi.fn()}
          showToast={vi.fn()}
        />
      );

      expect(screen.getByText("No Call Sessions Yet")).toBeInTheDocument();
      expect(screen.getByText("Create New Session")).toBeInTheDocument();
      expect(screen.queryByText("Lumen")).not.toBeInTheDocument();
    });

    it("filters sessions by search keyword", () => {
      render(
        <CallSessionsDashboard
          sessions={testSessions}
          activeSession={null}
          onCreateSession={vi.fn()}
          onStartSession={vi.fn()}
          onEndSession={vi.fn()}
          onDeleteSession={vi.fn()}
          onExportSession={vi.fn()}
          onSwitchToHUD={vi.fn()}
          onOpenSettings={vi.fn()}
          resumesPage={<p>Resumes page</p>}
          onOpenResumeModal={vi.fn()}
          showToast={vi.fn()}
        />
      );

      const searchInput = screen.getByPlaceholderText("Search by company or role...");
      fireEvent.change(searchInput, { target: { value: "Beacon" } });

      expect(screen.getByText("Beacon")).toBeInTheDocument();
      expect(screen.queryByText("Lumen")).not.toBeInTheDocument();
    });

    it("opens the download page from the sidebar, and shows each action once", () => {
      render(
        <CallSessionsDashboard
          sessions={testSessions}
          activeSession={null}
          onCreateSession={vi.fn()}
          onStartSession={vi.fn()}
          onEndSession={vi.fn()}
          onDeleteSession={vi.fn()}
          onExportSession={vi.fn()}
          onSwitchToHUD={vi.fn()}
          onOpenSettings={vi.fn()}
          resumesPage={<p>Resumes page</p>}
          onOpenResumeModal={vi.fn()}
          showToast={vi.fn()}
        />
      );

      expect(screen.getAllByRole("button", { name: /^Create Session$/ })).toHaveLength(1);
      expect(screen.getAllByRole("button", { name: /Settings/ })).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: /Desktop App/ }));
      expect(screen.queryByText("Prepare for calls and review past sessions.")).not.toBeInTheDocument();
    });
  });
});
