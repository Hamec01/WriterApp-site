// === main.js ===
const { app, BrowserWindow, ipcMain, protocol, shell, dialog } = require("electron");
const { Menu } = require('electron');
const { pathToFileURL } = require('url');
const path = require("path");
const fs = require("fs");
const fsp = fs.promises;
const { execFile } = require('child_process');
const richExport = require('./lib/book-export');
const mapWindows = new Map();

// =============================================================
// ⚙️ Базовые настройки
// =============================================================
const isDev = !app.isPackaged;
console.log('[main] App started. isDev:', isDev, 'isPackaged:', app.isPackaged);
const BOOKS_DIR = path.resolve(app.isPackaged ? path.dirname(process.execPath) : process.cwd(), "books");
const APP_ASSETS_DIR = isDev ? path.join(__dirname, 'src', 'renderer', 'assets') : path.join(process.resourcesPath, 'assets');

// ✅ ВАЖНО: регистрация схемы ДО app.whenReady()
protocol.registerSchemesAsPrivileged([
  { scheme: "book", privileges: { secure: true, standard: true } },
  { scheme: "app-assets", privileges: { secure: true, standard: true, supportFetchAPI: true } },
]);

// =============================================================
// 🧱 Утилиты
// =============================================================
function isInsideBooksDir(filePath) {
  // Безопасная проверка принадлежности к BOOKS_DIR с учётом обходов пути
  // и особенностей Windows. Используем path.relative вместо startsWith.
  try {
    const resolved = path.resolve(filePath);
    const rel = path.relative(BOOKS_DIR, resolved);
    // В пределах папки, если путь не уходит наверх и не является абсолютным
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  } catch (_) {
    return false;
  }
}

function safeIpc(handler) {
  return async (event, ...args) => {
    try {
      const data = await handler(event, ...args);
      return { success: true, data };
    } catch (err) {
      console.error("[main][IPC] ❌", err);
      return { success: false, error: err.message || String(err) };
    }
  };
}

function broadcast(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) {
    try {
      win.webContents.send(channel, payload);
    } catch (err) {
      console.error("[main][IPC] ⚠️ Broadcast error:", err);
    }
  }
}

// =============================================================
// � Compile Book bundle for export (metadata + ordered scenes)
// =============================================================
async function compileBookBundle(bookName) {
  const bookDir = path.join(BOOKS_DIR, bookName);
  const chaptersDir = path.join(bookDir, 'chapters');
  if (!isInsideBooksDir(bookDir)) throw new Error('Access denied');
  const metaPath = path.join(bookDir, 'book.json');
  const structPath = path.join(bookDir, 'structure.json');
  const assetsDir = path.join(bookDir, 'assets');

  const meta = fs.existsSync(metaPath) ? JSON.parse(await fsp.readFile(metaPath, 'utf8')) : { title: bookName };
  let structure;
  if (fs.existsSync(structPath)) {
    try { structure = JSON.parse(await fsp.readFile(structPath, 'utf8')); }
    catch { structure = null; }
  }

  // Fallback: scan chapters directory as chapters->files
  async function scanChapters() {
    const result = [];
    if (!fs.existsSync(chaptersDir)) return result;
    const entries = await fsp.readdir(chaptersDir, { withFileTypes: true });
    // keep files directly in chapters as a single chapter named by filename prefix
    const files = entries.filter(e => e.isFile() && /\.html?$/i.test(e.name)).map(e => e.name).sort();
    if (files.length) {
      result.push({ title: 'Главы', type: 'chapter', children: files.map(name => ({ title: name.replace(/\.[^.]+$/, ''), type: 'scene', path: `chapters/${name}` })) });
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        const chName = e.name;
        const inner = await fsp.readdir(path.join(chaptersDir, chName));
        const htmls = inner.filter(n => /\.html?$/i.test(n)).sort();
        result.push({ title: chName, type: 'chapter', children: htmls.map(n => ({ title: n.replace(/\.[^.]+$/, ''), type: 'scene', path: `chapters/${chName}/${n}` })) });
      }
    }
    return result;
  }

  const chapters = Array.isArray(structure) ? structure : await scanChapters();

  // Read scenes html
  const out = [];
  for (const ch of chapters) {
    if (!ch || (ch.type !== 'chapter' && ch.type !== 'folder')) continue;
    const chTitle = ch.title || ch.name || 'Без названия';
    const children = (ch.children || []).filter(Boolean);
    const scenes = [];
    
    // If chapter itself has a path (direct file), add it as the first scene
    if (ch.path) {
      const abs = path.join(bookDir, ch.path);
      if (isInsideBooksDir(abs) && fs.existsSync(abs)) {
        const html = await fsp.readFile(abs, 'utf8');
        scenes.push({ title: chTitle, html, path: ch.path });
      }
    }
    
    // Then add children scenes
    for (const sc of children) {
      const rel = sc.path || (sc.name ? `chapters/${chTitle}/${sc.name}` : null);
      if (!rel) continue;
      const abs = path.join(bookDir, rel);
      if (!isInsideBooksDir(abs) || !fs.existsSync(abs)) {
        console.log('[compileBookBundle] Skipping missing file:', abs);
        continue;
      }
      const html = await fsp.readFile(abs, 'utf8');
      scenes.push({ title: sc.title || sc.name || path.basename(rel, path.extname(rel)), html, path: rel });
    }
    // Only include chapters that have at least one scene
    if (scenes.length > 0) {
      out.push({ title: chTitle, scenes });
    }
  }

  const style = `
    body { font-family: Georgia, serif; color:#222; line-height:1.6; }
    h1,h2,h3 { margin: 1.2em 0 0.6em; }
    .chapter { page-break-before: always; }
    img { max-width:100%; height:auto; }
  `;

  return { meta, chapters: out, style, bookDir, assetsDir };
}

function buildSingleHtml(bundle) {
  return richExport.renderHtml(bundle);
}

async function writeSingleHtml(bundle, targetDir, fileName) {
  return richExport.writeHtml(bundle, targetDir, fileName);
}

async function writePdf(bundle, targetDir, fileName) {
  await fsp.mkdir(targetDir, { recursive: true });
  const html = buildSingleHtml(bundle);
  const outPath = path.join(targetDir, richExport.exportName(bundle, 'pdf', fileName));
  const pdfWin = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  await pdfWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const pdfData = await pdfWin.webContents.printToPDF({ printBackground: true, pageSize: 'A4', marginsType: 1 });
  await fsp.writeFile(outPath, pdfData);
  try { pdfWin.destroy(); } catch (_) {}
  return outPath;
}

async function writeDocx(bundle, targetDir, fileName) {
  return richExport.writeDocx(bundle, targetDir, fileName);
}

async function writeMarkdown(bundle, targetDir, fileName) {
  return richExport.writeMarkdown(bundle, targetDir, fileName);
}

// =============================================================
// � Write EPUB using JSZip (no external binaries)
// =============================================================
async function writeEpub(bundle, targetDir, fileName) {
  return richExport.writeEpub(bundle, targetDir, fileName);
}



// =============================================================
// 📘 Write FB2 (simple XML)
// =============================================================
async function writeFb2(bundle, targetDir, fileName) {
  return richExport.writeFb2(bundle, targetDir, fileName);
}

// =============================================================
// 🔁 Optional conversions via Calibre ebook-convert
// =============================================================
function convertWithCalibre(epubPath, targetExt) {
  return new Promise((resolve, reject) => {
    const target = epubPath.replace(/\.epub$/i, `.${targetExt}`);
    execFile('ebook-convert', [epubPath, target], { windowsHide: true }, (err) => {
      if (err) return reject(err);
      resolve(target);
    });
  });
}

