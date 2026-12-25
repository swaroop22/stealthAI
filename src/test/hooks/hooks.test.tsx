import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { detectMode, useAnswers } from "../../hooks/useAnswers";
import { useAutoAnswer } from "../../hooks/useAutoAnswer";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import { EMPTY_PROFILE, useProfile } from "../../hooks/useProfile";
import { AIEngine, type StreamCallbacks } from "../../services/aiEngine";
import type { TranscriptItem } from "../../types";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useAnswers", () => {
  const setup = () => {
    const callbacks: StreamCallbacks[] = [];
    vi.spyOn(AIEngine, "generateStreamingResponse").mockImplementation(async (...args) => {
      callbacks.push(args[5]);
    });
    const { result } = renderHook(() =>
      useAnswers({ profile: EMPTY_PROFILE, aiConfig: AIEngine.normalizeConfig(), activeSnippet: null, activeSession: null, showToast: vi.fn() })
    );
    return { result, callbacks };
  };

  it("ends the previous answer's streaming state when a new one starts", () => {
    const { result } = setup();
    act(() => result.current.triggerGeneration("one"));
    act(() => result.current.triggerGeneration("two"));
    expect(result.current.responses.map((r) => [r.prompt, r.isStreaming])).toEqual([["two", true], ["one", false]]);
    act(() => result.current.stopGeneration());
    expect(result.current.responses.some((r) => r.isStreaming)).toBe(false);
  });

  it("shows streamed text, and appends an error to it", () => {
    const { result, callbacks } = setup();
    act(() => result.current.triggerGeneration("one"));
    act(() => callbacks[0].onToken("par", "partial"));
    act(() => callbacks[0].onError("HTTP 500"));
    expect(result.current.activeResponse?.content).toMatch(/^partial[\s\S]*HTTP 500/);
    act(() => result.current.triggerGeneration("two"));
    act(() => callbacks[1].onComplete("done"));
    expect(result.current.activeResponse).toMatchObject({ content: "done", isStreaming: false });
  });

  it("moves through and clears history", () => {
    const { result } = setup();
    act(() => result.current.triggerGeneration("one"));
    act(() => result.current.triggerGeneration("two"));
    act(() => result.current.stepResponse(1));
    expect(result.current.activeResponse?.prompt).toBe("one");
    act(() => result.current.stepResponse(1));
    expect(result.current.activeResponse?.prompt).toBe("one");
    act(() => result.current.clearActiveResponse());
    expect(result.current.responses.map((r) => r.prompt)).toEqual(["two"]);
  });

  it("detects the answer mode", () => {
    expect(detectMode("Tell me about a time you led", "coding")).toBe("behavioral");
    expect(detectMode("Design a rate limiter", "coding")).toBe("system_design");
    expect(detectMode("Hello", "behavioral")).toBe("behavioral");
  });
});

describe("useAutoAnswer", () => {
  const item = (text: string): TranscriptItem => ({ id: text, timestamp: "", speaker: "Interviewer", text });

  it("answers a question once, after a pause, and ignores small talk", () => {
    vi.useFakeTimers();
    const onQuestion = vi.fn();
    const { result, rerender } = renderHook(({ t }) => useAutoAnswer(t, onQuestion), { initialProps: { t: [] as TranscriptItem[] } });
    const say = (text: string) => {
      rerender({ t: [item(text)] });
      act(() => {
        result.current.schedule([item(text)]);
        vi.advanceTimersByTime(400);
      });
    };
    say("Can you hear me?");
    expect(onQuestion).not.toHaveBeenCalled();
    say("How does a hash map work?");
    say("How does a hash map work?");
    expect(onQuestion).toHaveBeenCalledTimes(1);
    act(() => result.current.setAutoAnswer(false));
    say("What is a deadlock?");
    expect(onQuestion).toHaveBeenCalledTimes(1);
  });
});

describe("useAutoAnswer with live captions", () => {
  it("replaces an answer to a cut-off question once the full sentence arrives", () => {
    vi.useFakeTimers();
    const onQuestion = vi.fn();
    const { result, rerender } = renderHook(({ t }) => useAutoAnswer(t, onQuestion), { initialProps: { t: [] as TranscriptItem[] } });
    const partial = "What is the difference between TCP";

    act(() => {
      result.current.schedule(undefined, partial);
      vi.advanceTimersByTime(500);
    });
    expect(onQuestion).not.toHaveBeenCalled(); // a short pause is not the end of the question
    act(() => vi.advanceTimersByTime(400));
    expect(onQuestion).toHaveBeenLastCalledWith(`${partial}?`, expect.anything());

    const full: TranscriptItem = { id: "1", timestamp: "", speaker: "Interviewer", text: `${partial} and UDP?` };
    rerender({ t: [full] });
    act(() => {
      result.current.schedule([full]);
      vi.advanceTimersByTime(400);
    });
    expect(onQuestion).toHaveBeenLastCalledWith(`${partial} and UDP?`, expect.anything());
    expect(onQuestion).toHaveBeenCalledTimes(2);
  });
});

describe("useKeyboardShortcuts", () => {
  it("maps keys to actions, only with Cmd or Ctrl", () => {
    const names = ["answer", "screenshot", "clearAnswer", "clearTranscript", "olderAnswer", "newerAnswer", "toggleWindow"] as const;
    const actions = Object.fromEntries(names.map((n) => [n, vi.fn()])) as any;
    renderHook(() => useKeyboardShortcuts(actions));
    const press = (key: string, init = {}) => window.dispatchEvent(new KeyboardEvent("keydown", { key, metaKey: true, ...init }));
    press("Enter", { metaKey: false });
    expect(actions.answer).not.toHaveBeenCalled();
    press("Enter");
    press("Enter", { shiftKey: true });
    press("Backspace");
    press("Backspace", { shiftKey: true });
    press("ArrowLeft");
    press("ArrowRight");
    press("\\");
    press("x");
    for (const n of names) expect(actions[n], n).toHaveBeenCalledTimes(1);
  });
});

describe("useProfile", () => {
  it("starts blank, survives corrupt storage, and drops the old sample profile", () => {
    localStorage.setItem("stealthai_profile", "{broken");
    expect(renderHook(() => useProfile()).result.current[0]).toEqual(EMPTY_PROFILE);
    localStorage.setItem("stealthai_profile", JSON.stringify({ name: "Alex Morgan", keyProjects: "processing 15k events/sec" }));
    expect(renderHook(() => useProfile()).result.current[0].name).toBe("");
    localStorage.setItem("stealthai_profile", JSON.stringify({ name: "Sam" }));
    expect(renderHook(() => useProfile()).result.current[0].name).toBe("Sam");
  });
});
