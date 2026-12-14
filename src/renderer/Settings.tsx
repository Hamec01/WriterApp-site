// === src/renderer/Settings.tsx ===
import React, { useEffect, useState } from "react";
import { useT, useTranslation } from './i18n/TranslationContext';
// NOTE: This component used to manipulate body classes (theme-*) directly.
// We migrated to data-theme + CSS variables. Keep FS usage as-is for per-book
// settings storage, but never touch body.classList here.
const fs = window.require("fs");
const path = window.require("path");

interface Props {
  bookFolder: string;
}

export default function Settings({ bookFolder }: Props) {
  const settingsPath = path.join(bookFolder, "settings.json");

  const [fontSize, setFontSize] = useState(16);
  // Theme now uses new catalog: classic, dark, fantasy, dark-fantasy, comic
  const [theme, setTheme] = useState("classic");
  const [autoSaveInterval, setAutoSaveInterval] = useState(120);
  const [spellcheck, setSpellcheck] = useState(true);
  const [highlightKnowledge, setHighlightKnowledge] = useState(true);
  const t = useT();
  const { language } = useTranslation();
  const isEn = language === 'en';

  // === Загрузка настроек ===
  useEffect(() => {
    if (!fs.existsSync(settingsPath)) return;
    try {
      const data = JSON.parse(fs.readFileSync(settingsPath, "utf-8"));
      setFontSize(data.fontSize ?? 16);
      // Migrate legacy theme names to new names
      const rawTheme = data.theme ?? localStorage.getItem('theme') ?? "classic";
      const migrated =
        rawTheme === "light" ? "classic" :
        rawTheme === "sepia" ? "fantasy" :
        rawTheme === "midnight" ? "dark" :
        rawTheme === "fantasy-parchment" ? "fantasy" :
        rawTheme;
      setTheme(migrated);
      setAutoSaveInterval(data.autoSaveInterval ?? 120);
      setSpellcheck(data.spellcheck ?? true);
      setHighlightKnowledge(data.highlightKnowledge ?? true);
    } catch (err) {
      console.error("Ошибка чтения settings.json:", err);
    }
  }, []);

  // === Применение темы (новая система) ===
  useEffect(() => {
    try {
      const html = document.documentElement;
      const body = document.body;
      html.setAttribute('data-theme', theme);
      body.setAttribute('data-theme', theme);
      // Persist under unified key used by App.tsx
      localStorage.setItem("theme", theme);
    } catch (e) {
      console.warn('Settings: unable to apply theme to DOM', e);
    }
  }, [theme]);

  // === Сохранение настроек ===
  const saveSettings = () => {
    const data = { fontSize, theme, autoSaveInterval, spellcheck, highlightKnowledge };
    try {
      fs.writeFileSync(settingsPath, JSON.stringify(data, null, 2));
      alert(language === 'en' ? t('app.saved') : "Настройки сохранены");
    } catch (err) {
      console.error("Ошибка сохранения settings.json:", err);
      alert(language === 'en' ? t('errors.saveError') : "Ошибка при сохранении файла настроек");
    }
  };

  return (
    <div
      style={{
        padding: 20,
        color: "var(--text-color)",
        background: "var(--panel-bg)",
        border: "1px solid var(--panel-border)",
        borderRadius: 10,
        boxShadow: `0 2px 10px var(--shadow)`,
        fontFamily: "var(--font-main)",
        transition: "all 0.3s ease",
      }}
    >
  <h3 style={{ marginBottom: 10 }}>{isEn ? t('settings.title') : 'Настройки книги'}</h3>

      {/* Размер шрифта */}
      <div style={row}>
  <label>{isEn ? t('settings.fontSize') : 'Размер шрифта:'}</label>
        <input
          type="number"
          value={fontSize}
          onChange={(e) => setFontSize(Number(e.target.value))}
          style={inputStyle}
        />
        <span>px</span>
      </div>

      {/* Тема */}
      <div style={row}>
  <label>{isEn ? t('settings.theme') : 'Тема:'}</label>
        <select value={theme} onChange={(e) => setTheme(e.target.value)} style={selectStyle}>
          <option value="classic">Classic</option>
          <option value="dark">Dark</option>
          <option value="fantasy">Fantasy</option>
          <option value="dark-fantasy">Dark Fantasy</option>
          <option value="comic">Comic</option>
        </select>
      </div>

      {/* Интервал автосохранения */}
      <div style={row}>
  <label>{isEn ? t('settings.autoSave') : 'Автосохранение:'}</label>
        <input
          type="number"
          value={autoSaveInterval}
          onChange={(e) => setAutoSaveInterval(Number(e.target.value))}
          style={inputStyle}
        />
        <span>сек</span>
      </div>

      {/* Орфография */}
      <div style={row}>
        <label>
          <input
            type="checkbox"
            checked={spellcheck}
            onChange={(e) => setSpellcheck(e.target.checked)}
            style={{ marginRight: 6 }}
          />
          {isEn ? t('settings.spellCheck') : 'Включить орфографию'}
        </label>
      </div>

      {/* Подсветка базы знаний */}
      <div style={row}>
        <label>
          <input
            type="checkbox"
            checked={highlightKnowledge}
            onChange={(e) => setHighlightKnowledge(e.target.checked)}
            style={{ marginRight: 6 }}
          />
          {isEn ? t('settings.highlightKnowledge') : 'Подсветка базы знаний'}
        </label>
      </div>

      {/* Кнопка */}
      <button
        onClick={saveSettings}
        style={{
          marginTop: 20,
          background: "var(--accent)",
          color: "#fff",
          border: "none",
          borderRadius: 6,
          padding: "8px 16px",
          cursor: "pointer",
          fontWeight: 500,
          fontSize: 14,
          boxShadow: "0 2px 6px rgba(0,0,0,0.15)",
        }}
        >
  {isEn ? t('buttons.save') : (
    <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
      <span>Сохранить</span>
    </span>
  )}
      </button>
    </div>
  );
}

/* === Мини-стили для полей === */
const row: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  marginBottom: 12,
};

const inputStyle: React.CSSProperties = {
  width: 60,
  padding: "4px 6px",
  border: "1px solid var(--panel-border)",
  borderRadius: 6,
  background: "var(--panel-bg)",
  color: "var(--text-color)",
};

const selectStyle: React.CSSProperties = {
  padding: "4px 8px",
  border: "1px solid var(--panel-border)",
  borderRadius: 6,
  background: "var(--panel-bg)",
  color: "var(--text-color)",
};