// =============================================================
// � Detect calibre ebook-convert availability and version
// =============================================================
function whichEbookConvert() {
  return new Promise((resolve) => {
    // Try direct call (PATH)
    execFile(process.platform === 'win32' ? 'ebook-convert.exe' : 'ebook-convert', ['--version'], { windowsHide: true }, (err, stdout, stderr) => {
      if (!err) {
        return resolve({ found: true, path: 'ebook-convert', version: String(stdout || stderr || '').trim() });
      }
      // Try common Windows install locations
      if (process.platform === 'win32') {
        const candidates = [
          'C://Program Files//Calibre2//ebook-convert.exe',
          'C://Program Files (x86)//Calibre2//ebook-convert.exe',
          'C://Program Files//Calibre//ebook-convert.exe',
          'C://Program Files (x86)//Calibre//ebook-convert.exe',
        ];
        (async () => {
          for (const p of candidates) {
            try {
              if (fs.existsSync(p)) {
                return execFile(p, ['--version'], { windowsHide: true }, (e2, out2, err2) => {
                  if (!e2) return resolve({ found: true, path: p, version: String(out2 || err2 || '').trim() });
                  resolve({ found: true, path: p, version: '' });
                });
              }
            } catch {}
          }
          resolve({ found: false });
        })();
      } else {
        resolve({ found: false });
      }
    });
  });
}

ipcMain.handle('check-ebook-convert', safeIpc(async () => {
  const info = await whichEbookConvert();
  return info;
}));

// Open a small documentation window loading an app-assets local HTML file
ipcMain.handle('open-doc-window', safeIpc(async (_, relPath = 'docs/tutorial.html') => {
  try {
    const docWin = new BrowserWindow({
      width: 900,
      height: 700,
      title: 'WriterApp — Документация',
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    const url = `app-assets://${relPath}`;
    await docWin.loadURL(url);
    return { ok: true };
  } catch (e) {
    console.error('[main] open-doc-window failed', e);
    throw e;
  }
}));

// Open map in a separate native window
ipcMain.handle('open-map-window', safeIpc(async (_, bookName = '') => {
  try {
    const existing = mapWindows.get(bookName);
    if (existing && !existing.isDestroyed()) { existing.show(); existing.focus(); return { ok: true }; }
    const opts = {
      width: 1200,
      height: 800,
      title: `Карта — ${bookName || ''}`,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    };
    const mapWin = new BrowserWindow(opts);
    mapWindows.set(bookName, mapWin);
    mapWin.once('closed', () => { if (mapWindows.get(bookName) === mapWin) mapWindows.delete(bookName); });
    let mayClose = false, closing = false;
    mapWin.on('close', event => {
      if (mayClose) return;
      event.preventDefault();
      if (closing) return;
      closing = true;
      mapWin.webContents.executeJavaScript('window.__writerFlushMap ? window.__writerFlushMap() : Promise.resolve()').then(() => {
        mayClose = true;
        if (!mapWin.isDestroyed()) mapWin.close();
      }).catch(async error => {
        closing = false;
        if (mapWin.isDestroyed()) return;
        const result = await dialog.showMessageBox(mapWin, { type: 'error', title: 'Карта не сохранена',
          message: 'Не удалось сохранить последние изменения карты.', detail: error.message,
          buttons: ['Вернуться к карте', 'Закрыть без сохранения'], defaultId: 0, cancelId: 0 });
        if (result.response === 1) { mayClose = true; mapWin.close(); }
      });
    });
    if (isDev) {
      const devUrl = `http://localhost:3000/index.html?mapWindow=1&book=${encodeURIComponent(bookName || '')}`;
      await mapWin.loadURL(devUrl);
      mapWin.webContents.openDevTools({ mode: 'detach' });
    } else {
      const appPath = app.getAppPath();
      const filePath = path.join(appPath, 'dist', 'renderer', 'index.html');
      const fileUrl = pathToFileURL(filePath).toString() + `?mapWindow=1&book=${encodeURIComponent(bookName || '')}`;
      await mapWin.loadURL(fileUrl);
    }
    return { ok: true };
  } catch (err) {
    console.error('[main] open-map-window failed', err);
    throw err;
  }
}));

// Request from renderer to open a KB item in the main UI (broadcast to all windows)
ipcMain.handle('open-kb-item', safeIpc(async (_, bookName = '', itemId = '') => {
  try {
    broadcast('open-kb-item', { book: bookName, itemId });
    return { ok: true };
  } catch (err) {
    console.error('[main] open-kb-item failed', err);
    throw err;
  }
}));

// =============================================================
// ��📤 IPC: export book
// =============================================================
// Получить список mp3-файлов из src/renderer/assets/sounds (глобальный плеер)
ipcMain.handle('list-sound-files', safeIpc(async () => {
  const soundsDir = path.join(APP_ASSETS_DIR, 'sounds');
  console.log('[IPC] list-sound-files: soundsDir =', soundsDir);
  console.log('[IPC] list-sound-files: exists?', fs.existsSync(soundsDir));
  try {
    if (!fs.existsSync(soundsDir)) {
      console.log('[IPC] list-sound-files: directory does not exist');
      return [];
    }
    const files = fs.readdirSync(soundsDir)
      .filter(f => f.toLowerCase().endsWith('.mp3'));
    console.log('[IPC] list-sound-files: found files =', files);
    return files;
  } catch (e) {
    console.error('[IPC] list-sound-files: error =', e.message);
    return [];
  }
}));

// =============================================================
// 🔤 Grammar and Spell Check APIs
// =============================================================
ipcMain.handle('check-grammar-languagetool', safeIpc(async (_, text, language = 'ru') => {
  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    // Возвращаем пустой массив для пустого текста - это нормально
    return [];
  }
  
  if (Buffer.byteLength(text, 'utf8') > 20000) throw new Error('Выделите фрагмент до 20 КБ для проверки');
  
  try {
    const https = require('https');
    const { URLSearchParams } = require('url');
    
    const postData = new URLSearchParams({
      text: text,
      language: language,
      enabledOnly: 'false',
    }).toString();
    
    const options = {
      hostname: 'api.languagetool.org',
      port: 443,
      path: '/v2/check',
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postData),
        'User-Agent': 'WriterApp/1.0'
      },
      timeout: 12000,
    };
    
    return new Promise((resolve, reject) => {
      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => data += chunk);
        res.on('end', () => {
          try {
            if (res.statusCode !== 200) throw new Error('LanguageTool HTTP ' + res.statusCode + ': ' + data.slice(0, 160));
            const parsed = JSON.parse(data);
            if (!Array.isArray(parsed.matches)) throw new Error('Некорректный ответ LanguageTool');
            const matches = parsed.matches?.map(match => ({
              offset: match.offset,
              length: match.length,
              message: match.message,
              suggestions: match.replacements?.map(r => r.value) || [],
              type: match.rule?.category?.id === 'TYPOS' ? 'spelling' : 'grammar',
            })) || [];
            console.log('[Grammar] LanguageTool processed matches:', matches.length);
            resolve(matches);
          } catch (e) {
            reject(e);
          }
        });
      });
      
      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('LanguageTool request timeout'));
      });
      
      req.write(postData);
      req.end();
    });
  } catch (error) {
    throw new Error(`LanguageTool API error: ${error.message}`);
  }
}));

