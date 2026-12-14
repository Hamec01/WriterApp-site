// === preload.js ===
const { contextBridge, ipcRenderer } = require("electron");

console.log("✅ [preload] запущен");

// ===================================================================
// 🧠 Локальный EventBus (внутренний мост внутри renderer)
// ===================================================================
const EventBus = (() => {
  const map = new Map();
  return {
    on(channel, callback) {
      if (!map.has(channel)) map.set(channel, new Set());
      map.get(channel).add(callback);
      return () => map.get(channel)?.delete(callback);
    },
    emit(channel, payload) {
      const listeners = map.get(channel);
      if (!listeners) return;
      for (const cb of listeners) {
        try {
          cb(payload);
        } catch (err) {
          console.error("❌ [EventBus] handler error:", err);
        }
      }
    },
  };
})();

// ===================================================================
// 🌐 Универсальный helper для безопасных IPC-вызовов
// ===================================================================
/**
 * Универсальная обёртка вокруг ipcRenderer.invoke.
 * Всегда возвращает объект формата:
 * { success: true, data } или { success: false, error }
 */
async function invokeSafe(channel, ...args) {
  try {
    const result = await ipcRenderer.invoke(channel, ...args);

    // если main уже вернул структурированный ответ
    if (result && typeof result === "object" && "success" in result) {
      return result;
    }

    // иначе оборачиваем "сырые" данные вручную
    return { success: true, data: result };
  } catch (err) {
    return { success: false, error: err?.message || String(err) };
  }
}

// ===================================================================
// 🌉 window.api — основной мост приложения
// ===================================================================
const api = {
  // =====================================================
  // 📁 Директории и книги
  // =====================================================
  getBooksDir: () => invokeSafe("get-books-dir"),
  listBooks: () => invokeSafe("list-books"),

  // =====================================================
  // 📄 Работа с файлами и JSON
  // =====================================================
  readFile: (filePath) => invokeSafe("read-file", filePath),
  writeFile: (filePath, content) => invokeSafe("write-file", filePath, content),
  readJson: (filePath) => invokeSafe("read-json", filePath),
  writeJson: (filePath, obj) => invokeSafe("write-json", filePath, obj),

  // =====================================================
  // 💾 Автосохранение и история
  // =====================================================
  autosaveScene: (filePath, html) => invokeSafe("autosave-scene", filePath, html),
  saveHistory: (filePath, html) => invokeSafe("save-history", filePath, html),

  // =====================================================
  // 🧱 Структура книги и управление сценами
  // =====================================================
  getStructure: (bookName) => invokeSafe("get-structure", bookName),
  createScene: (book, chapter, name) => invokeSafe("create-scene", book, chapter, name),
  renameScene: (book, oldPath, newName) => invokeSafe("rename-scene", book, oldPath, newName),
  deleteScene: (book, scenePath) => invokeSafe("delete-scene", book, scenePath),

  // =====================================================
  // 🧠 База знаний
  // =====================================================
  readKnowledge: (bookName) => invokeSafe("read-knowledge", bookName),
  writeKnowledge: (bookName, data) => invokeSafe("write-knowledge", bookName, data),

  // =====================================================
  // 🗺️ Карта
  // =====================================================
  saveMap: (bookName, mapData) => invokeSafe("save-map", bookName, mapData),
  
  // =====================================================
  // 🌐 Открыть внешнюю ссылку в браузере
  // =====================================================
  openExternal: (url) => invokeSafe('open-external', url),
  // =====================================================
  // 🖼️ Сохранение ассета (из base64)
  // =====================================================
  saveAsset: (bookName, filename, base64Data) => invokeSafe("save-asset", bookName, filename, base64Data),
  // Save asset by remote URL (download into book assets)
  saveAssetFromUrl: (bookName, url) => invokeSafe("save-asset-from-url", bookName, url),

  // =====================================================
  // 📤 Export API (main -> export runner)
  // =====================================================
  exportRun: (bookName, formats, options) => invokeSafe('export-run', { bookName, formats, options }),
  checkEbookConvert: () => invokeSafe('check-ebook-convert'),

  // =====================================================
  // 🧭 Локальный EventBus для renderer-компонентов
    // =====================================================
    // 🔊 Получить список mp3-файлов для текущей книги
    // =====================================================
    listSoundFiles: async () => {
      const res = await invokeSafe('list-sound-files');
      if (res && res.success && Array.isArray(res.data)) return res.data;
      return [];
    },
    
    // =====================================================
    // 🔤 Grammar and Spell Checking
    // =====================================================
    checkGrammarLanguageTool: (text, language = 'ru') => invokeSafe('check-grammar-languagetool', text, language),
    checkSpellingYandex: (text) => invokeSafe('check-spelling-yandex', text),
    addWordToDictionary: (word) => invokeSafe('add-word-to-dictionary', word),
    setSpellCheckLanguage: (language) => invokeSafe('set-spellcheck-language', language),

  // =====================================================
  on: (channel, callback) => EventBus.on(channel, callback),
  emit: (channel, payload) => EventBus.emit(channel, payload),

  // =====================================================
  // 📡 Прямые IPC-вызовы (если нужен raw-доступ)
  // =====================================================
  send: (channel, data) => ipcRenderer.send(channel, data),
  invoke: (channel, ...args) => invokeSafe(channel, ...args),
  // Open a separate native map window
  openMapWindow: (bookName) => invokeSafe('open-map-window', bookName),
};

