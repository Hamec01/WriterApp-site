// === src/renderer/components/WritingSession.tsx ===
import React, { useEffect, useState } from 'react';
import { useT, useTranslation } from '../i18n/TranslationContext';

export default function WritingSession() {
  const t = useT();
  const { language } = useTranslation();
  const isEn = language === 'en';
  const [running, setRunning] = useState(false);
  const [startTs, setStartTs] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const saved = localStorage.getItem('writerapp-writing-session');
    if (saved) {
      try {
        const obj = JSON.parse(saved);
        if (obj?.running) {
          setRunning(true);
          setStartTs(obj.startTs);
        }
      } catch (_) {}
    }
  }, []);

  useEffect(() => {
    let t: any;
    if (running && startTs) {
      t = setInterval(() => {
        setSeconds(Math.floor((Date.now() - startTs) / 1000));
      }, 1000);
    } else {
      setSeconds(0);
    }
    return () => clearInterval(t);
  }, [running, startTs]);

  function start() {
    const ts = Date.now();
    setStartTs(ts);
    setRunning(true);
    localStorage.setItem('writerapp-writing-session', JSON.stringify({ running: true, startTs: ts }));
  }

  function stop() {
    setRunning(false);
    setStartTs(null);
    localStorage.removeItem('writerapp-writing-session');
  }

  function format(sec: number) {
    const h = Math.floor(sec/3600); const m = Math.floor((sec%3600)/60); const s = sec%60;
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  }

  return (
    <div className="writing-session" style={{ padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ fontWeight: 700 }}>{isEn ? t('writingSession.title') : 'Сессия письма'}</div>
        <div style={{ fontSize: 12, color: 'var(--muted-text)' }}>{running ? (isEn ? t('writingSession.active') : 'Активна') : (isEn ? t('writingSession.idle') : 'Ожидание')}</div>
      </div>
      <div style={{ marginBottom: 8 }}>
        <div style={{ fontSize: 12, color: 'var(--muted-text)' }}>{isEn ? t('writingSession.sessionTime') : 'Время сессии'}</div>
        <div style={{ fontSize: 20, fontWeight: 700 }}>{format(seconds)}</div>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        {!running ? (
          <button onClick={start} style={{ padding: '6px 10px', background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 8 }}>{isEn ? t('buttons.start') : 'Старт'}</button>
        ) : (
          <button onClick={stop} style={{ padding: '6px 10px', background: 'var(--error-color, #c44)', color: '#fff', border: 'none', borderRadius: 8 }}>{isEn ? t('buttons.stop') : 'Стоп'}</button>
        )}
        <button onClick={() => { setSeconds(0); }} style={{ padding: '6px 10px', background: 'var(--panel-bg)', border: '1px solid var(--panel-border)', borderRadius: 8 }}>{isEn ? t('buttons.reset') : 'Сброс'}</button>
      </div>
    </div>
  );
}
