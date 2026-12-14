import { useCallback, useEffect, useRef, useState } from 'react';
import { autosaveScene, saveHistory } from '../services/fileService';
import type { AutosaveStatus } from './useAutosave';

type Snapshot = { filePath: string; html: string };

/** Save immutable scene snapshots in order, including when leaving a scene. */
export function useSceneAutosave(scenePath: string | null) {
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const activePath = useRef(scenePath);
  const mounted = useRef(false);
  const pending = useRef(new Map<string, Snapshot>());
  const inFlight = useRef(new Map<Snapshot, Promise<void>>());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  activePath.current = scenePath;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const persist = useCallback((snapshot: Snapshot): Promise<void> => {
    const existing = inFlight.current.get(snapshot);
    if (existing) return existing;

    const isCurrent = () => mounted.current && activePath.current === snapshot.filePath
      && pending.current.get(snapshot.filePath) === snapshot;

    // A failed write must not block later writes or retries.
    const task = queue.current.catch(() => {}).then(async () => {
      if (pending.current.get(snapshot.filePath) !== snapshot) return;
      if (isCurrent()) setStatus('saving');
      await autosaveScene(snapshot.filePath, snapshot.html);
      await saveHistory(snapshot.filePath, snapshot.html);
      if (isCurrent()) setStatus('saved');
      if (pending.current.get(snapshot.filePath) === snapshot) {
        pending.current.delete(snapshot.filePath);
      }
    }).catch((error) => {
      if (isCurrent()) setStatus('error');
      throw error;
    }).finally(() => {
      inFlight.current.delete(snapshot);
    });

    inFlight.current.set(snapshot, task);
    queue.current = task;
    return task;
  }, []);

  const flush = useCallback(async (filePath: string | null) => {
    if (!filePath) return;
    const snapshot = pending.current.get(filePath);
    if (snapshot) await persist(snapshot);
  }, [persist]);

  const reportFailure = useCallback((error: unknown) => {
    console.error('[useSceneAutosave] Failed to save scene:', error);
  }, []);

  const discard = useCallback((filePath: string) => {
    pending.current.delete(filePath);
    if (activePath.current === filePath) {
      clearTimer();
      setStatus('idle');
    }
  }, [clearTimer]);

  const schedule = useCallback((html: string) => {
    if (!scenePath) return;
    pending.current.set(scenePath, { filePath: scenePath, html });
    setStatus('idle');
    clearTimer();
    timer.current = setTimeout(() => {
      timer.current = null;
      void flush(scenePath).catch(reportFailure);
    }, 2000);
  }, [scenePath, clearTimer, flush, reportFailure]);

  const saveNow = useCallback(async (html: string) => {
    if (!scenePath) return;
    clearTimer();
    if (pending.current.get(scenePath)?.html !== html) {
      pending.current.set(scenePath, { filePath: scenePath, html });
    }
    await flush(scenePath);
  }, [scenePath, clearTimer, flush]);

  useEffect(() => {
    setStatus('idle');
    // A safety interval also retries failures and saves during continuous typing.
    const interval = setInterval(() => {
      for (const snapshot of pending.current.values()) {
        void persist(snapshot).catch(reportFailure);
      }
    }, 30000);
    return () => {
      clearTimer();
      clearInterval(interval);
      void flush(scenePath).catch(reportFailure);
    };
  }, [scenePath, clearTimer, flush, persist, reportFailure]);

  return { status, schedule, saveNow, flush, discard };
}
