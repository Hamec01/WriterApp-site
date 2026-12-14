// === src/renderer/App.tsx ===
import React, { useState, useEffect, Suspense } from "react";
import BookStructure from "./BookStructure";
import TextEditor from "./TextEditor";
import MapPage from './MapPage';
import MapEditor from './map-editor/MapEditor';
import SidebarRight from "./components/SidebarRight";
import ProgressTracker from "./components/ProgressTracker";
import WritingSession from "./components/WritingSession";
import StatusBar from "./components/StatusBar";
import GrammarControls from "./components/GrammarControls";
import LanguageSwitcher from "./components/LanguageSwitcher";
import { ContextMenuProvider } from './contexts/ContextMenuProvider';
import { TranslationProvider } from './i18n';
import { useT, useTranslation } from './i18n';
import Home from "./Home";
import DebugTranslation from "./DebugTranslation";
import "./themes.css";
import "./toolbar.css";
import eventBus, { EVENTS, emit } from "./utils/eventBus";
import ToastContainer from './components/Toast';
// Lazy loading для тяжелых компонентов
const ExportModal = React.lazy(() => import('./components/ExportModal'));
const InteractiveTutorial = React.lazy(() => import('./components/InteractiveTutorial'));

export default function App() {
  console.log('[App] Rendering App component');
  return (
    <TranslationProvider>
      <AppContent />
    </TranslationProvider>
  );
}