ipcMain.handle('check-spelling-yandex', safeIpc(async (_, text) => {
  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    // Возвращаем пустой массив для пустого текста - это нормально
    return [];
  }
  
  if (text.length > 50000) {
    console.warn('[Spelling] Text too long:', text.length);
    return [];
  }
  
  try {
    const https = require('https');
    const { URLSearchParams } = require('url');
    
    const postData = new URLSearchParams({
      text: text,
      lang: 'ru',
      format: 'plain',
    }).toString();
    
    const options = {
      hostname: 'speller.yandex.net',
      port: 443,
      path: '/services/spellservice.json/checkText',
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postData),
        'User-Agent': 'WriterApp/1.0'
      },
      timeout: 5000,
    };
    
    return new Promise((resolve, reject) => {
      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => data += chunk);
        res.on('end', () => {
          try {
            console.log('[Spelling] Yandex raw response:', data.slice(0, 500) + '...');
            const parsed = JSON.parse(data);
            console.log('[Spelling] Yandex parsed:', { errorsCount: parsed?.length });
            const matches = parsed.map(error => ({
              offset: error.pos,
              length: error.len,
              message: `Возможная ошибка: "${error.word}"`,
              suggestions: error.s || [],
              type: 'spelling',
            }));
            resolve(matches);
          } catch (e) {
            reject(new Error('Failed to parse Yandex Speller response'));
          }
        });
      });
      
      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Yandex Speller request timeout'));
      });
      
      req.write(postData);
      req.end();
    });
  } catch (error) {
    throw new Error(`Yandex Speller API error: ${error.message}`);
  }
}));

