// === src/renderer/Editor.tsx ===
import React, { useState, useEffect } from "react";
import TextEditor from "./TextEditor";
import { useT, useTranslation } from './i18n/TranslationContext';
import * as knowledgeService from './services/knowledgeService';
import type { KBData } from './services/knowledgeService';

// Типы БЗ берём из knowledgeService, чтобы не расходились

// === Пропсы редактора ===
interface EditorProps {
  selectedBook: string | null;
  selectedScene?: string | null;
}

export default function Editor({ selectedBook, selectedScene }: EditorProps) {
  const [activeScene, setActiveScene] = useState<string | null>(selectedScene ?? null);
  const t = useT();
  const { language } = useTranslation();
  const isEn = language === 'en';

  // 📖 данные базы знаний
  const [kbData, setKbData] = useState<KBData | null>(null);

  // 🔦 состояние подсветки и выбранных категорий
  const [highlightEnabled, setHighlightEnabled] = useState(
    localStorage.getItem("highlightEnabled") === "true"
  );
  const [highlightCategories, setHighlightCategories] = useState<string[]>([]);

  // === слушаем глобальное событие toggle-highlight ===
  useEffect(() => {
    const handler = (e: Event) => {
      const ce = e as CustomEvent<boolean>;
      setHighlightEnabled(!!ce.detail);
    };
    window.addEventListener("toggle-highlight", handler as EventListener);
    return () => window.removeEventListener("toggle-highlight", handler as EventListener);
  }, []);

  // === слушаем глобальное событие toggle-highlight-categories ===
  useEffect(() => {
    const saved = localStorage.getItem("highlightCategories");
    if (saved) {
      try {
        setHighlightCategories(JSON.parse(saved));
      } catch {
        setHighlightCategories([]);
      }
    }

    const handler = (e: Event) => {
      const ce = e as CustomEvent<string[]>;
      if (Array.isArray(ce.detail)) {
        setHighlightCategories(ce.detail);
      }
    };

    window.addEventListener("toggle-highlight-categories", handler as EventListener);
    return () =>
      window.removeEventListener("toggle-highlight-categories", handler as EventListener);
  }, []);

  // === загрузка knowledge.json при выборе книги ===
  useEffect(() => {
    if (!selectedBook) {
      setKbData(null);
      return;
    }
    (async () => {
      try {
        const kb = await knowledgeService.loadKB(selectedBook);
        setKbData(kb);
      } catch (err) {
        console.error(isEn ? `${t('errors.loadFailed')}` : "Ошибка загрузки базы знаний:", err);
        setKbData({ categories: [], items: [] });
      }
    })();
  }, [selectedBook]);

  // === сброс сцены при смене книги ===
  useEffect(() => {
    setActiveScene(selectedScene ?? null);
  }, [selectedScene, selectedBook]);

  // === отображение по умолчанию ===
  if (!selectedBook) {
    return (
      <div style={{ opacity: 0.7, fontSize: 14, padding: 10 }}>
        {isEn ? t('editor.openBookPrompt') : 'Выберите книгу в библиотеке, чтобы начать редактирование.'}
      </div>
    );
  }

  // === основной рендер (только TextEditor, без пересоздания!) ===
  return (
    <div
      style={{
        border: "1px dashed var(--panel-border)",
        borderRadius: 12,
        padding: 8,
        overflowY: "auto",
        height: "100%",
      }}
    >
      <TextEditor
  // key удалён, чтобы не пересоздавать редактор при каждом переключении
        scenePath={activeScene}
        kbData={kbData}
        highlightEnabled={highlightEnabled}
        highlightCategories={highlightCategories}
      />
    </div>
  );
}
