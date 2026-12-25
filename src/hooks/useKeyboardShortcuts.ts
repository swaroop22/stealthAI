import { useEffect, useRef } from "react";

export interface ShortcutActions {
  answer: () => void;
  screenshot: () => void;
  clearAnswer: () => void;
  clearTranscript: () => void;
  olderAnswer: () => void;
  newerAnswer: () => void;
  toggleWindow: () => void;
}

function findAction(e: KeyboardEvent): keyof ShortcutActions | null {
  if (!e.metaKey && !e.ctrlKey) return null;
  switch (e.key) {
    case "Enter":
      return e.shiftKey ? "screenshot" : "answer";
    case "Backspace":
    case "Delete":
      return e.shiftKey ? "clearTranscript" : "clearAnswer";
    case "ArrowLeft":
      return "olderAnswer";
    case "ArrowRight":
      return "newerAnswer";
    case "\\":
    case "h":
    case "H":
      return "toggleWindow";
    default:
      return null;
  }
}

/** App-wide shortcuts, all with Cmd or Ctrl held. */
export function useKeyboardShortcuts(actions: ShortcutActions) {
  const actionsRef = useRef(actions);
  useEffect(() => {
    actionsRef.current = actions;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = findAction(e);
      if (!action) return;
      e.preventDefault();
      actionsRef.current[action]();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