// 📝 Добавление слова в словарь проверки орфографии
ipcMain.handle('add-word-to-dictionary', safeIpc(async (_, word) => {
  if (!word || typeof word !== 'string' || word.trim().length === 0) {
    throw new Error('Word is required and must be a non-empty string');
  }
  
  console.log('[Spellcheck] Adding word to dictionary:', word);
  
  try {
    // Получаем главное окно
    const mainWindow = BrowserWindow.getAllWindows().find(win => !win.isDestroyed());
    if (mainWindow) {
      // Добавляем слово в словарь проверки орфографии (временно, только для текущей сессии)
      // Нормализуем типичные апострофы (например ’ U+2019) в ASCII-апостроф, чтобы spellchecker
      // и файл словаря хранили одно и то же значение.
      const normalizeApostrophe = (w) => String(w || '').trim().replace(/[\u2018\u2019\u201A\u201B\u2032\u2035\u02BC]/g, "'");
      const normalizedForChecker = normalizeApostrophe(word);
      try {
        // Add both the normalized form and a variant without apostrophes to the session
        mainWindow.webContents.session.addWordToSpellCheckerDictionary(normalizedForChecker);
        const altNoApos = normalizedForChecker.replace(/'/g, '');
        if (altNoApos && altNoApos !== normalizedForChecker) {
          try { mainWindow.webContents.session.addWordToSpellCheckerDictionary(altNoApos); } catch (_) {}
        }
      } catch (e) {
        console.warn('[Spellcheck] Failed to add word to session spellchecker, continuing:', e && e.message);
      }
      
      // 💾 СОХРАНЯЕМ В ЛОКАЛЬНЫЙ ФАЙЛ для постоянного хранения
      const customDictPath = path.join(BOOKS_DIR, 'custom-dictionary.json');
      let customWords = [];
      
      try {
        // Читаем существующий словарь
        if (fs.existsSync(customDictPath)) {
          const dictContent = fs.readFileSync(customDictPath, 'utf8');
          customWords = JSON.parse(dictContent);
        }
      } catch (e) {
        console.warn('[Spellcheck] Could not read existing dictionary, starting fresh');
      }
      
  // Добавляем новое слово (если его еще нет)
  // Нормализуем апострофы и сохраняем в нижнем регистре для консистентности
      const normalized = normalizeApostrophe(word);
      const cleanWord = normalized.toLowerCase();
      const altNoApos = cleanWord.replace(/'/g, '');
      let changed = false;
      if (cleanWord && !customWords.includes(cleanWord)) {
        customWords.push(cleanWord);
        changed = true;
      }
      if (altNoApos && !customWords.includes(altNoApos)) {
        customWords.push(altNoApos);
        changed = true;
      }
      if (changed) {
        // Сохраняем обновленный словарь
        fs.writeFileSync(customDictPath, JSON.stringify(customWords, null, 2));
        console.log('[Spellcheck] Saved word(s) to custom dictionary file:', customWords.slice(-2));
      }
      
      console.log('[Spellcheck] Successfully added word to dictionary:', word);
      return { success: true, word: word.trim() };
    } else {
      throw new Error('No main window found');
    }
  } catch (error) {
    console.error('[Spellcheck] Error adding word to dictionary:', error);
    throw new Error(`Failed to add word to dictionary: ${error.message}`);
  }
}));

// 🌐 Установка языка проверки орфографии
ipcMain.handle('set-spellcheck-language', safeIpc(async (_, language) => {
  console.log('[Spellcheck] Setting language to:', language);
  
  try {
    // Получаем все окна и устанавливаем языки проверки орфографии
    const allWindows = BrowserWindow.getAllWindows();
    
    for (const window of allWindows) {
      if (!window.isDestroyed()) {
        // Устанавливаем языки для Electron встроенной проверки орфографии
        const languages = language === 'ru' ? ['ru', 'en-US'] : ['en-US', 'ru'];
        window.webContents.session.setSpellCheckerLanguages(languages);
        console.log('[Spellcheck] Set languages for window:', languages);
      }
    }
    
    return { language, success: true };
  } catch (error) {
    console.error('[Spellcheck] Error setting language:', error);
    throw new Error(`Failed to set spellcheck language: ${error.message}`);
  }
}));

ipcMain.handle(
  'export-run',
  safeIpc(async (_, { bookName, formats, options }) => {
    if (!bookName) throw new Error('bookName required');
    let bundle = await compileBookBundle(bookName);
    const targetDir = path.join(BOOKS_DIR, bookName, 'export');
    const out = [];
    const errors = [];
    const set = new Set((formats || []).map(f => String(f).toLowerCase()));

    // Apply simple chapter filter if provided
    if (options && options.chapterTitleFilter) {
      const needle = String(options.chapterTitleFilter).toLowerCase();
      bundle = {
        ...bundle,
        chapters: (bundle.chapters || []).filter(ch => String(ch.title || '').toLowerCase().includes(needle))
      };
    }

    // Filter by explicitly selected scene paths (relative within book)
    if (options && Array.isArray(options.selectedScenePaths) && options.selectedScenePaths.length) {
      const wanted = new Set(options.selectedScenePaths.map(p => String(p).replace(/\\/g, '/')));
      bundle = {
        ...bundle,
        chapters: (bundle.chapters || []).map(ch => ({
          ...ch,
          scenes: (ch.scenes || []).filter(sc => wanted.has(String(sc.path || '').replace(/\\/g, '/')))
        })).filter(ch => (ch.scenes && ch.scenes.length))
      };
    }

    bundle = await richExport.prepareBundle(bundle, {
      includeImages: options?.includeImages,
      convertImage: data => {
        const image = require('electron').nativeImage.createFromBuffer(data);
        if (image.isEmpty()) throw new Error('Не удалось прочитать изображение');
        return image.toPNG();
      },
    });


    async function step(name, fn) {
      try { const p = await fn(); out.push({ format: name, path: p }); broadcast('export-progress', { format: name, path: p }); return p; }
      catch (e) { errors.push({ format: name, error: e.message }); broadcast('export-progress', { format: name, error: e.message }); return null; }
    }
    // Priority: EPUB, FB2, MOBI, AZW, then PDF, DOCX, MD
    let epubPath = null;
    if (set.has('html')) await step('html', () => writeSingleHtml(bundle, targetDir));
    if (set.has('epub')) epubPath = await step('epub', () => writeEpub(bundle, targetDir));
    if (set.has('fb2')) await step('fb2', () => writeFb2(bundle, targetDir));
    if (set.has('mobi')) await step('mobi', async () => {
      try {
        const base = epubPath || await writeEpub(bundle, targetDir);
        const p = await convertWithCalibre(base, 'mobi');
        return p;
      } catch (e) {
        throw new Error('Не удалось конвертировать в MOBI (нужен Calibre ebook-convert в PATH)');
      }
    });
    if (set.has('azw') || set.has('azw3')) await step('azw3', async () => {
      try {
        const base = epubPath || await writeEpub(bundle, targetDir);
        const p = await convertWithCalibre(base, 'azw3');
        return p;
      } catch (e) {
        throw new Error('Не удалось конвертировать в AZW3 (нужен Calibre ebook-convert в PATH)');
      }
    });
    if (set.has('pdf')) await step('pdf', () => writePdf(bundle, targetDir));
    if (set.has('docx')) await step('docx', () => writeDocx(bundle, targetDir));
    if (set.has('md') || set.has('markdown')) await step('md', () => writeMarkdown(bundle, targetDir));

    return { files: out, errors, targetDir };
  })
);

// =============================================================
// �🔤 Transliterate filenames (Cyrillic -> Latin) and sanitize
// =============================================================
function transliterateFilename(name) {
  if (!name) return name;
  const map = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
    А: 'A', Б: 'B', В: 'V', Г: 'G', Д: 'D', Е: 'E', Ё: 'Yo', Ж: 'Zh', З: 'Z', И: 'I', Й: 'Y', К: 'K', Л: 'L', М: 'M', Н: 'N', О: 'O', П: 'P', Р: 'R', С: 'S', Т: 'T', У: 'U', Ф: 'F', Х: 'H', Ц: 'Ts', Ч: 'Ch', Ш: 'Sh', Щ: 'Shch', Ъ: '', Ы: 'Y', Ь: '', Э: 'E', Ю: 'Yu', Я: 'Ya'
  };
  const base = name.split('.');
  const ext = base.length > 1 ? base.pop() : '';
  const core = base.join('.');
  const transl = core.split('').map(c => map[c] !== undefined ? map[c] : c).join('');
  // sanitize: keep ascii letters, numbers, dot, dash, underscore
  const safe = transl.replace(/[^a-zA-Z0-9._-]/g, '_');
  const timestamp = Date.now();
  return (safe + (ext ? '-' + timestamp + '.' + ext : '-' + timestamp)).replace(/_+/g, '_');
}

// =============================================================
// 🪟 Создание окна
// =============================================================
async function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: "WriterApp",
    show: false, // Скрываем окно до готовности
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: true,
      spellcheck: true, // ✅ Включили проверку орфографии
    },
  });

  if (isDev) {
    const devUrl = "http://localhost:3000/index.html";
    await win.loadURL(devUrl);
    win.webContents.openDevTools({ mode: "detach" });
  } else {
    // In production we load the built renderer from dist/renderer
    // Use app.getAppPath() to handle ASAR packaging correctly
    const appPath = app.getAppPath();
    const filePath = path.join(appPath, "dist", "renderer", "index.html");
    console.log('[main] Production mode. App path:', appPath);
    console.log('[main] Loading file:', filePath);
    console.log('[main] File exists:', fs.existsSync(filePath));
    try {
      await win.loadFile(filePath);
    } catch (err) {
      console.error("[main] Failed to load production index.html from dist/renderer:", err?.message || err);
      console.error("[main] Tried path:", filePath);
      console.error("[main] App path:", appPath);
      // Fallback for dev-like runs without build
      const fallback = path.join(appPath, "src", "renderer", "index.html");
      try {
        await win.loadFile(fallback);
      } catch (fallbackErr) {
        console.error("[main] Fallback also failed:", fallbackErr?.message || fallbackErr);
        // Last resort: show error page
        await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`
          <html>
            <body style="font-family: Arial; padding: 20px;">
              <h2>Error Loading App</h2>
              <p>Could not find renderer files.</p>
              <p>App Path: ${appPath}</p>
              <p>Expected: ${filePath}</p>
              <pre>${fallbackErr?.message || fallbackErr}</pre>
            </body>
          </html>
        `));
      }
    }
  }

  // 📚 Загружаем кастомный словарь при создании окна  
  win.once('ready-to-show', () => {
    try {
      const customDictPath = path.join(BOOKS_DIR, 'custom-dictionary.json');
      if (fs.existsSync(customDictPath)) {
        const dictContent = fs.readFileSync(customDictPath, 'utf8');
        const customWords = JSON.parse(dictContent);
        
        console.log('[Spellcheck] Loading custom dictionary with', customWords.length, 'words');
        
        // Добавляем все сохраненные слова в словарь сессии
        customWords.forEach(word => {
          try {
            win.webContents.session.addWordToSpellCheckerDictionary(word);
          } catch (e) {
            console.warn('[Spellcheck] Failed to add word to session dictionary:', word, e);
          }
        });
        
        console.log('[Spellcheck] ✅ Custom dictionary loaded successfully');
      } else {
        console.log('[Spellcheck] No custom dictionary file found, starting fresh');
      }
    } catch (error) {
      console.error('[Spellcheck] Error loading custom dictionary:', error);
    }
    
    // Показываем окно после загрузки всего
    win.show();
  });

  // Добавляем обработчик контекстного меню для спеллчекера
  win.webContents.on('context-menu', (event, params) => {
    const { misspelledWord, dictionarySuggestions } = params;
    
    if (misspelledWord && dictionarySuggestions.length > 0) {
      const { Menu, MenuItem } = require('electron');
      const menu = new Menu();
      
      // Добавляем предложения исправлений
      dictionarySuggestions.slice(0, 5).forEach(suggestion => {
        menu.append(new MenuItem({
          label: suggestion,
          click: () => {
            win.webContents.replaceMisspelling(suggestion);
          }
        }));
      });
      
      // Разделитель
      menu.append(new MenuItem({ type: 'separator' }));
      
      // Добавить в словарь
      menu.append(new MenuItem({
        label: 'Добавить в словарь',
        click: () => {
          win.webContents.session.addWordToSpellCheckerDictionary(misspelledWord);
        }
      }));
      
      // Показываем меню
      menu.popup({ window: win });
    }
  });

  return win;
}

// =============================================================
// 🚀 Инициализация приложения
// =============================================================
app.whenReady()
  .then(async () => {
    await fsp.mkdir(BOOKS_DIR, { recursive: true });
    
    // Регистрация протокола app-assets:// для доступа к src/renderer/assets
    protocol.registerFileProtocol('app-assets', (request, callback) => {
      const url = new URL(request.url);
      const filePath = path.resolve(APP_ASSETS_DIR, decodeURIComponent(url.host + url.pathname));
      const relative = path.relative(APP_ASSETS_DIR, filePath);
      if (relative.startsWith('..') || path.isAbsolute(relative)) return callback({ error: -10 });
      console.log('[protocol] app-assets request:', request.url, '->', filePath);
      callback({ path: filePath });
    });
    
    await createWindow();
    // Build application menu with File and Help entries
    try {
      const template = [
        {
          label: 'File',
          submenu: [
            {
              label: 'Save',
              accelerator: process.platform === 'darwin' ? 'Cmd+S' : 'Ctrl+S',
              click: (menuItem, browserWindow) => {
                if (browserWindow && browserWindow.webContents) browserWindow.webContents.send('menu-save');
              }
            },
            {
              label: 'Export book...',
              accelerator: process.platform === 'darwin' ? 'Cmd+E' : 'Ctrl+E',
              click: (menuItem, browserWindow) => {
                if (browserWindow && browserWindow.webContents) browserWindow.webContents.send('menu-export');
              }
            },
            { type: 'separator' },
            { role: 'quit', label: process.platform === 'darwin' ? 'Quit' : 'Exit' }
          ]
        },
        {
          label: 'Help',
          submenu: [
            {
              label: 'Tutorial',
              accelerator: process.platform === 'darwin' ? 'Cmd+/' : 'Ctrl+/',
              click: (menuItem, browserWindow) => {
                if (browserWindow && browserWindow.webContents) browserWindow.webContents.send('menu-tutorial');
              }
            },
            {
              label: 'Help',
              click: (menuItem, browserWindow) => {
                if (browserWindow && browserWindow.webContents) browserWindow.webContents.send('menu-help');
              }
            }
          ]
        }
      ];
      const menu = Menu.buildFromTemplate(template);
      Menu.setApplicationMenu(menu);
    } catch (e) {
      console.warn('[main] Failed to set application menu', e);
    }
  })
  .catch((err) => console.error("💥 Ошибка при запуске приложения:", err));

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