function AppContent() {
  console.log('[AppContent] Component mounted');
  const t = useT();
  const { language } = useTranslation();
  const isEn = language === 'en';
  const [activeBook, setActiveBook] = useState<string | null>(null);
    const [openKBItemId, setOpenKBItemId] = useState<string | null>(null);
  const [activeScenePath, setActiveScenePath] = useState<string | null>(null);
  const [activeSearchPayload, setActiveSearchPayload] = useState<{ query?: string; globalIndex?: number; indexInScene?: number } | null>(null);
  const [theme, setTheme] = useState<string>(() => {
    const saved = localStorage.getItem('theme');
    if (saved) {
      // migrate old names to new catalog
      if (saved === 'light') return 'classic';
      if (saved === 'sepia') return 'fantasy';
      if (saved === 'midnight') return 'dark';
      return saved;
    }
    // prefer system dark if set
    try { if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark'; } catch (_) {}
    return 'classic';
  });

  const [showExport, setShowExport] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [showInteractiveTutorial, setShowInteractiveTutorial] = useState(false);
  const [showInitialTutorialChoice, setShowInitialTutorialChoice] = useState(false);
  const [activeCenterTab, setActiveCenterTab] = useState<'editor'|'map'>('editor');

  // Detect if this renderer instance was opened as a dedicated map window
  // (main process will add ?mapWindow=1&book=BookName to the URL)
  const urlParams = typeof window !== 'undefined' ? new URL(window.location.href).searchParams : new URLSearchParams();
  const isMapWindow = urlParams.get('mapWindow') === '1' || urlParams.get('map') === '1';
  const mapWindowBook = urlParams.get('book');

  // РЕЖИМ ФОКУСА - новая функция для писателей
  const [focusMode, setFocusMode] = useState(false);
  const [focusModules, setFocusModules] = useState({
    knowledgeBase: false,
    bookStructure: false,
    progress: false,
    session: false
  });

  // Grammar settings - shared across the app
  const [grammarEnabled, setGrammarEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('grammarEnabled') !== 'false';
    } catch {
      return true;
    }
  });
  
  const [grammarLanguage, setGrammarLanguage] = useState<'ru' | 'en'>(() => {
    try {
      return (localStorage.getItem('grammarLanguage') as 'ru' | 'en') || 'ru';
    } catch {
      return 'ru';
    }
  });

  const [grammarMode, setGrammarMode] = useState<'auto' | 'manual'>(() => {
    try {
      return (localStorage.getItem('grammarMode') as 'auto' | 'manual') || 'manual';
    } catch {
      return 'manual';
    }
  });

  // Save grammar settings to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('grammarEnabled', String(grammarEnabled));
      localStorage.setItem('grammarLanguage', grammarLanguage);
      localStorage.setItem('grammarMode', grammarMode);
    } catch (e) {
      console.warn('[App] Failed to save grammar settings:', e);
    }
  }, [grammarEnabled, grammarLanguage, grammarMode]);

  // Handle manual grammar check trigger
  const handleManualGrammarCheck = () => {
    console.log('[App] Manual grammar check triggered');
    // Простая перепроверка через событие
    try {
      emit(EVENTS.GRAMMAR_MANUAL_CHECK, { timestamp: Date.now() });
    } catch (e) {
      console.warn('[App] Failed to emit manual grammar check:', e);
    }
  };

  // Функции для режима фокуса
  const toggleFocusMode = () => {
    setFocusMode(!focusMode);
    if (!focusMode) {
      // При входе в режим фокуса - сбрасываем модули
      setFocusModules({
        knowledgeBase: false,
        bookStructure: false,
        progress: false,
        session: false
      });
    }
  };

  const toggleFocusModule = (module: keyof typeof focusModules) => {
    setFocusModules(prev => ({
      ...prev,
      [module]: !prev[module]
    }));
  };

  // apply theme to <html> to scope variables
  useEffect(() => {
    console.log('[App] Applying theme:', theme);
    const html = document.documentElement;
    const body = document.body;
    html.setAttribute('data-theme', theme);
    body.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
    console.log('[App] ✓ Theme applied. html.dataset.theme=', html.dataset.theme);
    // Log computed styles to verify CSS variables
    const computedStyle = window.getComputedStyle(html);
    console.log('[App] Computed CSS variables:', {
      '--bg-color': computedStyle.getPropertyValue('--bg-color').trim(),
      '--panel-bg': computedStyle.getPropertyValue('--panel-bg').trim(),
      '--text-color': computedStyle.getPropertyValue('--text-color').trim(),
      '--accent': computedStyle.getPropertyValue('--accent').trim(),
    });
  }, [theme]);

  // Listen for native menu Export action
  useEffect(() => {
    let off: (() => void) | undefined;
    try {
      if (window.api && window.api.on) {
        off = window.api.on('menu-export', () => {
          console.log('[App] menu-export received');
    if (!activeBook) return alert(isEn ? t('export.selectBook') : 'Сначала откройте книгу для экспорта.');
          setShowExport(true);
        });
      }
    } catch (e) {
      console.warn('[App] Failed to bind menu-export listener', e);
    }
    return () => { try { off && off(); } catch (_) {} };
  }, [activeBook]);

  // Listen for Tutorial and Help menu actions
  useEffect(() => {
    let offTut: (() => void) | undefined;
    let offHelp: (() => void) | undefined;
    try {
      if (window.api && window.api.on) {
        offTut = window.api.on('menu-tutorial', () => {
          console.log('[App] menu-tutorial received');
          // Always open the interactive tutorial when user explicitly requests it
          setShowInteractiveTutorial(true);
        });
        offHelp = window.api.on('menu-help', async () => {
          console.log('[App] menu-help received');
          // Open online docs or show tutorial if offline
          try {
            const res = await window.api.openExternal('https://example.com/writerapp/docs');
            // window.api.openExternal returns an object { success, data } via invokeSafe.
            // If it failed (success === false) we should fallback to the internal tutorial.
            if (!res || (typeof res === 'object' && 'success' in res && res.success === false)) {
              console.warn('[App] openExternal returned failure, falling back to internal tutorial', res);
              // If user previously declined tutorial, still offer the quick modal, otherwise open interactive
              const choice = localStorage.getItem('tutorial_shown_choice');
              if (choice === 'declined') setShowTutorial(true);
              else setShowInteractiveTutorial(true);
            }
          } catch (err) {
            console.warn('[App] openExternal threw, falling back to internal tutorial', err);
            const choice = localStorage.getItem('tutorial_shown_choice');
            if (choice === 'declined') setShowTutorial(true);
            else setShowInteractiveTutorial(true);
          }
        });
      }
    } catch (e) {
      console.warn('[App] Failed to bind help/tut menu listeners', e);
    }
    return () => { try { offTut && offTut(); offHelp && offHelp(); } catch (_) {} };
  }, []);

  // Listen for requests to open a KB item (broadcasted from other windows, e.g., the map)
  useEffect(() => {
    let offOpen: (() => void) | undefined;
    try {
      if (window.api && window.api.on) {
        offOpen = window.api.on('open-kb-item', (payload: any) => {
          try {
            const id = payload?.itemId ?? null;
            console.log('[App] open-kb-item received, id=', id);
            setOpenKBItemId(id);
            // clear after a short timeout to allow re-use
            setTimeout(() => setOpenKBItemId(null), 1200);
          } catch (e) { console.warn('[App] open-kb-item handler error', e); }
        });
      }
    } catch (e) {
      console.warn('[App] Failed to bind open-kb-item listener', e);
    }
    return () => { try { offOpen && offOpen(); } catch(_) {} };
  }, []);

  // Debug: log when tutorial modal becomes visible (helps confirm fallback path)
  useEffect(() => {
    if (showTutorial) console.log('[App] Showing tutorial modal');
  }, [showTutorial]);

  useEffect(() => {
  const handler = (e: CustomEvent<any>) => {
      try {
        console.log('[App] SCENE_SELECTED payload ->', e.detail);
      } catch (_) {}

      const payload = e.detail;
      if (!payload) {
        setActiveScenePath(null);
        setActiveSearchPayload(null);
        return;
      }

      // payload can be a string path or an object { path, search }
      let incomingPath: string | null = null;
      let searchPart: any = null;
      if (typeof payload === 'string') incomingPath = payload;
      else if (payload && typeof payload === 'object') {
        incomingPath = payload.path || null;
        searchPart = payload.search || null;
      }
      if (!incomingPath) {
        setActiveScenePath(null);
        setActiveSearchPayload(null);
        return;
      }

      // Normalize payloads that may omit the book name.
      let normalized = String(incomingPath).replace(/^\/+/, '');
      const looksLikeMissingBook = normalized.startsWith('chapters/') || normalized.startsWith('assets/') || !/^[^\/]+\//.test(normalized);
      if (looksLikeMissingBook && activeBook) {
        normalized = `${activeBook}/${normalized}`;
        console.log('[App] Normalized scenePath (prefixed activeBook) ->', normalized);
      }

      setActiveScenePath(normalized);
      if (searchPart) setActiveSearchPayload({ query: searchPart.query, globalIndex: searchPart.globalIndex, indexInScene: searchPart.indexInScene });
    };
    eventBus.addEventListener(EVENTS.SCENE_SELECTED, handler as EventListener);
    return () => eventBus.removeEventListener(EVENTS.SCENE_SELECTED, handler as EventListener);
  }, [activeBook]);

  // On first run, prompt whether user wants to go through interactive tutorial
  useEffect(() => {
    try {
      const choice = localStorage.getItem('tutorial_shown_choice');
      if (!choice) {
        // show a small initial choice modal
        setShowInitialTutorialChoice(true);
      }
    } catch (_) {}
  }, []);

  // When running as a dedicated map window we intentionally allow rendering
  // even if `activeBook` is not set in this renderer instance (the main
  // window holds the activeBook state). Otherwise newly opened map windows
  // would immediately show the Home screen and ask to open a book.
  if (!activeBook && !isMapWindow) {
    return (
      <div style={{ minHeight: "100vh" }}>
        {/* Global theme and language switchers for Home screen */}
        <div style={{ position: 'fixed', right: 12, top: 8, zIndex: 50, display: 'flex', gap: '8px' }}>
          <div className="theme-switcher">
            <svg width="18" height="18" viewBox="0 0 24 24" style={{ verticalAlign: 'middle', marginRight: 6 }} fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.2"/></svg>
            <select value={theme} onChange={(e) => setTheme(e.target.value)} aria-label="Theme">
              <option value="classic">Classic</option>
              <option value="dark">Dark</option>
              <option value="fantasy">Fantasy</option>
              <option value="dark-fantasy">Dark Fantasy</option>
              <option value="comic">Comic</option>
            </select>
          </div>
          <LanguageSwitcher />
        </div>
        <Home onOpenBook={(name) => setActiveBook(name)} />
        <ToastContainer />
        {/* tutorial UI is rendered globally (moved to bottom of AppContent) */}
      </div>
    );
  }
  // If opened as map-only window, render only the MapCanvas (full screen)
  if (isMapWindow) {
    return (
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
        <MapPage bookName={mapWindowBook || activeBook} />
        <ToastContainer />
      </div>
    );
  }

  // Special URL parameter to open the isolated MapEditor module
  const isMapEditor = typeof window !== 'undefined' ? new URL(window.location.href).searchParams.get('mapEditor') === '1' : false;
  if (isMapEditor) {
    return (
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
        <MapEditor bookName={activeBook} />
        <ToastContainer />
      </div>
    );
  }

  return (
    <>
    <ContextMenuProvider>
  {/* РЕЖИМ ФОКУСА - только редактор + кнопка режима */}
        {focusMode ? (
        <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
          {/* Компактная панель управления в режиме фокуса */}
          <div style={{ 
            background: 'var(--panel-bg)', 
            borderBottom: '1px solid var(--panel-border)', 
            padding: '8px 16px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            minHeight: '50px'
          }}>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
              <button onClick={toggleFocusMode} title="Выйти из режима фокуса" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M21 12a9 9 0 1 1-3.1-6.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/><path d="M21 3v6h-6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                <span>Обычный режим</span>
              </button>
              <span style={{ fontSize: '14px', opacity: 0.7 }}>
                Режим фокуса | {activeBook}
              </span>
            </div>
            
            {/* Переключатели модулей */}
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px' }}>
                <input 
                  type="checkbox" 
                  checked={focusModules.knowledgeBase}
                  onChange={() => toggleFocusModule('knowledgeBase')}
                />
                База знаний
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px' }}>
                <input 
                  type="checkbox" 
                  checked={focusModules.bookStructure}
                  onChange={() => toggleFocusModule('bookStructure')}
                />
                Структура
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px' }}>
                <input 
                  type="checkbox" 
                  checked={focusModules.progress}
                  onChange={() => toggleFocusModule('progress')}
                />
                Прогресс
              </label>
            </div>
          </div>

          {/* Редактор на весь экран */}
          <div style={{ flex: 1, overflow: 'hidden' }}>
            <TextEditor
              scenePath={activeScenePath}
              kbData={null}
              highlightEnabled={(() => {
                try { return localStorage.getItem('highlightEnabled') === 'true'; } catch (_) { return false; }
              })()}
              highlightCategories={[]}
              grammarEnabled={grammarEnabled}
              grammarLanguage={grammarLanguage}
              grammarMode={grammarMode}
              searchQuery={activeSearchPayload?.query}
              searchMatchGlobalIndex={activeSearchPayload?.globalIndex}
              searchMatchIndexInScene={activeSearchPayload?.indexInScene}
            />
          </div>

          {/* Всплывающие модули */}
          {focusModules.knowledgeBase && (
            <div style={{
              position: 'fixed',
              top: '60px',
              right: '20px',
              width: '350px',
              maxHeight: '70vh',
              background: 'var(--panel-bg)',
              border: '1px solid var(--panel-border)',
              borderRadius: '8px',
              boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
              zIndex: 1000,
              overflow: 'hidden'
            }}>
              <div style={{ 
                padding: '8px 12px', 
                borderBottom: '1px solid var(--panel-border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <span style={{ fontWeight: 'bold', fontSize: '14px' }}>База знаний</span>
                <button 
                  onClick={() => toggleFocusModule('knowledgeBase')}
                  style={{ background: 'none', border: 'none', fontSize: '16px', cursor: 'pointer' }}
                >
                  {t("common.focusModeButton")}
                </button>
              </div>
              <div style={{ maxHeight: 'calc(70vh - 50px)', overflow: 'auto' }}>
                {activeBook && (
                  <SidebarRight
                    bookName={activeBook as string}
                    activeScenePath={activeScenePath}
                    theme={theme}
                    onThemeChange={setTheme}
                  />
                )}
              </div>
            </div>
          )}

          {focusModules.bookStructure && (
            <div style={{
              position: 'fixed',
              top: '60px',
              left: '20px',
              width: '300px',
              maxHeight: '70vh',
              background: 'var(--panel-bg)',
              border: '1px solid var(--panel-border)',
              borderRadius: '8px',
              boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
              zIndex: 1000,
              overflow: 'hidden'
            }}>
              <div style={{ 
                padding: '8px 12px', 
                borderBottom: '1px solid var(--panel-border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <span style={{ fontWeight: 'bold', fontSize: '14px' }}>Структура книги</span>
                <button 
                  onClick={() => toggleFocusModule('bookStructure')}
                  style={{ background: 'none', border: 'none', fontSize: '16px', cursor: 'pointer' }}
                >
                  ×
                </button>
              </div>
              <div style={{ padding: '12px', maxHeight: 'calc(70vh - 50px)', overflow: 'auto' }}>
                <BookStructure bookName={activeBook as string} selectedScenePath={activeScenePath} />
              </div>
            </div>
          )}

          {focusModules.progress && (
            <div style={{
              position: 'fixed',
              bottom: '20px',
              left: '20px',
              width: '250px',
              background: 'var(--panel-bg)',
              border: '1px solid var(--panel-border)',
              borderRadius: '8px',
              boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
              zIndex: 1000,
              overflow: 'hidden'
            }}>
              <div style={{ 
                padding: '8px 12px', 
                borderBottom: '1px solid var(--panel-border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <span style={{ fontWeight: 'bold', fontSize: '14px' }}>Прогресс</span>
                <button 
                  onClick={() => toggleFocusModule('progress')}
                  style={{ background: 'none', border: 'none', fontSize: '16px', cursor: 'pointer' }}
                >
                  ×
                </button>
              </div>
              <div style={{ padding: '12px' }}>
                <ProgressTracker />
                <div style={{ marginTop: '12px' }}>
                  <WritingSession />
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ОБЫЧНЫЙ РЕЖИМ - стандартный интерфейс */
        <div className="app-layout">
          {/* Theme switcher removed from top-right (now in right sidebar) */}

          <aside className="left-pane">
            <div style={{ position: 'sticky', top: 0, zIndex: 5, background: 'var(--panel-bg)', borderBottom: '1px solid var(--panel-border)', padding: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <button
                  onClick={() => {
                    setActiveBook(null);
                    setActiveScenePath(null);
                  }}
                >
                  ← {t("common.back")}
                </button>
                {/* Language switcher for book editing mode */}
                <LanguageSwitcher style={{ fontSize: '11px' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: '8px' }}>
                {/* Кнопка входа в режим фокуса */}
                <button 
                  onClick={toggleFocusMode}
                  title={t("common.focusMode")}
                  style={{ 
                    background: 'var(--accent-color, #007acc)', 
                    color: 'white', 
                    border: 'none',
                    fontSize: '12px',
                    padding: '4px 8px'
                  }}
                >
                  {t('common.focusModeButton')}
                </button>
                <button
                  onClick={() => { const a: any = window as any; if (a.api && a.api.openMapWindow) a.api.openMapWindow(activeBook); else setActiveCenterTab('map'); }}
                  title={'Открыть карту'}
                  style={{
                    marginLeft: 8,
                    background: activeCenterTab === 'map' ? 'var(--accent-color, #007acc)' : 'transparent',
                    color: activeCenterTab === 'map' ? 'white' : 'var(--text-color)',
                    border: '1px solid var(--panel-border)',
                    fontSize: '12px',
                    padding: '4px 8px',
                    borderRadius: 4,
                    cursor: 'pointer'
                  }}
                >
                  {isEn ? 'Map' : 'Карта'}
                </button>
              </div>
            </div>
              <div style={{ padding: 12 }}>
              <div className="book-structure-container">
                <BookStructure bookName={activeBook as string} selectedScenePath={activeScenePath} />
              </div>
              {/* Progress tracker and writing session live under the structure per template */}
              <div style={{ marginTop: 12 }}>
                <div style={{ marginBottom: 12 }}>
                  <ProgressTracker />
                </div>
                <div>
                  <WritingSession />
                </div>
              </div>
            </div>
          </aside>

          <main className="center-pane">
            <TextEditor
              scenePath={activeScenePath}
              kbData={null}
              highlightEnabled={(() => {
                try { return localStorage.getItem('highlightEnabled') === 'true'; } catch (_) { return false; }
              })()}
              highlightCategories={[]}
              grammarEnabled={grammarEnabled}
              grammarLanguage={grammarLanguage}
              grammarMode={grammarMode}
              searchQuery={activeSearchPayload?.query}
              searchMatchGlobalIndex={activeSearchPayload?.globalIndex}
              searchMatchIndexInScene={activeSearchPayload?.indexInScene}
            />
          </main>

          <aside className="right-pane">
            {activeBook && (
                <SidebarRight
                  bookName={activeBook as string}
                  activeScenePath={activeScenePath}
                  theme={theme}
                  onThemeChange={setTheme}
                  openToItemId={openKBItemId}
                />
            )}
          </aside>
          {/* Grammar controls above status bar */}
          {activeScenePath && (
            <div style={{ gridColumn: '1 / -1', padding: '8px 16px', borderTop: '1px solid var(--border-color)' }}>
              <GrammarControls
                grammarEnabled={grammarEnabled}
                setGrammarEnabled={setGrammarEnabled}
                grammarLanguage={grammarLanguage}
                setGrammarLanguage={setGrammarLanguage}
                grammarMode={grammarMode}
                setGrammarMode={setGrammarMode}
                onManualCheck={handleManualGrammarCheck}
              />
            </div>
          )}
          
          {/* Status bar across bottom */}
          <div style={{ gridColumn: '1 / -1' }}>
            <StatusBar />
          </div>
        </div>
      )}

      <ToastContainer />
      {showExport && activeBook && (
        <Suspense fallback={<div style={{ 
          position: 'fixed', 
          top: '50%', 
          left: '50%', 
          transform: 'translate(-50%, -50%)',
          background: 'var(--panel-bg)',
          padding: '20px',
          borderRadius: '8px',
          border: '1px solid var(--panel-border)'
        }}>
          {t("common.loading")}...
        </div>}>
          <ExportModal bookName={activeBook} onClose={() => setShowExport(false)} />
        </Suspense>
      )}
    </ContextMenuProvider>
      {/* Global tutorial UI (available in all views) */}
      {showTutorial && (
        <div className="modal-overlay" style={{ position: 'fixed', left:0, top:0, right:0, bottom:0, background:'rgba(0,0,0,0.3)', display:'flex', alignItems:'center', justifyContent:'center', zIndex: 9999 }} onClick={() => setShowTutorial(false)}>
          <div className="modal" style={{ background:'var(--panel-bg)', color:'var(--text-color)', border:'1px solid var(--panel-border)', padding: 18, width: 820, maxWidth: '96%', borderRadius: 8 }} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginTop: 0 }}>{isEn ? 'WriterApp — Quick Tutorial' : 'WriterApp — Быстрый туториал'}</h2>
            <div style={{ maxHeight: '60vh', overflow: 'auto', paddingRight: 8 }}>
              <p>{isEn ? 'Welcome! This short guide shows key features and keyboard shortcuts.' : 'Добро пожаловать! Короткое руководство: ключевые функции и сочетания клавиш.'}</p>
              <h3>{isEn ? 'File menu' : 'Меню File'}</h3>
              <ul>
                <li>{isEn ? 'Save — save current scene (Ctrl/Cmd+S).' : 'Save — сохранить текущую сцену (Ctrl/Cmd+S).'}</li>
                <li>{isEn ? 'Export book — export the whole book to EPUB/PDF/HTML.' : 'Export book — экспорт книги в EPUB/PDF/HTML.'}</li>
              </ul>
              <h3>{isEn ? 'Editor basics' : 'Редактор'}</h3>
              <ul>
                <li>{isEn ? 'Use the toolbar for bold/italic/lists and insert images.' : 'Панель инструментов: жирный/курсив/списки, вставка изображений.'}</li>
                <li>{isEn ? 'Spellcheck and grammar are available in settings.' : 'Проверка орфографии и грамматики доступна в настройках.'}</li>
              </ul>
              <h3>{isEn ? 'Knowledge Base (KB)' : 'База знаний'}</h3>
              <ul>
                <li>{isEn ? 'Hover or click highlighted terms in the editor to open a mini preview.' : 'Наведите или кликните по подсвеченным терминам, чтобы открыть мини‑превью.'}</li>
                <li>{isEn ? 'Hold Ctrl (Cmd on macOS) to lock the mini preview open; use mouse wheel to scroll its content.' : 'Удерживайте Ctrl (Cmd на macOS), чтобы зафиксировать мини‑окно; прокручивайте содержимое колесиком мыши.'}</li>
                <li>{isEn ? 'Use the Knowledge Base panel to edit items, add images and relations.' : 'В панели Базы знаний можно редактировать термины, добавлять изображения и связи.'}</li>
              </ul>
              <h3>{isEn ? 'Shortcuts' : 'Сочетания клавиш'}</h3>
              <ul>
                <li>{isEn ? 'Ctrl/Cmd+S — Save' : 'Ctrl/Cmd+S — Сохранить'}</li>
                <li>{isEn ? 'Ctrl/Cmd+E — Export' : 'Ctrl/Cmd+E — Экспорт'}</li>
                <li>{isEn ? 'Ctrl (hold) — lock mini KB preview' : 'Удерживать Ctrl — зафиксировать мини‑превью'}</li>
              </ul>
              <p style={{ opacity: 0.9 }}>{isEn ? 'If you need more help, use Help -> Tutorial or visit online docs.' : 'Если нужно больше помощи — откройте Help -> Tutorial или посетите документацию.'}</p>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
              <button onClick={() => setShowTutorial(false)}>{isEn ? 'Close' : 'Закрыть'}</button>
            </div>
          </div>
        </div>
      )}

      {showInitialTutorialChoice && (
        <div className="modal-overlay" style={{ position: 'fixed', left:0, top:0, right:0, bottom:0, background:'rgba(0,0,0,0.3)', display:'flex', alignItems:'center', justifyContent:'center', zIndex: 9999 }} onClick={() => setShowInitialTutorialChoice(false)}>
          <div className="modal" style={{ background:'var(--panel-bg)', color:'var(--text-color)', border:'1px solid var(--panel-border)', padding: 18, width: 520, maxWidth: '96%', borderRadius: 8 }} onClick={(e) => e.stopPropagation()}>
            <h2>Пройти интерактивный туториал?</h2>
            <p>Хотите пройти интерактивный walkthrough, который покажет основные области интерфейса и подсветит важные элементы?</p>
            <div style={{ display:'flex', justifyContent:'flex-end', gap:8, marginTop:12 }}>
              <button onClick={() => { localStorage.setItem('tutorial_shown_choice','declined'); setShowInitialTutorialChoice(false); }}>{'Нет, спасибо'}</button>
              <button onClick={() => { localStorage.setItem('tutorial_shown_choice','accepted'); setShowInitialTutorialChoice(false); setShowInteractiveTutorial(true); }}>{'Да, показать'}</button>
            </div>
          </div>
        </div>
      )}

      {showInteractiveTutorial && (
        <React.Suspense fallback={null}>
          <InteractiveTutorial onClose={() => setShowInteractiveTutorial(false)} />
        </React.Suspense>
      )}
    </>
  );
}
 
