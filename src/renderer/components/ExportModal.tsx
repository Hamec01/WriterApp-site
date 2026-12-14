import React, { useEffect, useMemo, useRef, useState } from 'react';
import Modal from './Modal';
import { exportScenePath } from '../services/exportPaths';

type ExportFormat = 'html' | 'md' | 'pdf' | 'docx' | 'epub' | 'fb2' | 'mobi' | 'azw';

interface ExportOptions {
  includeImages?: boolean;
  chapterTitleFilter?: string; // simple contains filter over chapter titles
  selectedScenePaths?: string[];
}

export default function ExportModal({ bookName, onClose }: { bookName: string; onClose: () => void }) {
  const [formats, setFormats] = useState<Record<ExportFormat, boolean>>({
    html: true,
    md: true,
    pdf: false,
    docx: false,
    epub: true,
    fb2: true,
    mobi: false,
    azw: false,
  });
  const [includeImages, setIncludeImages] = useState(true);
  const [chapterFilter, setChapterFilter] = useState('');
  const [status, setStatus] = useState<string>('Готов к экспорту');
  const [running, setRunning] = useState(false);
  const logRef = useRef<HTMLDivElement | null>(null);
  const [hasCalibre, setHasCalibre] = useState<{found: boolean; path?: string; version?: string}>({found: false});
  const [tree, setTree] = useState<any[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  function sceneTree(nodes: any[]): any[] {
    return nodes.filter(node => node.type !== 'file' || /\.(html?|txt)$/i.test(node.name || node.path || ''))
      .map(node => ({ ...node,
        path: node.path ? exportScenePath(bookName, node.path) : undefined,
        ...(node.children ? { children: sceneTree(node.children) } : {}),
      }));
  }

  // Load structure
  useEffect(() => {
    (async () => {
      try {
        const res = await window.api.getStructure(bookName);
        if (res.success) {
          const scenes = sceneTree(res.data || []);
          setTree(scenes);
          const paths = new Set<string>();
          walk(scenes, node => { if (node.type === 'file' && node.path) paths.add(exportScenePath(bookName, node.path)); });
          setSelected(paths);
        }
      } catch {}
    })();
  }, [bookName]);

  function toggleAll(val: boolean) {
    const next = new Set<string>();
    if (val) walk(tree, (n) => { if (n.type === 'file' && n.path) next.add(exportScenePath(bookName, n.path)); });
    setSelected(next);
  }

  function walk(nodes: any[], fn: (n: any) => void) {
    for (const n of nodes) {
      fn(n);
      if (n.children && Array.isArray(n.children)) walk(n.children, fn);
    }
  }

  function toggleNode(n: any, checked: boolean) {
    const next = new Set(selected);
    if (n.type === 'file' && n.path) {
      const rel = exportScenePath(bookName, n.path);
      if (checked) next.add(rel); else next.delete(rel);
    } else if (n.children) {
      const stack: any[] = [n];
      while (stack.length) {
        const cur = stack.pop();
        if (cur.type === 'file' && cur.path) {
          const rel = exportScenePath(bookName, cur.path);
          if (checked) next.add(rel); else next.delete(rel);
        }
        if (cur.children) stack.push(...cur.children);
      }
    }
    setSelected(next);
  }

  // Subscribe to export progress events
  useEffect(() => {
    const off = window.api.on('export-progress', (data: any) => {
      const msg = data?.error
        ? `Ошибка (${data.format}): ${data.error}`
        : `Готово (${data.format}): ${data.path}`;
      setStatus(msg);
      if (logRef.current) {
        const line = document.createElement('div');
        line.textContent = msg;
        logRef.current.appendChild(line);
        logRef.current.scrollTop = logRef.current.scrollHeight;
      }
    });
    return () => { try { off && off(); } catch { /* noop */ } };
  }, []);

  // Detect Calibre ebook-convert
  useEffect(() => {
    (async () => {
      try {
        const res = await window.api.checkEbookConvert();
        if (res.success) setHasCalibre(res.data || { found: false });
      } catch {}
    })();
  }, []);

  const selectedFormats = useMemo(
    () => (Object.keys(formats) as ExportFormat[]).filter((k) => formats[k]),
    [formats]
  );

  const unsupportedDynamic: ExportFormat[] = [
    ...(hasCalibre.found ? [] : (['mobi', 'azw'] as ExportFormat[])),
  ];

  async function runExport() {
    if (!selectedFormats.length) {
      alert('Выберите хотя бы один формат экспорта');
      return;
    }
    if (!selected.size) {
      setStatus('Выберите хотя бы одну главу или сцену');
      return;
    }
    setRunning(true);
    setStatus('Выполняется экспорт...');
    try {
      const res = await window.api.exportRun!(bookName, selectedFormats, {
        includeImages,
        chapterTitleFilter: chapterFilter.trim() || undefined,
        selectedScenePaths: Array.from(selected),
      } as any);
      if (!res.success) {
        alert('Ошибка экспорта: ' + res.error);
        setRunning(false);
        return;
      }
      const files = res.data?.files || [];
      const paths = files.map((f: any) => f.path).join(', ');
      const errors = res.data?.errors || [];
      setStatus(errors.length
        ? 'Ошибки экспорта: ' + errors.map((error: any) => `${error.format}: ${error.error}`).join('; ') + '. Созданные файлы: ' + (paths || '—')
        : 'Экспорт завершён. Файлы: ' + (paths || '—'));
    } catch (e: any) {
      alert('Ошибка вызова экспорта: ' + (e?.message || String(e)));
    } finally {
      setRunning(false);
    }
  }

  return (
    <Modal onClose={() => { if (!running) onClose(); }}>
      <h3 style={{ marginBottom: 8 }}>Экспорт книги — {bookName}</h3>
      <p style={{ marginBottom: 12, opacity: 0.8 }}>
        Выберите форматы и опции. Поддерживаются: EPUB, FB2, PDF, DOCX, HTML, MD. MOBI/AZW3 — при наличии Calibre.
      </p>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        {(Object.keys(formats) as ExportFormat[]).map((fmt) => (
          <label key={fmt} style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 120 }}>
            <input
              type="checkbox"
              checked={formats[fmt]}
              onChange={(e) => setFormats((s) => ({ ...s, [fmt]: e.target.checked }))}
              disabled={unsupportedDynamic.includes(fmt)}
            />
            <span style={{ textTransform: 'uppercase' }}>{fmt}</span>
            {unsupportedDynamic.includes(fmt) && (
              <span style={{ marginLeft: 4, fontSize: 12, color: '#999' }}>(нужен Calibre)</span>
            )}
          </label>
        ))}
      </div>

      {!hasCalibre.found && (
        <div style={{ marginTop: 6, fontSize: 13, color: '#666' }}>
          Для экспорта в MOBI/AZW3 требуется Calibre (утилита ebook-convert). 
          <a
            href="#"
            onClick={(e) => { e.preventDefault(); window.api.openExternal('https://calibre-ebook.com/download'); }}
          >Скачать Calibre</a> и затем перезапустить приложение.
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            type="checkbox"
            checked={includeImages}
            onChange={(e) => setIncludeImages(e.target.checked)}
          />
          <span>Включать изображения (assets)</span>
        </label>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span>Фильтр глав (по названию):</span>
          <input
            type="text"
            value={chapterFilter}
            onChange={(e) => setChapterFilter(e.target.value)}
            placeholder="например: Глава 2"
            style={{ flex: 1 }}
          />
        </div>
      </div>

      <div style={{ marginTop: 12 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
          <strong>Выбор глав/сцен:</strong>
          <button onClick={() => toggleAll(true)} disabled={running}>Выделить всё</button>
          <button onClick={() => toggleAll(false)} disabled={running}>Снять выделение</button>
          <span style={{ marginLeft: 'auto', color: '#666' }}>Выбрано: {selected.size}</span>
        </div>
        <div style={{ maxHeight: 220, overflow: 'auto', border: '1px solid #eee', borderRadius: 6, padding: 8 }}>
          <Tree nodes={tree} selected={selected} onToggle={toggleNode} />
        </div>
      </div>

      <div style={{ marginTop: 14, display: 'flex', gap: 8, alignItems: 'center' }}>
        <button
          onClick={runExport}
          disabled={running}
          style={{ padding: '6px 12px', background: '#10b981', color: 'white', border: 'none', borderRadius: 4 }}
        >
          {running ? 'Экспорт...' : 'Экспортировать'}
        </button>
        <button onClick={onClose} disabled={running} style={{ padding: '6px 12px' }}>
          Закрыть
        </button>
        <div style={{ marginLeft: 'auto', color: '#666' }}>Статус: {status}</div>
      </div>

      <div ref={logRef} style={{ marginTop: 10, maxHeight: 160, overflow: 'auto', background: '#fafafa', padding: 8, borderRadius: 4 }} />
    </Modal>
  );
}

function Tree({ nodes, selected, onToggle }: { nodes: any[]; selected: Set<string>; onToggle: (n: any, checked: boolean) => void }) {
  if (!nodes || !nodes.length) return <div style={{ opacity: 0.6 }}>Структура не найдена.</div>;
  return (
    <div>
      {nodes.map((n, i) => (
        <TreeNode key={(n.path || n.name || 'node') + i} node={n} selected={selected} onToggle={onToggle} depth={0} />
      ))}
    </div>
  );
}

function TreeNode({ node, selected, onToggle, depth }: { node: any; selected: Set<string>; onToggle: (n: any, checked: boolean) => void; depth: number }) {
  const isFile = node.type === 'file';
  const rel = isFile && node.path ? String(node.path) : '';
  const checked = isFile && rel ? selected.has(rel) : false;
  return (
    <div style={{ paddingLeft: depth * 14 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input
          type="checkbox"
          checked={isFile ? checked : hasAll(node, selected)}
          onChange={(e) => onToggle(node, e.target.checked)}
        />
        <span style={{ opacity: isFile ? 1 : 0.9 }}>{node.name || node.title || (isFile ? rel : 'Папка')}</span>
      </label>
      {node.children && node.children.length > 0 && (
        <div>
          {node.children.map((c: any, i: number) => (
            <TreeNode key={(c.path || c.name || 'child') + i} node={c} selected={selected} onToggle={onToggle} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function hasAll(node: any, selected: Set<string>) {
  if (!node || !node.children) return false;
  let found = 0, total = 0;
  const stack = [...node.children];
  while (stack.length) {
    const n = stack.pop();
    if (n.type === 'file' && n.path) {
      total++;
      const rel = n.path;
      if (selected.has(rel)) found++;
    }
    if (n.children) stack.push(...n.children);
  }
  return total > 0 && found === total;
}