// =============================================================
// 📚 IPC — работа с директориями и книгами
// =============================================================
ipcMain.handle(
  "get-books-dir",
  safeIpc(async () => BOOKS_DIR)
);

ipcMain.handle(
  "list-books",
  safeIpc(async () => {
    const entries = await fsp.readdir(BOOKS_DIR, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  })
);

ipcMain.handle(
  'rm-book',
  safeIpc(async (_, bookName) => {
    if (!bookName) throw new Error('Book name required');
    const dir = path.join(BOOKS_DIR, bookName);
    if (!isInsideBooksDir(dir)) throw new Error('Access denied');
    if (!fs.existsSync(dir)) throw new Error('Not found');
    // move to trash instead of permanent deletion
    const trashDir = path.join(BOOKS_DIR, '.trash');
    await fsp.mkdir(trashDir, { recursive: true });
    const safeTrashName = `${Date.now()}_${bookName}`;
    const dest = path.join(trashDir, safeTrashName);
    try {
      await fsp.rename(dir, dest);
    } catch (e) {
      // fallback: try moving contents then rmdir
      try {
        await fsp.mkdir(dest, { recursive: true });
        const entries = await fsp.readdir(dir, { withFileTypes: true });
        for (const ent of entries) {
          const src = path.join(dir, ent.name);
          const dst = path.join(dest, ent.name);
          await fsp.rename(src, dst);
        }
        await fsp.rmdir(dir);
      } catch (err) {
        console.error('[main][IPC] error moving to trash fallback', err);
        throw err;
      }
    }

    broadcast('books-updated', { book: bookName });
    console.log('[main][IPC] 🗑 Book moved to trash:', dest);
    return { ok: true, trashName: safeTrashName, original: bookName };
  })
);

ipcMain.handle(
  'rename-book',
  safeIpc(async (_, oldName, newName) => {
    if (!oldName || !newName) throw new Error('old and new names required');
    const oldDir = path.join(BOOKS_DIR, oldName);
    const newDir = path.join(BOOKS_DIR, newName);
    if (!isInsideBooksDir(oldDir) || !isInsideBooksDir(newDir)) throw new Error('Access denied');
    if (!fs.existsSync(oldDir)) throw new Error('Source not found');
    if (fs.existsSync(newDir)) throw new Error('Target already exists');

    await fsp.rename(oldDir, newDir);

    // Safer update of internal references:
    // - for JSON files: parse and replace string values that look like paths containing oldName/
    // - for HTML files: replace occurrences inside src/href attributes only
    async function walkAndFix(dir) {
      const ents = await fsp.readdir(dir, { withFileTypes: true });
      for (const e of ents) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          await walkAndFix(full);
          continue;
        }
        const ext = path.extname(full).toLowerCase();
        try {
          if (ext === '.json') {
            const txt = await fsp.readFile(full, 'utf8');
            let parsed;
            try {
              parsed = JSON.parse(txt);
            } catch (err) {
              parsed = null;
            }
            if (parsed !== null) {
              let changed = false;
              function recurse(obj) {
                if (typeof obj === 'string') {
                  if (obj.includes(oldName + '/')) {
                    changed = true;
                    return obj.split(oldName + '/').join(newName + '/');
                  }
                  return obj;
                }
                if (Array.isArray(obj)) return obj.map(recurse);
                if (obj && typeof obj === 'object') {
                  const out = {};
                  for (const k of Object.keys(obj)) out[k] = recurse(obj[k]);
                  return out;
                }
                return obj;
              }
              const newObj = recurse(parsed);
              if (changed) {
                await fsp.writeFile(full, JSON.stringify(newObj, null, 2), 'utf8');
                console.log('[main][IPC] 🔁 Updated JSON refs in', full);
              }
            }
          } else if (ext === '.html' || ext === '.htm') {
            let txt = await fsp.readFile(full, 'utf8');
            // replace only inside src/href attributes
            const escOld = oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const attrRe = new RegExp('((?:src|href)=["\']?)([^"\'>]*?)' + escOld + '(/[^"\'>]*)', 'g');
            const newTxt = txt.replace(attrRe, (m, p1, p2, p3) => `${p1}${p2}${newName}${p3}`);
            if (newTxt !== txt) {
              await fsp.writeFile(full, newTxt, 'utf8');
              console.log('[main][IPC] 🔁 Updated HTML refs in', full);
            }
          }
        } catch (err) {
          // non-blocking; log and continue
          console.error('[main][IPC] error processing file for rename fix', full, err);
        }
      }
    }

    try {
      await walkAndFix(newDir);
    } catch (e) {
      console.error('[main][IPC] error walking newDir after rename', e);
    }

    broadcast('books-updated', { from: oldName, to: newName });
    console.log('[main][IPC] 🔁 Book renamed:', oldDir, '→', newDir);
    return { ok: true };
  })
);

// restore a book from trash: (trashName, desiredName)
ipcMain.handle(
  'restore-book',
  safeIpc(async (_, trashName, desiredName) => {
    if (!trashName) throw new Error('trashName required');
    const trashPath = path.join(BOOKS_DIR, '.trash', trashName);
    if (!isInsideBooksDir(trashPath)) throw new Error('Access denied');
    if (!fs.existsSync(trashPath)) throw new Error('Not found in trash');
    const targetName = desiredName || (trashName.split('_').slice(1).join('_')) || `restored_${Date.now()}`;
    const targetPath = path.join(BOOKS_DIR, targetName);
    if (fs.existsSync(targetPath)) throw new Error('Target already exists');
    await fsp.rename(trashPath, targetPath);
    broadcast('books-updated', { restored: targetName });
    console.log('[main][IPC] 🔁 Book restored from trash:', targetPath);
    return { ok: true, restored: targetName };
  })
);

// =============================================================
// 📘 IPC — операции с файлами
// =============================================================
ipcMain.handle(
  'create-book',
  safeIpc(async (_, { name, title, description = '' }) => {
    if (typeof name !== 'string' || !name.trim() || name === '.' || name === '..'
      || /[\\/]/.test(name) || path.isAbsolute(name)) throw new Error('Недопустимое имя папки книги');
    if (typeof title !== 'string' || !title.trim()) throw new Error('Введите название книги');
    const bookDir = path.join(BOOKS_DIR, name);
    if (!isInsideBooksDir(bookDir)) throw new Error('Access denied');
    try {
      // mkdir without recursive is an atomic collision check, including double clicks.
      await fsp.mkdir(bookDir);
    } catch (error) {
      if (error.code === 'EEXIST') throw new Error('Книга с таким именем папки уже существует');
      throw error;
    }
    await fsp.writeFile(path.join(bookDir, 'book.json'), JSON.stringify({ title: title.trim(), description }, null, 2), { encoding: 'utf8', flag: 'wx' });
    await fsp.writeFile(path.join(bookDir, 'knowledge.json'), JSON.stringify({ categories: [], items: [] }, null, 2), { encoding: 'utf8', flag: 'wx' });
    broadcast('books-updated', { bookName: name });
    return { name };
  })
);

