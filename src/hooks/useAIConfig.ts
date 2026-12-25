import { useEffect, useState } from "react";
import type { AIProviderConfig } from "../types";
import { AIEngine } from "../services/aiEngine";
import { SpeechService } from "../services/speechService";

const CONFIG_KEY = "stealthai_ai_config";
const LEGACY_KEY = "stealthai_gemini_key";
const isUsableKey = (key: unknown) => typeof key === "string" && key.trim().length > 5;

function loadFromLocalStorage(): AIProviderConfig {
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) || "null");
    if (saved?.provider) return AIEngine.normalizeConfig({ ...saved, apiKey: saved.apiKey ?? "" });
  } catch {
    // Corrupt storage: fall through to the older format
  }
  // Never read a key from import.meta.env: Vite would embed it in every build
  return AIEngine.normalizeConfig(localStorage.getItem(LEGACY_KEY) || "");
}

/**
 * The desktop app keeps the API key encrypted on disk, and out of localStorage.
 * Browsers have no equivalent, so there it stays in localStorage.
 */
export function useAIConfig() {
  const electron = (window as any).electronAPI;
  const hasSecureStore = Boolean(electron?.getStoredConfig && electron?.saveStoredConfig);
  const [aiConfig, setAIConfig] = useState<AIProviderConfig>(loadFromLocalStorage);
  // Until the stored config is read, saving could overwrite it with an empty one
  const [isLoaded, setIsLoaded] = useState(!hasSecureStore);

  useEffect(() => {
    if (!hasSecureStore) return;
    let active = true;
    electron
      .getStoredConfig()
      .then((stored: any) => {
        if (active && isUsableKey(stored?.apiKey)) setAIConfig(AIEngine.normalizeConfig(stored));
      })
      .catch((err: unknown) => console.warn("Could not read the stored config:", err))
      .finally(() => {
        if (active) setIsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [electron, hasSecureStore]);

  useEffect(() => {
    SpeechService.setAIConfig(aiConfig);
    if (!isLoaded) return;

    let active = true;
    const save = async () => {
      const encrypted = hasSecureStore ? await electron.saveStoredConfig(aiConfig).catch(() => false) : false;
      if (!active) return;
      const { apiKey, ...withoutKey } = aiConfig;
      localStorage.setItem(CONFIG_KEY, JSON.stringify(encrypted ? withoutKey : { ...withoutKey, apiKey }));
      localStorage.removeItem(LEGACY_KEY);
    };
    save();
    return () => {
      active = false;
    };
  }, [aiConfig, electron, hasSecureStore, isLoaded]);

  return [aiConfig, setAIConfig] as const;
}
