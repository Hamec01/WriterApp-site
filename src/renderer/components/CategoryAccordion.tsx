import React from 'react';
import { useContextMenu } from '../contexts/ContextMenuProvider';
import { buildKBCategoryMenu, buildKBItemMenu } from '../utils/contextMenus';
import { KBCategory, KBItem as KBItemType } from '../services/knowledgeService';
import { useT, useTranslation } from '../i18n/TranslationContext';
// Removed virtualization to allow full expansion without inner scrollbars

type LocalItem = KBItemType;

export default function CategoryAccordion({
  categories,
  items,
  bookName,
  onEdit,
  onDelete,
  onOpenImage,
  onView,
  onDeleteCategory,
  onEditCategory,
  onAddTermToCategory,
  expandCommand,
  openToItemId,
}: {
  categories: KBCategory[];
  items: LocalItem[];
  bookName: string;
  onEdit: (it: LocalItem) => void;
  onDelete: (id?: string) => void;
  onOpenImage: (rel?: string) => void;
  onView?: (it: LocalItem) => void;
  onDeleteCategory?: (id?: string) => void;
  onEditCategory?: (cat: KBCategory) => void;
  onAddTermToCategory?: (id?: string) => void;
  expandCommand?: 'expand' | 'collapse' | null;
  openToItemId?: string | null;
}) {
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();
  const t = useT();
  const { language } = useTranslation();
  const isEn = language === 'en';
  const listRefs = React.useRef<Record<string, any>>({});
  const storageKey = `kb_open_${bookName}`;
  const [openMap, setOpenMap] = React.useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  });

  // respond to external expand/collapse commands
  React.useEffect(() => {
    if (!expandCommand) return;
    if (expandCommand === 'expand') {
      const newMap: Record<string, boolean> = {};
      // include uncategorized key as well
      categories.forEach((c) => { newMap[c.id || c.name] = true; });
      newMap['__uncat'] = true;
      setOpenMap(newMap);
    } else if (expandCommand === 'collapse') {
      setOpenMap({});
    }
  }, [expandCommand]);

  React.useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(openMap));
    } catch (e) {}
  }, [openMap, storageKey]);

  // respond to external request to open and scroll to specific item
  React.useEffect(() => {
    if (!openToItemId) return;
    // find item and its category
    const target = items.find((it) => it.id === openToItemId);
    const key = target ? (target.category || '__uncat') : null;
    const openKey = key === '__uncat' ? '__uncat' : key;
    if (openKey) {
      setOpenMap((prev) => ({ ...prev, [openKey as string]: true }));
    }

    // scroll into view after the layout updates
    setTimeout(() => {
      try {
        // build category items array to compute index
        const catItems = openKey === '__uncat' ? items.filter((it) => !it.category) : items.filter((it) => it.category === openKey || it.category === openKey);
        const idx = catItems.findIndex((it) => it.id === openToItemId);
        if (catItems.length > 50) {
          // virtualized list — use react-window API
          const listRef = listRefs.current[openKey as string];
          if (listRef && typeof listRef.scrollToItem === 'function' && idx >= 0) {
            try {
              listRef.scrollToItem(idx, 'center');
            } catch (e) { /* ignore */ }
            // after scroll, try to find DOM node and highlight
            setTimeout(() => {
              const el = rootRef.current ? rootRef.current.querySelector(`#kb-item-${openToItemId}`) as HTMLElement | null : document.getElementById(`kb-item-${openToItemId}`);
              if (el) {
                el.classList.add('kb-item-highlight');
                setTimeout(() => el.classList.remove('kb-item-highlight'), 900);
              }
            }, 120);
            return;
          }
        }

        const el = rootRef.current ? rootRef.current.querySelector(`#kb-item-${openToItemId}`) as HTMLElement | null : document.getElementById(`kb-item-${openToItemId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.add('kb-item-highlight');
          setTimeout(() => el.classList.remove('kb-item-highlight'), 900);
        }
      } catch (e) { /* ignore */ }
    }, 120);
  }, [openToItemId, items]);

  // build synthetic uncategorized category
  const uncategorizedItems = items.filter((it) => !it.category);
  const allCats = [{ id: '__uncat', name: isEn ? t('knowledgeBase.uncategorized') : 'Без категории', color: 'color-mix(in srgb, var(--panel-bg) 90%, var(--text-color) 10%)' }, ...categories];

  return (
    <div className="kb-accordion" ref={rootRef}>
      {allCats.map((c, idx) => {
        // catKey is the stable logical key used in openMap and data lookup
        const catKey = c.id || c.name;
        // uniqueKey is a stable React key that will not collide even if multiple
        // categories lack an id or share the same name — include the index as
        // fallback to ensure uniqueness and silence React duplicate-key warnings.
        const uniqueKey = c.id ? `cat-${c.id}` : `cat-${c.name}-${idx}`;
        const open = !!openMap[catKey];
        const catItems = catKey === '__uncat' ? uncategorizedItems : items.filter((it) => it.category === c.id || it.category === c.name);
        return (
          <div key={uniqueKey} className="kb-category">
            <div
              className="kb-category-header"
              onClick={() => setOpenMap({ ...openMap, [catKey]: !open })}
                  onContextMenu={(e) => {
                try {
                  e.preventDefault();
                  const items = buildKBCategoryMenu({ 
                    category: catKey === '__uncat' ? undefined : c, 
                    onEditCategory: () => onEditCategory && onEditCategory(c as any), 
                    onAddTerm: () => onAddTermToCategory && onAddTermToCategory(c.id), 
                    onDeleteCategory: () => onDeleteCategory && onDeleteCategory(c.id),
                    t: isEn ? t : undefined // Передаем функцию перевода только для английского
                  });
                  openMenu(e.clientX, e.clientY, items as any);
                } catch (err) { /* ignore */ }
              }}
              style={{ background: c.color || 'var(--panel-bg)', borderColor: c.color || 'var(--panel-border)' }}
            >
                  <div className="kb-category-title">
                <span className="kb-fold-icon">{open ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7v11a2 2 0 0 0 2 2h14V7H12l-2-2H5a2 2 0 0 0-2 2z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7v11a2 2 0 0 0 2 2h14V7H5a2 2 0 0 0-2 2z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                )}</span>
                <strong>{c.name}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div className="kb-category-count">{catItems.length}</div>
                {onEditCategory && (
                    <button
                    className="kb-action-btn"
                    onClick={(e) => { e.stopPropagation(); onEditCategory(c); }}
                    title={isEn ? t('kb.editCategory') : 'Редактировать категорию'}
                    style={{ fontSize: 13 }}
                  >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 21l3-1 11-11 2 2L8 22l-5-1z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  </button>
                )}
                {onAddTermToCategory && (
                  <button
                    className="kb-action-btn"
                    onClick={(e) => { e.stopPropagation(); onAddTermToCategory(c.id); }}
                    title={isEn ? t('kb.addTermToCategory') : 'Добавить термин в эту категорию'}
                    style={{ fontSize: 13 }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  </button>
                )}
                {onDeleteCategory && catKey !== '__uncat' && (
                    <button
                    className="kb-action-btn kb-action-delete"
                    onClick={(e) => { e.stopPropagation(); onDeleteCategory(c.id); }}
                    title={isEn ? t('kb.deleteCategory') : 'Удалить категорию'}
                    style={{ fontSize: 13 }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 6h18M8 6v12a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V6M10 6V4a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  </button>
                )}
              </div>
            </div>
            <div
              className="kb-category-list"
              data-open={open ? '1' : '0'}
              style={{
                display: open ? 'block' : 'none',
                padding: 8,
                background: 'var(--panel-bg)',
                borderRadius: '0 0 6px 6px',
                borderLeft: `1px solid ${c.color || 'var(--panel-border)'}`,
                borderRight: `1px solid ${c.color || 'var(--panel-border)'}`,
                borderBottom: `1px solid ${c.color || 'var(--panel-border)'}`,
                borderTop: 0,
              }}
            >
                {catItems.map((it) => (
                          <div id={`kb-item-${it.id}`} key={it.id} className="kb-category-item" draggable={true} onDragStart={(e) => {
                              try {
                                const payload = JSON.stringify({ 
                                  id: it.id, 
                                  title: it.title, 
                                  color: it.color,
                                  image: (it as any).image,
                                  imagePreview: (it as any).imagePreview
                                });
                                console.debug('[CategoryAccordion] drag start, payload:', payload);
                                // Set both old and new MIME types for compatibility
                                (e.dataTransfer as any).setData('application/x-kb-item', payload);
                                (e.dataTransfer as any).setData('application/kb-item', payload);
                                (e.dataTransfer as any).effectAllowed = 'copy';
                                // Set drag image to preview if available
                                if ((it as any).imagePreview) {
                                  try {
                                    const img = new Image();
                                    img.src = (it as any).imagePreview;
                                    img.onload = () => {
                                      (e.dataTransfer as any).setDragImage(img, 24, 24);
                                    };
                                  } catch (_) {}
                                }
                              } catch (err) {
                                console.error('[CategoryAccordion] drag start error:', err);
                              }
                            }} onDragEnd={() => { /* no-op for now */ }} onContextMenu={(e) => {
                      try {
                        e.preventDefault();
                        const items = buildKBItemMenu({ 
                          item: it as any, 
                          onEdit: () => onEdit(it), 
                          onDelete: () => onDelete(it.id), 
                          onShowInText: () => onEdit(it),
                          t: isEn ? t : undefined // Передаем функцию перевода только для английского
                        });
                        openMenu(e.clientX, e.clientY, items as any);
                      } catch (err) { /* ignore */ }
                    }}>
                    {(it as any).image ? (
                      <img
                        src={(it as any).imagePreview || ''}
                        className="kb-item-thumb"
                        onDoubleClick={() => onOpenImage((it as any).image)}
                        onClick={(e) => { e.stopPropagation(); if (onView) onView(it); }}
                      />
                    ) : (
                      <div className="kb-item-thumb" onClick={(e) => { e.stopPropagation(); if (onView) onView(it); }} />
                    )}
                    <div className="kb-item-title" onClick={() => { if (onView) onView(it); }}>{(it as any).title || (it as any).term}</div>
                    <div className="kb-item-actions">
                      <button onClick={() => onEdit(it)} className="kb-action-btn" title={isEn ? t('buttons.edit') : 'Редактировать'}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 21l3-1 11-11 2 2L8 22l-5-1z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                      </button>
                      <button onClick={() => onDelete(it.id)} className="kb-action-btn kb-action-delete" title={isEn ? t('buttons.delete') : 'Удалить'}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 6h18M8 6v12a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V6M10 6V4a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        );
      })}
      {/* ContextMenu is rendered globally by ContextMenuProvider */}
    </div>
  );
}