ipcMain.handle(
  "read-file",
  safeIpc(async (_, filePath) => {
    // debug: log incoming path and resolved form to help diagnose Access denied
    let resolvedPath;
    try {
      resolvedPath = path.resolve(filePath);
      console.log('[main][IPC] read-file request ->', { filePath, resolved: resolvedPath, BOOKS_DIR, inside: resolvedPath.startsWith(BOOKS_DIR) });
    } catch (e) {
      console.log('[main][IPC] read-file request -> could not resolve path', filePath, e?.message);
    }

    // Accept both absolute paths and paths relative to BOOKS_DIR (legacy callers)
    if (!isInsideBooksDir(resolvedPath || filePath)) {
      const alt = path.resolve(BOOKS_DIR, filePath);
      if (isInsideBooksDir(alt)) {
        console.log('[main][IPC] read-file -> treating as relative to BOOKS_DIR, resolved to', alt);
        filePath = alt;
      } else {
        throw new Error('Access denied');
      }
    }

    const data = await fsp.readFile(filePath, "utf8");
    return data;
  })
);

// =============================================================
// 🌐 Open external links safely (http/https only)
// =============================================================
ipcMain.handle(
  'open-external',
  safeIpc(async (_, url) => {
    const s = String(url || '');
    if (!/^https?:\/\//i.test(s)) throw new Error('Only http/https URLs are allowed');
    await shell.openExternal(s);
    return 'ok';
  })
);

ipcMain.handle(
  "write-file",
  safeIpc(async (_, filePath, content) => {
    // debug: log incoming path and resolved form to help diagnose Access denied
    let resolvedPathWrite;
    try {
      resolvedPathWrite = path.resolve(filePath);
      console.log('[main][IPC] write-file request ->', { filePath, resolved: resolvedPathWrite, BOOKS_DIR, inside: resolvedPathWrite.startsWith(BOOKS_DIR) });
    } catch (e) {
      console.log('[main][IPC] write-file request -> could not resolve path', filePath, e?.message);
    }

    // Accept both absolute paths and paths relative to BOOKS_DIR (legacy callers)
    if (!isInsideBooksDir(resolvedPathWrite || filePath)) {
      const alt = path.resolve(BOOKS_DIR, filePath);
      if (isInsideBooksDir(alt)) {
        console.log('[main][IPC] write-file -> treating as relative to BOOKS_DIR, resolved to', alt);
        filePath = alt;
      } else {
        throw new Error('Access denied');
      }
    }
    // Ensure parent directory exists to avoid ENOENT when writing into a new book folder
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      await fsp.mkdir(dir, { recursive: true });
    }
    await fsp.writeFile(filePath, content, "utf8");
    // If this was a map.json write, broadcast a dedicated channel so renderers can handle map updates
    try {
      const normalized = filePath.replace(/\\/g, '/');
      if (normalized.endsWith('/map.json')) {
        // attempt to parse JSON content and include it
        let parsed = null;
        try { parsed = JSON.parse(content); } catch (_) { parsed = null; }
        broadcast('map-updated', { filePath, map: parsed });
      } else {
        broadcast("kb-updated", { filePath });
      }
    } catch (err) {
      broadcast("kb-updated", { filePath });
    }
    return "ok";
  })
);

ipcMain.handle(
  "read-json",
  safeIpc(async (_, filePath) => {
    if (!isInsideBooksDir(filePath)) throw new Error("Access denied");
    const data = await fsp.readFile(filePath, "utf8");
    return JSON.parse(data);
  })
);

ipcMain.handle(
  "write-json",
  safeIpc(async (_, filePath, obj) => {
    if (!isInsideBooksDir(filePath)) throw new Error("Access denied");
    // Ensure parent directory exists so writing structure.json (or others) won't fail
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      await fsp.mkdir(dir, { recursive: true });
    }
    await fsp.writeFile(filePath, JSON.stringify(obj, null, 2), "utf8");
    try {
      const normalized = filePath.replace(/\\/g, '/');
      if (normalized.endsWith('/map.json')) {
        broadcast('map-updated', { filePath, map: obj });
      } else {
        broadcast("kb-updated", { filePath });
      }
    } catch (err) {
      broadcast("kb-updated", { filePath });
    }
    return "ok";
  })
);

// =============================================================
// �️ Save Map Data
// =============================================================
ipcMain.handle(
  "save-map",
  safeIpc(async (_, bookName, mapData) => {
    if (!bookName) throw new Error("bookName required");
    const mapPath = path.join(BOOKS_DIR, bookName, 'map.json');
    if (!isInsideBooksDir(mapPath)) throw new Error("Access denied");
    
    // Ensure map.json directory exists
    const dir = path.dirname(mapPath);
    if (!fs.existsSync(dir)) {
      await fsp.mkdir(dir, { recursive: true });
    }
    
    // Save map data with pretty formatting
    await fsp.writeFile(mapPath, JSON.stringify(mapData, null, 2), "utf8");
    console.log('[main][IPC] map saved ->', { mapPath, markerCount: (mapData.markers || []).length });
    
    // Broadcast map update to all renderers
    broadcast('map-updated', { filePath: mapPath, map: mapData });
    
    return "ok";
  })
);

// =============================================================
// �💾 Autosave Scene
// =============================================================
ipcMain.handle(
  "autosave-scene",
  safeIpc(async (_, filePath, html) => {
    // debug: autosave incoming path
    let resolvedAutosave;
    try {
      resolvedAutosave = path.resolve(filePath);
      console.log('[main][IPC] autosave-scene ->', { filePath, resolved: resolvedAutosave, BOOKS_DIR, inside: resolvedAutosave.startsWith(BOOKS_DIR) });
    } catch (e) {
      console.log('[main][IPC] autosave-scene -> could not resolve path', filePath, e?.message);
    }

    // Accept both absolute paths and paths relative to BOOKS_DIR (legacy callers)
    if (!isInsideBooksDir(resolvedAutosave || filePath)) {
      const alt = path.resolve(BOOKS_DIR, filePath);
      if (isInsideBooksDir(alt)) {
        console.log('[main][IPC] autosave-scene -> treating as relative to BOOKS_DIR, resolved to', alt);
        filePath = alt;
      } else {
        throw new Error('Access denied');
      }
    }

    // Saving an open scene must not recreate it after deletion in another action.
    const handle = await fsp.open(filePath, 'r+');
    try {
      await handle.writeFile(html, 'utf8');
      await handle.truncate(Buffer.byteLength(html, 'utf8'));
    } finally {
      await handle.close();
    }

    const payload = { filePath, time: new Date().toISOString() };
    broadcast("scene-saved", payload);

    console.log("� [main] scene-saved:", payload);
    return "ok";
  })
);