// ===================================================================
// 🌍 Экспорт в глобальную область окна
// ===================================================================
contextBridge.exposeInMainWorld("api", api);
console.log("🌉 [preload] window.api инициализирован");

// ===================================================================
// 🔁 main → renderer события (глобальные broadcast-уведомления)
// ===================================================================
ipcRenderer.on("kb-updated", (_, data) => {
  console.log("♻️ [preload] kb-updated:", data);
  EventBus.emit("kb-updated", data);
});

// Open KB item request from main -> tell renderer components
ipcRenderer.on('open-kb-item', (_, data) => {
  console.log('🌐 [preload] open-kb-item:', data);
  EventBus.emit('open-kb-item', data);
});

// Forward map-updated events to renderer with proper event name
ipcRenderer.on('map-updated', (_, data) => {
  console.log('🗺️ [preload] map-updated:', data);
  EventBus.emit('map-updated', data);
});

ipcRenderer.on("scene-saved", (_, data) => {
  console.log("💾 [preload] scene-saved:", data);
  EventBus.emit("scene-saved", data);
});

ipcRenderer.on("scene-history-saved", (_, data) => {
  console.log("🕓 [preload] scene-history-saved:", data);
  EventBus.emit("scene-history-saved", data);
});

ipcRenderer.on("books-updated", (_, data) => {
  console.log("📚 [preload] books-updated:", data);
  EventBus.emit("books-updated", data);
});

// Broadcast from main: export progress updates
ipcRenderer.on('export-progress', (_, data) => {
  console.log('📤 [preload] export-progress:', data);
  EventBus.emit('export-progress', data);
});

// Menu -> renderer bridge
ipcRenderer.on('menu-export', (_, data) => {
  console.log('📁 [preload] menu-export received', data);
  EventBus.emit('menu-export', data || null);
});
ipcRenderer.on('menu-save', (_, data) => {
  console.log('💾 [preload] menu-save received', data);
  EventBus.emit('menu-save', data || null);
});
ipcRenderer.on('menu-tutorial', (_, data) => {
  console.log('📘 [preload] menu-tutorial received', data);
  EventBus.emit('menu-tutorial', data || null);
});
ipcRenderer.on('menu-help', (_, data) => {
  console.log('📖 [preload] menu-help received', data);
  EventBus.emit('menu-help', data || null);
});
