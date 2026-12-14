import React, { useEffect, useState } from "react";
import { useT, useTranslation } from './i18n/TranslationContext';

// === Элемент меню ===
interface MenuItem {
  label: string;
  action: () => void;
  color?: string;
}

// === Тип данных для вызова контекстного меню ===
interface ContextMenuPayload {
  selection: string;
  context: string;
  clientX: number;
  clientY: number;
}

export default function GlobalContextMenu() {
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [items, setItems] = useState<MenuItem[]>([]);
  // helper to use the only guaranteed API method from preload: emit(channel, payload?)
  const emitApi = (channel: string, payload?: any) => {
    try { window.api.emit(channel, payload); } catch (_) {}
  };

  const t = useT();
  const { language } = useTranslation();

  const format = (key: string, vars?: Record<string, string>) => {
    let text = t(key);
    if (vars) {
      for (const k of Object.keys(vars)) {
        text = text.split(`{${k}}`).join(vars[k]);
      }
    }
    return text;
  };

  // === Глобальный слушатель контекста (вызывается из App через preload) ===
  useEffect(() => {
    const handleGlobalContext = (
      e: CustomEvent<{ selection: string; context: string; clientX: number; clientY: number }>
    ) => {
      // Use the top-level t and language from the component scope —
      // do NOT call hooks inside event listeners.
      const { selection, context, clientX, clientY } = e.detail;

      const menuItems: Record<string, MenuItem[]> = {
        text: [
          { label: language === 'en' ? t('contextMenu.cut') : "Вырезать", action: () => document.execCommand("cut") },
          { label: language === 'en' ? t('contextMenu.copy') : "Копировать", action: () => document.execCommand("copy") },
          { label: language === 'en' ? t('contextMenu.paste') : "Вставить", action: () => document.execCommand("paste") },
          { label: language === 'en' ? t('contextMenu.selectAll') : "Выделить всё", action: () => document.execCommand("selectAll") },
        ],
        book: [
          { label: language === 'en' ? t('contextMenu.renameBook') : "Переименовать", action: () => emitApi('context-rename-book') },
          { label: language === 'en' ? t('contextMenu.deleteBook') : "Удалить", action: () => emitApi('context-delete-book') },
          { label: language === 'en' ? t('contextMenu.newBook') : "Новая книга", action: () => emitApi('context-new-book') },
        ],
        chapter: [
          { label: language === 'en' ? t('contextMenu.renameChapter') : "Переименовать", action: () => emitApi('context-rename-chapter') },
          { label: language === 'en' ? t('contextMenu.newScene') : "Новая сцена", action: () => emitApi('context-new-scene') },
          { label: language === 'en' ? t('contextMenu.deleteChapter') : "Удалить", action: () => emitApi('context-delete-chapter') },
        ],
        kb: [
          { label: language === 'en' ? t('contextMenu.kbEdit') : "Редактировать", action: () => emitApi('context-edit-kb-item') },
          { label: language === 'en' ? t('contextMenu.kbAddRelation') : "Добавить связь", action: () => emitApi('context-add-relation') },
          { label: language === 'en' ? t('contextMenu.kbDelete') : "Удалить", action: () => emitApi('context-delete-kb-item') },
        ],
      };

      // === Пункт "Добавить в базу знаний"
      if (selection && context === "text") {
          const short = selection.length > 30 ? selection.slice(0, 30) + "…" : selection;
          const label = language === 'en'
            ? format('contextMenu.addToKnowledge', { selection: short })
            : `Добавить «${short}» в базу знаний`;
        menuItems.text.unshift({
          label,
          color: "#50fa7b",
          action: () => {
            console.log("[renderer] context-add-to-knowledge:", selection);
            window.api.emit("context-add-to-knowledge", selection);
          },
        });
      }

      setItems(menuItems[context] || []);
      setPos({ x: clientX ?? 0, y: clientY ?? 0 });
      setVisible(true);
    };

    const hide = () => setVisible(false);
    const hideEsc = (e: KeyboardEvent) => e.key === "Escape" && setVisible(false);

    window.addEventListener("global-context", handleGlobalContext as EventListener);
    window.addEventListener("click", hide);
    window.addEventListener("keydown", hideEsc);

    return () => {
      window.removeEventListener("global-context", handleGlobalContext as EventListener);
      window.removeEventListener("click", hide);
      window.removeEventListener("keydown", hideEsc);
    };
  }, []);

  // === Отслеживание ПКМ (вызывает меню через main.js) ===
  useEffect(() => {
    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();

      const selection = (window.getSelection()?.toString() || "").trim();
      const target = event.target as HTMLElement;

      const context =
        target.closest(".book-item") ? "book" :
        target.closest(".chapter-item") ? "chapter" :
        target.closest(".kb-item") ? "kb" :
        "text";

      const data: ContextMenuPayload = {
        selection,
        context,
        clientX: event.clientX,
        clientY: event.clientY,
      };

  console.log("[renderer] → show-context-menu:", data);
      window.api.invoke?.("show-context-menu", data);
    };

    window.addEventListener("contextmenu", handleContextMenu);
    return () => window.removeEventListener("contextmenu", handleContextMenu);
  }, []);

  if (!visible) return null;

  // === Визуальное отображение меню ===
  return (
    <div
      style={{
        position: "fixed",
        top: pos.y,
        left: pos.x,
        background: "var(--panel-bg)",
        color: "var(--text-color)",
        borderRadius: 8,
        boxShadow: "0 6px 18px var(--shadow)",
        zIndex: 99999,
        minWidth: 200,
        overflow: "hidden",
        padding: "4px 0",
        userSelect: "none",
        fontFamily: "var(--font-family, var(--font-main))",
      }}
    >
      {items.map((it, i) => (
        <div
          key={i}
          onClick={() => {
            try {
              it.action();
            } catch (err) {
              console.error("Ошибка при действии меню:", err);
            } finally {
              setVisible(false);
            }
          }}
          style={{
            padding: "6px 12px",
            cursor: "pointer",
            color: it.color || "var(--text-color)",
            fontSize: 14,
            whiteSpace: "nowrap",
            transition: "background 0.15s ease",
          }}
          onMouseEnter={(e) => (e.currentTarget.style.background = "color-mix(in srgb, var(--panel-bg) 80%, var(--text-color) 20%)")}
          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
        >
          {it.label}
        </div>
      ))}
    </div>
  );
}
