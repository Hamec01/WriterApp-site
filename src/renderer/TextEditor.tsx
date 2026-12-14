import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TextStyle } from "@tiptap/extension-text-style";
import { Extension } from '@tiptap/core';
import { HighlightPlugin } from './services/highlightPlugin';
import { ImageNodeWithResize } from './services/imageResizeExtension';
import "./toolbar.css";
import * as fileService from "./services/fileService";
import { setSceneContent } from './services/sceneEditor';
import { ProofreadingExtension } from './services/proofreadingExtension';
import type { GrammarStatus } from './services/proofreading';
import eventBus, { EVENTS, subscribe, emit } from "./utils/eventBus";
// use global provider hook
import { useContextMenu } from './contexts/ContextMenuProvider';
import { buildEditorContextMenu } from './utils/contextMenus';
import * as knowledgeService from './services/knowledgeService';
import { useSceneAutosave } from './hooks/useSceneAutosave';
import { useT, useTranslation } from "./i18n/TranslationContext";

// Типы пропсов
interface Props {
  scenePath: string | null;
  kbData: any;
  highlightEnabled: boolean;
  highlightCategories: string[];
  grammarEnabled?: boolean;
  grammarLanguage?: 'ru' | 'en';
  grammarMode?: 'auto' | 'manual';
  // Optional search props: when set, editor should open scene and jump to match
  searchQuery?: string | null;
  searchMatchGlobalIndex?: number | null;
  searchMatchIndexInScene?: number | null;
}

