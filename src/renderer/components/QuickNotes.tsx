import React, { useEffect, useMemo, useState } from "react";
import { useT, useTranslation } from '../i18n/TranslationContext';

interface QuickNotesProps {
  bookName: string | null;
}

// very small markdown renderer: **bold**, *italic*, bullet list "- " and numbered list "1. "
function renderMarkdown(src: string) {
  let html = src
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");
  const lines = html.split(/\r?\n/);
  const out: string[] = [];
  let inUl = false; let inOl = false;
  for (const ln of lines) {
    const m1 = ln.match(/^\s*[-*]\s+(.*)$/);
    const m2 = ln.match(/^\s*\d+\.\s+(.*)$/);
    if (m1) {
      if (!inUl) { out.push("<ul>"); inUl = true; }
      if (inOl) { out.push("</ol>"); inOl = false; }
      out.push(`<li>${m1[1]}</li>`);
      continue;
    }
    if (m2) {
      if (!inOl) { out.push("<ol>"); inOl = true; }
      if (inUl) { out.push("</ul>"); inUl = false; }
      out.push(`<li>${m2[1]}</li>`);
      continue;
    }
    if (inUl) { out.push("</ul>"); inUl = false; }
    if (inOl) { out.push("</ol>"); inOl = false; }
    out.push(`<p>${ln || "&nbsp;"}</p>`);
  }
  if (inUl) out.push("</ul>");
  if (inOl) out.push("</ol>");
  return out.join("\n");
}

export default function QuickNotes({ bookName }: QuickNotesProps) {
  const t = useT();
  const { language } = useTranslation();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadedBook, setLoadedBook] = useState<string | null>(null);

  async function loadNotes() {
    try {
      if (!bookName) return;
      const dir = await window.api.getBooksDir();
      const base = dir.success ? dir.data : "";
      const p = `${base}/${bookName}/notes.json`;
      const r = await window.api.readJson(p);
      if (r && r.success && r.data) {
        setText(String((r.data as any).text || ""));
      } else {
        // fallback localStorage if file missing
        const s = localStorage.getItem("writerapp_notes");
        if (s) setText(s);
      }
      setLoadedBook(bookName);
    } catch (err) {
      const s = localStorage.getItem("writerapp_notes");
      if (s) setText(s);
    }
  }

  useEffect(() => { loadNotes(); }, [bookName]);

  async function saveNotes() {
    if (!bookName) { localStorage.setItem("writerapp_notes", text); return; }
    try {
      setSaving(true);
      const dir = await window.api.getBooksDir();
      const base = dir.success ? dir.data : "";
      const p = `${base}/${bookName}/notes.json`;
      await window.api.writeJson(p, { text });
    } catch (err) {
      localStorage.setItem("writerapp_notes", text);
    } finally {
      setSaving(false);
    }
  }

  function clearAll() {
    setText("");
    saveNotes();
  }

  const preview = useMemo(() => ({ __html: renderMarkdown(text) }), [text]);

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button onClick={saveNotes} style={btnStyle} title={language === 'en' ? t('quickNotes.save') : 'Сохранить'}>
          {saving ? (language === 'en' ? t('quickNotes.saving') : 'Сохранение…') : (
            language === 'en' ? (
              <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                <span>{t('quickNotes.save')}</span>
              </span>
            ) : (
              <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                <span>Сохранить заметку</span>
              </span>
            )
          )}
        </button>
        <button onClick={clearAll} style={btnStyle} title={language === 'en' ? t('quickNotes.clear') : 'Очистить'}>{language === 'en' ? t('quickNotes.clear') : 'Очистить'}</button>
      </div>
      <textarea
        placeholder={language === 'en' ? t('quickNotes.placeholder') : 'Запиши мысль, пока не забыл…'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        style={taStyle}
      />
      <div style={previewBox}>
        <div dangerouslySetInnerHTML={preview} />
      </div>
    </div>
  );
}

const sectionStyle: React.CSSProperties = {
  background: 'var(--panel-bg)',
  color: 'var(--text-color)',
  border: '1px solid var(--panel-border)',
  borderRadius: 'var(--radius, 10px)',
  boxShadow: '0 8px 18px var(--shadow)',
  padding: 10,
  marginBottom: 12,
};
const headerStyle: React.CSSProperties = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8,
};
const btnStyle: React.CSSProperties = {
  background: 'var(--panel-bg)', border: '1px solid var(--panel-border)', borderRadius: '8px', padding: '6px 10px', color: 'var(--text-color)'
};
const taStyle: React.CSSProperties = {
  width: '100%', minHeight: 90, resize: 'vertical', background: 'var(--panel-bg)', color: 'var(--text-color)', border: '1px solid var(--panel-border)', borderRadius: '8px', padding: 8, fontFamily: 'var(--font-main)'
};
const previewBox: React.CSSProperties = {
  marginTop: 8, padding: 8, border: '1px dashed var(--panel-border)', borderRadius: '8px', background: 'transparent', color: 'var(--text-color)', fontSize: 13
};
