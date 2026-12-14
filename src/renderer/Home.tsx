import React, { useEffect, useState } from 'react';
import './Home.css';
import { showToast } from './components/Toast';
import Modal from './components/Modal';
import { useT, useTranslation } from './i18n/TranslationContext';

interface Props {
  onOpenBook: (bookName: string) => void;
}

export default function Home({ onOpenBook }: Props) {
  const t = useT();
  const { language } = useTranslation();
  const isEn = language === 'en';
  const [books, setBooks] = useState<string[]>([]);
  const [booksData, setBooksData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [query, setQuery] = useState('');
  const [editingBook, setEditingBook] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [toDelete, setToDelete] = useState<{ name: string; title?: string } | null>(null);
  const [lastDeleted, setLastDeleted] = useState<{ trashName: string; original: string } | null>(null);
  const [renameFolder, setRenameFolder] = useState(false);
  const [folderName, setFolderName] = useState('');

  async function loadBooks() {
    setLoading(true);
    try {
      const res = await window.api.listBooks();
      if (res && res.success && Array.isArray(res.data)) {
        // filter out system folders that may appear under books (e.g., stray 'chapters' or trash)
        const filtered = res.data.filter((n: string) => n && n !== 'chapters' && n !== '.trash');
        setBooks(filtered);
        const resDir = await window.api.getBooksDir();
        const booksDir = resDir.success ? resDir.data : '';
        const entries: any[] = [];
  for (const b of filtered) {
          const metaPath = `${booksDir}/${b}/book.json`;
          let title = b;
          let description = '';
          let coverUrl: string | null = null;
          try {
            const r = await window.api.readJson(metaPath);
            if (r && r.success && r.data) {
              title = r.data.title || title;
              description = r.data.description || '';
              if (r.data.cover) {
                try {
                  const readRes = await window.api.invoke('read-asset', b, r.data.cover);
                  if (readRes && readRes.success && readRes.data) coverUrl = readRes.data;
                } catch (e) {}
              }
            }
          } catch (e) {}
          entries.push({ name: b, title, description, coverUrl });
        }
          setBooksData(entries);
      } else setBooks([]);
    } catch (err) {
      console.error('Ошибка списка книг:', err);
      showToast({ message: t('errors.loadFailed'), type: 'error' });
      setBooks([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadBooks(); }, []);

  // subscribe to broadcasts so Home auto-refreshes when books change
  useEffect(() => {
    const off = window.api.on('books-updated', () => {
      loadBooks();
    });
    return () => off && off();
  }, []);

  function matchesFilter(b: any) {
    const q = query.trim().toLowerCase();
    if (q) {
      const hay = `${b.title || ''} ${b.description || ''} ${b.name || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function safeNameForFolder(name: string) {
    return name.trim().replace(/[\\/\?%*:|"<>\.]/g, '_') || 'Untitled';
  }

  async function handleSaveBook() {
  if (saving) return;
  if (!title.trim()) { showToast({ message: t('placeholders.enterTitle'), type: 'error' }); return; }
  setSaving(true);
    try {
      const resDir = await window.api.getBooksDir();
      if (!resDir.success) throw new Error(resDir.error || 'Не удалось открыть библиотеку');
      const booksDir = resDir.data;

      if (editingBook) {
        // if requested, rename folder first
        let folder = editingBook;
        if (renameFolder) {
          const safe = safeNameForFolder(folderName || folder);
          if (safe !== folder) {
            const r = await window.api.invoke('rename-book', folder, safe);
            if (!r || !r.success) throw new Error(r?.error || 'Не удалось переименовать папку');
            folder = safe;
            setEditingBook(folder);
          }
        }

        // Read existing metadata and merge to avoid wiping fields (cover, category, etc.)
        const bookJsonPath = `${booksDir}/${folder}/book.json`;
        let existing: any = {};
        const re = await window.api.readJson(bookJsonPath);
        if (!re.success) throw new Error(re.error || 'Не удалось прочитать книгу');
        existing = re.data || {};

        const bookMeta: any = { ...existing, title: title.trim(), description: description.trim() };

        if (coverFile) {
          const reader = new FileReader();
          const dataUrl = await new Promise<string>((res, rej) => {
            reader.onload = () => res(String(reader.result));
            reader.onerror = rej;
            reader.readAsDataURL(coverFile as File);
          });
          const saveRes = await window.api.invoke('save-asset', folder, coverFile.name, dataUrl);
          if (!saveRes.success) throw new Error(saveRes.error || 'Не удалось сохранить обложку');
          if (saveRes && saveRes.success && saveRes.data && saveRes.data.rel) {
            bookMeta.cover = saveRes.data.rel;
          }
        }

        const saved = await window.api.writeJson(bookJsonPath, bookMeta);
        if (!saved.success) throw new Error(saved.error || 'Не удалось сохранить книгу');
      } else {
        // Create new book folder and metadata
        const folder = safeNameForFolder(title);
        const bookMeta = { title: title.trim(), description: description.trim() };
        const bookJsonPath = `${booksDir}/${folder}/book.json`;
        const created = await window.api.invoke('create-book', { name: folder, ...bookMeta });
        if (!created.success) throw new Error(created.error || 'Не удалось создать книгу');
        // If a cover upload fails, retry by editing the book that was just created.
        setEditingBook(folder);

        if (coverFile) {
          const reader = new FileReader();
          const dataUrl = await new Promise<string>((res, rej) => {
            reader.onload = () => res(String(reader.result));
            reader.onerror = rej;
            reader.readAsDataURL(coverFile as File);
          });
          const saveRes = await window.api.invoke('save-asset', folder, coverFile.name, dataUrl);
          if (!saveRes.success) throw new Error(saveRes.error || 'Не удалось сохранить обложку');
          if (saveRes && saveRes.success && saveRes.data && saveRes.data.rel) {
            const updated = { ...bookMeta, cover: saveRes.data.rel };
            const saved = await window.api.writeJson(bookJsonPath, updated);
            if (!saved.success) throw new Error(saved.error || 'Не удалось сохранить обложку');
          }
        }
      }

  await loadBooks();
  setTitle(''); setDescription(''); setCoverFile(null); setCoverPreview(null); setEditingBook(null); setRenameFolder(false); setFolderName('');
  setFormOpen(false);
  showToast({ message: editingBook ? t('app.saved') : t('library.createNewBook'), type: 'success' });
    } catch (err) {
      console.error('Ошибка сохранения книги:', err);
      showToast({ message: err instanceof Error ? err.message : t('errors.saveFailed'), type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    try {
      const r = await window.api.invoke('rm-book', toDelete.name);
      if (r && r.success) {
        setShowDeleteModal(false);
        setToDelete(null);
        // keep lastDeleted info for undo
        if (r.data && r.data.trashName && r.data.original) {
          setLastDeleted({ trashName: r.data.trashName, original: r.data.original });
          // auto-clear undo after 10s
          setTimeout(() => setLastDeleted(null), 10000);
        }
        await loadBooks();
        showToast({ message: t('homeActions.bookMovedToTrash'), type: 'success' });
      } else {
        showToast({ message: language === 'en' ? t('home.deleteError') : 'Ошибка удаления. Смотрите консоль.', type: 'error' });
      }
    } catch (e) {
      console.error('delete book error', e);
      showToast({ message: language === 'en' ? t('home.deleteError') : 'Ошибка удаления. Смотрите консоль.', type: 'error' });
    }
  }

  return (
    <div className="home-root">
      <header className="home-header">
  <div className="home-back" />
  <h1 className="home-title">{isEn ? t('app.title') : 'WriterApp'}</h1>
        <div className="home-actions">
          <button className="icon">🔍</button>
          <button className="icon">🛒</button>
        </div>
      </header>

      <div className="home-controls">
        <div>
          <button id="create-book-button" onClick={() => setFormOpen((v) => !v)} className="btn primary">{formOpen ? t('buttons.cancel') : t('library.createNewBook')}</button>
        </div>
        <div className="home-search">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('placeholders.searchKnowledgeBase')} />
        </div>
      </div>

      {formOpen && (
        <div className="create-box">
          <div>
            <label>{t('library.bookTitle')}</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} onKeyPress={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSaveBook(); } }} />
          </div>
          <div>
            <label>{t('library.description')}</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} onKeyPress={(e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); handleSaveBook(); } }} />
          </div>
          <div>
            <label>{isEn ? t('home.cover') : 'Обложка'}</label>
            <input type="file" accept="image/*" onChange={(e) => {
              const f = e.target.files?.[0] || null;
              setCoverFile(f);
              if (f) {
                const reader = new FileReader();
                reader.onload = () => setCoverPreview(String(reader.result));
                reader.readAsDataURL(f);
              }
            }} />
            {coverPreview && <div style={{marginTop:8}}><img src={coverPreview} alt="preview" style={{height:80}}/></div>}
          </div>
          {editingBook && (
            <div style={{marginTop:8}}>
              <label style={{display:'block', marginTop:8}}><input type="checkbox" checked={renameFolder} onChange={(e) => setRenameFolder(e.target.checked)} /> {isEn ? t('home.renameFolder') : 'Переименовать папку'}</label>
              {renameFolder && (
                <div style={{marginTop:6}}>
                  <input value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder={isEn ? t('home.folderNamePlaceholder') : 'Имя папки (без пробелов)'} />
                </div>
              )}
            </div>
          )}
          <div className="create-actions">
            <button onClick={handleSaveBook} disabled={saving} className="btn primary">{editingBook ? t('buttons.save') : t('buttons.create')}</button>
            <button onClick={() => { setFormOpen(false); setTitle(''); setDescription(''); setCoverFile(null); setCoverPreview(null); setEditingBook(null); }} className="btn">{t('buttons.cancel')}</button>
          </div>
        </div>
      )}

      <section className="home-grid">
        {loading && <div className="loading">{t('app.loading')}</div>}
        {!loading && booksData.length === 0 && <div className="empty">{t('library.noBooks')}</div>}
        {!loading && booksData.filter(matchesFilter).map((b) => (
          <div key={b.name} className="book-card">
            <div className="cover-wrap">
              {b.coverUrl ? (
                <img src={b.coverUrl} alt={b.title} loading="lazy" />
              ) : (
                <div className="cover-placeholder">{(b.title || b.name).slice(0,1).toUpperCase()}</div>
              )}
              <div className="cover-overlay">
                <div className="title">{b.title}</div>
                <div className="sub">{b.name}</div>
              </div>
            </div>
            <div className="book-meta">
              <div className="book-title">{b.title}</div>
              <div className="book-desc">{b.description}</div>
            </div>
            <div className="book-actions">
              <button onClick={() => onOpenBook(b.name)} className="btn small">{t('homeActions.open')}</button>
              <button onClick={() => {
                // open edit form
                setEditingBook(b.name);
                setTitle(b.title || '');
                setDescription(b.description || '');
                setCoverPreview(b.coverUrl || null);
                setCoverFile(null);
                setFolderName(b.name);
                setRenameFolder(false);
                setFormOpen(true);
              }} className="btn small">{t('homeActions.edit')}</button>
              <button onClick={() => {
                setToDelete({ name: b.name, title: b.title });
                setShowDeleteModal(true);
              }} className="btn small danger" title={t('homeActions.delete')}>🗑️</button>
            </div>
          </div>
        ))}
      </section>

      {showDeleteModal && toDelete && (
        <Modal onClose={() => { setShowDeleteModal(false); setToDelete(null); }}>
          <h3>{t('warnings.deleteConfirm')}</h3>
          <p>{t('warnings.deleteConfirm')} «{toDelete.title || toDelete.name}»?</p>
          <div style={{display:'flex',justifyContent:'flex-end',gap:8, marginTop:12}}>
            <button className="btn" onClick={() => { setShowDeleteModal(false); setToDelete(null); }}>{t('buttons.cancel')}</button>
            <button className="btn danger" onClick={confirmDelete}>{t('buttons.delete')}</button>
          </div>
        </Modal>
      )}

      {lastDeleted && (
        <div className="undo-banner">
          <span>{t('homeActions.bookMovedToTrash')}</span>
          <button className="btn" onClick={async () => {
            try {
              const r = await window.api.invoke('restore-book', lastDeleted.trashName, lastDeleted.original);
              if (r && r.success) {
                showToast({ message: t('homeActions.bookRestored'), type: 'success' });
                setLastDeleted(null);
                await loadBooks();
              } else {
                showToast({ message: language === 'en' ? t('home.restoreError') : 'Ошибка восстановления. Смотрите консоль.', type: 'error' });
              }
            } catch (e) {
              console.error('restore error', e);
              showToast({ message: language === 'en' ? t('home.restoreError') : 'Ошибка восстановления. Смотрите консоль.', type: 'error' });
            }
          }}>{isEn ? t('home.undo') : 'Отменить'}</button>
        </div>
      )}
    </div>
  );
}
