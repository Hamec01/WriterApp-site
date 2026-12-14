import React, { useEffect, useState } from "react";
import { useT, useTranslation } from '../i18n/TranslationContext';

interface LinkItem { id: string; title: string; url: string; }
interface ResearchLinksProps { bookName: string | null; }

export default function ResearchLinks({ bookName }: ResearchLinksProps) {
  const [items, setItems] = useState<LinkItem[]>([]);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");

  async function load() {
    try {
      if (!bookName) return;
      const dir = await window.api.getBooksDir();
      const base = dir.success ? dir.data : "";
      const p = `${base}/${bookName}/links.json`;
      const r = await window.api.readJson(p);
      if (r && r.success && Array.isArray(r.data)) {
        setItems(r.data as any);
      } else {
        setItems([]);
      }
    } catch {
      setItems([]);
    }
  }
  useEffect(() => { load(); }, [bookName]);

  async function save(list: LinkItem[]) {
    if (!bookName) return;
    setItems(list);
    try {
      const dir = await window.api.getBooksDir();
      const base = dir.success ? dir.data : "";
      const p = `${base}/${bookName}/links.json`;
      await window.api.writeJson(p, list);
    } catch {}
  }

  function add() {
    const t = title.trim(); const u = url.trim();
    if (!t || !/^https?:\/\//i.test(u)) return;
    const next = [...items, { id: String(Date.now()), title: t, url: u }];
    setTitle(""); setUrl("");
    save(next);
  }

  async function open(u: string) {
    await window.api.openExternal(u);
  }

  function remove(id: string) {
    save(items.filter(i => i.id !== id));
  }

  const t = useT();
  const { language } = useTranslation();

  return (
    <div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
        <input placeholder={language === 'en' ? t('researchLinks.linkTitle') : 'Название'} value={title} onChange={(e)=>setTitle(e.target.value)} style={inpStyle} />
        <input placeholder={language === 'en' ? t('researchLinks.linkUrl') : 'https://...'} value={url} onChange={(e)=>setUrl(e.target.value)} style={inpStyle} />
  <button onClick={add} style={btnStyle}>➕ {language === 'en' ? t('researchLinks.addLink') : 'Добавить ссылку'}</button>
      </div>

      <ul style={{ listStyle: 'none', paddingLeft: 0, margin: 0 }}>
        {items.map(i => (
          <li key={i.id} style={liStyle}>
            <button onClick={() => open(i.url)} style={linkBtn}>{i.title}</button>
            <button onClick={() => remove(i.id)} style={delBtn} title={language === 'en' ? t('buttons.delete') : 'Удалить'}>✕</button>
          </li>
        ))}
        {items.length === 0 && <li style={{ opacity: 0.7, fontSize: 13 }}>{language === 'en' ? t('researchLinks.noLinks') : 'Нет ссылок'}</li>}
      </ul>
    </div>
  );
}

const sectionStyle: React.CSSProperties = {
  background: 'var(--panel-bg)', color: 'var(--text-color)', border: '1px solid var(--panel-border)', borderRadius: 'var(--radius, 10px)', boxShadow: '0 8px 18px var(--shadow)', padding: 10, marginBottom: 12,
};
const headerStyle: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 };
const inpStyle: React.CSSProperties = { border: '1px solid var(--panel-border)', background: 'var(--panel-bg)', color: 'var(--text-color)', padding: '6px 8px', borderRadius: 8 };
const btnStyle: React.CSSProperties = { background: 'var(--panel-bg)', border: '1px solid var(--panel-border)', borderRadius: 8, padding: '6px 10px', color: 'var(--text-color)' };
const liStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 6px', borderBottom: '1px dashed var(--panel-border)' };
const linkBtn: React.CSSProperties = { background: 'transparent', border: 'none', color: 'var(--accent)', cursor: 'pointer', textAlign: 'left' };
const delBtn: React.CSSProperties = { background: 'transparent', border: '1px solid var(--panel-border)', borderRadius: 6, color: 'var(--text-color)', cursor: 'pointer', padding: '2px 6px' };
