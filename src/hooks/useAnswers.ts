import { useCallback, useState } from "react";
import type { AIProviderConfig, AIResponse, AssistantMode, CallSession, CandidateProfile, ScreenSnippet } from "../types";
import { AIEngine } from "../services/aiEngine";
import { clockTime } from "../utils/time";
import type { ShowToast } from "./useToast";

interface AnswerContext {
  profile: CandidateProfile;
  aiConfig: AIProviderConfig;
  activeSnippet: ScreenSnippet | null;
  activeSession: CallSession | null;
  showToast: ShowToast;
}

const finishStreaming = (responses: AIResponse[]) =>
  responses.map((r) => (r.isStreaming ? { ...r, isStreaming: false } : r));

export function detectMode(prompt: string, currentMode: AssistantMode): AssistantMode {
  const p = prompt.toLowerCase();
  if (
    p.includes("tell me about yourself") ||
    p.includes("walk me through your resume") ||
    p.includes("about your background") ||
    p.includes("about your experience") ||
    p.includes("past projects") ||
    p.includes("tell me about a time") ||
    p.includes("conflict") ||
    p.includes("disagreement") ||
    p.includes("leadership") ||
    p.includes("failure")
  ) {
    return "behavioral";
  }
  if (p.includes("design a") || p.includes("system design") || p.includes("rate limit") || p.includes("url shortener") || p.includes("architecture")) {
    return "system_design";
  }
  if (p.includes("binary search") || p.includes("linked list") || p.includes("two sum") || p.includes("reverse") || p.includes("tree") || p.includes("cache") || p.includes("leetcode") || p.includes("algorithm")) {
    return "coding";
  }
  return currentMode;
}

/** Generates answers and keeps their history, newest first. */
export function useAnswers({ profile, aiConfig, activeSnippet, activeSession, showToast }: AnswerContext) {
  const [activeMode, setActiveMode] = useState<AssistantMode>("coding");
  const [responses, setResponses] = useState<AIResponse[]>([]);
  const [activeResponseId, setActiveResponseId] = useState<string | null>(null);

  // Assistant generator
  const triggerGeneration = useCallback(
    (promptText: string, modeOverride?: AssistantMode, contextText?: string, snippet = activeSnippet) => {
      if (!promptText || promptText.trim().length === 0) return;
      const cleanPrompt = promptText.trim();
      const mode = modeOverride || detectMode(cleanPrompt, activeMode);
      setActiveMode(mode);

      const responseId = crypto.randomUUID();
      const newResponse: AIResponse = {
        id: responseId,
        mode,
        timestamp: clockTime(false),
        prompt: cleanPrompt,
        content: "",
        isStreaming: true,
        tokensGenerated: 0
      };

      // Starting an answer cancels the previous one, which then gets no further callbacks
      setResponses((prev) => [newResponse, ...finishStreaming(prev)]);
      setActiveResponseId(responseId);

      const sessionContext = activeSession
        ? {
            company: activeSession.company,
            role: activeSession.role,
            jobDescription: activeSession.jobDescription,
            sessionType: activeSession.sessionType,
            customInstructions: activeSession.preferences?.customInstructions,
            documentName: activeSession.documentName,
            documentText: activeSession.documentText
          }
        : undefined;

      AIEngine.generateStreamingResponse(
        cleanPrompt,
        mode,
        profile,
        snippet,
        aiConfig,
        {
          onToken: (_token, accumulated) => {
            setResponses((prev) =>
              prev.map((r) =>
                r.id === responseId
                  ? {
                      ...r,
                      content: accumulated,
                      tokensGenerated: r.tokensGenerated + 1
                    }
                  : r
              )
            );
          },
          onComplete: (finalText) => {
            setResponses((prev) =>
              prev.map((r) =>
                r.id === responseId
                  ? {
                      ...r,
                      content: finalText,
                      isStreaming: false
                    }
                  : r
              )
            );
            showToast("AI solution ready", "success");
          },
          onError: (err) => {
            showToast(err, "error");
            setResponses((prev) =>
              prev.map((r) =>
                r.id === responseId
                  ? {
                      ...r,
                      content: `${r.content ? `${r.content}\n\n` : ""}⚠️ **The AI request failed:** ${err}`,
                      isStreaming: false
                    }
                  : r
              )
            );
          }
        },
        contextText,
        sessionContext
      );
    },
    [activeMode, profile, activeSnippet, aiConfig, activeSession, showToast]
  );

  const stopGeneration = useCallback(() => {
    AIEngine.stopGeneration();
    setResponses(finishStreaming);
  }, []);

  /** Moves through history: 1 is older, -1 is newer. */
  const stepResponse = (offset: 1 | -1) => {
    // With nothing selected, the newest answer is the one on screen
    const index = Math.max(0, responses.findIndex((r) => r.id === activeResponseId));
    const target = responses[index + offset];
    if (target) setActiveResponseId(target.id);
  };

  const replaceResponses = useCallback((next: AIResponse[]) => {
    AIEngine.stopGeneration();
    setResponses(finishStreaming(next));
    setActiveResponseId(next[0]?.id ?? null);
  }, []);

  const clearActiveResponse = () => {
    AIEngine.stopGeneration();
    setResponses(activeResponseId ? finishStreaming(responses.filter((r) => r.id !== activeResponseId)) : []);
    setActiveResponseId(null);
  };

  return {
    activeMode,
    setActiveMode,
    responses,
    replaceResponses,
    activeResponse: responses.find((r) => r.id === activeResponseId) ?? responses[0] ?? null,
    setActiveResponseId,
    triggerGeneration,
    stopGeneration,
    stepResponse,
    clearActiveResponse
  };
}
