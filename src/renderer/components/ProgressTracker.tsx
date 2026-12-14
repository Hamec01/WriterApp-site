// === src/renderer/components/ProgressTracker.tsx ===
import React, { useEffect, useState } from 'react';
import { subscribe, EVENTS, emit } from '../utils/eventBus';
import { useT, useTranslation } from '../i18n/TranslationContext';

interface ProgressData {
  wordGoal: number;
  currentWords: number;
  sessionStart: number; // timestamp
  sessionWords: number;
  streak: number; // consecutive days
  lastWriteDate: string; // YYYY-MM-DD
}

const DEFAULT_DATA: ProgressData = {
  wordGoal: 1000,
  currentWords: 0,
  sessionStart: Date.now(),
  sessionWords: 0,
  streak: 0,
  lastWriteDate: '',
};

export default function ProgressTracker() {
  const t = useT();
  const { language } = useTranslation();
  const isEn = language === 'en';
  const [data, setData] = useState<ProgressData>(DEFAULT_DATA);
  const [goalInput, setGoalInput] = useState<string>('1000');
  const [sessionTime, setSessionTime] = useState<number>(0); // seconds

  // Load persisted progress from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('writerapp-progress');
      if (saved) {
        const parsed = JSON.parse(saved);
        setData({ ...DEFAULT_DATA, ...parsed });
        setGoalInput(String(parsed.wordGoal || 1000));
      }
    } catch (err) {
      console.warn('[ProgressTracker] failed to load progress', err);
    }
  }, []);

  // Persist data to localStorage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem('writerapp-progress', JSON.stringify(data));
    } catch (err) {
      console.warn('[ProgressTracker] failed to save progress', err);
    }
  }, [data]);

  // Emit progress updates for StatusBar and other listeners
  useEffect(() => {
    try {
      emit(EVENTS.PROGRESS_UPDATED, {
        currentWords: data.currentWords,
        wordGoal: data.wordGoal,
        sessionTime: sessionTime,
        streak: data.streak,
      });
    } catch (err) {
      // ignore
    }
  }, [data, sessionTime]);

  // Session timer: increment every second
  useEffect(() => {
    const interval = setInterval(() => {
      setSessionTime((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Listen for word count updates from TextEditor
  useEffect(() => {
    const unsub = subscribe(EVENTS.EDITOR_WORDS_UPDATED, (e: any) => {
      const { words } = e.detail || {};
      if (typeof words === 'number') {
        setData((prev) => {
          // Calculate session words (difference from session start baseline)
          const sessionDelta = Math.max(0, words - (prev.currentWords - prev.sessionWords));
          
          // Update streak: if today's date differs from lastWriteDate, increment streak
          const today = new Date().toISOString().slice(0, 10);
          let newStreak = prev.streak;
          if (prev.lastWriteDate !== today) {
            // Check if last write was yesterday (consecutive)
            const lastDate = prev.lastWriteDate ? new Date(prev.lastWriteDate) : null;
            const todayDate = new Date(today);
            if (lastDate) {
              const diffDays = Math.floor((todayDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
              if (diffDays === 1) {
                newStreak = prev.streak + 1;
              } else if (diffDays > 1) {
                newStreak = 1; // reset streak
              } else {
                newStreak = prev.streak; // same day, keep streak
              }
            } else {
              newStreak = 1; // first write
            }
          }

          return {
            ...prev,
            currentWords: words,
            sessionWords: prev.sessionWords + Math.max(0, words - prev.currentWords),
            streak: newStreak,
            lastWriteDate: today,
          };
        });
      }
    });
    return () => unsub();
  }, []);

  // Apply new word goal
  function applyGoal() {
    const goal = parseInt(goalInput, 10);
    if (!isNaN(goal) && goal > 0) {
      setData((prev) => ({ ...prev, wordGoal: goal }));
    }
  }

  // Reset session stats
  function resetSession() {
    setData((prev) => ({
      ...prev,
      sessionStart: Date.now(),
      sessionWords: 0,
    }));
    setSessionTime(0);
  }

  // Compute progress percentage
  const progressPercent = Math.min(100, Math.round((data.currentWords / data.wordGoal) * 100));

  // Format session time as HH:MM:SS
  function formatTime(sec: number): string {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  return (
    <div>
      {/* Word Goal Input */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, alignItems: 'center' }}>
        <label style={{ fontSize: 13, color: 'var(--text-color)' }}>{isEn ? t('writingSession.goal') : 'Цель'}:</label>
        <input
          type="number"
          value={goalInput}
          onChange={(e) => setGoalInput(e.target.value)}
          style={{
            flex: 1,
            padding: '4px 8px',
            fontSize: 13,
            background: 'var(--bg-color)',
            color: 'var(--text-color)',
            border: '1px solid var(--panel-border)',
            borderRadius: 4,
          }}
        />
        <button
          onClick={applyGoal}
          style={{
            padding: '4px 12px',
            fontSize: 12,
            background: 'var(--button-bg)',
            color: 'var(--button-text)',
            border: '1px solid var(--panel-border)',
            borderRadius: 4,
            cursor: 'pointer',
          }}
        >
          {isEn ? (t('buttons.set') || 'Set') : 'Установить'}
        </button>
      </div>

      {/* Progress Bar */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-color)', marginBottom: 4 }}>
          <span>{data.currentWords} / {data.wordGoal} {isEn ? t('statusBar.words') : 'слов'}</span>
          <span>{progressPercent}%</span>
        </div>
        <div style={{ width: '100%', height: 20, background: 'var(--bg-color)', border: '1px solid var(--panel-border)', borderRadius: 4, overflow: 'hidden' }}>
          <div
            style={{
              width: `${progressPercent}%`,
              height: '100%',
              background: progressPercent >= 100 ? 'var(--accent-color)' : 'linear-gradient(90deg, var(--accent-color), var(--accent-hover))',
              transition: 'width 0.3s ease',
            }}
          />
        </div>
      </div>

      {/* Session Stats */}
      <div style={{ fontSize: 13, color: 'var(--text-color)', marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
          <span>{isEn ? t('writingSession.sessionWords') : 'Слов в сессии'}:</span>
          <strong>{data.sessionWords}</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
          <span>{isEn ? t('writingSession.sessionTime') : 'Время сессии'}:</span>
          <strong>{formatTime(sessionTime)}</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>{isEn ? t('writingSession.streak') : 'Серия'}:</span>
          <strong>{data.streak} {isEn ? 'days' : 'дней'}</strong>
        </div>
      </div>

      {/* Reset Session Button */}
      <button
        onClick={resetSession}
        style={{
          width: '100%',
          padding: '6px 12px',
          fontSize: 12,
          background: 'var(--button-bg)',
          color: 'var(--button-text)',
          border: '1px solid var(--panel-border)',
          borderRadius: 4,
          cursor: 'pointer',
        }}
      >
        {isEn ? t('writingSession.reset') : 'Сбросить сессию'}
      </button>
    </div>
  );
}
