import { useEffect, useRef, useState } from "react";

export type AutosaveStatus = "idle" | "saving" | "saved" | "error";

/**
 * useAutosave periodically calls `onSave` if `isDirty` is true.
 * - intervalMs: default 30000 (30s)
 * - onSave should throw on failure, return void or a string timestamp on success
 */
export function useAutosave(opts: {
  isDirty: boolean;
  onSave: () => Promise<void> | Promise<string | void>;
  intervalMs?: number;
}) {
  const { isDirty, onSave, intervalMs = 30000 } = opts;
  const [status, setStatus] = useState<AutosaveStatus>("idle");
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const dirtyRef = useRef(isDirty);
  const timerRef = useRef<number | null>(null);

  useEffect(() => { dirtyRef.current = isDirty; }, [isDirty]);

  useEffect(() => {
    function clear() { if (timerRef.current) { window.clearInterval(timerRef.current); timerRef.current = null; } }
    clear();
    timerRef.current = window.setInterval(async () => {
      if (!dirtyRef.current) return;
      try {
        setStatus("saving");
        const res = await onSave();
        const stamp = typeof res === 'string' ? res : new Date().toISOString();
        setLastSaved(stamp);
        setStatus("saved");
        dirtyRef.current = false;
      } catch (e) {
        setStatus("error");
      }
    }, intervalMs);
    return () => clear();
  }, [onSave, intervalMs]);

  return { status, lastSaved } as const;
}
