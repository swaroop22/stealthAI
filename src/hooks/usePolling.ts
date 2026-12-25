import { useEffect, useRef } from "react";

/** Runs a task regularly while the page is visible, and right away when the user returns to it. */
export function usePolling(task: () => Promise<unknown>, intervalMs: number, enabled = true) {
  const taskRef = useRef(task);
  useEffect(() => {
    taskRef.current = task;
  });

  useEffect(() => {
    if (!enabled) return;
    let isRunning = false;
    const run = async () => {
      if (isRunning || document.hidden) return;
      isRunning = true;
      // A failed check changes nothing on screen; the next one tries again
      await taskRef.current().catch(() => {});
      isRunning = false;
    };
    const timer = setInterval(run, intervalMs);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [intervalMs, enabled]);
}
