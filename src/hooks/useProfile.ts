import { useEffect, useState } from "react";
import type { CandidateProfile } from "../types";

// Blank on purpose: sample facts here would reach the AI as the candidate's own
export const EMPTY_PROFILE: CandidateProfile = {
  name: "",
  targetRole: "",
  yearsExp: "",
  primaryLanguages: [],
  frameworks: [],
  keyProjects: "",
  customGuidelines: "Be concise. Prioritize trade-offs and real-world system resilience over academic trivia."
};

function loadProfile(): CandidateProfile {
  try {
    const saved = JSON.parse(localStorage.getItem("stealthai_profile") || "null");
    if (!saved || typeof saved !== "object") return EMPTY_PROFILE;
    // Earlier versions saved a fictional sample profile by default
    const isOldSample = saved.name === "Alex Morgan" && !saved.resumeText && /15k events\/sec/.test(saved.keyProjects ?? "");
    return isOldSample ? EMPTY_PROFILE : { ...EMPTY_PROFILE, ...saved };
  } catch {
    return EMPTY_PROFILE;
  }
}

export function useProfile() {
  const [profile, setProfile] = useState<CandidateProfile>(loadProfile);
  useEffect(() => {
    localStorage.setItem("stealthai_profile", JSON.stringify(profile));
  }, [profile]);
  return [profile, setProfile] as const;
}
