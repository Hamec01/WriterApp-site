import React, { useState } from "react";
import { useT, useTranslation } from "./i18n/TranslationContext";

interface Props {
  books: string[];
  selectedBook: string | null;
  onSelect: (name: string) => void;
  onDelete: (name: string) => void;
  onCreate: (name: string) => void;
}

export default function Library({
  books,
  selectedBook,
  onSelect,
  onDelete,
  onCreate,
}: Props) {
  const t = useT();
  const { language } = useTranslation();
  const [creating, setCreating] = useState(false);
  const [newBookName, setNewBookName] = useState("");

  async function handleCreate() {
    if (!newBookName.trim()) return;
    await onCreate(newBookName.trim());
    setNewBookName("");
    setCreating(false);
  }

  return (
    <div>
  <h3 style={{ marginTop: 0 }}>{language === 'en' ? t("library.title") : 'Библиотека'}</h3>

      <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {books.map((name) => (
          <li
            key={name}
            style={{
              padding: "6px 8px",
              borderRadius: 8,
              marginBottom: 4,
              border:
                selectedBook === name
                  ? `2px solid var(--accent)`
                  : `1px solid var(--panel-border)`,
              background: selectedBook === name ? "color-mix(in srgb, var(--accent) 10%, var(--panel-bg) 90%)" : "transparent",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span
              onClick={() => onSelect(name)}
              style={{ cursor: "pointer", flexGrow: 1 }}
            >
              {name}
            </span>
            <button
              onClick={() => onDelete(name)}
              style={{
                marginLeft: 6,
                color: "red",
                border: "none",
                background: "transparent",
                cursor: "pointer",
              }}
            >
              {language === 'en' ? t('buttons.delete') : 'Удалить'}
            </button>
          </li>
        ))}
      </ul>

      {creating ? (
        <div style={{ marginTop: 8 }}>
            <input
            value={newBookName}
            onChange={(e) => setNewBookName(e.target.value)}
            placeholder={language === 'en' ? t("library.bookTitle") : 'Название книги'}
            style={{
              padding: "4px",
              border: "1px solid var(--panel-border)",
              borderRadius: 4,
            }}
          />
          <button onClick={handleCreate} style={{ marginLeft: 6 }}>
            {language === 'en' ? t("library.create") : 'Создать'}
          </button>
          <button onClick={() => setCreating(false)} style={{ marginLeft: 6 }}>
            {language === 'en' ? t("library.cancel") : 'Отмена'}
          </button>
        </div>
      ) : (
        <button
          onClick={() => setCreating(true)}
          style={{
            marginTop: 8,
            padding: "6px 12px",
            borderRadius: 8,
            border: `1px solid var(--accent)`,
            background: `var(--accent)`,
            color: "white",
            cursor: "pointer",
          }}
        >
          {language === 'en' ? t("library.addBook") : 'Добавить книгу'}
        </button>
      )}
    </div>
  );
}
