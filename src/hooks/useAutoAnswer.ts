import { useCallback, useEffect, useRef, useState } from "react";
import type { TranscriptItem } from "../types";
import { extractLastQuestionFromSpeech } from "../utils/speechExtractor";

const IGNORED_PHRASES = [
  "can you hear me",
  "can you see my screen",
  "am i audible",
  "are you able to hear me",
  "are you there",
  "is my screen visible",
  "shall we start",
  "can we start",
  "are you ready",
  "how are you",
  "good morning",
  "good afternoon",
  "nice to meet you"
];

// Live captions pause mid-sentence, so wait longer on them than on a finished one
const INTERIM_DELAY_MS = 800;
const FINAL_DELAY_MS = 350;

const normalize = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Waits for a short pause in speech, then answers the latest question if it is a new one. */
export function useAutoAnswer(transcript: TranscriptItem[], onQuestion: (question: string, context: string) => void) {
  const [autoAnswer, setAutoAnswer] = useState<boolean>(() => localStorage.getItem("stealthai_auto_answer") !== "false");
  const enabledRef = useRef(autoAnswer);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastQuestionRef = useRef("");
  const transcriptRef = useRef(transcript);
  const onQuestionRef = useRef(onQuestion);

  useEffect(() => {
    transcriptRef.current = transcript;
    onQuestionRef.current = onQuestion;
  });

  useEffect(() => {
    enabledRef.current = autoAnswer;
    localStorage.setItem("stealthai_auto_answer", String(autoAnswer));
  }, [autoAnswer]);

  const cancel = useCallback(() => clearTimeout(timerRef.current), []);
  useEffect(() => cancel, [cancel]);

  const schedule = useCallback((items?: TranscriptItem[], interim?: string) => {
    if (!enabledRef.current) return;
    clearTimeout(timerRef.current);

    const candidate = extractLastQuestionFromSpeech(items ?? transcriptRef.current, interim).question.trim();
    if (candidate.length < 5) return;
    const lower = candidate.toLowerCase();
    if (IGNORED_PHRASES.some((phrase) => lower.includes(phrase))) return;

    // Skip small variations of the last question, which are usually caption corrections
    const next = normalize(candidate);
    const last = normalize(lastQuestionRef.current);
    if (next && last) {
      if (next === last) return;
      if (last.includes(next) && last.length - next.length < 15) return;
      // A finished sentence that adds words ("... TCP" -> "... TCP and UDP") is the real question
      if (interim && next.includes(last) && next.length - last.length < 10) return;
    }

    timerRef.current = setTimeout(() => {
      if (!enabledRef.current) return;
      const latest = extractLastQuestionFromSpeech(transcriptRef.current, interim);
      const question = (latest.question || candidate).trim();
      if (question.length < 5) return;
      const current = normalize(question);
      if (current && normalize(lastQuestionRef.current).includes(current)) return;

      lastQuestionRef.current = question;
      onQuestionRef.current(question, latest.fullTranscriptText);
    }, interim ? INTERIM_DELAY_MS : FINAL_DELAY_MS);
  }, []);

  /** Records a question answered by other means, so it is not answered twice. */
  const markAnswered = useCallback((question: string) => {
    clearTimeout(timerRef.current);
    lastQuestionRef.current = question;
  }, []);

  return { autoAnswer, setAutoAnswer, schedule, cancel, markAnswered };
}