// =============================================================
// 🧱 Project Structure — главы и сцены
// =============================================================
ipcMain.handle(
  "save-history",
  safeIpc(async (_, filePath, html) => {
    // debug: save-history incoming path
    let resolvedHist;
    try {
      resolvedHist = path.resolve(filePath);
      console.log('[main][IPC] save-history ->', { filePath, resolved: resolvedHist, BOOKS_DIR, inside: resolvedHist.startsWith(BOOKS_DIR) });
    } catch (e) {
      console.log('[main][IPC] save-history -> could not resolve path', filePath, e?.message);
    }

    if (!isInsideBooksDir(resolvedHist || filePath)) {
      const alt = path.resolve(BOOKS_DIR, filePath);
      if (isInsideBooksDir(alt)) {
        console.log('[main][IPC] save-history -> treating as relative to BOOKS_DIR, resolved to', alt);
        filePath = alt;
      } else {
        throw new Error('Access denied');
      }
    }

    const historyPath = filePath.replace(/\.[^./\\]+$/, '') + '_history.json';
    let history = [];

    if (fs.existsSync(historyPath)) {
      try {
        history = JSON.parse(await fsp.readFile(historyPath, "utf8"));
      } catch {
        history = [];
      }
    }

    history.push({
      time: new Date().toISOString(),
      size: html.length,
      snippet: html.slice(0, 80),
    });

    if (history.length > 20) history = history.slice(-20);

    await fsp.writeFile(historyPath, JSON.stringify(history, null, 2), "utf8");
    console.log("🕓 [main] История сохранена:", historyPath);

    const payload = { filePath, count: history.length, time: new Date().toISOString() };
    // broadcast so all renderer windows can react (preload bridges to local EventBus)
    broadcast("scene-history-saved", payload);

    return { ok: true, count: history.length };
  })
);

ipcMain.handle(
  "get-structure",
  safeIpc(async (_, bookName) => {
    const baseDir = path.join(BOOKS_DIR, bookName, "chapters");
    const bookDir = path.join(BOOKS_DIR, bookName);
    const structPath = path.join(bookDir, 'structure.json');
    if (!isInsideBooksDir(baseDir)) throw new Error("Access denied");

    async function readRecursive(dir) {
      const entries = await fsp.readdir(dir, { withFileTypes: true });
      const result = [];
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          result.push({
            type: "folder",
            name: e.name,
            children: await readRecursive(full),
          });
        } else if (e.isFile()) {
          result.push({
            type: "file",
            name: e.name,
            path: full.replace(BOOKS_DIR + path.sep, ""),
          });
        }
      }
      return result;
    }

    // Clean structure.json from dead references
    if (fs.existsSync(structPath)) {
      try {
        const raw = await fsp.readFile(structPath, 'utf8');
        const structure = JSON.parse(raw);
        if (Array.isArray(structure)) {
          let changed = false;
          function cleanNode(node) {
            if (!node) return null;
            if (node.type === 'file' || node.type === 'scene') {
              const rel = node.path || (node.name ? `chapters/${node.name}` : null);
              if (!rel) return null;
              const abs = path.join(bookDir, rel);
              if (!fs.existsSync(abs)) {
                console.log('[get-structure] Removing dead reference:', rel);
                changed = true;
                return null;
              }
              return node;
            }
            if (node.children && Array.isArray(node.children)) {
              node.children = node.children.map(cleanNode).filter(Boolean);
            }
            return node;
          }
          const cleaned = structure.map(cleanNode).filter(Boolean);
          if (changed) {
            await fsp.writeFile(structPath, JSON.stringify(cleaned, null, 2), 'utf8');
            console.log('[get-structure] Cleaned structure.json for', bookName);
          }
        }
      } catch (e) {
        console.warn('[get-structure] Failed to clean structure.json:', e);
      }
    }

    return fs.existsSync(baseDir) ? await readRecursive(baseDir) : [];
  })
);

ipcMain.handle(
  "create-scene",
  safeIpc(async (_, book, chapter, name) => {
    const dir = path.join(BOOKS_DIR, book, "chapters", chapter);
    const filePath = path.join(dir, `${name}.html`);
    if (!isInsideBooksDir(filePath)) throw new Error("Access denied");

    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(filePath, "<p>New scene</p>", "utf8");
    console.log("[main][IPC] 🆕 Scene created:", filePath);
    return { filePath };
  })
);

ipcMain.handle(
  "rename-scene",
  safeIpc(async (_, book, oldPath, newName) => {
    const oldFull = path.join(BOOKS_DIR, book, oldPath);
    // Гарантируем расширение .html для нового имени
    let targetName = String(newName || '').trim();
    const oldExt = path.extname(oldFull) || '.html';
    if (!path.extname(targetName)) targetName = targetName + oldExt;
    const newFull = path.join(path.dirname(oldFull), targetName);
    if (!isInsideBooksDir(oldFull) || !isInsideBooksDir(newFull)) throw new Error("Access denied");
    await fsp.rename(oldFull, newFull);
    console.log("[main][IPC] ✏️ Scene renamed:", oldFull, "→", newFull);
    return { oldPath, newName: path.basename(newFull), newPath: path.relative(path.join(BOOKS_DIR, book), newFull).replace(/\\/g, '/') };
  })
);

ipcMain.handle(
  "delete-scene",
  safeIpc(async (_, book, scenePath) => {
    const abs = path.join(BOOKS_DIR, book, scenePath);
    if (!isInsideBooksDir(abs)) throw new Error("Access denied");

    // If the exact path exists and is a file — remove it
    if (fs.existsSync(abs)) {
      const stat = await fsp.stat(abs);
      if (stat.isDirectory()) {
        // If it's a directory, prefer deleting index.html inside it
        const indexPath = path.join(abs, 'index.html');
        if (fs.existsSync(indexPath)) {
          await fsp.unlink(indexPath);
          console.log('[main][IPC] 🗑 Scene deleted (index in dir):', indexPath);
          const rel = path.relative(path.join(BOOKS_DIR, book), indexPath).replace(/\\/g, '/');
          return { deleted: rel };
        }
        throw new Error('Path is a directory and no index.html was found to delete');
      } else {
        await fsp.unlink(abs);
        console.log('[main][IPC] 🗑 Scene deleted:', abs);
        return { deleted: scenePath };
      }
    }

    // If the exact path does not exist, try to find a matching file in the same directory
    const dir = path.dirname(abs);
    const baseName = path.basename(abs, path.extname(abs));

    if (fs.existsSync(dir)) {
      const entries = await fsp.readdir(dir);
      // try to find a file whose basename (without ext) matches
      const match = entries.find((e) => path.basename(e, path.extname(e)) === baseName);
      if (match) {
        const found = path.join(dir, match);
        await fsp.unlink(found);
        console.log('[main][IPC] 🗑 Scene deleted (matched by basename):', found);
        const rel = path.relative(path.join(BOOKS_DIR, book), found).replace(/\\/g, '/');
        return { deleted: rel };
      }
      // as a last resort, if scenePath looked like a directory name, try index.html inside it
      const maybeIndex = path.join(abs, 'index.html');
      if (fs.existsSync(maybeIndex)) {
        await fsp.unlink(maybeIndex);
        console.log('[main][IPC] 🗑 Scene deleted (index fallback):', maybeIndex);
        const rel = path.relative(path.join(BOOKS_DIR, book), maybeIndex).replace(/\\/g, '/');
        return { deleted: rel };
      }
    }

    // nothing found
    throw new Error(`Not found: ${abs}`);
  })
);

