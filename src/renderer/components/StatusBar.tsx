// === src/renderer/components/StatusBar.tsx ===
import React, { useEffect, useMemo, useRef, useState } from 'react';
import eventBus, { subscribe, EVENTS } from '../utils/eventBus';
import { useT, useTranslation } from '../i18n/TranslationContext';

export default function StatusBar(){
  const t = useT();
  const { language } = useTranslation();
  const isEn = language === 'en';
  const [currentScene, setCurrentScene] = useState<string | null>(null);
  const [sessionTime, setSessionTime] = useState<number>(0);
  const [goal, setGoal] = useState<number>(1000);
  const [currentWords, setCurrentWords] = useState<number>(0);
  const [highlightEnabled, setHighlightEnabled] = useState<boolean>(() => {
    try { return localStorage.getItem('highlightEnabled') === 'true'; } catch { return false; }
  });
  // Ambient sound state
  const [booksDir, setBooksDir] = useState<string>('');
  const [ambientKey, setAmbientKey] = useState<string>(() => {
    try { return localStorage.getItem('ambient.key') || ''; } catch { return ''; }
  });
  const [ambientPlaying, setAmbientPlaying] = useState<boolean>(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [ambientVolume, setAmbientVolume] = useState<number>(() => {
    try {
      const v = localStorage.getItem('ambient.volume');
      const n = v != null ? Number(v) : 0.35;
      return isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.35;
    } catch { return 0.35; }
  });

  useEffect(()=>{
    const unsub = subscribe(EVENTS.SCENE_SELECTED, (e:any)=> {
      try {
        const d = e.detail;
        if (!d) { setCurrentScene(null); return; }
        if (typeof d === 'string') { setCurrentScene(d); return; }
        // support payloads like { path, search }
        if (typeof d === 'object' && d.path) { setCurrentScene(d.path); return; }
        // fallback to string coercion
        setCurrentScene(String(d));
      } catch (err) { setCurrentScene(null); }
    });
    const unsub2 = subscribe(EVENTS.EDITOR_WORDS_UPDATED, (e:any)=> {
      const w = e.detail?.words ?? 0; setCurrentWords(w);
    });
    const unsub3 = subscribe(EVENTS.PROGRESS_UPDATED, (e:any)=> {
      const d = e.detail || {};
      if (typeof d.wordGoal === 'number') setGoal(d.wordGoal);
      if (typeof d.sessionTime === 'number') setSessionTime(d.sessionTime);
      if (typeof d.currentWords === 'number') setCurrentWords(d.currentWords);
    });
    return () => { unsub(); unsub2(); unsub3(); };
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await (window as any).api.getBooksDir();
        if (res && res.success) setBooksDir(String(res.data));
      } catch (_) {}
    })();
  }, []);

  // keep localStorage and plugin in sync when toggled here
  useEffect(() => {
    try { localStorage.setItem('highlightEnabled', String(highlightEnabled)); } catch {}
    try { eventBus.dispatchEvent(new CustomEvent(EVENTS.HIGHLIGHT_TOGGLE, { detail: highlightEnabled })); } catch {}
  }, [highlightEnabled]);

  const percent = goal > 0 ? Math.min(100, Math.round((currentWords/goal)*100)) : 0;

  // Derive active book name from currentScene like "Book/chapters/..."
  const activeBook = useMemo(() => {
    if (!currentScene) return '';
    const m = String(currentScene).match(/^([^\/]+)\//);
    return m ? m[1] : '';
  }, [currentScene]);


  // Динамический список mp3-файлов из assets/sounds
  const [soundOptions, setSoundOptions] = useState<string[]>([]);
  useEffect(() => {
    async function fetchSounds() {
      try {
        console.log('[StatusBar] Calling listSoundFiles...');
        const files = await (window as any).api.listSoundFiles();
        console.log('[StatusBar] listSoundFiles result:', files);
        if (Array.isArray(files)) {
          console.log('[StatusBar] Setting soundOptions:', files);
          setSoundOptions(files);
        } else {
          console.log('[StatusBar] Result is not an array, setting empty');
          setSoundOptions([]);
        }
      } catch (e) { 
        console.error('[StatusBar] Error fetching sounds:', e);
        setSoundOptions([]); 
      }
    }
    fetchSounds();
  }, []);

  // Build file:// URL for selected ambient in the current book assets
  const ambientSrc = useMemo(() => {
    if (!ambientKey) return '';
    // Используем кастомный протокол app-assets://
    const url = `app-assets://sounds/${ambientKey}`;
    console.log('[StatusBar] ambientSrc =', url);
    return url;
  }, [ambientKey, booksDir]);

  // Start/stop playback when src or state changes
  useEffect(() => {
    if (!audioRef.current) audioRef.current = new Audio();
    const audio = audioRef.current!;
  audio.loop = true;
  audio.volume = ambientVolume; // respect user setting
    audio.onended = null;
    audio.onerror = () => {
      setAudioError(isEn ? t("statusBar.soundError") : 'Ошибка звука');
      setAmbientPlaying(false);
    };

    if (ambientSrc && ambientPlaying) {
      try {
        setAudioError(null);
        if (audio.src !== ambientSrc) audio.src = ambientSrc;
        // calling play() may reject; catch silently
  audio.play().catch(() => setAudioError(isEn ? t("statusBar.playbackRejected") : 'Воспроизведение отклонено'));
      } catch (_) {}
    } else {
      try { audio.pause(); } catch (_) {}
    }

    return () => {
      // do not dispose between renders to allow seamless loop; pause if not playing
      if (!ambientPlaying) try { audio.pause(); } catch(_) {}
    };
  }, [ambientSrc, ambientPlaying, ambientVolume]);

  function toggleAmbient() {
    if (!ambientKey) return; // nothing selected
    setAmbientPlaying(v => !v);
  }

  function handleAmbientChange(e: React.ChangeEvent<HTMLSelectElement>){
    const k = e.target.value;
    setAmbientKey(k);
    try { localStorage.setItem('ambient.key', k); } catch {}
    // if currently playing, switch track immediately
    if (audioRef.current && ambientPlaying && k) {
      const url = `app-assets://sounds/${k}`;
      console.log('[StatusBar] handleAmbientChange: switching to', url);
      if (audioRef.current.src !== url) audioRef.current.src = url;
      audioRef.current.play().catch(()=>{});
    }
  }

  return (
    <div style={{ 
      background: 'color-mix(in srgb, var(--panel-bg) 90%, #000)', 
      padding: '10px 16px', 
      display: 'grid',
      gridTemplateColumns: '1fr auto 1fr',
      alignItems: 'center', 
      borderTop: '2px solid var(--panel-border)',
      fontSize: 13,
      color: 'var(--text-color)',
      gap: 12,
    }}>
      {/* Left group */}
      <div style={{ display: 'flex', gap: 16, alignItems: 'center', justifyContent: 'flex-start' }}>
        <div style={{ fontWeight: 600 }}>
          {currentScene ? currentScene.replace(/^[^/]+\//, '').replace(/\.(html?|txt)$/i, '') : (isEn ? t('editor.noScene') : 'Нет открытой сцены')}
        </div>
        <div style={{ color: 'var(--muted-text)' }}>
          {isEn ? t('statusBar.session') : 'Сессия:'} {new Date(sessionTime*1000).toISOString().substr(11,8)}
        </div>
        <div style={{ color: 'var(--muted-text)' }}>
          {isEn ? t('statusBar.goal') : 'Цель:'} {goal} {isEn ? t('statusBar.words') : 'слов'}
        </div>
      </div>
      {/* Center group: ambient controls */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'center' }}>
        <div>DEBUG: {JSON.stringify(soundOptions)}</div>
        <select
          value={ambientKey}
          onChange={handleAmbientChange}
          title={isEn ? t("statusBar.backgroundSound") : 'Фоновый звук'}
          style={{
            padding: '4px 6px',
            border: '1px solid var(--panel-border)',
            background: 'var(--panel-bg)',
            color: 'var(--text-color)'
          }}
        >
          <option value="">{isEn ? t("statusBar.noSound") : 'Нет звука'}</option>
          {(Array.isArray(soundOptions) ? soundOptions : []).map(f => (
            <option key={f} value={f}>{f}</option>
          ))}
        </select>
          <button
          onClick={toggleAmbient}
          disabled={!ambientKey}
          title={ambientPlaying ? (isEn ? t("statusBar.stopSound") : 'Остановить звук') : (isEn ? t("statusBar.playLoop") : 'Воспроизвести в цикле')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 10px',
            borderRadius: 6,
            border: '1px solid var(--panel-border)',
            background: 'var(--panel-bg)',
            color: 'var(--text-color)',
            cursor: ambientKey ? 'pointer' : 'not-allowed',
          }}
        >
          {ambientPlaying ? `⏹ ${isEn ? t("statusBar.stop") : 'Стоп'}` : `▶ ${isEn ? t("statusBar.play") : 'Воспроизвести'}`}
        </button>
        <div title={isEn ? t("statusBar.volume") : 'Громкость'}>
          <span style={{ marginRight: 6 }}>{isEn ? t('statusBar.volume') : 'Громкость'}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={ambientVolume}
            onChange={(e) => {
              const v = Number(e.target.value);
              setAmbientVolume(v);
              try { localStorage.setItem('ambient.volume', String(v)); } catch {}
              if (audioRef.current) audioRef.current.volume = v;
            }}
            style={{ width: 110 }}
          />
        </div>
      </div>

      {/* Right group */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'flex-end' }}>
        <button
          id="highlight-toggle-button"
          onClick={() => setHighlightEnabled(v => !v)}
          title={highlightEnabled ? (isEn ? t("statusBar.disableHighlight") : 'Отключить подсветку') : (isEn ? t("statusBar.enableHighlight") : 'Включить подсветку')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 10px',
            borderRadius: 6,
            border: '1px solid var(--panel-border)',
            background: 'var(--panel-bg)',
            color: 'var(--text-color)',
            cursor: 'pointer',
          }}
        >
          {highlightEnabled ? (isEn ? t("statusBar.highlightOn") : 'Подсветка включена') : (isEn ? t("statusBar.highlightOff") : 'Подсветка выключена')}
        </button>
          <div style={{ fontWeight: 600 }}>{isEn ? `${t('statusBar.words')}: ${currentWords} / ${goal}` : `Слов: ${currentWords} / ${goal}`}</div>
        <div style={{ width: 200, height: 12, background: 'var(--bg-color)', border: '1px solid var(--panel-border)', borderRadius: 6, overflow: 'hidden' }}>
          <div style={{ width: `${percent}%`, height: '100%', background: 'linear-gradient(90deg,var(--accent),var(--accent-hover, var(--accent)))', transition: 'width 0.3s ease' }} />
        </div>
        <div style={{ fontWeight: 700, minWidth: 40, textAlign: 'right' }}>{percent}%</div>
      </div>
    </div>
  );
}
