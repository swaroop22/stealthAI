import { useCallback, useEffect, useRef, useState } from "react";

export type ToastType = "info" | "success" | "error";
export type ShowToast = (text: string, type?: ToastType) => void;

export function useToast() {
  const [toast, setToast] = useState<{ text: string; type: ToastType } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const showToast = useCallback<ShowToast>((text, type = "info") => {
    // Restart the countdown, or an earlier toast's timer would hide this one early
    clearTimeout(timerRef.current);
    setToast({ text, type });
    timerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  return { toast, showToast };
}
