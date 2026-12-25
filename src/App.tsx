import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { CodingAssistant } from "./components/CodingAssistant";
import { DownloadModal } from "./components/DownloadModal";
import { CallSessionsDashboard } from "./components/ParakeetDashboard/CallSessionsDashboard";
import { LaunchPlatformModal } from "./components/ParakeetDashboard/LaunchPlatformModal";
import { ResumeModal, ResumesPage } from "./components/ResumeModal";
import { SettingsModal } from "./components/SettingsModal";
import { StudioView } from "./components/StudioView";
import { useAIConfig } from "./hooks/useAIConfig";
import { useAnswers } from "./hooks/useAnswers";
import { useAutoAnswer } from "./hooks/useAutoAnswer";
import { useCapture } from "./hooks/useCapture";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useProfile } from "./hooks/useProfile";
import { useToast } from "./hooks/useToast";
import { AudioRecordingService } from "./services/audioRecordingService";
import { transcribeRecordingsSoon } from "./services/autoTranscribe";
import { ResumeParser } from "./services/resumeParser";
import { ScreenCaptureService } from "./services/screenService";
import { SessionService } from "./services/sessionService";
import { SpeechService } from "./services/speechService";
import type { CallSession, CandidateProfile, CreateSessionInput, PresetScenario, ScreenSnippet, SpeakerType, TranscriptItem } from "./types";
import { downloadJson } from "./utils/downloadJson";
import { extractLastQuestionFromSpeech } from "./utils/speechExtractor";
import { buildSessionLink, parseSessionLink } from "./utils/sessionLink";
import { clockTime } from "./utils/time";

type ViewMode = "sessions" | "overlay" | "dashboard";

const ANALYZE_SCREEN_PROMPT = "Analyze the problem diagram or code snippet from the screen.";

