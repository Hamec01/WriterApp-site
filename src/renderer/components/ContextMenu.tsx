import React, { useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import './contextMenu.css';

export interface Item {
  id: string;
  label?: string;
  disabled?: boolean;
  onClick?: () => void;
  icon?: React.ReactNode | string;
  shortcut?: string;
  separator?: boolean; // render as divider
  children?: Item[];
}

interface Props {
  x: number;
  y: number;
  items: Item[];
  onClose: () => void;
}

export default function ContextMenu({ x, y, items, onClose }: Props) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [focused, setFocused] = useState<number>(0);
  const [openSubmenu, setOpenSubmenu] = useState<{ index: number; rect: DOMRect } | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y });

  if (!elRef.current) {
    elRef.current = document.createElement('div');
  }

  useEffect(() => {
    const node = elRef.current!;
    document.body.appendChild(node);
    return () => {
      if (node.parentElement) node.parentElement.removeChild(node);
    };
  }, []);

  // Compute initial focus on first non-separator, enabled item
  useEffect(() => {
    const idx = items.findIndex((i) => !i.disabled && !i.separator);
    setFocused(idx === -1 ? 0 : idx);
  }, [items]);

  // Smart reposition: keep menu inside viewport
  useEffect(() => {
    try {
      const update = () => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        // temporarily position offscreen then measure
        const rect = menuRef.current?.getBoundingClientRect();
        let left = x;
        let top = y;
        const estW = rect ? rect.width : 220;
        const estH = rect ? rect.height : (items.length * 36 + 8);
        if (left + estW > vw - 8) left = Math.max(8, vw - estW - 8);
        if (top + estH > vh - 8) top = Math.max(8, vh - estH - 8);
        setPos({ left, top });
      };
      // allow DOM to render then measure
      setTimeout(update, 0);
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    } catch (e) { /* ignore */ }
  }, [x, y, items]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        let i = focused;
        for (let k = 0; k < items.length; k++) {
          i = (i + 1) % items.length;
          if (!items[i].disabled && !items[i].separator) break;
        }
        setFocused(i);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        let i = focused;
        for (let k = 0; k < items.length; k++) {
          i = (i - 1 + items.length) % items.length;
          if (!items[i].disabled && !items[i].separator) break;
        }
        setFocused(i);
        return;
      }
      if (e.key === 'ArrowRight') {
        const it = items[focused];
        if (it && it.children && it.children.length) {
          // open submenu for focused item
          const node = itemRefs.current[focused];
          if (node) {
            const rect = node.getBoundingClientRect();
            setOpenSubmenu({ index: focused, rect });
          }
        }
        return;
      }
      if (e.key === 'ArrowLeft') {
        if (openSubmenu) {
          setOpenSubmenu(null);
          return;
        }
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const it = items[focused];
        if (it && !it.disabled && !it.separator) {
          try { it.onClick && it.onClick(); } finally { onClose(); }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focused, items, onClose]);

  useEffect(() => {
    const onDown = (ev: MouseEvent) => {
      const target = ev.target as Node | null;
      if (!menuRef.current) return;
      if (target && !menuRef.current.contains(target)) {
        onClose();
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [onClose]);

  function ensureItemRef(idx: number) {
    if (!itemRefs.current[idx]) itemRefs.current[idx] = null;
    return (el: HTMLButtonElement | null) => { itemRefs.current[idx] = el; };
  }

  function renderSubmenu(items: Item[], anchorRect: DOMRect) {
    // Prefer opening submenu to the right of the anchor. If there's not enough
    // horizontal space, open to the left. Also clamp vertically so it stays
    // inside the viewport.
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const estW = 220; // fallback estimated submenu width
    const estH = Math.min(vh - 16, items.length * 36 + 8);

    let left = anchorRect.right + 4; // try to open to the right
    // if opening to the right would overflow, open to the left of the anchor
    if (left + estW > vw - 8) {
      left = Math.max(8, anchorRect.left - estW - 4);
    }

    // compute vertical position and clamp inside viewport
    let top = anchorRect.top;
    if (top + estH > vh - 8) top = Math.max(8, vh - estH - 8);

    return (
      <div className="context-submenu" style={{ position: 'fixed', left, top, zIndex: 10001 }}>
        <div className="context-menu-inner">
          {items.map((it, idx) => {
            if (it.separator) return <div key={`ssep-${idx}`} className="context-menu-sep" />;
            return (
              <button
                key={it.id}
                className={`context-menu-item`}
                role="menuitem"
                onClick={() => { try { it.onClick && it.onClick(); } finally { onClose(); } }}
                disabled={it.disabled}
                tabIndex={-1}
              >
                <span className="context-menu-icon" style={{ marginRight: 8 }}>{renderIconNode(it.icon as any)}</span>
                <span style={{ flex: 1, textAlign: 'left' }}>{it.label}</span>
                {it.shortcut && <span className="context-menu-shortcut" style={{ marginLeft: 12, opacity: 0.7 }}>{it.shortcut}</span>}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  function renderIconNode(icon?: string | React.ReactNode) {
    if (!icon) return null;
    if (typeof icon !== 'string') return icon as React.ReactNode;
    // map common keys to small inline SVGs
    switch (icon) {
      case 'copy':
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M16 1H4a2 2 0 0 0-2 2v12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
            <rect x="8" y="5" width="13" height="13" rx="2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        );
      case 'cut':
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M14.5 9.5l5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M19.5 9.5l-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
            <circle cx="6.5" cy="7.5" r="1.5" stroke="currentColor" strokeWidth="1.6"/>
            <circle cx="6.5" cy="16.5" r="1.5" stroke="currentColor" strokeWidth="1.6"/>
          </svg>
        );
      case 'paste':
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="9" y="2" width="6" height="4" rx="1" stroke="currentColor" strokeWidth="1.6"/>
            <path d="M9 8H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        );
      case 'select':
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" strokeWidth="1.6"/>
            <path d="M7 7v10M17 7v10M7 11h10M7 15h10" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
          </svg>
        );
      case 'add':
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        );
      case 'edit':
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M3 21l3-1 11-11a2.828 2.828 0 1 0-4-4L3 16v5z" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        );
      case 'delete':
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M3 6h18M8 6v12a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V6M10 6V4a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        );
      case 'open':
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M3 7v10a2 2 0 0 0 2 2h14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M21 3H3v4h18V3z" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        );
      case 'search':
        return (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="11" cy="11" r="6" stroke="currentColor" strokeWidth="1.6"/>
            <path d="M21 21l-4.3-4.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
          </svg>
        );
      default:
        return <span>{icon}</span>;
    }
  }

  const menu = (
    <div className="context-menu" style={{ position: 'fixed', left: pos.left, top: pos.top, zIndex: 9999 }}>
      <div className="context-menu-inner" ref={menuRef} role="menu">
        {items.map((it, idx) => {
          if (it.separator) return <div key={`sep-${idx}`} className="context-menu-sep" />;
          return (
            <button
              key={it.id}
              ref={ensureItemRef(idx)}
              className={`context-menu-item ${idx === focused ? 'focused' : ''}`}
              role="menuitem"
              onMouseEnter={() => {
                // open submenu on hover
                if (it.children && it.children.length) {
                  const node = itemRefs.current[idx];
                  if (node) setOpenSubmenu({ index: idx, rect: node.getBoundingClientRect() });
                } else {
                  setOpenSubmenu(null);
                }
                setFocused(idx);
              }}
              onClick={() => { try { it.onClick && it.onClick(); } finally { onClose(); } }}
              disabled={it.disabled}
              tabIndex={-1}
              style={idx === focused ? { outline: '2px solid rgba(0,0,0,0.15)' } : undefined}
            >
              <span className="context-menu-icon" style={{ marginRight: 8 }}>{renderIconNode(it.icon as any)}</span>
              <span style={{ flex: 1, textAlign: 'left' }}>{it.label}</span>
              {it.shortcut && <span className="context-menu-shortcut" style={{ marginLeft: 12, opacity: 0.7 }}>{it.shortcut}</span>}
              {it.children && it.children.length ? (
                <span className="context-menu-submenu-arrow" style={{ marginLeft: 8 }}>&#9656;</span>
              ) : null}
            </button>
          );
        })}
        {openSubmenu ? renderSubmenu(items[openSubmenu.index].children || [], openSubmenu.rect) : null}
      </div>
    </div>
  );

  return ReactDOM.createPortal(menu, elRef.current);
}
