import React, { useEffect, useState, useRef } from 'react';
import { loadKB, KBItem } from '../services/knowledgeService';
import { emit, EVENTS } from '../utils/eventBus';

export default function LeftPanel({ bookName }: { bookName?: string | null }) {
  const [items, setItems] = useState<KBItem[]>([]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!bookName) return;
      try {
        const kb = await loadKB(bookName);
        if (!mounted) return;
        setItems(kb.items || []);
      } catch (err) { console.warn('[LeftPanel] loadKB failed', err); }
    })();
    return () => { mounted = false; };
  }, [bookName]);

  function onDragStart(e: React.DragEvent, item: KBItem) {
    try {
      const payload = JSON.stringify({ id: item.id, title: item.title, color: item.color });
      // Set both a custom mime type and a text/plain fallback for broader compatibility
      e.dataTransfer.setData('application/kb-item', payload);
      try { e.dataTransfer.setData('text/plain', payload); } catch (_) {}
      // allow copy/move
      try { e.dataTransfer.effectAllowed = 'copy'; } catch (_) {}
      // optional: set a small drag image for better UX
      try {
        const img = document.createElement('canvas'); img.width = 1; img.height = 1;
        (img as any).getContext && (img as any).getContext('2d');
        e.dataTransfer.setDragImage(img, 0, 0);
      } catch (_) {}
    } catch (err) { /* ignore */ }
  }

  return (
    <div className="me-left-panel">
      <h4>База знаний (перетащите на холст)</h4>
      <div className="me-section me-kb-list">
        {items.length === 0 && <div className="me-kb-empty">Нет элементов</div>}
        {items.map((it) => (
          <div key={it.id} className="me-kb-item" draggable onDragStart={(e) => onDragStart(e, it)}>
            <div className="me-kb-color" style={{ background: it.color || '#ddd' }} />
            <div className="me-kb-title">{it.title}</div>
          </div>
        ))}
      </div>

      <h4 style={{ marginTop: 12 }}>Controls</h4>
      <div className="me-section">
        <button className="tool" onClick={() => { try { emit('map-reset-view'); } catch (_) {} }}>Reset view</button>
        <button className="tool" onClick={() => { try { emit('map-clear-map'); } catch (_) {} }}>Clear map</button>
        <div style={{ marginTop: 8 }}>
          <label style={{ display: 'block', fontSize: 12, marginBottom: 6 }}>Background</label>
          <input ref={useRef<HTMLInputElement>(null)} type="file" accept="image/*" onChange={(e) => {
            const f = e.target.files && e.target.files[0];
            if (!f) return;
            const reader = new FileReader();
            reader.onload = (ev) => { try { emit('map-background-data', { dataUrl: String(ev.target?.result || '') }); } catch (_) {} };
            reader.readAsDataURL(f);
            e.currentTarget.value = '';
          }} />
        </div>
      </div>
    </div>
  );
}