export default function App() {
  const electron = (window as any).electronAPI;
  const isElectron = Boolean(electron);
  const homeView: ViewMode = isElectron ? "overlay" : "sessions";

  const { toast, showToast } = useToast();
  const [savedProfile, setSavedProfile] = useProfile();
  const [aiConfig, setAIConfig] = useAIConfig();

  const [viewMode, setViewMode] = useState<ViewMode>(homeView);
  const [sessions, setSessions] = useState<CallSession[]>(() => SessionService.getAllSessions());
  const [activeSession, setActiveSession] = useState<CallSession | null>(null);

  // A session's own resume is used only while that session is open; the saved profile stays as it is
  const sessionResumeText = activeSession?.resumeText;
  const sessionResumeName = activeSession?.resumeFileName;
  const profile = useMemo(
    () =>
      sessionResumeText && sessionResumeText !== savedProfile.resumeText
        ? ResumeParser.analyzeResumeText(sessionResumeText, sessionResumeName)
        : savedProfile,
    [sessionResumeText, sessionResumeName, savedProfile]
  );

  const [sessionTimerSeconds, setSessionTimerSeconds] = useState(0);

  const [activeSpeaker, setActiveSpeaker] = useState<SpeakerType>("Interviewer");
  const [transcript, setTranscript] = useState<TranscriptItem[]>([]);
  const [activeSnippet, setActiveSnippet] = useState<ScreenSnippet | null>(null);
  const answeredTranscriptLenRef = useRef(0);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isResumeModalOpen, setIsResumeModalOpen] = useState(false);
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [sessionToLaunch, setSessionToLaunch] = useState<CallSession | null>(null);

  const answers = useAnswers({ profile, aiConfig, activeSnippet, activeSession, showToast });
  const { responses, activeResponse, triggerGeneration } = answers;

  const auto = useAutoAnswer(transcript, (question, context) => {
    showToast(`⚡ Auto-Answering: "${question.slice(0, 42)}..."`, "info");
    triggerGeneration(question, undefined, context);
  });

  const capture = useCapture(showToast, {
    onFinal: (item) => {
      setTranscript((prev) => [...prev, item]);
      auto.schedule([...transcript, item]);
    },
    onInterim: (text) => {
      if (text.trim().length > 8) auto.schedule(undefined, text);
    },
    onStop: auto.cancel
  });
  const { localOnlyMode, isCapturing, interimText } = capture;

  // The HUD is compact; the other views need a full-size window
  useEffect(() => {
    if (viewMode === "overlay") electron?.resizeWindow?.(920, 520);
    else electron?.resizeWindow?.(1280, 840);
  }, [electron, viewMode]);

  useEffect(() => {
    if (!activeSession) return;
    const timer = setInterval(() => setSessionTimerSeconds((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, [activeSession]);

  // --- Answers ---

  const handleCaptureScreenshot = async () => {
    try {
      const snippet = await ScreenCaptureService.captureScreen("Meeting screen capture");
      setActiveSnippet(snippet);
      showToast("Screen captured! Analyzing...", "success");
      // Pass it directly: activeSnippet still holds the previous one until the next render
      triggerGeneration(ANALYZE_SCREEN_PROMPT, "coding", undefined, snippet);
    } catch (err: any) {
      if (err.name !== "NotAllowedError") {
        showToast(err.message || "Failed to capture screen", "error");
      }
    }
  };

  const answerQuestion = (question: string, context?: string) => {
    auto.markAnswered(question);
    answeredTranscriptLenRef.current = transcript.length;
    triggerGeneration(question, undefined, context);
  };

  const handleTriggerAnswer = (promptOverride?: string) => {
    auto.cancel();
    if (promptOverride?.trim()) {
      answerQuestion(promptOverride.trim());
      return;
    }

    const extracted = extractLastQuestionFromSpeech(transcript, interimText);
    const question = extracted.question.trim();
    if (question.length > 2) {
      const isSameQuestion = responses[0]?.prompt.toLowerCase().trim() === question.toLowerCase();
      const hasNewSpeech = transcript.length > answeredTranscriptLenRef.current || Boolean(interimText.trim());
      if (isSameQuestion && !hasNewSpeech) {
        showToast("Already answered this question. Listening for next question...", "info");
        return;
      }
      showToast(`Answering: "${question.slice(0, 42)}..."`, "info");
      answerQuestion(question, extracted.fullTranscriptText);
      return;
    }

    if (activeSnippet) {
      triggerGeneration("Analyze the problem from the screen snapshot.", "coding");
      return;
    }
    showToast("No question detected yet. Speak your question or open Chat (Ctrl ⇧ …) to type.", "info");
  };

  const handleClearCurrentAnswer = () => {
    auto.markAnswered("");
    answeredTranscriptLenRef.current = 0;
    answers.clearActiveResponse();
    showToast("Answer cleared", "info");
  };

  // --- Transcript ---

  const addTranscriptItem = (text: string, speaker: SpeakerType) => {
    setTranscript((prev) => [...prev, { id: crypto.randomUUID(), timestamp: clockTime(), speaker, text }]);
  };

  const handleClearTranscript = () => {
    setTranscript([]);
    capture.clearInterim();
    auto.markAnswered("");
    answeredTranscriptLenRef.current = 0;
    showToast("Transcript cleared", "info");
  };

  const handleSetSpeaker = (speaker: SpeakerType) => {
    setActiveSpeaker(speaker);
    SpeechService.setSpeaker(speaker);
  };

  const handleSelectPreset = (preset: PresetScenario) => {
    addTranscriptItem(preset.prompt, preset.speaker);
    triggerGeneration(preset.prompt, preset.mode);
  };

  const handleToggleAutoAnswer = () => {
    showToast(`Auto-Answer is now ${auto.autoAnswer ? "OFF" : "ON (Hands-Free)"}`, "info");
    auto.setAutoAnswer(!auto.autoAnswer);
  };

  useKeyboardShortcuts({
    answer: () => handleTriggerAnswer(),
    screenshot: handleCaptureScreenshot,
    clearAnswer: handleClearCurrentAnswer,
    clearTranscript: handleClearTranscript,
    olderAnswer: () => answers.stepResponse(1),
    newerAnswer: () => answers.stepResponse(-1),
    toggleWindow: () => electron?.toggleWindow?.()
  });

  // --- Sessions ---

  const markSessionLive = (session: CallSession) => {
    const updated = SessionService.updateSession(session.id, { status: "Live" });
    setActiveSession(updated);
    setSessions(SessionService.getAllSessions());
    return updated;
  };

  /** Picking a resume during a session also replaces the one attached to that session. */
  const chooseResume = (next: CandidateProfile) => {
    if (activeSession?.resumeText) {
      const { resumeText, resumeFileName } = next;
      setActiveSession(SessionService.updateSession(activeSession.id, { resumeText, resumeFileName }));
      setSessions(SessionService.getAllSessions());
      // Deleting the session's resume leaves a different saved one in use
      if (!resumeText && activeSession.resumeText !== savedProfile.resumeText) return;
    }
    setSavedProfile(next);
  };

  const openSessionHere = async (session: CallSession, view: ViewMode, startMic = true) => {
    capture.stopAllCapture();
    const updated = markSessionLive(session);
    setTranscript(updated.transcript || []);
    auto.markAnswered("");
    answeredTranscriptLenRef.current = 0;
    answers.replaceResponses(updated.responses || []);
    if (updated.preferences?.mode) answers.setActiveMode(updated.preferences.mode);
    if (typeof updated.preferences?.autoAnswer === "boolean") auto.setAutoAnswer(updated.preferences.autoAnswer);
    setSessionTimerSeconds(updated.durationSeconds || 0);
    setViewMode(view);
    const resumeNote = updated.resumeText && updated.resumeFileName ? ` with ${updated.resumeFileName}` : "";
    showToast(`Opened session for ${updated.company}${resumeNote}.`, "success");
    if (startMic) await capture.startListening();
  };

  const handleLaunchInBrowser = (session: CallSession) => openSessionHere(session, "dashboard");

  const handleLaunchInDesktop = async (session: CallSession, startMic = true) => {
    if (isElectron) {
      await openSessionHere(session, "overlay", startMic);
      return;
    }

    // It runs in the desktop app, so it isn't this page's active session
    SessionService.updateSession(session.id, { status: "Live" });
    setSessions(SessionService.getAllSessions());
    window.location.href = buildSessionLink(session);
    showToast(`Opening ${session.company} in StealthAI Desktop...`, "info");
    setTimeout(() => {
      showToast("If the desktop app didn't open, see Desktop App in the sidebar for how to install it.", "info");
    }, 3000);
  };

  const handleStartSession = (session: CallSession, forceModal = false) => {
    const preferred = forceModal ? null : localStorage.getItem("stealthai_preferred_platform");
    if (preferred === "desktop") handleLaunchInDesktop(session);
    else if (preferred === "browser") handleLaunchInBrowser(session);
    else setSessionToLaunch(session);
  };

  const handleCreateSession = (input: CreateSessionInput, launchDirectly: boolean) => {
    const session = SessionService.createSession(input);
    setSessions(SessionService.getAllSessions());
    showToast(`Session "${session.company}" created successfully!`, "success");
    if (launchDirectly) handleStartSession(session);
  };

  const handleDeepLink = (url: string) => {
    const link = parseSessionLink(url);
    if (!link) return;
    const { id, input } = link;
    let session = SessionService.getSession(id);
    if (!session) {
      session = input && SessionService.createSession(input, id);
    } else if (input) {
      // These may be newer on the website, or missing from a session saved by an older version
      const { resumeText, resumeFileName, documentText, documentName } = input;
      session = SessionService.updateSession(id, {
        ...(resumeText && { resumeText, resumeFileName }),
        ...(documentText && { documentText, documentName })
      });
    }
    // Any website can open this link, so it must not turn the microphone on by itself
    if (session) handleLaunchInDesktop(session, false);
  };
  const deepLinkRef = useRef(handleDeepLink);
  useEffect(() => {
    deepLinkRef.current = handleDeepLink;
  });
  // Recordings whose transcript was cut short, for example by quitting the app
  useEffect(() => transcribeRecordingsSoon(() => AudioRecordingService.getIsRecording()), []);

  useEffect(() => electron?.onDeepLink?.((url: string) => deepLinkRef.current(url)), [electron]);

  const handleOpenSessionsList = () => {
    if (!isElectron) {
      setViewMode("sessions");
      return;
    }
    const baseUrl = window.location.origin.startsWith("http") ? window.location.origin : "http://localhost:5173";
    window.open(`${baseUrl}/?create=true`, "_blank");
    showToast("Opened StealthAI Create Session UI in browser!", "info");
  };

  const handleEndSession = () => {
    setViewMode(homeView);
    if (!activeSession) return;
    capture.stopAllCapture();
    answers.stopGeneration();
    const ended = SessionService.endSession(
      activeSession.id,
      sessionTimerSeconds,
      transcript,
      responses.map((r) => ({ ...r, isStreaming: false }))
    );
    setActiveSession(null);
    setSessions(SessionService.getAllSessions());
    showToast(`Session for ${ended.company} ended (${ended.duration}) and saved to Call Sessions.`, "success");
  };

  /** Ends a session from the list: one running in the desktop app, or left open when the page was closed. */
  const handleEndListedSession = (session: CallSession) => {
    if (session.id === activeSession?.id) {
      handleEndSession();
      return;
    }
    SessionService.updateSession(session.id, { status: "Ended", endedAt: new Date().toISOString() });
    setSessions(SessionService.getAllSessions());
    showToast(`Session for ${session.company} ended here. If it's open in the desktop app, click End Call there too.`, "success");
  };

  const handleDeleteSession = (sessionId: string) => {
    SessionService.deleteSession(sessionId);
    if (activeSession?.id === sessionId) {
      capture.stopAllCapture();
      setActiveSession(null);
    }
    setSessions(SessionService.getAllSessions());
    showToast("Session deleted from records", "info");
  };

  // --- Export ---

  const handleExportCallSession = (session: CallSession) => {
    downloadJson(session, `${session.company.toLowerCase().replace(/[^a-z0-9]/g, "_")}_session_${Date.now()}.json`);
    showToast(`Exported session for ${session.company}`, "success");
  };

  const handleExport = () => {
    const now = new Date().toISOString();
    downloadJson(
      {
        metadata: {
          exportedAt: now,
          sessionType: "Collaborative Meeting & Technical Assistant",
          localOnlyProcessing: localOnlyMode,
          candidateName: profile.name,
          targetRole: profile.targetRole,
          resumeIngested: Boolean(profile.resumeText)
        },
        transcripts: transcript,
        allQuestionsAndSolutions: responses.map((r) => ({
          mode: r.mode,
          prompt: r.prompt,
          timestamp: r.timestamp,
          solution: r.content
        }))
      },
      `stealthai-session-${now.slice(0, 10)}.json`
    );
    showToast("Session report exported as JSON", "success");
  };

  return (
    <>
      {viewMode === "sessions" && (
        <CallSessionsDashboard
          sessions={sessions}
          activeSession={activeSession}
          onCreateSession={handleCreateSession}
          onStartSession={handleStartSession}
          onEndSession={handleEndListedSession}
          onDeleteSession={handleDeleteSession}
          onExportSession={handleExportCallSession}
          onSwitchToHUD={() => setViewMode("overlay")}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenResumeModal={() => setIsResumeModalOpen(true)}
          resumesPage={
            <ResumesPage
              profile={profile}
              onSaveProfile={chooseResume}
              showToast={showToast}
            />
          }
          showToast={showToast}
        />
      )}

      {viewMode === "overlay" && (
        <CodingAssistant
          isCapturing={isCapturing}
          activeSpeaker={activeSpeaker}
          interimText={interimText}
          transcript={transcript}
          activeResponse={activeResponse}
          responseHistory={responses}
          activeSnippet={activeSnippet}
          localOnlyMode={localOnlyMode}
          profile={profile}
          apiKey={aiConfig.apiKey}
          aiConfig={aiConfig}
          autoAnswer={auto.autoAnswer}
          onToggleAutoAnswer={handleToggleAutoAnswer}
          onTurnOffLocalOnly={() => {
            capture.setLocalOnlyMode(false);
            showToast("Local-only mode is off. Questions now go to your AI provider.", "info");
          }}
          isRecordingAudio={capture.recordingState.isRecording}
          recordingSeconds={capture.recordingState.seconds}
          onToggleRecording={capture.handleToggleRecording}
          onOpenRecordingsFolder={capture.handleOpenRecordingsFolder}
          onToggleCapture={capture.handleToggleCapture}
          onCaptureScreenshot={handleCaptureScreenshot}
          onTriggerAnswer={handleTriggerAnswer}
          onSelectResponse={answers.setActiveResponseId}
          onClearCurrentAnswer={handleClearCurrentAnswer}
          onClearTranscript={handleClearTranscript}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenResumeModal={() => setIsResumeModalOpen(true)}
          onExportSession={handleExport}
          onSwitchToDashboard={handleOpenSessionsList}
          activeSession={activeSession}
          onEndSession={handleEndSession}
          showToast={showToast}
        />
      )}

      {viewMode === "dashboard" && (
        <StudioView
          header={{
            isCapturing,
            profile,
            activeSession,
            onEndSession: handleEndSession,
            onBackToDashboard: handleOpenSessionsList,
            onOpenResumeModal: () => setIsResumeModalOpen(true),
            onOpenSettings: () => setIsSettingsOpen(true),
            onOpenDownloadModal: () => setIsDownloadModalOpen(true),
            onExport: handleExport
          }}
          transcript={{
            transcript,
            interimText,
            isCapturing,
            activeSpeaker,
            autoAnswer: auto.autoAnswer,
            onToggleAutoAnswer: handleToggleAutoAnswer,
            onToggleCapture: capture.handleToggleCapture,
            onSetSpeaker: handleSetSpeaker,
            onAddManualTranscript: addTranscriptItem,
            onClearTranscript: handleClearTranscript,
            onExport: handleExport,
            onSelectPreset: handleSelectPreset,
            onSendToAssistant: (text) => triggerGeneration(text)
          }}
          screen={{
            activeSnippet,
            onSnippetCaptured: (snippet) => {
              setActiveSnippet(snippet);
              if (snippet) showToast("Screen snapshot attached", "success");
            },
            onAnalyzeSnippet: () => triggerGeneration(ANALYZE_SCREEN_PROMPT, "coding")
          }}
          assistant={{
            activeMode: answers.activeMode,
            profile,
            activeResponse,
            responseHistory: responses,
            onSelectResponse: answers.setActiveResponseId,
            onSetMode: answers.setActiveMode,
            onGenerate: (prompt) => triggerGeneration(prompt),
            onStop: () => {
              answers.stopGeneration();
              showToast("Stream halted", "info");
            }
          }}
          onOpenSessionsList={handleOpenSessionsList}
          onOpenHUD={() => setViewMode("overlay")}
        />
      )}

      {toast && (
        <div className={`toast-notification ${toast.type}`}>
          {toast.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{toast.text}</span>
        </div>
      )}

      <ResumeModal
        isOpen={isResumeModalOpen}
        profile={profile}
        onSaveProfile={chooseResume}
        onClose={() => setIsResumeModalOpen(false)}
        showToast={showToast}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        profile={savedProfile}
        aiConfig={aiConfig}
        apiKey={aiConfig.apiKey}
        localOnlyMode={localOnlyMode}
        isAutoRecordEnabled={capture.isAutoRecordEnabled}
        onToggleAutoRecord={capture.setIsAutoRecordEnabled}
        onOpenRecordingsFolder={capture.handleOpenRecordingsFolder}
        onSaveProfile={setSavedProfile}
        onSaveAIConfig={setAIConfig}
        onSaveLocalOnly={capture.setLocalOnlyMode}
        onClose={() => setIsSettingsOpen(false)}
      />

      <DownloadModal isOpen={isDownloadModalOpen} onClose={() => setIsDownloadModalOpen(false)} showToast={showToast} />

      <LaunchPlatformModal
        isOpen={sessionToLaunch !== null}
        session={sessionToLaunch}
        onClose={() => setSessionToLaunch(null)}
        onLaunchBrowser={handleLaunchInBrowser}
        onLaunchDesktop={handleLaunchInDesktop}
        onOpenDownloadModal={() => setIsDownloadModalOpen(true)}
        showToast={showToast}
      />
    </>
  );
}
