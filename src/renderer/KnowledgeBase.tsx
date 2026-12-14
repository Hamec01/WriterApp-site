// === src/renderer/KnowledgeBase.tsx ===
import React, { useEffect, useState, useRef } from "react";
import { showToast } from './components/Toast';
import eventBus, { EVENTS, subscribe } from "./utils/eventBus";
import "./KnowledgeBase.css";
import { loadKB, saveKB, KBItem as KBItemType, KBCategory } from "./services/knowledgeService";
import useEscClose from './hooks/useEscClose';
import CategoryAccordion from './components/CategoryAccordion';
import { useT, useTranslation } from './i18n/TranslationContext';

type LocalItem = KBItemType;

export default function KnowledgeBase({ bookName, openToItemId: openToItemIdProp }: { bookName: string; openToItemId?: string | null }) {
  const t = useT();
  const { language } = useTranslation();
  const isEn = language === 'en';
  const [items, setItems] = useState<LocalItem[]>([]);
  const [categories, setCategories] = useState<KBCategory[]>([]);
  const [newTerm, setNewTerm] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [newCategoryColor, setNewCategoryColor] = useState("#ffd700");
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>(undefined);
  const newTermRef = useRef<HTMLInputElement | null>(null);
  const [editingItem, setEditingItem] = useState<LocalItem | null>(null);
  const [viewingItem, setViewingItem] = useState<LocalItem | null>(null);
  const [relationTarget, setRelationTarget] = useState<string | undefined>(undefined);
  const [relationTypeInput, setRelationTypeInput] = useState<string>('relation');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxVisible, setLightboxVisible] = useState(false);
  const [accordionCommand, setAccordionCommand] = useState<'expand' | 'collapse' | null>(null);
  const [editingCategory, setEditingCategory] = useState<KBCategory | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState<string>('');
  const [editingCategoryColor, setEditingCategoryColor] = useState<string>('#ffd700');
  const [addTermModalOpen, setAddTermModalOpen] = useState<boolean>(false);
  const [openToItemId, setOpenToItemId] = useState<string | null>(null);

  // Accept external open requests via prop
  useEffect(() => {
    if (!openToItemIdProp) return;
    setOpenToItemId(openToItemIdProp);
    // clear after a short timeout so prop can be re-used
    const t = setTimeout(() => setOpenToItemId(null), 1200);
    return () => clearTimeout(t);
  }, [openToItemIdProp]);
  const [newVariant, setNewVariant] = useState<string>('');
  // in-memory cache for relPath -> dataURL to avoid re-reading assets repeatedly
  const previewCache = useRef<Record<string, string>>({});
  // helpers to safely get/set previews (avoid indexing with undefined)
  function getPreview(rel?: string) {
    return rel ? previewCache.current[rel] : undefined;
  }
  function setPreview(rel?: string, data?: string) {
    if (!rel) return;
    if (data === undefined) return;
    previewCache.current[rel] = data;
  }

  // clear transient accordion command after it's consumed
  useEffect(() => {
    if (!accordionCommand) return;
    const t = setTimeout(() => setAccordionCommand(null), 200);
    return () => clearTimeout(t);
  }, [accordionCommand]);

  // === Загрузка базы знаний ===
  useEffect(() => {
    (async () => {
      try {
        if (!bookName) return;
        const kb = await loadKB(bookName);
        // Load image previews for any items with images
        const itemsWithPreviews = await Promise.all(kb.items.map(async (item) => {
          if (item.image) {
            try {
              // use cache if available via helper
              const cached = getPreview(item.image);
              if (cached) return { ...item, imagePreview: cached };
              const readRes = await (window.api as any).invoke('read-asset', bookName, item.image);
                if (readRes.success) {
                // populate cache
                setPreview(item.image, readRes.data);
                return { ...item, imagePreview: readRes.data };
              }
            } catch (err) {
              console.error(`Failed to load preview for ${item.image}:`, err);
            }
          }
          return item;
        }));
        setItems(itemsWithPreviews || []);
        setCategories(kb.categories || []);
        // default selected category to first
        setSelectedCategory(kb.categories?.[0]?.id);
      } catch (err) {
        console.error("Ошибка выполнения readKnowledge:", err);
        setItems([]);
      }
    })();
  }, [bookName]);

  // Обновляем UI при внешних изменениях KB (например, когда термин добавляют из редактора)
  useEffect(() => {
    const unsub = subscribe(EVENTS.KB_UPDATED, (e: CustomEvent<any>) => {
      try {
        const kb = e.detail;
        if (!kb) return;
        // If we receive a full KB payload, merge cached previews instead of blindly
        // replacing items so transient imagePreview fields are preserved when possible.
        if (Array.isArray(kb.items)) {
          const incoming: LocalItem[] = kb.items || [];
          // First, merge any cached or in-memory previews into incoming items
          setItems((prev) => {
            const prevById = (prev || []).reduce<Record<string, any>>((acc, p) => { if (p && p.id) acc[p.id] = p; return acc; }, {} as Record<string, any>);
            const merged = incoming.map((it) => {
              // guard against undefined ids when using as object keys
              const id = it.id as string | undefined;
              const mem = id ? prevById[id] : undefined;
              const cached = getPreview(it.image);
              const preview = cached ?? (mem ? mem.imagePreview : undefined);
              return { ...it, ...(preview ? { imagePreview: preview } : {}) } as any;
            });
            return merged;
          });
          // Then, asynchronously ensure cache is populated for any items that have images
          // but no cached preview yet — read them and update state when available.
          (async () => {
            const toRead = incoming.filter(it => it.image && !getPreview(it.image));
            if (toRead.length === 0) return;
            await Promise.all(toRead.map(async (it) => {
              try {
                const r = await (window.api as any).invoke('read-asset', bookName, it.image);
                if (r && r.success) {
                  setPreview(it.image, r.data);
                  // update the specific item preview in state
                  setItems((prev) => (prev || []).map((p) => p.id === it.id ? { ...p, imagePreview: r.data } : p));
                }
              } catch (err) { /* ignore per-item */ }
            }));
          })();
        }
        if (Array.isArray(kb.categories)) setCategories(kb.categories);
      } catch (err) {
        console.warn('[KnowledgeBase] failed to apply KB_UPDATED event', err);
      }
    });
    return () => unsub();
  }, []);

  async function openFullImage(relPath: string | undefined) {
    if (!relPath || !bookName) return;
    try {
      const readRes = await (window.api as any).invoke('read-asset', bookName, relPath);
      if (readRes.success) {
        setLightboxUrl(readRes.data);
        setLightboxVisible(true);
      } else {
        console.error('read-asset failed:', readRes.error);
      }
    } catch (err) {
      console.error('read-asset error', err);
    }
  }
  // close modal with Esc
  useEscClose(() => {
    if (editingItem) closeEdit();
    if (lightboxVisible) { setLightboxVisible(false); setLightboxUrl(null); }
  });

  // === Сохранение базы знаний ===
  async function doSaveKB(updatedItems: LocalItem[], updatedCats?: KBCategory[]) {
    if (!bookName) return;
    const toSave = { items: updatedItems, categories: updatedCats ?? categories };
    console.log("[KnowledgeBase] saving KB for book:", bookName, toSave);
    try {
      // saveKB now returns normalized KBData so we can update UI immediately
      const kb = await saveKB(bookName, toSave);
      setItems(kb.items || []);
      setCategories(kb.categories || []);
      // ensure other parts of the app are notified
      eventBus.dispatchEvent(new CustomEvent(EVENTS.KB_UPDATED, { detail: kb }));
      console.log("[KnowledgeBase] saved and updated local state, kb:", kb);
      return kb;
    } catch (err) {
      console.error("[KnowledgeBase] saveKB failed:", err);
      throw err;
    }
  }

  // === Добавление нового термина ===
  async function addTerm(catId?: string) {
    if (!newTerm.trim()) return;
    const assignedCategory = catId ?? selectedCategory ?? (newCategory || undefined);
    const newItem: LocalItem = {
      id: Date.now().toString(),
      type: 'term',
      title: newTerm.trim(),
      category: assignedCategory || undefined,
      color: undefined,
      aliases: [],
    } as LocalItem;
    console.log("[KnowledgeBase] addTerm -> newItem:", newItem, "current items:", items);
    // prepare new items list and optimistic update so user sees the term immediately
    const newItems = [...items, newItem];
    try {
      setItems(newItems);
      const kb = await doSaveKB(newItems);
      console.log("[KnowledgeBase] addTerm saved, kb items count:", kb ? kb.items?.length : '(no kb returned)');
    } catch (err) {
      console.error("[KnowledgeBase] addTerm error:", err);
      // on error, reload KB to ensure UI consistency
      try {
        const reloaded = await loadKB(bookName);
        setItems(reloaded.items || []);
      } catch (e) { console.error('reload after addTerm failed', e); }
    }
    setNewTerm("");
    setNewCategory("");
  }

  // === Удаление термина ===
  async function deleteTerm(id?: string) {
    if (!id) return;
    await doSaveKB(items.filter((i) => i.id !== id));
  }

  async function addCategory() {
    if (!newCategory.trim()) return;
    const name = newCategory.trim();
    const cat: KBCategory = { id: undefined, name, color: newCategoryColor };
    const updated = [...categories, cat];
    try {
      const kb = await doSaveKB(items, updated);
      // doSaveKB updates local state; ensure newly created category becomes selected
      const created = (kb as any)?.categories?.find((c: KBCategory) => c.name === name);
      if (created && created.id) setSelectedCategory(created.id);
    } catch (err) {
      console.error('[KnowledgeBase] addCategory failed:', err);
    }
    setNewCategory("");
    setNewCategoryColor("#ffd700");
  }

  async function deleteCategory(id?: string) {
    if (!id) return;
    const updatedCats = categories.filter((c) => c.id !== id);
    // detach category from items
    const updatedItems = items.map((it) => (it.category === id ? { ...it, category: undefined } : it));
    await doSaveKB(updatedItems, updatedCats);
  }

  // === Edit modal handlers ===
  function openEdit(item: LocalItem) {
    // request accordion to open and scroll to this item
    if (item && item.id) {
      setOpenToItemId(item.id);
      // clear after a short timeout to avoid repeated scrolling
      setTimeout(() => setOpenToItemId(null), 1200);
    }
    setEditingItem({ ...item });
  }

  function closeEdit() {
    setEditingItem(null);
  }

  async function saveEdit() {
    if (!editingItem) return;
  let updated = items.map((it) => (it.id === editingItem.id ? editingItem : it));
    // if image is a File object (temporary), upload it
    if ((editingItem as any)._file && editingItem.id) {
      const file = (editingItem as any)._file as File;
      try {
        const resizedDataUrl = await resizeImage(file, 512);
        // strip header handled in main
        const res = await (window.api as any).saveAsset(bookName, file.name, resizedDataUrl);
          if (res.success) {
          // res.data is { rel, url }
          const payload = res.data;
          // store relative path in KB (so JSON stays small)
          editingItem.image = payload.rel;
          // update local items list to include the new image immediately
          updated = items.map((it) => (it.id === editingItem.id ? { ...editingItem } : it));
          setItems(updated);
          // fetch data URL for preview and store in temporary field
          try {
            const readRes = await (window.api as any).invoke("read-asset", bookName, payload.rel);
            if (readRes.success) {
                (editingItem as any).imagePreview = readRes.data;
                // cache preview for future merges
                try { setPreview(payload?.rel, readRes.data); } catch(_) {}
              // update items so list thumbnails show immediately
              setItems((prev) => prev.map((it) => (it.id === editingItem.id ? { ...editingItem } : it)));
            }
          } catch (err) {
            console.error("read-asset failed", err);
            try { showToast({ message: isEn ? 'Failed to load saved image for preview' : 'Не удалось получить сохранённое изображение для превью', type: 'error' }); } catch(_) {}
          }
        } else {
          console.error("saveAsset failed:", res.error);
          try { showToast({ message: isEn ? `Failed to save image: ${res.error || ''}` : `Ошибка при сохранении изображения: ${res.error || ''}`, type: 'error' }); } catch(_) {}
        }
      } catch (err) {
        console.error("Ошибка загрузки файла:", err);
        try { showToast({ message: isEn ? 'Image upload failed' : 'Ошибка загрузки изображения', type: 'error' }); } catch(_) {}
      }
    }

    try {
      const kb = await doSaveKB(updated);
      // After saving KB, normalized KB items come from disk and do not include transient
      // `imagePreview` fields. Re-read assets for items that have `image` and merge
      // previews into the items state so thumbnails remain visible for all entries.
      if (!kb) {
        // nothing to merge; reapply editingItem preview as a best-effort
        if ((editingItem as any).imagePreview) {
          setItems((prev) => (prev || []).map((it) => (it.id === editingItem.id ? { ...it, imagePreview: (editingItem as any).imagePreview } : it)));
        }
      } else {
        try {
          const itemsArray = kb.items || [];
          // narrow to items that definitely have an id and an image
          const itemsWithImages = itemsArray.filter((it): it is LocalItem & { id: string } => !!it.image && !!it.id);
          const reads = await Promise.all(itemsWithImages.map(async (it) => {
            try {
              const r = await (window.api as any).invoke('read-asset', bookName, it.image);
              if (r && r.success) return { id: it.id, data: r.data };
            } catch (e) { /* ignore per-item */ }
            return { id: it.id, data: null };
          }));
          const previewMap: Record<string, string | null> = {};
          for (const r of reads) previewMap[r.id] = r.data;

          // merge previews into kb.items; prefer freshly-read previews, otherwise keep any in-memory preview
          setItems((prev) => itemsArray.map((it) => {
            const inMem = prev?.find(p => p.id === it.id) as any;
            const memPreview = inMem ? inMem.imagePreview : undefined;
            const id = it.id as string | undefined;
            const preview = id ? (previewMap[id] ?? memPreview) : memPreview;
            return { ...it, ...(preview ? { imagePreview: preview } : {}) } as any;
          }));
        } catch (e) {
          // fallback: if batch read failed, at least reapply editingItem's preview if exists
          if ((editingItem as any).imagePreview) {
            setItems((prev) => (prev || []).map((it) => (it.id === editingItem.id ? { ...it, imagePreview: (editingItem as any).imagePreview } : it)));
          }
        }
      }
      try { showToast({ message: isEn ? 'Saved' : 'Сохранено', type: 'success' }); } catch(_) {}
    } catch (err) {
      console.error('Failed to save knowledge JSON', err);
      try { showToast({ message: isEn ? 'Failed to save knowledge data' : 'Не удалось сохранить данные', type: 'error' }); } catch(_) {}
    }
    closeEdit();
  }

  function addRelation() {
    if (!editingItem || !relationTarget) return;
    const relType = (relationTypeInput && relationTypeInput.trim()) ? relationTypeInput.trim() : 'relation';
    const rel = { type: relType, targetId: relationTarget };
    editingItem.relations = [...(editingItem.relations || []), rel];
    setEditingItem({ ...editingItem });
    // reset input for next relation
    setRelationTypeInput('relation');
  }

  function removeRelation(idx: number) {
    if (!editingItem) return;
    editingItem.relations = (editingItem.relations || []).filter((_, i) => i !== idx);
    setEditingItem({ ...editingItem });
  }

  // build a simple relation chain starting from an item following the first relation link
  function buildRelationChain(start: LocalItem | null, maxDepth = 4) {
    const chain: LocalItem[] = [];
    if (!start) return chain;
    const seen = new Set<string>();
    let cur: LocalItem | undefined = start;
    while (cur && chain.length < maxDepth) {
      if (!cur.id) break;
      if (seen.has(cur.id)) break;
      chain.push(cur);
      seen.add(cur.id);
  const rel: { type?: string; targetId?: string } | undefined = (cur.relations || [])[0];
  if (!rel || !rel.targetId) break;
  const next: LocalItem | undefined = items.find((it) => it.id === rel.targetId);
      if (!next) break;
      cur = next;
    }
    return chain;
  }

  function onFileSelected(f?: File) {
    if (!editingItem) return;
    // store file temporarily on the item for upload during save
    (editingItem as any)._file = f;
    // create an immediate client-side preview (resized) so user sees result instantly
    if (f) {
      resizeImage(f, 512).then((dataUrl) => {
        try {
          (editingItem as any).imagePreview = dataUrl;
          setEditingItem({ ...editingItem });
          setItems((prev) => prev.map((it) => (it.id === editingItem.id ? { ...editingItem } : it)));
        } catch (_) {}
      }).catch((err) => console.warn('preview resize failed', err));
    } else {
      setEditingItem({ ...editingItem });
    }
  }

  async function saveImageFromUrl(url: string) {
    if (!editingItem || !bookName) return;
    try {
      showToast({ message: isEn ? 'Downloading image...' : 'Скачивание изображения...', type: 'info' });
      const res = await (window.api as any).saveAssetFromUrl(bookName, url);
      if (res && res.success) {
        const payload = res.data;
        editingItem.image = payload.rel;
        // update items immediately
        setItems((prev) => prev.map((it) => (it.id === editingItem.id ? { ...editingItem } : it)));
        try {
          const readRes = await (window.api as any).invoke('read-asset', bookName, payload.rel);
          if (readRes.success) {
              (editingItem as any).imagePreview = readRes.data;
              try { setPreview(payload?.rel, readRes.data); } catch(_) {}
              setItems((prev) => prev.map((it) => (it.id === editingItem.id ? { ...editingItem } : it)));
              setEditingItem({ ...editingItem });
          }
        } catch (e) { console.error('read-asset failed after saveAssetFromUrl', e); }
        showToast({ message: isEn ? 'Image saved' : 'Изображение сохранено', type: 'success' });
      } else {
        showToast({ message: isEn ? `Failed to download image: ${res?.error || ''}` : `Ошибка при скачивании изображения: ${res?.error || ''}`, type: 'error' });
      }
    } catch (err) {
      console.error('saveImageFromUrl error', err);
      showToast({ message: isEn ? 'Failed to download image' : 'Ошибка при скачивании изображения', type: 'error' });
    }
  }

  function readFileAsBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        resolve(String(fr.result));
      };
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  function resizeImage(file: File, maxSize: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const fr = new FileReader();
      fr.onload = () => {
        img.onload = () => {
          let { width, height } = img;
          if (width > maxSize || height > maxSize) {
            const ratio = Math.min(maxSize / width, maxSize / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return reject(new Error('Canvas unsupported'));
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
          resolve(dataUrl);
        };
        img.onerror = reject;
        img.src = String(fr.result);
      };
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  // === Переключение подсветки ===
  // Highlight toggle moved to StatusBar to keep UI global

  // === UI ===
  return (
    <div id="kb-panel" className="knowledge-base" style={{ width: '100%' }}>
      {/* Переключатель подсветки перенесён в StatusBar */}

      {/* Добавление термина */}
      <div style={{ marginTop: 12 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
          <input
            ref={newTermRef}
            type="text"
            value={newTerm}
            placeholder={isEn ? t("knowledgeBase.enterTerm") : 'Введите термин'}
            onChange={(e) => setNewTerm(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTerm(); } }}
            style={{ flex: 1 }}
          />
          <select value={selectedCategory} onChange={(e) => setSelectedCategory(e.target.value)} style={{ minWidth: 100 }}>
            <option value="">{isEn ? t('knowledgeBase.noCategories') : 'Без категории'}</option>
            {categories.map((c) => (
              <option key={c.id || c.name} value={c.id ?? ''}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <button id="kb-add-term-button" onClick={() => addTerm()} style={{ width: '100%', padding: '8px', background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 4 }}>
          {isEn ? `➕ ${t('knowledgeBase.addTerm')}` : '➕ Добавить термин'}
        </button>
      </div>

      {/* Управление категориями */}
      <div style={{ marginTop: 12 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
          <input
            type="text"
            value={newCategory}
            placeholder={isEn ? t("knowledgeBase.newCategory") : 'Новая категория'}
            onChange={(e) => setNewCategory(e.target.value)}
            style={{ flex: 1 }}
          />
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="color" value={newCategoryColor} onChange={(e) => setNewCategoryColor(e.target.value)} style={{ width: 36, height: 36 }} />
          <button onClick={addCategory} style={{ flex: 1, padding: '8px', background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 4 }}>
            {isEn ? t('knowledgeBase.add') : '+ Добавить'}
          </button>
        </div>
      </div>

      {/* Collapsible categories */}
      <div style={{ marginTop: 8 }}>
        {categories.length === 0 ? (
          <div style={{ opacity: 0.7, marginTop: 6 }}>{isEn ? t('knowledgeBase.noCategories') : 'Категорий нет'}</div>
        ) : (
          <div style={{ marginTop: 6 }}>
            {/* persistent open state */}
            {/* build mapping of items by category */}
            {/** We'll render each category as collapsible */}
            {(() => {
              // prepare helper data
              const openKey = `kb_open_${bookName}`;
              // ensure we have a state for open categories
              return categories.map((c) => null);
            })()}
            {/* Render categories */}
            {categories.map((c) => {
              const key = c.id || c.name;
              return null;
            })}
          </div>
        )}
      </div>

      {/* Collapsible categories list (detailed) */}
      <div style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
          <button onClick={() => setAccordionCommand('expand')} className="kb-add-button">{isEn ? t('knowledgeBase.expandAll') : 'Развернуть все'}</button>
          <button onClick={() => setAccordionCommand('collapse')} style={{ padding: '6px 10px' }}>{isEn ? t('knowledgeBase.collapseAll') : 'Свернуть все'}</button>
        </div>
            <CategoryAccordion
              categories={categories}
              items={items}
              bookName={bookName}
              onEdit={openEdit}
              onDelete={deleteTerm}
              onOpenImage={openFullImage}
              onView={(it) => { try { setViewingItem(it); } catch(_) {} }}
              onDeleteCategory={async (id?: string) => { if (id) await deleteCategory(id); }}
              onEditCategory={(cat) => {
                // open internal modal for editing category
                setEditingCategory(cat);
                setEditingCategoryName(cat.name || '');
                setEditingCategoryColor(cat.color || '#ffd700');
              }}
              onAddTermToCategory={(id?: string) => {
                // open add-term modal for explicit add flow
                try {
                  console.log('[KnowledgeBase] onAddTermToCategory ->', id);
                  setSelectedCategory(id);
                  setNewTerm('');
                  setAddTermModalOpen(true);
                } catch (e) { console.warn('onAddTermToCategory failed', e); }
              }}
              expandCommand={accordionCommand}
              openToItemId={openToItemId}
            />
      </div>
      {/* Edit modal */}
      {editingItem && (
        <div className="modal-overlay" style={{ position: 'fixed', left:0, top:0, right:0, bottom:0, background:'rgba(0,0,0,0.3)', display:'flex', alignItems:'center', justifyContent:'center' }}>
    <div className="modal" style={{ background:'var(--panel-bg)', color:'var(--text-color)', border:'1px solid var(--panel-border)', padding: 16, width: 860, borderRadius: 8, position: 'relative' }} onClick={(e)=>e.stopPropagation()}>
            <button
                aria-label={isEn ? t("textEditor.close") : 'Закрыть'}
              onClick={closeEdit}
              style={{
                position: 'absolute',
                right: 8,
                top: 8,
                border: 'none',
                background: 'transparent',
                fontSize: 20,
                cursor: 'pointer',
                padding: 4,
                lineHeight: '1'
              }}
            >
              ×
            </button>
            <h3>{isEn ? (t('knowledgeBase.editItem') || 'Edit: {name}').replace('{name}', ((editingItem as any).title || (editingItem as any).term || '')) : `Редактировать: ${(editingItem as any).title || (editingItem as any).term}`}</h3>
            {/* Relation breadcrumbs (chain) */}
            {(() => {
              const chain = buildRelationChain(editingItem, 4);
              if (!chain || chain.length === 0) return null;
              return (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  {chain.map((it, i) => {
                    const name = (it as any).title || (it as any).term || it.id || '—';
                    const isLast = i === chain.length - 1;
                    return (
                      <React.Fragment key={it.id || i}>
                        <button
                          onClick={() => { openEdit(it); showToast({ message: isEn ? (t('knowledgeBase.opened') || 'Opened: {name}').replace('{name}', name) : `Открыт: ${name}`, type: 'info' }); }}
                          title={isEn ? (t('knowledgeBase.openTitle') || 'Open {name}').replace('{name}', name) : `Открыть ${name}`}
                          style={{
                            background: isLast ? 'var(--accent)' : 'transparent',
                            color: isLast ? '#fff' : 'var(--accent)',
                            border: 'none',
                            padding: '6px 10px',
                            borderRadius: 4,
                            cursor: 'pointer',
                            textDecoration: isLast ? 'none' : 'underline'
                          }}
                        >
                          {name}
                        </button>
                        {!isLast && (
                          (() => {
                            // find relation type from it -> next
                            const next = chain[i+1];
                            const rel = (it.relations || []).find((r: any) => r.targetId === next.id);
                            const relLabel = rel && rel.type ? rel.type : '→';
                            return (
                              <span title={rel && rel.type ? `Тип: ${rel.type}` : ''} style={{ color: 'var(--muted-text, #666)' }}>{relLabel}</span>
                            );
                          })()
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              );
            })()}
            <div style={{ display:'flex', gap: 12 }}>
              <div style={{ flex: 1 }}>
                <label>{isEn ? t('knowledgeBase.itemName') : 'Название'}</label>
                <input type="text" value={(editingItem as any).title} onChange={(e)=>{ editingItem.title = e.target.value; setEditingItem({...editingItem}); }} style={{ width:'100%' }} />
                  <label>{isEn ? t('knowledgeBase.categoryName') : 'Категория'}</label>
                <select value={(editingItem as any).category || ''} onChange={(e)=>{ editingItem.category = e.target.value; setEditingItem({...editingItem}); }}>
                  <option value="">{isEn ? t('knowledgeBase.noCategories') : 'Без категории'}</option>
                  {categories.map(c=>(<option key={c.id} value={c.id}>{c.name}</option>))}
                </select>
                <label>{isEn ? t('knowledgeBase.description') : 'Описание'}</label>
                <textarea value={editingItem.description || ''} onChange={(e)=>{ editingItem.description = e.target.value; setEditingItem({...editingItem}); }} style={{ width:'100%', minHeight: 120 }} />
                <label style={{ marginTop: 8 }}>{isEn ? t('knowledgeBase.aliases') : 'Алиасы / Доп. формы'}</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                  <input value={newVariant} onChange={(e)=>setNewVariant(e.target.value)} placeholder={isEn ? t('knowledgeBase.addVariantPlaceholder') : 'Добавить форму (например: Арталонец)'} style={{ flex: 1 }} />
                  <button onClick={async () => {
                    if (!editingItem) return;
                    const v = (newVariant || '').trim();
                    if (!v) return;
                    const updatedItem = { ...editingItem, aliases: Array.from(new Set([...(editingItem.aliases || []), v])) } as LocalItem;
                    setEditingItem(updatedItem);
                    const updatedItems = items.map(it => it.id === updatedItem.id ? updatedItem : it);
                    try {
                      await doSaveKB(updatedItems);
                      showToast({ message: isEn ? (t('knowledgeBase.variantAdded') || 'Added variant: {name}').replace('{name}', v) : `Добавлена форма: ${v}`, type: 'success' });
                      setNewVariant('');
                    } catch (err) {
                      console.error('Failed to save variant', err);
                      showToast({ message: isEn ? (t('knowledgeBase.variantAddError') || 'Failed to add variant. See console.') : 'Ошибка при добавлении формы. Смотрите консоль.', type: 'error' });
                      // reload to keep UI consistent
                      try { const re = await loadKB(bookName); setItems(re.items || []); } catch(_){}
                    }
                  }} style={{ padding: '6px 10px', background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 4 }}>{isEn ? t('knowledgeBase.addVariantButton') : 'Добавить форму'}</button>
                </div>
                <div style={{ marginBottom: 8 }}>
                  {(editingItem.aliases || []).map((a, i) => (
                    <span
                      key={i}
                      style={{
                        display:'inline-block',
                        background:'color-mix(in srgb, var(--panel-bg) 85%, var(--text-color) 15%)',
                        padding:'4px 8px',
                        borderRadius:6,
                        marginRight:6
                      }}
                    >{a}</span>
                  ))}
                </div>
              </div>
              <div style={{ width: 300 }}>
                <label>{isEn ? t('knowledgeBase.image') : 'Изображение'}</label>
                <div style={{ marginBottom: 8 }}>
                  {editingItem.image ? (
                    <img
                      src={(editingItem as any).imagePreview || ''}
                      style={{ width: '100%', height: 100, objectFit: 'cover' }}
                      onDoubleClick={() => openFullImage((editingItem as any).image)}
                    />
                  ) : (
                    <div style={{ width: '100%', height: 100, background:'color-mix(in srgb, var(--panel-bg) 88%, var(--text-color) 12%)' }} />
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="file" accept="image/*" onChange={(e)=>{ const f = e.target.files?.[0]; if(f) onFileSelected(f); }} />
                </div>
                <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input placeholder={isEn ? 'Image URL (http...)' : 'URL изображения (http...)'} style={{ flex: 1 }} onKeyDown={async (e) => { if (e.key === 'Enter') { e.preventDefault(); const v = (e.target as HTMLInputElement).value.trim(); if (v) await saveImageFromUrl(v); } }} id="kb-image-url-input" />
                  <button onClick={async () => { const el = document.getElementById('kb-image-url-input') as HTMLInputElement | null; const v = el ? el.value.trim() : ''; if (v) await saveImageFromUrl(v); }} style={{ padding: '6px 8px' }}>{isEn ? 'Add by URL' : 'Добавить по URL'}</button>
                </div>
              </div>
            </div>

            <div style={{ marginTop: 12 }}>
              <label>{isEn ? t('knowledgeBase.relations') : 'Связи'}</label>
              <div style={{ display:'flex', gap:8, alignItems:'center', marginBottom: 8 }}>
                <select value={relationTarget || ''} onChange={(e)=>setRelationTarget(e.target.value)} style={{ flex: 1 }}>
                  <option value="">{isEn ? t('knowledgeBase.chooseTerm') : 'Выберите термин'}</option>
                  {items.filter(i=>i.id !== editingItem.id).map(it=> (
                    <option key={it.id} value={it.id}>{(it as any).title || (it as any).term}</option>
                  ))}
                </select>
                  <input
                  type="text"
                  placeholder={isEn ? t("knowledgeBase.connectionType") : 'Тип связи'}
                  value={relationTypeInput}
                  onChange={(e)=>setRelationTypeInput(e.target.value)}
                  style={{ width: 140, padding: '6px 8px' }}
                />
                <button onClick={addRelation}>{isEn ? t('knowledgeBase.addRelation') : 'Добавить связь'}</button>
              </div>
              <div>
                {(editingItem.relations || []).map((r, idx)=> {
                  const target = items.find(it => it.id === r.targetId);
                  return (
                    <div key={idx} style={{ display:'flex', gap:8, alignItems:'center', marginBottom:6 }}>
                      <div style={{ flex:1, display:'flex', alignItems:'center', gap:8 }}>
                        <strong style={{ color: 'var(--muted-text, #666)' }}>{r.type}</strong>
                        <span>→</span>
                        {target ? (
                          <button
                            onClick={(e) => { e.stopPropagation(); openEdit(target); }}
                            style={{ background: 'transparent', border: 'none', color: 'var(--accent)', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}
                            title={isEn ? (t('knowledgeBase.openTitle') || 'Open {name}').replace('{name}', ((target as any).title || (target as any).term)) : `Открыть: ${(target as any).title || (target as any).term}`}
                          >
                            {(target as any).title || (target as any).term}
                          </button>
                        ) : (
                          <span style={{ color: 'var(--text-color)' }}>{r.targetId}</span>
                        )}
                      </div>
                      <button onClick={()=>removeRelation(idx)}>{isEn ? t('buttons.delete') : 'Удалить'}</button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ display:'flex', gap:8, justifyContent:'flex-end', marginTop: 12 }}>
              <button onClick={closeEdit}>{isEn ? t('buttons.cancel') : 'Отмена'}</button>
              <button onClick={saveEdit} style={{ padding:'6px 12px', background:'var(--accent)', color:'#fff' }}>{isEn ? t('buttons.save') : 'Сохранить'}</button>
            </div>
          </div>
        </div>
      )}
          {/* Read-only viewer modal (opened by clicking title or thumbnail) */}
          {viewingItem && (
            <div className="modal-overlay" style={{ position: 'fixed', left:0, top:0, right:0, bottom:0, background:'rgba(0,0,0,0.3)', display:'flex', alignItems:'center', justifyContent:'center' }} onClick={() => setViewingItem(null)}>
              <div className="modal" style={{ background:'var(--panel-bg)', color:'var(--text-color)', border:'1px solid var(--panel-border)', padding: 18, width: 760, maxWidth: '94%', maxHeight: '90vh', overflow: 'auto', borderRadius: 8, position: 'relative' }} onClick={(e)=>e.stopPropagation()}>
                <button aria-label={isEn ? t("textEditor.close") : 'Закрыть'} onClick={() => setViewingItem(null)} style={{ position: 'absolute', right: 8, top: 8, border: 'none', background: 'transparent', fontSize: 20, cursor: 'pointer', padding: 4, lineHeight: '1' }}>×</button>
                <h3 style={{ marginTop: 0 }}>{(viewingItem as any).title || (viewingItem as any).term}</h3>
                <div style={{ display: 'flex', gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ marginBottom: 8, color: 'var(--muted-text)' }}>{(() => {
                      // Show human-friendly category name when possible; fall back to raw id
                      try {
                        const catId = (viewingItem as any).category;
                        if (!catId) return '';
                        const found = categories.find(c => c.id === catId);
                        return found ? found.name : String(catId).replace(/^cat-/, '');
                      } catch (_) { return (viewingItem as any).category || ''; }
                    })()}</div>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{viewingItem.description || ''}</div>
                  </div>
                  <div style={{ width: 180 }}>
                    {viewingItem.image ? (
                      <img src={(viewingItem as any).imagePreview || ''} style={{ width: '100%', height: 140, objectFit: 'cover', borderRadius: 6 }} />
                    ) : (
                      <div style={{ width: '100%', height: 140, background:'color-mix(in srgb, var(--panel-bg) 88%, var(--text-color) 12%)', borderRadius:6 }} />
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
                  <button onClick={() => setViewingItem(null)}>{isEn ? t('buttons.close') : 'Закрыть'}</button>
                </div>
              </div>
            </div>
          )}
      {/* Category edit modal */}
      {editingCategory && (
        <div className="modal-overlay" style={{ position: 'fixed', left:0, top:0, right:0, bottom:0, background:'rgba(0,0,0,0.3)', display:'flex', alignItems:'center', justifyContent:'center' }}>
          <div className="modal" style={{ background:'var(--panel-bg)', color:'var(--text-color)', border:'1px solid var(--panel-border)', padding: 16, width: 420, borderRadius: 8, position: 'relative' }} onClick={(e)=>e.stopPropagation()}>
            <button
              aria-label={isEn ? t("textEditor.close") : 'Закрыть'}
              onClick={() => setEditingCategory(null)}
              style={{ position: 'absolute', right: 8, top: 8, border: 'none', background: 'transparent', fontSize: 20, cursor: 'pointer', padding: 4, lineHeight: '1' }}
            >
              ×
            </button>
            <h3>{isEn ? t('knowledgeBase.editCategory') : 'Редактировать категорию'}</h3>
            <label>{isEn ? t('knowledgeBase.categoryName') : 'Название'}</label>
            <input type="text" value={editingCategoryName} onChange={(e)=>setEditingCategoryName(e.target.value)} style={{ width:'100%', marginBottom:8 }} />
            <label>{isEn ? t('knowledgeBase.colorLabel') : 'Цвет'}</label>
            <input type="color" value={editingCategoryColor} onChange={(e)=>setEditingCategoryColor(e.target.value)} style={{ display:'block', marginBottom:12 }} />
            <div style={{ display:'flex', gap:8, justifyContent:'flex-end' }}>
              <button onClick={() => setEditingCategory(null)}>{isEn ? t('buttons.cancel') : 'Отмена'}</button>
              <button onClick={async () => {
                if (!editingCategory) return;
                const updatedCats = categories.map(c => c.id === editingCategory.id ? { ...c, name: editingCategoryName.trim() || c.name, color: editingCategoryColor } : c);
                try {
                  await doSaveKB(items, updatedCats);
                } catch (err) {
                  console.error('Failed to save category edit', err);
                }
                setEditingCategory(null);
              }} style={{ padding:'6px 12px', background:'var(--accent)', color:'#fff' }}>{isEn ? t('buttons.save') : 'Сохранить'}</button>
            </div>
          </div>
        </div>
      )}
      {/* Add-term modal */}
      {addTermModalOpen && (
        <div className="modal-overlay" style={{ position: 'fixed', left:0, top:0, right:0, bottom:0, background:'rgba(0,0,0,0.3)', display:'flex', alignItems:'center', justifyContent:'center' }} onClick={() => setAddTermModalOpen(false)}>
          <div className="modal" style={{ background:'var(--panel-bg)', color:'var(--text-color)', border:'1px solid var(--panel-border)', padding: 16, width: 520, borderRadius: 8, position: 'relative' }} onClick={(e)=>e.stopPropagation()}>
            <button aria-label={isEn ? t("textEditor.close") : 'Закрыть'} onClick={() => setAddTermModalOpen(false)} style={{ position: 'absolute', right: 8, top: 8, border: 'none', background: 'transparent', fontSize: 20, cursor: 'pointer', padding: 4, lineHeight: '1' }}>×</button>
            <h3>{isEn ? t('knowledgeBase.addTerm') : 'Добавить термин'}</h3>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
              <input ref={newTermRef} placeholder={isEn ? t("knowledgeBase.term") : 'Термин'} value={newTerm} onChange={(e)=>setNewTerm(e.target.value)} style={{ flex: 1 }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (async () => { await addTerm(); setAddTermModalOpen(false); })(); } }} />
               <select value={selectedCategory || ''} onChange={(e)=>setSelectedCategory(e.target.value)}>
                <option value="">{isEn ? t('knowledgeBase.noCategories') : 'Без категории'}</option>
                {categories.map(c=> (<option key={c.id} value={c.id}>{c.name}</option>))}
              </select>
            </div>
            <div style={{ display:'flex', gap:8, justifyContent:'flex-end', marginTop: 12 }}>
              <button onClick={() => setAddTermModalOpen(false)}>{isEn ? t('buttons.cancel') : 'Отмена'}</button>
              <button onClick={async () => { await addTerm(); setAddTermModalOpen(false); }} style={{ padding:'6px 12px', background:'var(--accent)', color:'#fff' }}>{isEn ? t('knowledgeBase.add') : 'Добавить'}</button>
            </div>
          </div>
        </div>
      )}
      {/* Lightbox modal for full-size image */}
      {lightboxVisible && lightboxUrl && (
        <div
          style={{
            position: 'fixed',
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.85)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
          }}
          onClick={() => { setLightboxVisible(false); setLightboxUrl(null); }}
        >
          <img src={lightboxUrl} style={{ maxWidth: '95%', maxHeight: '95%', boxShadow: '0 8px 40px rgba(0,0,0,0.6)' }} />
        </div>
      )}
    </div>
  );
}