// =============================================================
// 🧠 Knowledge Base
// =============================================================
ipcMain.handle(
  "read-knowledge",
  safeIpc(async (_, book) => {
    const kbPath = path.join(BOOKS_DIR, book, "knowledge.json");
    if (!isInsideBooksDir(kbPath)) throw new Error("Access denied");
    // Ensure parent directory exists (books/<BookName>/). Without this
    // writeFile will fail with ENOENT if the book folder is missing.
    const kbDir = path.dirname(kbPath);
    if (!fs.existsSync(kbDir)) {
      await fsp.mkdir(kbDir, { recursive: true });
    }

    if (!fs.existsSync(kbPath)) {
      await fsp.writeFile(kbPath, JSON.stringify({ categories: [], items: [] }, null, 2), "utf8");
    }
    const data = JSON.parse(await fsp.readFile(kbPath, "utf8"));
    return data;
  })
);

ipcMain.handle(
  "write-knowledge",
  safeIpc(async (_, book, data) => {
    const kbPath = path.join(BOOKS_DIR, book, "knowledge.json");
    if (!isInsideBooksDir(kbPath)) throw new Error("Access denied");
    console.log("[main][IPC] write-knowledge payload:", JSON.stringify(data));
    await fsp.writeFile(kbPath, JSON.stringify(data, null, 2), "utf8");
    console.log("[main][IPC] 💾 Knowledge updated:", book);
    broadcast("kb-updated", { book });
    return "ok";
  })
);

// =============================================================
// 🖼️ Save asset (image/file) under books/<Book>/assets/category/
// payload: (book, filename, base64Data, category = 'textures')
// returns: relative path 'assets/category/<filename>'
// =============================================================
ipcMain.handle(
  "save-asset",
  safeIpc(async (_, book, filename, base64Data, category = 'textures') => {
    const assetsDir = path.join(BOOKS_DIR, book, "assets", category);
    if (!isInsideBooksDir(assetsDir)) throw new Error("Access denied");

    // ensure dir
    await fsp.mkdir(assetsDir, { recursive: true });

  // transliterate and sanitize filename, add timestamp
  const base = path.basename(filename);
  const transl = transliterateFilename(base);
  const fileNameWithTs = transl;
  const filePath = path.join(assetsDir, fileNameWithTs);

    // base64Data could be data:<mime>;base64,<data> or raw base64
    let raw = base64Data;
    const match = String(base64Data).match(/^data:(.+);base64,(.*)$/);
    if (match) raw = match[2];

    const buffer = Buffer.from(raw, "base64");
    await fsp.writeFile(filePath, buffer);

    const rel = path.join("assets", category, fileNameWithTs).replace(/\\/g, "/");
    const fileUrl = pathToFileURL(path.resolve(filePath)).href;
    console.log("[main][IPC] save-asset ->", filePath, "(rel:", rel, ", url:", fileUrl, ")");
    return { rel, url: fileUrl };
  })
);

// =============================================================
// Save asset from remote URL (download and store under books/<book>/assets)
// payload: (book, url)
// returns: { rel, url }
// =============================================================
ipcMain.handle(
  "save-asset-from-url",
  safeIpc(async (_, book, remoteUrl) => {
    if (!remoteUrl || !/^https?:\/\//i.test(String(remoteUrl))) throw new Error('Only http/https URLs are allowed');
    const assetsDir = path.join(BOOKS_DIR, book, "assets");
    if (!isInsideBooksDir(assetsDir)) throw new Error("Access denied");
    await fsp.mkdir(assetsDir, { recursive: true });

    const { URL } = require('url');
    const parsed = new URL(remoteUrl);
    const baseName = path.basename(parsed.pathname) || `remote-${Date.now()}`;
    const transl = transliterateFilename(baseName);
    const filePath = path.join(assetsDir, transl);

    // download
    await new Promise((resolve, reject) => {
      const client = parsed.protocol === 'https:' ? require('https') : require('http');
      const req = client.get(remoteUrl, (res) => {
        if (res.statusCode && res.statusCode >= 400) return reject(new Error('Failed to download image, status ' + res.statusCode));
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', async () => {
          try {
            const buf = Buffer.concat(chunks);
            await fsp.writeFile(filePath, buf);
            resolve();
          } catch (e) { reject(e); }
        });
      });
      req.on('error', reject);
      req.setTimeout(30_000, () => { req.abort(); reject(new Error('Download timeout')); });
    });

    const rel = path.join('assets', transl).replace(/\\/g, '/');
    const fileUrl = pathToFileURL(path.resolve(filePath)).href;
    console.log('[main][IPC] save-asset-from-url ->', filePath, '(rel:', rel, ', url:', fileUrl, ')');
    return { rel, url: fileUrl };
  })
);

// =============================================================
// Delete asset
// =============================================================
ipcMain.handle(
  'delete-asset',
  safeIpc(async (_, book, relPath) => {
    const abs = path.join(BOOKS_DIR, book, relPath);
    if (!isInsideBooksDir(abs)) throw new Error('Access denied');
    if (!fs.existsSync(abs)) throw new Error('Not found');
    await fsp.unlink(abs);
    console.log('[main][IPC] delete-asset ->', abs);
    return true;
  })
);

// =============================================================
// List assets by type (textures, sounds, etc.) under books/<book>/assets/
// =============================================================
ipcMain.handle(
  'list-assets',
  safeIpc(async (_, book, category = 'textures') => {
    const dir = path.join(BOOKS_DIR, book, 'assets', category);
    if (!isInsideBooksDir(dir)) throw new Error('Access denied');
    if (!fs.existsSync(dir)) return [];
    
    // List files recursively
    const collect = async (baseDir) => {
      const entries = await fsp.readdir(baseDir, { withFileTypes: true });
      const files = [];
      for (const entry of entries) {
        const fullPath = path.join(baseDir, entry.name);
        if (entry.isDirectory()) {
          files.push(...await collect(fullPath));
        } else {
          // Return relative path from assets dir
          const rel = path.relative(dir, fullPath).replace(/\\/g, '/');
          files.push(rel);
        }
      }
      return files;
    };
    
    const all = await collect(dir);
    // Sort and filter by image extensions for textures
    if (category === 'textures') {
      return all.filter(f => /\.(png|jpg|jpeg|gif|webp)$/i.test(f)).sort();
    }
    return all.sort();
  })
);

// =============================================================
// Read asset and return data URL (for renderer preview)
// =============================================================
ipcMain.handle(
  "read-asset",
  safeIpc(async (_, book, relPath) => {
    const abs = path.join(BOOKS_DIR, book, relPath);
    if (!isInsideBooksDir(abs)) throw new Error("Access denied");
    if (!fs.existsSync(abs)) throw new Error("Not found");
    const buf = await fsp.readFile(abs);
    // guess mime from ext
    const ext = path.extname(abs).toLowerCase();
    let mime = "application/octet-stream";
    if (ext === ".png") mime = "image/png";
    else if (ext === ".jpg" || ext === ".jpeg") mime = "image/jpeg";
    else if (ext === ".gif") mime = "image/gif";
    const dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
    return dataUrl;
  })
);

// =============================================================
// Map history helpers: list and read snapshots under books/<book>/map-history/
// =============================================================
ipcMain.handle(
  'list-map-history',
  safeIpc(async (_, book) => {
    const dir = path.join(BOOKS_DIR, book, 'map-history');
    if (!isInsideBooksDir(dir)) throw new Error('Access denied');
    if (!fs.existsSync(dir)) return [];
    const entries = await fsp.readdir(dir);
    // return filenames sorted descending (newest first)
    return entries.sort().reverse();
  })
);

ipcMain.handle(
  'read-map-history',
  safeIpc(async (_, book, filename) => {
    const p = path.join(BOOKS_DIR, book, 'map-history', filename);
    if (!isInsideBooksDir(p)) throw new Error('Access denied');
    if (!fs.existsSync(p)) throw new Error('Not found');
    const data = await fsp.readFile(p, 'utf8');
    return JSON.parse(data);
  })
);