export default function TextEditor({
  scenePath,
  kbData,
  highlightEnabled,
  highlightCategories,
  grammarEnabled = false,
  grammarLanguage = 'ru',
  grammarMode = 'manual',
  searchQuery = null,
  searchMatchGlobalIndex = null,
  searchMatchIndexInScene = null,
}: Props) {
  const t = useT();
  const { language } = useTranslation(); // Получаем текущий язык из контекста
  const isEn = language === 'en';
  const [content, setContent] = useState("");
  const autosave = useSceneAutosave(scenePath);
  const isSaving = autosave.status === 'saving';
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadedScenePath = useRef<string | null>(null);
  const [grammarStatus, setGrammarStatus] = useState<GrammarStatus>({ state: 'idle' });
  // editor layout & typography
  const [fontFamily, setFontFamily] = useState<string>('Georgia, serif');
  const [ignoreThemeFont, setIgnoreThemeFont] = useState<boolean>(false);
  // Current theme-provided font stack from CSS variable --font-family
  const [themeFont, setThemeFont] = useState<string>('');
  const [fontSize, setFontSize] = useState<number>(14);
  const [lineHeight, setLineHeight] = useState<number>(1.6);
  const [pageTemplate, setPageTemplate] = useState<'none'|'a4-portrait'|'a4-landscape'|'a3-portrait'|'a3-landscape'|'a5-portrait'|'a5-landscape'|'a6-portrait'|'a6-landscape'|'letter-portrait'|'letter-landscape'|'legal-portrait'|'legal-landscape'|'tabloid-portrait'|'tabloid-landscape'|'b5-portrait'|'b5-landscape'|'b6-portrait'|'b6-landscape'|'trade-paperback'|'pocket-book'|'comic-book'|'square-book'|'instagram-square'|'story-9-16'>('none');
  const [marginPreset, setMarginPreset] = useState<'normal'|'narrow'|'wide'>('normal');
  
  // =============================================================
  // Автосохранение каждые 2 сек после последнего изменения
  // =============================================================
  const handleUpdate = ({ editor }: any) => {
    if (!scenePath || loadedScenePath.current !== scenePath) return;
    const html = editor.getHTML();
    setContent(html);
    // compute and publish word count for ProgressTracker
    try {
      const text = editor.getText() || '';
      const words = text.trim() ? text.trim().split(/\s+/).length : 0;
      emit(EVENTS.EDITOR_WORDS_UPDATED, { words, scenePath });
    } catch (_) {}

    autosave.schedule(html);
  };

  // =============================================================
  // Сохранение активной сцены
  // =============================================================
  async function saveScene(html: string) {
    if (!scenePath || loadedScenePath.current !== scenePath) return;
    try {
      await autosave.saveNow(html);
      // request plugin refresh after successful save
      try {
        // Accessing `editor.view` can throw if editor is not mounted yet (tiptap).
        // Use try/catch and read view once to avoid getter throwing in conditions.
        try {
          const view = (editor as any).view;
          if (view) {
            const tr = editor.state.tr.setMeta('highlight-refresh', true);
            view.dispatch(tr);
          }
        } catch (_) {
          /* editor not mounted yet */
        }
      } catch (e) { console.warn('Failed to dispatch highlight-refresh after save', e); }
    } catch (err) {
      console.error("[TextEditor] Ошибка сохранения:", err, { scenePath });
    }
  }

  // =============================================================
  // Insert Image (file picker only; prompt() not allowed in Electron)
  // =============================================================
  function insertImage() {
    if (!editor) return;
    // Electron doesn't support prompt(), so go straight to file picker
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = (e: any) => {
      const file = e.target?.files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = ev.target?.result as string;
          if (dataUrl) {
            editor.chain().focus().setImage({ src: dataUrl }).run();
          }
        };
        reader.readAsDataURL(file);
      }
    };
    input.click();
  }

  // =============================================================
  // 🧠 Инициализация редактора
  // =============================================================
  // small tiptap extension that installs ProseMirror highlight plugin
  const KBHighlight = Extension.create({
    name: 'kb-highlight',
    addProseMirrorPlugins() {
      return [HighlightPlugin];
    },
  });
  
  const editor = useEditor({
    editable: false,
    extensions: [
      StarterKit, 
      TextStyle,
      KBHighlight, 
      ImageNodeWithResize,
      ProofreadingExtension.configure({ enabled: grammarEnabled, language: grammarLanguage, autoCheck: grammarMode === 'auto', onStatus: setGrammarStatus }),
    ],
  content: isEn ? `<p>${t("textEditor.openSceneMessage")}</p>` : "<p>Новая сцена</p>",
    onUpdate: handleUpdate,
    onCreate: ({ editor }) => {
      console.log('[TextEditor] Editor created successfully');
      console.log('[TextEditor] Extensions:', editor.extensionManager.extensions.map(ext => ext.name));
    },
    editorProps: {
      attributes: {
        spellcheck: grammarEnabled ? 'true' : 'false',
        lang: grammarLanguage === 'ru' ? 'ru-RU' : 'en-US',
      },
    },
  }, [grammarEnabled, grammarLanguage, grammarMode]);

  // Save grammar settings to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('grammarEnabled', String(grammarEnabled));
      localStorage.setItem('grammarLanguage', grammarLanguage);
      localStorage.setItem('grammarMode', grammarMode);
    } catch (e) {
      console.warn('[TextEditor] Failed to save grammar settings:', e);
    }
  }, [grammarEnabled, grammarLanguage, grammarMode]);

  // If the App requested to jump to a search match, attempt to locate and scroll to it
  useEffect(() => {
    if (!searchQuery || !editor) return;
    // wait a short moment for content to render
    const id = setTimeout(() => {
      try {
        const q = String(searchQuery).toLowerCase();
        // Use ProseMirror document traversal to map the requested occurrence index to a document position
        try {
          const doc = (editor as any).state.doc;
          let occCount = 0;
          let targetPos: number | null = null;
          const targetIndexInScene = typeof searchMatchIndexInScene === 'number' ? searchMatchIndexInScene : null;

          doc.descendants((node: any, pos: number) => {
            if (targetPos != null) return false; // stop traversal
            if (!node.isText) return true;
            const text: string = node.text || '';
            const lower = text.toLowerCase();
            let start = 0;
            let idx = -1;
            while ((idx = lower.indexOf(q, start)) !== -1) {
              if (targetIndexInScene != null) {
                if (occCount === targetIndexInScene) {
                  targetPos = pos + idx;
                  return false;
                }
              } else {
                // Fallback: if no per-scene index was passed, use first match in scene
                if (occCount === 0) {
                  targetPos = pos + idx;
                  return false;
                }
              }
              occCount += 1;
              start = idx + q.length;
            }
            return true;
          });

          if (targetPos != null) {
            const from = targetPos;
            const to = targetPos + q.length;
            try {
              // Set selection in editor and focus. TipTap's setTextSelection accepts { from, to }
              (editor as any).chain().focus().setTextSelection({ from, to }).run();
              // Ensure the editor scrolls the selection into view
              try { (editor as any).view?.dispatch((editor as any).state.tr.scrollIntoView()); } catch (_) {}
            } catch (e) {
              console.warn('[TextEditor] Failed to set text selection for search jump', e);
            }
          }
        } catch (e) {
          console.warn('[TextEditor] search jump (doc traversal) failed', e);
        }
      } catch (e) {
        console.warn('[TextEditor] search jump failed', e);
      }
    }, 150);
    return () => clearTimeout(id);
  }, [searchQuery, searchMatchGlobalIndex, searchMatchIndexInScene, editor, content]);

  // Sync editor toolbar font with current theme font variable
  useEffect(() => {
    const readThemeFont = () => {
      try {
        const cs = window.getComputedStyle(document.documentElement);
        const v = (cs.getPropertyValue('--font-family') || '').trim();
        if (v) {
          setThemeFont(v);
          if (!ignoreThemeFont) setFontFamily(v);
        }
      } catch (_) {}
    };
    readThemeFont();
    const mo = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'attributes' && m.attributeName === 'data-theme') readThemeFont();
      }
    });
    try { mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); } catch (_) {}
    return () => { try { mo.disconnect(); } catch (_) {} };
  }, [ignoreThemeFont]);

  // Track current font size from selection and apply it to new text
  useEffect(() => {
    if (!editor) return;
    
    const updateFontSizeFromSelection = () => {
      try {
        // Get the current marks from the editor state
        const marks = editor.getAttributes('textStyle');
        const currentFontSize = marks.fontSize ? parseInt(marks.fontSize) : 14;
        // Update state to reflect current font size
        setFontSize(currentFontSize);
      } catch (_) {}
    };

    // Update when selection changes
    editor.on('selectionUpdate', updateFontSizeFromSelection);
    editor.on('update', updateFontSizeFromSelection);

    return () => {
      editor.off('selectionUpdate', updateFontSizeFromSelection);
      editor.off('update', updateFontSizeFromSelection);
    };
  }, [editor]);

  // Apply current font size to editor for new text input
  useEffect(() => {
    if (!editor) return;
    
    // Apply font size to empty selection (cursor position) so new text gets this size
    try {
      editor.chain()
        .focus()
        .setMark('textStyle', { fontSize: `${fontSize}px` })
        .run();
    } catch (_) {}
  }, [fontSize, editor]);

  // propagate highlight toggle from props to the highlight plugin via eventBus
  useEffect(() => {
    try {
      // emit event to signal plugin
      emit(EVENTS.HIGHLIGHT_TOGGLE, highlightEnabled);
    } catch (e) {
      // fallback: use eventBus directly
      try { (eventBus as any).dispatchEvent(new CustomEvent(EVENTS.HIGHLIGHT_TOGGLE, { detail: highlightEnabled })); } catch (_) {}
    }
  }, [highlightEnabled]);

  // === mini viewer for highlighted terms (small popup) ===
  // mini view state (declare before effects that reference it)
  const [miniView, setMiniView] = useState<{ x:number; y:number; item:any; imageData?:string } | null>(null);
  // When true, the mini popup is locked open while the Control key is pressed.
  const [miniLock, setMiniLock] = useState<boolean>(false);
  // ref for the description scrollable area inside mini popup
  const miniDescRef = useRef<HTMLDivElement | null>(null);
  // ref for the whole popup container so we can detect pointer location
  const miniPopupRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // Accessing `editor.view` can throw if the editor exists but isn't mounted yet.
    // Read it inside a try/catch and bail out when unavailable.
    try {
      const view = (editor as any)?.view;
      if (!view) return;
      const root = view.dom as HTMLElement;
      console.log('[TextEditor] Setting up highlight event handlers. highlightEnabled:', highlightEnabled);

      const showHandler = async (e: MouseEvent) => {
        try {
          const el = (e.target as HTMLElement)?.closest?.('.kb-highlight') as HTMLElement | null;
          if (!el) {
            console.log('[TextEditor] showHandler: no .kb-highlight element found', {
              target: (e.target as HTMLElement)?.className,
              targetText: (e.target as HTMLElement)?.textContent?.substring(0, 20)
            });
            return;
          }
          if (!highlightEnabled) {
            console.log('[TextEditor] showHandler: highlight not enabled');
            return;
          }
          // Prefer reading normalized key from data attribute (set by highlightPlugin)
          const dataKey = (el.getAttribute('data-kb-term') || '').toString();
          const key = dataKey || normalizeTokenForLookup(el.textContent || '');
          const termMap = knowledgeService.getTermMap();
          const info = termMap.get(key);
          if (!info || !info.itemId) return;
          const kb = knowledgeService.getKB();
          const item = kb?.items?.find((it:any) => it.id === info.itemId) || null;
          if (!item) return;
          const bookName = getBookNameFromScene(scenePath);
          let imgData: string | undefined = undefined;
          if (item.image && bookName) {
            try {
              const r = await (window.api as any).invoke('read-asset', bookName, item.image);
              if (r && r.success) imgData = r.data;
            } catch(_) {}
          }
          setMiniView({ x: (e as MouseEvent).pageX, y: (e as MouseEvent).pageY, item, imageData: imgData });
          try { console.log('[TextEditor] miniView show for', key, 'item:', item && item.id, 'image:', imgData ? 'yes' : 'no'); } catch(_) {}
          e.stopPropagation();
        } catch (err) { /* ignore */ }
      };

      const mouseOutHandler = (e: MouseEvent) => {
        try {
          // If locked by Ctrl, don't close on mouseout so user can move into the popup
          if (miniLock) return;
          const related = (e as any).relatedTarget as Node | null;
          if (related && (related as HTMLElement).closest && (related as HTMLElement).closest('.kb-highlight')) return;
        } catch (_) {}
        setMiniView(null);
      };

      root.addEventListener('click', showHandler);
      root.addEventListener('mouseover', showHandler);
      root.addEventListener('mouseout', mouseOutHandler);

      const closeHandler = () => { if (!miniLock) setMiniView(null); };
      window.addEventListener('click', closeHandler);
      return () => {
        try { root.removeEventListener('click', showHandler); } catch(_){ }
        try { root.removeEventListener('mouseover', showHandler); } catch(_){ }
        try { root.removeEventListener('mouseout', mouseOutHandler); } catch(_){ }
        window.removeEventListener('click', closeHandler);
      };
    } catch (_) {
      // editor not mounted; nothing to attach
      return;
    }
  }, [editor, highlightEnabled, scenePath, miniLock]);

  // Key listeners to hold mini popup while Control is pressed.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      try {
        // Close on Escape even when locked
        if (e.key === 'Escape') {
          setMiniLock(false);
          setMiniView(null);
          return;
        }
        // Support Ctrl (Windows/Linux) and Meta (Cmd on macOS)
        if (e.ctrlKey || e.metaKey) {
          setMiniLock(true);
        }
      } catch (_) {}
    };
    const onKeyUp = (e: KeyboardEvent) => {
      try {
        // When neither Ctrl nor Meta are pressed any more, release lock and close
        if (!(e.ctrlKey || e.metaKey)) {
          setMiniLock(false);
          setMiniView(null);
        }
      } catch (_) {}
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Handle native menu Save action (trigger Save from main menu / accelerator)
  useEffect(() => {
    let off: (() => void) | undefined;
    try {
      if (window.api && window.api.on) {
        off = window.api.on('menu-save', async () => {
          try {
            console.log('[TextEditor] menu-save received');
            if (!scenePath) return; // nothing to save
            // Prefer current editor content; fallback to state
            const html = (editor && typeof editor.getHTML === 'function') ? editor.getHTML() : content;
            await saveScene(html);
          } catch (e) { console.warn('[TextEditor] menu-save handler failed', e); }
        });
      }
    } catch (e) { /* ignore */ }
    return () => { try { off && off(); } catch (_) {} };
  }, [editor, scenePath, content]);

  // Attach a native wheel listener to the mini description element so we can
  // call preventDefault with passive:false when necessary to stop scroll chaining
  // into the editor while still allowing the inner element to scroll normally.
  useEffect(() => {
    const el = miniDescRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      try {
        console.debug && console.debug('[TextEditor] miniDesc wheel', { deltaY: e.deltaY });
        // stop React's delegated handlers from seeing this event
        e.stopPropagation();
        // If the element can scroll, allow it to consume the wheel.
        const canScroll = el.scrollHeight > el.clientHeight;
        if (!canScroll) {
          // nothing to scroll here; prevent parent scrolling
          e.preventDefault();
          return;
        }
        const delta = e.deltaY;
        const atTop = el.scrollTop === 0;
        const atBottom = Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop) < 1;
        // If scrolling up at top, or down at bottom, prevent default to avoid
        // the parent (editor) from scrolling. Otherwise allow default so the
        // element scrolls naturally.
        if ((delta < 0 && atTop) || (delta > 0 && atBottom)) {
          e.preventDefault();
        }
      } catch (_) {}
    };
    el.addEventListener('wheel', onWheel as EventListener, { passive: false, capture: true });
    return () => el.removeEventListener('wheel', onWheel as EventListener, { capture: true } as any);
  }, [miniView]);

  // Fallback: global wheel handler while mini popup is open.
  // Some input devices or other listeners may stop the inner element from
  // receiving wheel events; here we detect wheel events over the popup and
  // manually scroll the description to ensure mouse-wheel works.
  useEffect(() => {
    if (!miniView) return;
    const onWindowWheel = (e: WheelEvent) => {
      try {
        const popup = miniPopupRef.current;
        const desc = miniDescRef.current;
        if (!popup || !desc) return;
        // If the event originated from inside our popup, handle it
        // Use contains so it works for child nodes (img, text nodes, scrollbar)
        if (popup.contains(e.target as Node)) {
          // prefer to let the inner element scroll naturally when possible
          const canScroll = desc.scrollHeight > desc.clientHeight;
          if (!canScroll) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          // Manually scroll the description by deltaY. This bypasses any
          // other listeners that may have prevented default scrolling.
          e.preventDefault();
          e.stopPropagation();
          // Use rounding to avoid sub-pixel issues
          desc.scrollTop = Math.max(0, Math.min(desc.scrollHeight - desc.clientHeight, desc.scrollTop + Math.round(e.deltaY)));
        }
      } catch (err) {
        /* ignore */
      }
    };
    window.addEventListener('wheel', onWindowWheel as EventListener, { passive: false, capture: true } as any);
    return () => window.removeEventListener('wheel', onWindowWheel as EventListener, { capture: true } as any);
  }, [miniView]);

  // Ensure editor refreshes highlights when highlight toggle is fired (so plugin recomputes decorations)
  useEffect(() => {
    const unsub = subscribe(EVENTS.HIGHLIGHT_TOGGLE, (e) => {
      try {
        try {
          const view = (editor as any).view;
          if (view) {
            const tr = editor.state.tr.setMeta('highlight-refresh', true);
            view.dispatch(tr);
          }
        } catch (_) {
          // editor not mounted
        }
      } catch (err) {
        console.warn('[TextEditor] failed to dispatch highlight-refresh on HIGHLIGHT_TOGGLE', err);
      }
    });
    return () => unsub();
  }, [editor]);

  // context menu hook for editor
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();

  // modal state for Add to KB
  const [kbModalOpen, setKbModalOpen] = useState(false);
  const [kbSelectedText, setKbSelectedText] = useState<string | null>(null);
  const [kbCategories, setKbCategories] = useState<knowledgeService.KBCategory[]>([]);
  const [kbName, setKbName] = useState('');
  const [kbCategoryId, setKbCategoryId] = useState<string | undefined>(undefined);

  // helper: derive bookName from scenePath (assumes books/<BookName>/chapters/...)
  function getBookNameFromScene(path?: string | null) {
    if (!path) return null;
    // support several possible shapes:
    // - "books/BookName/chapters/..."
    // - "BookName/chapters/..."
    // - absolute paths that contain "/books/BookName/..."
    let m = path.match(/books\/(.+?)\//);
    if (m && m[1]) return m[1];
    m = path.match(/^([^\/]+)\//);
    return m ? m[1] : null;
  }

  // === mini viewer for highlighted terms (small popup) ===

  // normalize token for lookup (lighter version of service's normalizer)
  function normalizeTokenForLookup(s?: string) {
    if (!s) return '';
    return String(s).toLowerCase().trim().replace(/["'“”«».,:;()\[\]{}!?]/g, '').replace(/\s+/g, ' ');
  }


  // open add-to-kb modal prefilled with selected text
  async function openAddToKB(selected: string) {
    setKbSelectedText(selected);
    const bname = getBookNameFromScene(scenePath);
    if (bname) {
      try {
        const kb = await knowledgeService.loadKB(bname);
        setKbCategories(kb.categories || []);
      } catch (err) {
        setKbCategories([]);
      }
    }
    setKbName('');
    setKbModalOpen(true);
  }

  async function saveNewKBItem() {
    const bname = getBookNameFromScene(scenePath);
    if (!bname) return;
    try {
      const currentKB = (knowledgeService.getKB() || { categories: [], items: [] }) as any;
      const item: knowledgeService.KBItem = {
        id: undefined,
        type: 'term',
    title: kbName || kbSelectedText || (isEn ? t("textEditor.untitled") : 'Без названия'),
        term: kbSelectedText || undefined,
        category: kbCategoryId,
      };
      knowledgeService.addItem(item);
      // persist the current kbCache state
      const kb = await knowledgeService.saveKB(bname, knowledgeService.getKB() as any);
      // update local categories so modal reflects normalized/created categories immediately
      try {
        setKbCategories(kb.categories || []);
      } catch (e) { /* ignore */ }
      // reset modal state
      setKbName('');
      setKbCategoryId(undefined);
      setKbSelectedText(null);
      setKbModalOpen(false);
    } catch (err) {
      console.error('Ошибка сохранения термина в KB:', err);
    }
  }

  // =============================================================
  // 🔁 Загрузка содержимого при смене сцены
  // =============================================================
  useEffect(() => {
    let cancelled = false;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    loadedScenePath.current = null;
    setGrammarStatus({ state: 'idle' });
    setLoadError(null);
    setIsLoading(Boolean(scenePath));
    if (!editor) return;
    editor.setEditable(false, false);
    editor.commands.setContent('', { emitUpdate: false });
    setContent('');

    (async () => {
      if (!scenePath) return;
      try {
        // Returning to a scene must wait for its outgoing save before reading it.
        await autosave.flush(scenePath);
        const html = await fileService.readText(scenePath);
        if (cancelled || editor.isDestroyed) return;
        if (typeof html !== 'string') throw new Error('Invalid scene content');
        // In Tiptap 3 setContent emits an update by default. Loading is not editing.
        setSceneContent(editor, html);
        loadedScenePath.current = scenePath;
        setContent(html);
        editor.setEditable(true, false);
        const text = editor.getText().trim();
        emit(EVENTS.EDITOR_WORDS_UPDATED, {
          words: text ? text.split(/\s+/).length : 0,
          scenePath,
        });
        refreshTimer = setTimeout(() => {
          if (cancelled || editor.isDestroyed) return;
          try {
            editor.view.dispatch(editor.state.tr.setMeta('highlight-refresh', true));
          } catch (_) { /* editor not mounted */ }
        }, 50);
      } catch (err) {
        if (!cancelled) {
          console.error('Ошибка загрузки сцены:', err);
          setLoadError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      loadedScenePath.current = null;
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, [scenePath, editor, autosave.flush]);

  // =============================================================
  // 🎹 Горячие клавиши Ctrl+Z / Ctrl+Y / Ctrl+C / Ctrl+V / Ctrl+X
  // =============================================================
  useEffect(() => {
    const handleKeys = (e: KeyboardEvent) => {
      if (!editor) return;
      
      // Undo/Redo
      if (e.ctrlKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        editor.commands.undo();
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === "y") {
        e.preventDefault();
        editor.commands.redo();
        return;
      }
      
      // Copy/Cut/Paste - НЕ перехватываем, позволяем TipTap обрабатывать самостоятельно
      // Это важно для правильной работы с позицией курсора
    };
    window.addEventListener("keydown", handleKeys);
    return () => window.removeEventListener("keydown", handleKeys);
  }, [editor]);

  // =============================================================
  // 🔔 Слушаем внешние сигналы (scene-saved, history и т.п.)
  // =============================================================
  useEffect(() => {
    const unsubDelete = subscribe(EVENTS.SCENE_DELETED, (e) => {
      if (e.detail?.filePath !== scenePath || !scenePath) return;
      autosave.discard(scenePath);
      loadedScenePath.current = null;
      editor?.setEditable(false, false);
    });
    const unsubSave = subscribe(EVENTS.SCENE_SAVED, (e) => {
      if (e.detail?.filePath === scenePath) {
  console.log("Сцена сохранена извне:", e.detail);
      }
    });

    const unsubHist = subscribe(EVENTS.SCENE_HISTORY_SAVED, (e) => {
      if (e.detail?.filePath === scenePath) {
        console.log("🕓 Добавлена новая версия сцены:", e.detail);
      }
    });

    return () => {
      unsubDelete();
      unsubSave();
      unsubHist();
    };
  }, [scenePath, editor, autosave.discard]);

  // Refresh highlights when KB changes
  useEffect(() => {
    const unsubKB = subscribe(EVENTS.KB_UPDATED, () => {
      try {
        try {
          const view = (editor as any).view;
          if (view) {
            const tr = editor.state.tr.setMeta('highlight-refresh', true);
            view.dispatch(tr);
          }
        } catch (_) { /* editor not mounted */ }
      } catch (err) {
        console.warn('Failed to refresh highlights:', err);
      }
    });
    return () => unsubKB();
  }, [editor]);

  // =============================================================
  // Интерфейс
  // =============================================================
  return (
    <div className="text-editor" id="editor-root">
      <div className="toolbar">
        <div style={{ display: "flex", gap: 8 }} className="editor-toolbar-group">
          <button onClick={() => editor?.commands.toggleBold()}>B</button>
          <button onClick={() => editor?.commands.toggleItalic()}>I</button>
          <button onClick={() => editor?.commands.toggleStrike()}>S</button>
          <button onClick={() => editor?.commands.toggleBulletList()}>• List</button>
          <button onClick={() => editor?.commands.toggleOrderedList()}>1. List</button>
          <button onClick={() => editor?.commands.undo()}>↩ Undo</button>
          <button onClick={() => editor?.commands.redo()}>↪ Redo</button>
          <button onClick={insertImage}>Image</button>
          <button
            disabled={!scenePath || isLoading || Boolean(loadError)}
            onClick={() => saveScene(content)}
            style={{ opacity: scenePath ? 1 : 0.5 }}
          >
            {isEn ? t("textEditor.saveManually") : 'Сохранить'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label style={{ fontSize: 13 }}>{isEn ? t("textEditor.font") : 'Шрифт'}:</label>
            <select className="editor-toolbar-select" value={fontFamily} onChange={(e) => setFontFamily(e.target.value)}>
              {themeFont && (
                <option value={themeFont}>{`${isEn ? t("textEditor.theme") : 'Тема'} (${String(themeFont).split(',')[0].replace(/["']/g,'').trim()})`}</option>
              )}
              <option value={'Georgia, serif'}>Serif (Georgia)</option>
              <option value={'Times New Roman, Times, serif'}>Times</option>
              <option value={'Arial, Helvetica, sans-serif'}>Sans (Arial)</option>
              <option value={'Helvetica Neue, Arial, sans-serif'}>Helvetica</option>
              <option value={'Courier New, monospace'}>Monospace</option>
            </select>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 8, fontSize: 13 }}>
              <input type="checkbox" checked={ignoreThemeFont} onChange={(e) => setIgnoreThemeFont(e.target.checked)} />
              {isEn ? t('textEditor.ignoreTheme') : 'Игнорировать тему'}
            </label>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label style={{ fontSize: 13 }}>{isEn ? t('contextMenu.size') : 'Размер'}:</label>
            <select className="editor-toolbar-select" value={String(fontSize)} onChange={(e) => {
              const newSize = Number(e.target.value);
              setFontSize(newSize);
              
              // Apply font size to selected text or set for new text
              if (editor) {
                editor.chain()
                  .focus()
                  .setMark('textStyle', { fontSize: `${newSize}px` })
                  .run();
              }
            }}>
              {[12,13,14,15,16,18,20,22,24].map(s => <option key={s} value={s}>{s}px</option>)}
            </select>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label style={{ fontSize: 13 }}>{isEn ? 'Template' : 'Шаблон'}:</label>
            <select className="editor-toolbar-select" value={pageTemplate} onChange={(e) => setPageTemplate(e.target.value as any)}>
              <option value={'none'}>{isEn ? t('contextMenu.none') : 'Нет'}</option>
              <optgroup label={isEn ? 'ISO A-series' : 'ISO A-серия'}>
                <option value={'a3-portrait'}>{isEn ? 'A3 (portrait)' : 'A3 (портрет)'}</option>
                <option value={'a3-landscape'}>{isEn ? 'A3 (landscape)' : 'A3 (альбом)'}</option>
                <option value={'a4-portrait'}>{isEn ? 'A4 (portrait)' : 'A4 (портрет)'}</option>
                <option value={'a4-landscape'}>{isEn ? 'A4 (landscape)' : 'A4 (альбом)'}</option>
                <option value={'a5-portrait'}>{isEn ? 'A5 (portrait)' : 'A5 (портрет)'}</option>
                <option value={'a5-landscape'}>{isEn ? 'A5 (landscape)' : 'A5 (альбом)'}</option>
                <option value={'a6-portrait'}>{isEn ? 'A6 (portrait)' : 'A6 (портрет)'}</option>
                <option value={'a6-landscape'}>{isEn ? 'A6 (landscape)' : 'A6 (альбом)'}</option>
              </optgroup>
              <optgroup label={isEn ? 'US Letter / Legal' : 'США'}>
                <option value={'letter-portrait'}>{isEn ? 'Letter (portrait)' : 'Letter (портрет)'}</option>
                <option value={'letter-landscape'}>{isEn ? 'Letter (landscape)' : 'Letter (альбом)'}</option>
                <option value={'legal-portrait'}>{isEn ? 'Legal (portrait)' : 'Legal (портрет)'}</option>
                <option value={'legal-landscape'}>{isEn ? 'Legal (landscape)' : 'Legal (альбом)'}</option>
                <option value={'tabloid-portrait'}>{isEn ? 'Tabloid (portrait)' : 'Tabloid (портрет)'}</option>
                <option value={'tabloid-landscape'}>{isEn ? 'Tabloid (landscape)' : 'Tabloid (альбом)'}</option>
              </optgroup>
              <optgroup label={isEn ? 'Book / Print' : 'Книги'}>
                <option value={'b5-portrait'}>{isEn ? 'B5 (portrait)' : 'B5 (портрет)'}</option>
                <option value={'b5-landscape'}>{isEn ? 'B5 (landscape)' : 'B5 (альбом)'}</option>
                <option value={'b6-portrait'}>{isEn ? 'B6 (portrait)' : 'B6 (портрет)'}</option>
                <option value={'b6-landscape'}>{isEn ? 'B6 (landscape)' : 'B6 (альбом)'}</option>
                <option value={'trade-paperback'}>{isEn ? 'Trade Paperback' : 'Trade Paperback'}</option>
                <option value={'pocket-book'}>{isEn ? 'Pocket Book' : 'Pocket Book'}</option>
                <option value={'comic-book'}>{isEn ? 'Comic Book US' : 'Comic Book'}</option>
                <option value={'square-book'}>{isEn ? 'Square Book' : 'Square Book'}</option>
              </optgroup>
              <optgroup label={isEn ? 'Social / Digital' : 'Цифровое'}>
                <option value={'instagram-square'}>{isEn ? 'Instagram Square' : 'Instagram'}</option>
                <option value={'story-9-16'}>{isEn ? 'Story 9:16' : 'Story 9:16'}</option>
              </optgroup>
            </select>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label style={{ fontSize: 13 }}>{isEn ? t('textEditor.fields') : 'Поля'}:</label>
            <select className="editor-toolbar-select" value={marginPreset} onChange={(e) => setMarginPreset(e.target.value as any)}>
              <option value={'narrow'}>{isEn ? 'Narrow' : 'Узкие'}</option>
              <option value={'normal'}>{isEn ? t('textEditor.normal') : 'Обычные'}</option>
              <option value={'wide'}>{isEn ? 'Wide' : 'Широкие'}</option>
            </select>
          </div>

        </div>
        {/* Hide autosave/status messages by default. Only show when an explicit save is in progress
            (isSaving) or when autosave reports an error. This keeps autosave silent for users. */}
        {(isSaving || autosave.status === 'error') && (
          <div role={autosave.status === 'error' ? 'alert' : 'status'} className={`save-status ${isSaving ? 'saving' : 'error'}`}>
            {isSaving
              ? (isEn ? `🟡 ${t('textEditor.saving')}` : '🟡 Сохранение...')
              : (isEn ? t('textEditor.error') : 'Ошибка сохранения. Повторите попытку.')}
          </div>
        )}
      </div>
      {loadError && (
        <div role="alert" className="save-status error">
          {isEn ? 'Could not load scene' : 'Не удалось загрузить сцену'}: {loadError}
        </div>
      )}
      {grammarStatus.state !== 'idle' && (
        <div role={grammarStatus.state === 'error' ? 'alert' : 'status'} style={{ padding: '6px 10px', color: grammarStatus.state === 'error' ? '#ef4444' : 'inherit' }}>
          {grammarStatus.state === 'checking' ? (isEn ? 'Checking…' : 'Проверка…')
            : grammarStatus.state === 'error' ? grammarStatus.message
            : (isEn ? 'Issues found: ' : 'Найдено замечаний: ') + grammarStatus.count}
        </div>
      )}
      <div className="editor-page-wrap">
        <div
          className={`editor-page ${pageTemplate !== 'none' ? pageTemplate : ''} ${marginPreset === 'narrow' ? 'margin-narrow' : marginPreset === 'wide' ? 'margin-wide' : ''}`}
          style={{
            // Font override only - let CSS handle all sizing/padding
            fontFamily: ignoreThemeFont ? fontFamily : `var(--font-family, ${fontFamily})`,
            fontSize: `${fontSize}px !important`,
            lineHeight: `${lineHeight} !important`,
            boxSizing: 'border-box',
            '--editor-font-size': `${fontSize}px`,
            '--editor-line-height': lineHeight,
          } as any}
          onContextMenu={(e) => {
            e.preventDefault();
            console.log('[TextEditor] Показываем объединённое контекстное меню');
            try {
              const text = window.getSelection()?.toString() || '';
              
              // Проверяем, есть ли орфографические ошибки под курсором
              const target = e.target as HTMLElement;
              let spellingSuggestions: string[] = [];
              let misspelledWord = '';
              
              // Расширенный словарь исправлений (ошибка -> правильные варианты)
              const spellcheckDict: Record<string, string[]> = {
                'привит': ['привет'],
                'хачу': ['хочу'],
                'лутше': ['лучше'],
                'кагда': ['когда'],
                'чясто': ['часто'],
                'кросивый': ['красивый'],
                'йолка': ['ёлка'],
                'придти': ['прийти'],
                'ложить': ['класть'],
                'ихний': ['их'],
                'евоный': ['его'],
                'компьютор': ['компьютер'],
                'интернэт': ['интернет'],
                'професия': ['профессия'],
                'сабака': ['собака'],
                'карова': ['корова'], 
                'дивушка': ['девушка'],
                'девачка': ['девочка'],
                'мальчег': ['мальчик'],
                'спосибо': ['спасибо'],
                'извени': ['извини'],
                'што': ['что'],
                'чё': ['что'],
                'ваще': ['вообще'],
                'токо': ['только'],
                'щас': ['сейчас'],
                'оч': ['очень'],
                'норм': ['нормально'],
                'крч': ['короче'],
                'прив': ['привет'],
                'здарова': ['здравствуй'],
                'превед': ['привет']
              };
              
              if (grammarEnabled && target) {
                // Попробуем найти ошибку прямо под курсором
                const range = document.caretRangeFromPoint(e.clientX, e.clientY);
                if (range) {
                  // Расширяем диапазон, чтобы захватить слово
                  const textNode = range.startContainer;
                  if (textNode && textNode.nodeType === Node.TEXT_NODE) {
                    const textContent = textNode.textContent || '';
                    const offset = range.startOffset;
                    
                    // Найдем границы слова (ИСПРАВЛЕНО: поддержка русских букв)
                    let start = offset;
                    let end = offset;
                    
                    // Идем назад до начала слова (русские + английские буквы)
                    while (start > 0 && /[а-яёА-ЯЁa-zA-Z]/.test(textContent[start - 1])) {
                      start--;
                    }
                    
                    // Идем вперед до конца слова (русские + английские буквы)
                    while (end < textContent.length && /[а-яёА-ЯЁa-zA-Z]/.test(textContent[end])) {
                      end++;
                    }
                    
                    const wordUnderCursor = textContent.slice(start, end).toLowerCase();
                    console.log('[TextEditor] Word under cursor:', wordUnderCursor);
                    
                    if (spellcheckDict[wordUnderCursor]) {
                      misspelledWord = wordUnderCursor;
                      spellingSuggestions = spellcheckDict[wordUnderCursor];
                      console.log('[TextEditor] Found misspelled word:', misspelledWord, 'suggestions:', spellingSuggestions);
                    }
                  }
                }
                
                // НЕ используем фолбэк! Показываем меню только если нашли ошибку под курсором
                console.log('[TextEditor] Final result - misspelledWord:', misspelledWord, 'suggestions:', spellingSuggestions);
              }
              const onPaste = async () => {
                if (!editor) return;
                
                console.log('[TextEditor] onPaste called, current selection:', editor.state.selection);
                
                // Используем встроенную команду TipTap для вставки
                // Она автоматически учитывает текущую позицию курсора
                try {
                  const text = await navigator.clipboard.readText();
                  if (text) {
                    console.log('[TextEditor] Pasting text at cursor position:', text);
                    editor.commands.focus();
                    editor.commands.insertContent(text);
                    return;
                  }
                } catch (e) {
                  console.warn('[TextEditor] Clipboard API failed, trying execCommand');
                }
                
                // Фолбэк: стандартная команда вставки
                try { 
                  document.execCommand('paste'); 
                } catch (_) { 
                  console.warn('[TextEditor] execCommand paste also failed');
                }
              };
              const items = buildEditorContextMenu({ 
                selection: text, 
                onAddToKB: openAddToKB, 
                onPaste,
                event: e,
                editor,
                spellingSuggestions: spellingSuggestions,
                misspelledWord: misspelledWord,
                selectedWord: text, // Передаем выделенное слово для "Добавить в словарь"
                t: isEn ? t : undefined // Передаем функцию перевода только для английского
              });
              
              console.log('[TextEditor] Context menu data:', {
                misspelledWord,
                spellingSuggestions,
                hasEditor: !!editor,
                editorMethods: editor ? Object.keys(editor) : 'no editor'
              });
              if (items && items.length > 0) openMenu(e.clientX, e.clientY, items as any);
            } catch (err) {
              console.warn('context menu error', err);
            }
          }}
        >
          {editor && (
            <div spellCheck={grammarEnabled} style={{ outline: 'none' }}>
              <EditorContent editor={editor} />
            </div>
          )}
        </div>
      </div>

      {/* ContextMenu is rendered globally by ContextMenuProvider */}

      {kbModalOpen && (
        <div className="modal-overlay">
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button aria-label={isEn ? t('buttons.close') : 'Закрыть'} onClick={() => setKbModalOpen(false)} style={{ position: 'absolute', right: 8, top: 8, border: 'none', background: 'transparent', fontSize: 18, cursor: 'pointer' }}>×</button>
            <h3>{isEn ? t('contextMenu.addTermToKB') : 'Добавить термин в базу знаний'}</h3>
            <p>{isEn ? t('contextMenu.selection') : 'Выделение'}: <strong>{kbSelectedText}</strong></p>
            <input placeholder={isEn ? t('contextMenu.title') : 'Заголовок'} value={kbName} onChange={(e) => setKbName(e.target.value)} />
            <label style={{ marginTop: 8, display: 'block' }}>
              {isEn ? t('contextMenu.category') : 'Категория'}:
              <select value={kbCategoryId || ''} onChange={(e) => setKbCategoryId(e.target.value || undefined)} style={{ marginLeft: 8 }}>
                <option value="">{isEn ? t('contextMenu.uncategorized') : 'Без категории'}</option>
                {kbCategories.map((c) => (
                  <option key={c.id || c.name} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
              <button onClick={() => setKbModalOpen(false)}>{language === 'en' ? t('buttons.cancel') : 'Отмена'}</button>
              <button onClick={() => saveNewKBItem()} className="create-btn">{language === 'en' ? t('buttons.create') : 'Создать'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Mini viewer popup for highlighted terms (rendered globally via Portal so it can appear above all content) */}
      {miniView && createPortal(
        <div
          id="mini-popup"
          ref={miniPopupRef}
          style={{ position: 'fixed', left: miniView.x + 8, top: miniView.y + 8, zIndex: 9999 }}
          onClick={(e)=>e.stopPropagation()}
        >
          <div style={{ width: 300, background: 'var(--panel-bg)', color: 'var(--text-color)', border: '1px solid var(--panel-border)', borderRadius: 6, padding: 8, boxShadow: '0 6px 20px rgba(0,0,0,0.4)', position: 'relative' }}>
            {/* lock indicator */}
            {miniLock && (
              <div style={{ position: 'absolute', right: 8, top: 8, fontSize: 14, pointerEvents: 'none' }}>🔒</div>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <div style={{ flex: 1 }}>
                <strong>{miniView.item.title || miniView.item.term}</strong>
                <div style={{ fontSize: 12, color: 'var(--muted-text)', marginTop: 6 }}>{miniView.item.category || ''}</div>
                <div ref={miniDescRef} style={{ marginTop: 8, maxHeight: 120, overflow: 'auto', overscrollBehavior: 'contain', touchAction: 'auto' }}>
                  {miniView.item.description || ''}
                </div>
              </div>
              <div style={{ width: 80 }}>
                {miniView.imageData ? <img src={miniView.imageData} style={{ width: 80, height: 80, objectFit: 'cover', borderRadius: 4 }} /> : <div style={{ width: 80, height: 80, background: 'color-mix(in srgb, var(--panel-bg) 88%, var(--text-color) 12%)', borderRadius: 4 }} />}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
