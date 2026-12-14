// === src/renderer/BookStructure.tsx ===
import React, { useEffect, useState } from "react";
import { emit, EVENTS } from "./utils/eventBus";
import { useT, useTranslation } from "./i18n/TranslationContext";
 
import { useContextMenu } from './contexts/ContextMenuProvider';
import { buildBookStructureChapterMenu, buildBookStructureSceneMenu } from './utils/contextMenus';
import "./BookStructure.css";

type SceneNode = { title: string; type: "scene"; path: string };
type ChapterNode = { title: string; type: "chapter"; children: SceneNode[] };
type StructureNode = SceneNode | ChapterNode;

interface Props {
  bookName: string;
  selectedScenePath?: string | null;
  onSelectScene?: (path: string) => void;
}

export default function BookStructure({ bookName, selectedScenePath, onSelectScene }: Props) {
  const t = useT();
  const { language } = useTranslation();
  const isEn = language === 'en';
  const [tree, setTree] = useState<StructureNode[]>([]);
  const [booksDir, setBooksDir] = useState<string>("");
  const [loading, setLoading] = useState(false);

  // === Модалки ===
  const [modalType, setModalType] = useState<"chapter" | "scene" | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [activeChapter, setActiveChapter] = useState<string | null>(null);
  const [renameModal, setRenameModal] = useState<null | { kind: 'chapter' | 'scene'; oldName: string; scenePath?: string; parentChapter?: string; value: string }>(null);

  // === Загрузка структуры ===
  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);

      const resDir = await window.api.getBooksDir();
      if (resDir.success) setBooksDir(resDir.data);
      else {
  console.error(t("bookStructureActions.dirError"), ":", resDir.error);
        setBooksDir("");
      }
      try {
        const structPath = `${resDir.success ? resDir.data : booksDir}/${bookName}/structure.json`;
        const resJson = await window.api.readJson(structPath);
        if (resJson && resJson.success && Array.isArray(resJson.data)) {
          // normalize entries (convert absolute -> relative, fill missing paths by scanning FS)
          try {
            const normalized = await normalizeAndFixStructure(resJson.data as StructureNode[]);
            setTree(normalized);
          } catch (err) {
            console.warn('[BookStructure] structure.json normalization failed, using raw data', err);
            setTree(resJson.data as StructureNode[]);
          }
        }
      } catch (err) {
        // fallback to scanning filesystem
        const resFs = await window.api.getStructure(bookName);
        if (resFs && resFs.success && Array.isArray(resFs.data)) {
          const converted = convertFsToStructure(resFs.data as any[]);
          setTree(converted);
        } else setTree([]);
      }

      // Loading finished
      setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [bookName]);

  // === Обработка выбора сцены ===

   // Normalize structure.json data: ensure scene.path is relative and fill missing paths
   async function normalizeAndFixStructure(struct: StructureNode[]): Promise<StructureNode[]> {
     // get FS structure once
     const resFs = await window.api.getStructure(bookName);
     const fsTree = resFs && resFs.success && Array.isArray(resFs.data) ? (resFs.data as any[]) : [];

     // helper: find chapter folder in fsTree by name
    function findChapterFiles(chapterName: string): { name: string; path: string }[] {
      const found = fsTree.find((n: any) => n.type === 'folder' && n.name === chapterName);
      if (!found || !Array.isArray(found.children)) return [];
      // map file nodes to {name, path}
      return found.children.filter((c: any) => c.type === 'file').map((f: any) => ({ name: f.name, path: f.path }));
    }

     const result: StructureNode[] = [];
    for (const node0 of struct as any[]) {
      const node: any = node0;
      // support two possible shapes: our internal { type: 'chapter' } or older filesystem-style { type: 'folder' }
      if (node.type === 'chapter' || node.type === 'folder') {
        const chapterName = node.type === 'chapter' ? (node as ChapterNode).title : (node as any).name;
        const chapter = { title: chapterName, type: 'chapter', children: [] as SceneNode[] } as ChapterNode;
        // Preserve direct chapter file path if present
        try {
          const rawPath = (node as any).path;
          if (rawPath) {
            (chapter as any).path = toRelativePath(rawPath) || rawPath;
          }
        } catch(_) {}
        const rawChildren = node.type === 'chapter' ? (node as ChapterNode).children : (node as any).children || [];
        // async-aware mapping: prefer file with latest _history.json entry when multiple candidates exist
        const resolvedChildren: SceneNode[] = [];
        for (const sc of rawChildren) {
          const child = { ...(sc || {}) } as SceneNode;
          // If path exists but may be absolute, convert
          if (child.path) {
            child.path = toRelativePath(child.path) || child.path;
          }

          // If still missing or multiple matching files exist, try to find file in FS by chapter name
          if (!child.path) {
            const files = findChapterFiles(chapter.title);
            if (files.length === 0) {
              // nothing to do
            } else if (files.length === 1) {
              // single file — choose it
              let p = files[0].path.replace(/\\/g, '/');
              const prefix = `${bookName.replace(/\\/g, '/')}/`;
              if (p.indexOf(prefix) === 0) p = p.substring(prefix.length);
              child.path = p;
              console.log('[BookStructure] filled missing scene.path from FS (single file)', { chapter: chapter.title, file: p });
            } else {
              // multiple files — choose best match by fuzzy name first, then by latest history entry
              const normalize = (s: string) => String(s || '').toLowerCase().replace(/[^\p{L}0-9]+/gu, '');
              const targetNorm = normalize(child.title);
              // collect fuzzy candidates
              let candidates = files.filter((f) => {
                const nameNoExt = (f.name || '').replace(/\.[^.]+$/, '');
                const n = normalize(nameNoExt);
                return n === targetNorm || n.indexOf(targetNorm) !== -1 || targetNorm.indexOf(n) !== -1;
              });
              if (candidates.length === 0) {
                // looser fallback
                candidates = files.filter((f) => {
                  const nameNoExt = (f.name || '').replace(/\.[^.]+$/, '');
                  const n = nameNoExt.toLowerCase().replace(/[ _\-]+/g, '');
                  const t = String(child.title || '').toLowerCase().replace(/[ _\-]+/g, '');
                  return n.includes(t) || t.includes(n);
                });
              }

              // If still no fuzzy candidate, take all files as candidates
              if (candidates.length === 0) candidates = files.slice();

              // Try to pick by most recent history entry
              let best: { name: string; path: string } | null = null;
              let bestTime = 0;
              // read histories in sequence (small number of files expected)
              for (const c of candidates) {
                try {
                  // history filename: replace .html -> _history.json
                  const histPath = c.path.replace(/\.html?$/i, '_history.json');
                  const rh = await window.api.readJson(histPath);
                  if (rh && rh.success && Array.isArray(rh.data) && rh.data.length > 0) {
                    const last = rh.data[rh.data.length - 1];
                    const t = Date.parse(last.time || last.date || '');
                    if (!isNaN(t) && t > bestTime) {
                      bestTime = t;
                      best = c;
                    }
                    continue;
                  }
                } catch (e) {
                  // ignore read errors
                }
              }

              if (!best) {
                // fallback: choose largest file (read file contents length)
                let bestLen = -1;
                for (const c of candidates) {
                  try {
                    const rf = await window.api.readFile(c.path);
                    if (rf && rf.success && rf.data) {
                      const len = String(rf.data).length;
                      if (len > bestLen) {
                        bestLen = len;
                        best = c;
                      }
                    }
                  } catch (e) {
                    // ignore
                  }
                }
              }

              if (best) {
                let p = best.path.replace(/\\/g, '/');
                const prefix = `${bookName.replace(/\\/g, '/')}/`;
                if (p.indexOf(prefix) === 0) p = p.substring(prefix.length);
                child.path = p;
                console.log('[BookStructure] filled missing scene.path from FS (chosen by history/size)', { chapter: chapter.title, file: p });
              }
            }
          }
          resolvedChildren.push(child);
        }
        chapter.children = resolvedChildren;
        result.push(chapter);
       } else {
        // unknown node shape — push as-is
        result.push(node as any);
       }
     }
     return result;
   }
  const handleSelect = (node: StructureNode) => {
    // Support both scenes and chapters with direct path
    const nodePath = node.type === "scene" ? (node as SceneNode).path : (node as any).path;
    if (!nodePath) return;
    // emit full path relative to books root so main can resolve it correctly
    const full = `${bookName}/${nodePath}`.replace(/^\/+/, "");
    onSelectScene?.(full);
    emit<string>(EVENTS.SCENE_SELECTED, full);
  };

  // === Добавление главы или сцены ===
  async function handleAdd() {
    if (!newTitle.trim() || !modalType) return;
    const updated = [...tree];

    if (modalType === "chapter") {
      const chapterTitle = newTitle.trim();
      const safeName = chapterTitle.replace(/[\\/\?%*:|"<>]/g, "_");
      const relScenePath = `chapters/${safeName}.html`;
      const absScenePath = `${booksDir}/${bookName}/${relScenePath}`;
      
      // Create chapter as a direct scene file (no nested children yet)
      const newChapter: ChapterNode = { 
        title: chapterTitle, 
        type: "chapter", 
        children: [],
        path: relScenePath // store path on chapter itself so it's clickable
      } as any;
      
      updated.push(newChapter);
      
      try {
        console.log("[BookStructure] creating chapter file:", absScenePath);
        const resFile = await window.api.writeFile(absScenePath, `<p>${t("bookStructureActions.newChapter")}</p>`);
        console.log("[BookStructure] created chapter file result:", resFile);
        
        // Open the new chapter file in editor
        const fullNew = `${bookName}/${relScenePath}`.replace(/^\/+/, "");
        onSelectScene?.(fullNew as any);
        emit<string>(EVENTS.SCENE_SELECTED, fullNew);
      } catch (err) {
  console.error(t("bookStructureActions.chapterFileError"), ":", err);
      }
    }

    if (modalType === "scene" && activeChapter) {
      const chapterIndex = updated.findIndex(
        (n) => n.type === "chapter" && n.title === activeChapter
      );
      if (chapterIndex !== -1) {
        const safeName = newTitle.replace(/[\\/\?%*:|"<>]/g, "_");
        const safeChapter = activeChapter.replace(/[\\/\?%*:|"<>]/g, "_");
        const relPath = `chapters/${safeChapter}-${safeName}.html`;
        const absPath = `${booksDir}/${bookName}/${relPath}`;
        console.log("[BookStructure] creating scene file:", absPath);
        const res = await window.api.writeFile(absPath, `<p>${t("bookStructureActions.newScene")}</p>`);
        console.log("[BookStructure] writeFile result:", res);
  if (!res.success) console.error(t("bookStructureActions.sceneFileError"), ":", res.error);
        (updated[chapterIndex] as ChapterNode).children.push({
          title: newTitle,
          type: "scene",
          path: relPath,
        });
        // open the newly created scene (pass full path so editor can resolve it)
        const fullRel = `${bookName}/${relPath}`.replace(/^\/+/, "");
        onSelectScene?.(fullRel as any);
        emit<string>(EVENTS.SCENE_SELECTED, fullRel);
      }
    }

    const targetPath = `${booksDir}/${bookName}/structure.json`;
    console.log("[BookStructure] saving structure to:", targetPath, { updated });
    const resSave = await window.api.writeJson(targetPath, updated);
    if (!resSave.success) {
  console.error(t("bookStructureActions.structureSaveError"), ":", resSave.error);
    } else {
      console.log("[BookStructure] structure saved OK");
      emit(EVENTS.STRUCTURE_UPDATED, updated);
    }

    setTree(updated);
    setNewTitle("");
    setModalType(null);
  }

  // Convert filesystem-style tree (folders/files) returned by main.getStructure to our StructureNode[]
  function convertFsToStructure(fsNodes: any[]): StructureNode[] {
    const out: StructureNode[] = [];
    for (const n of fsNodes) {
      if (!n) continue;
      if (n.type === 'folder') {
  const chapterTitle = n.name || (isEn ? t('textEditor.untitled') : 'Без названия');
        const chapter: ChapterNode = { title: chapterTitle, type: 'chapter', children: [] };
        if (Array.isArray(n.children)) {
          chapter.children = n.children
            .filter((c: any) => c.type === 'file')
            .map((f: any) => {
              const name = f.name || 'scene';
              const title = name.replace(/\.[^.]+$/, '');
              let p = (f.path || '').replace(/\\/g, '/');
              const prefix = `${bookName.replace(/\\/g, '/')}/`;
              if (p.indexOf(prefix) === 0) p = p.substring(prefix.length);
              return { title, type: 'scene', path: p } as SceneNode;
            });
        }
        out.push(chapter);
      } else if (n.type === 'file') {
        // Treat top-level files (e.g., chapters/<name>.html) as chapters with direct path and no children
        const name = n.name || t("bookStructureActions.chapter");
        const title = String(name).replace(/\.[^.]+$/, '');
        let p = (n.path || '').replace(/\\/g, '/');
        const prefix = `${bookName.replace(/\\/g, '/')}/`;
        if (p.indexOf(prefix) === 0) p = p.substring(prefix.length);
        const chapter: any = { title, type: 'chapter', children: [] as SceneNode[], path: p };
        out.push(chapter as ChapterNode);
      }
    }
    return out;
  }

  // === Удаление ===
  function toRelativePath(p?: string) {
    if (!p) return p;
    let s = String(p).replace(/\\\\/g, '/').replace(/\\/g, '/');
    // remove booksDir prefix if present
    try {
      const prefix = booksDir.replace(/\\\\/g, '/').replace(/\\/g, '/');
      if (s.startsWith(prefix)) {
        s = s.substring(prefix.length);
        if (s.startsWith('/')) s = s.substring(1);
      }
    } catch (e) {}
    // remove leading bookName if present
    const bookPrefix = `${bookName.replace(/\\\\/g, '/').replace(/\\/g, '/')}/`;
    if (s.indexOf(bookPrefix) === 0) s = s.substring(bookPrefix.length);
    // strip any leading slashes
    while (s.startsWith('/')) s = s.substring(1);
    return s;
  }

  async function handleDelete(node: StructureNode, parent?: ChapterNode) {
    const notifyDeleted = (rel: string) => {
      emit(EVENTS.SCENE_DELETED, { filePath: `${bookName}/${rel}` });
      if (selectedScenePath && toRelativePath(selectedScenePath) === rel) {
        onSelectScene?.(null as any);
        emit(EVENTS.SCENE_SELECTED, null);
      }
    };
    let updated = [...tree];
    // remove files when deleting scenes
    if (node.type === "chapter") {
      const chapter = node as ChapterNode;
      // collect all scene paths to delete
      const scenesToDelete: string[] = [
        ...chapter.children.map((ch) => ch.path),
        // also delete direct chapter file if present
        ...(((node as any).path ? [String((node as any).path)] : []) as string[]),
      ];
      // remove chapter by title
      updated = updated.filter((n) => !(n.type === 'chapter' && (n as ChapterNode).title === chapter.title));
      for (const sp of scenesToDelete) {
        try {
          const rel = toRelativePath(sp);
          if (!rel) {
            console.warn('[BookStructure] skipping delete for chapter scene with missing path', { bookName, original: sp });
            continue;
          }
          console.log('[BookStructure] deleting (chapter) ->', { bookName, rel, original: sp });
          const resDel = await window.api.deleteScene(bookName, rel);
          if (resDel.success) notifyDeleted(rel);
          console.log('[BookStructure] deleteScene result:', resDel);
          if (!resDel.success) console.warn('[BookStructure] deleteScene failed for', rel, resDel.error);
        } catch (err) {
          console.warn('[BookStructure] deleteScene failed for', sp, err);
        }
      }
    } else if (node.type === "scene" && parent) {
      const scene = node as SceneNode;
      // delete single scene file
        try {
          const rel = toRelativePath(scene.path);
          if (!rel) {
            console.warn('[BookStructure] cannot delete scene: missing or malformed path', scene);
            alert(t("bookStructureActions.deleteError"));
          } else {
            console.log('[BookStructure] deleting (scene) ->', { bookName, rel, original: scene.path });
            const resDel = await window.api.deleteScene(bookName, rel);
            if (resDel.success) notifyDeleted(rel);
            console.log('[BookStructure] deleteScene result:', resDel);
            if (!resDel.success) console.warn('[BookStructure] deleteScene failed for', rel, resDel.error);
          }
        } catch (err) {
          console.warn('[BookStructure] deleteScene failed for', scene.path, err);
        }
      // remove by path
      const chapterIndex = updated.findIndex((n) => n.type === 'chapter' && (n as ChapterNode).title === parent.title);
      if (chapterIndex !== -1) {
        const ch = updated[chapterIndex] as ChapterNode;
        ch.children = ch.children.filter((c) => c.path !== scene.path);
        updated[chapterIndex] = ch;
      }
      // if the deleted scene was currently opened, clear selection
      try {
        const current = (window as any).__CURRENT_SCENE_PATH;
        if (current && current === scene.path) {
          // notify parent to clear selection
          onSelectScene?.(null as any);
          emit(EVENTS.SCENE_SELECTED, null);
        }
      } catch (e) {}
    }

    const res = await window.api.writeJson(`${booksDir}/${bookName}/structure.json`, updated);
  if (!res.success) console.error(t("bookStructureActions.saveAfterDeleteError"), ":", res.error);
    else emit(EVENTS.STRUCTURE_UPDATED, updated);
    setTree([...updated]);
  }

  // === Context menu ===
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();

  function onContextChapter(e: React.MouseEvent, chapter: ChapterNode) {
    e.preventDefault();
    const chapterPath = (chapter as any).path;
    const items = buildBookStructureChapterMenu({
      chapterTitle: chapter.title,
      onRename: () => setRenameModal({ kind: 'chapter', oldName: chapter.title, value: chapter.title }),
      onAddScene: () => { try { closeMenu(); } catch (e) {} ; setModalType('scene'); setActiveChapter(chapter.title); },
      onDelete: async () => { if (confirm(t("bookStructureActions.deleteChapterConfirm"))) await handleDelete(chapter); },
      onOpen: chapterPath ? () => handleSelect(chapter as any) : undefined,
      t: t,
    });
    openMenu(e.clientX, e.clientY, items as any);
  }

  function onContextScene(e: React.MouseEvent, scene: SceneNode, parent: ChapterNode) {
    e.preventDefault();
    const items = buildBookStructureSceneMenu({
      sceneTitle: scene.title,
      onOpen: () => handleSelect(scene),
      onRename: () => setRenameModal({ kind: 'scene', oldName: scene.title, scenePath: scene.path, parentChapter: parent.title, value: scene.title }),
      onDelete: async () => { if (confirm(t("bookStructureActions.deleteSceneConfirm"))) await handleDelete(scene, parent); },
      t: t,
    });
    openMenu(e.clientX, e.clientY, items as any);
  }

  // === Modal: render inline instead of defining nested component to keep stable identity ===
  // Close handler (stable) and escape handling while modal is open
  const closeModal = () => setModalType(null);
  useEffect(() => {
    if (!modalType) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Esc') closeModal();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [modalType]);

  // Rename modal escape handling
  useEffect(() => {
    if (!renameModal) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Esc') setRenameModal(null);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [renameModal]);

  // === Рендер узлов ===
  const renderNode = (node: StructureNode, keyHint: React.Key | undefined, parent?: ChapterNode) => {
    // Defensive: if a filesystem-style 'folder' node slipped through, convert it to ChapterNode
    if ((node as any)?.type === 'folder') {
      const folder = node as any;
      console.warn('[BookStructure] converting filesystem folder node to chapter on render', folder.name);
  const chapterTitle = folder.name || (isEn ? t('textEditor.untitled') : 'Без названия');
      const children: SceneNode[] = Array.isArray(folder.children)
        ? folder.children
            .filter((c: any) => c && c.type === 'file')
            .map((f: any) => {
              const name = f.name || 'scene';
              const title = name.replace(/\.[^.]+$/, '');
              let p = (f.path || '').replace(/\\/g, '/');
              const prefix = `${bookName.replace(/\\/g, '/')}/`;
              if (p.indexOf(prefix) === 0) p = p.substring(prefix.length);
              return { title, type: 'scene', path: p } as SceneNode;
            })
        : [];
      node = { title: chapterTitle, type: 'chapter', children } as any;
    }
    // Provide stable keys: prefer chapter title or scene path; if scene.path is missing, use provided keyHint
    const nodeKey = node.type === 'chapter'
      ? `chapter-${(node as ChapterNode).title}`
      : (() => {
          const s = (node as SceneNode).path;
          const fallback = keyHint !== undefined ? String(keyHint) : (node as SceneNode).title || `scene-${Math.random().toString(36).slice(2)}`;
          if (!s) console.warn('[BookStructure] scene without path encountered when rendering, using fallback key:', { fallback, node });
          return `scene-${s ?? fallback}`;
        })();
    if (node.type === "chapter") {
      const chapterPath = (node as any).path; // chapters now can have their own path
      return (
        <div key={nodeKey} className="chapter-node">
          <div style={{ display: "flex", alignItems: "center", justifyContent: 'space-between' }}>
            <strong 
              onContextMenu={(e)=>onContextChapter(e, node as ChapterNode)}
              onClick={() => chapterPath && handleSelect(node)}
              style={{ cursor: chapterPath ? 'pointer' : 'default' }}
            >
              {node.title}
            </strong>
            <div className="chapter-controls">
              <button
                onClick={() => {
                    try { closeMenu(); } catch (e) {}
                    setModalType("scene");
                    setActiveChapter(node.title);
                }}
                title={isEn ? t('bookStructure.addScene') : 'Добавить сцену'}
              >
                ➕
              </button>
              <button
                onClick={() => setRenameModal({ kind: 'chapter', oldName: node.title, value: node.title })}
                title={t("bookStructureActions.rename")}
              >
                ✎
              </button>
              <button
                onClick={() => handleDelete(node)}
                title={t("bookStructureActions.delete")}
                style={{ color: 'red' }}
              >
                {isEn ? t('buttons.delete') : 'Удалить'}
              </button>
            </div>
          </div>
          <div className="scene-list">
            {node.children.map((c, idx) => renderNode(c, `${(node as ChapterNode).title}-${idx}`, node))}
          </div>
        </div>
      );
    }

    return (
      <div
        key={nodeKey}
        className="scene-node"
        style={{
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 4,
        }}
        // open scene on single click for faster workflow
        onClick={() => handleSelect(node)}
      >
        <span onContextMenu={(e)=>onContextScene(e, node as SceneNode, parent as ChapterNode)}>{node.title}</span>
        <button
          onClick={() => parent && handleDelete(node, parent)}
          style={{ fontSize: 12, color: "red" }}
        >
          {isEn ? t('buttons.delete') : 'Удалить'}
        </button>
      </div>
    );
  };

  // === UI ===
  return (
    <div style={{ padding: 12 }}>
  <h3 style={{ margin: 0, marginBottom: 8 }}>{t("bookStructure.bookStructureTitle")}: {bookName}</h3>
      <button
        onClick={() => { try { closeMenu(); } catch (e) {} ; setModalType("chapter"); }}
        style={{
          marginBottom: 8,
          padding: "2px 6px",
          fontSize: 12,
          border: "1px solid #ccc",
          borderRadius: 4,
        }}
      >
        + {t("bookStructureActions.chapter")}
      </button>

      {loading ? (
        <div>{t("common.loading")}</div>
      ) : tree.length === 0 ? (
        <p style={{ opacity: 0.6 }}>{t("common.noData")}</p>
      ) : (
        tree.map((n, i) => renderNode(n, n.type === 'chapter' ? (n as ChapterNode).title : ((n as SceneNode).path ?? `root-${i}`)))
      )}

      {/* ContextMenu is rendered globally by ContextMenuProvider */}

      {modalType && (
        <div className="modal-overlay">
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ position: 'relative' }}>
            <button
              aria-label={isEn ? t('buttons.close') : 'Закрыть'}
              onClick={closeModal}
              title={isEn ? `${t('buttons.close')} (Esc)` : 'Закрыть (Esc)'}
              style={{ position: 'absolute', right: 8, top: 8, border: 'none', background: 'transparent', fontSize: 18, cursor: 'pointer' }}
            >
              ×
            </button>
            <h3 style={{ marginTop: 0 }}>
              {modalType === "chapter" ? t("bookStructureActions.newChapter") : t("bookStructureActions.newScene")}
            </h3>
            <input
              type="text"
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAdd(); } }}
              placeholder={t("placeholders.enterName")}
            />
            <div className="modal-buttons">
              <button onClick={closeModal}>{t("bookStructureActions.cancel")}</button>
              <button onClick={handleAdd} className="create-btn">
                {t("bookStructureActions.create")}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Rename modal (chapter/scene) */}
      {renameModal && (
        <div className="modal-overlay">
          <div className="modal" onClick={(e)=>e.stopPropagation()} style={{ width: 520 }}>
            <button aria-label={isEn ? t('buttons.close') : 'Закрыть'} onClick={() => setRenameModal(null)} style={{ position: 'absolute', right: 8, top: 8, border: 'none', background: 'transparent', fontSize: 18 }}>×</button>
            <h3>{renameModal.kind === 'chapter' ? t("bookStructureActions.renameChapter") : t("bookStructureActions.renameScene")}</h3>
            <input type="text" autoFocus value={renameModal.value} onChange={(e)=> setRenameModal({ ...renameModal, value: e.target.value })} style={{ width:'100%', marginBottom: 12 }} />
            <div style={{ display:'flex', gap:8, justifyContent:'flex-end' }}>
              <button onClick={() => setRenameModal(null)}>{t("bookStructureActions.cancel")}</button>
              <button onClick={async () => {
                const name = renameModal.value?.trim();
                if (!name) return;
                try {
                  if (renameModal.kind === 'chapter') {
                    const idx = tree.findIndex((n) => n.type === 'chapter' && (n as ChapterNode).title === renameModal.oldName);
                    if (idx !== -1) {
                      const updated = [...tree];
                      (updated[idx] as ChapterNode).title = name;
                      const res = await window.api.writeJson(`${booksDir}/${bookName}/structure.json`, updated);
                      if (!res.success) console.error(isEn ? `${t('bookStructureActions.structureSaveError')}:` : 'Ошибка сохранения структуры:', res.error);
                      else emit(EVENTS.STRUCTURE_UPDATED, updated);
                      setTree(updated);
                    }
                  } else if (renameModal.kind === 'scene') {
                    const relOld = toRelativePath(renameModal.scenePath);
                    if (!relOld) {
                      console.error('[BookStructure] rename requested but scene has no path', renameModal.scenePath);
                      setRenameModal(null);
                      return;
                    }
                    const res = await window.api.renameScene(bookName, relOld, name);
                    let newPath = renameModal.scenePath;
                    if (res && res.success) {
                      if (typeof res.data === 'string') newPath = res.data;
                      else if (res.data && typeof (res.data as any).newPath === 'string') newPath = (res.data as any).newPath;
                    } else {
                      const parts = (renameModal.scenePath || '').split('/');
                      parts[parts.length - 1] = name;
                      newPath = parts.join('/');
                    }
                    const updated = [...tree];
                    const chapterIndex = updated.findIndex((n) => n.type === 'chapter' && (n as ChapterNode).title === renameModal.parentChapter);
                    if (chapterIndex !== -1) {
                      const ch = updated[chapterIndex] as ChapterNode;
                      const si = ch.children.findIndex((c) => c.path === renameModal.scenePath);
                      if (si !== -1) {
                        ch.children[si] = { ...ch.children[si], title: name, path: String(newPath) };
                        updated[chapterIndex] = ch;
                      }
                    }
                    const w = await window.api.writeJson(`${booksDir}/${bookName}/structure.json`, updated);
                    if (!w.success) console.error(isEn ? `${t('bookStructureActions.structureSaveError')}:` : 'Ошибка сохранения структуры:', w.error);
                    else emit(EVENTS.STRUCTURE_UPDATED, updated);
                    setTree(updated);
                  }
                } catch (err) {
                  console.error(isEn ? `${t('errors.renameError') || 'Rename error'}:` : 'Ошибка при переименовании (modal):', err);
                }
                setRenameModal(null);
              }} style={{ padding:'6px 12px', background:'#1976d2', color:'#fff' }}>{t("bookStructureActions.rename")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
