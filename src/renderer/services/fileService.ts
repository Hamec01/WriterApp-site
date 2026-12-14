// === src/renderer/services/fileService.ts ===
// ─────────────────────────────────────────────────────────────
// fileService.ts
// Универсальные функции для чтения, записи и автосохранения файлов через IPC
// ─────────────────────────────────────────────────────────────

import eventBus, { EVENTS } from "../utils/eventBus";

/**
 * Прочитать текстовый файл
 */
export async function readText(filePath: string): Promise<string> {
  try {
    const res = await window.api.readFile(filePath);
    if (!res.success) throw new Error(res.error || `Ошибка при чтении файла: ${filePath}`);
    return res.data;
  } catch (err) {
    console.error("[fileService] readText error:", err);
    throw err;
  }
}

/**
 * Записать текстовый файл
 */
export async function writeText(filePath: string, content: string): Promise<void> {
  try {
    const res = await window.api.writeFile(filePath, content);
    if (!res.success) throw new Error(res.error || `Ошибка при записи файла: ${filePath}`);
  } catch (err) {
    console.error("[fileService] writeText error:", err);
    throw err;
  }
}

/**
 * Автосохранение сцены
 * Сохраняет текущий HTML редактора в файле и уведомляет все окна.
 */
export async function autosaveScene(filePath: string, html: string): Promise<void> {
  try {
    const res = await window.api.autosaveScene(filePath, html);
    if (!res.success) throw new Error(res.error || `Ошибка автосохранения: ${filePath}`);

    // 🔔 Уведомляем приложение
    eventBus.dispatchEvent(
      new CustomEvent(EVENTS.SCENE_SAVED, {
        detail: { filePath, time: new Date().toISOString() },
      })
    );
  } catch (err) {
    console.error("[fileService] autosaveScene error:", err);
    throw err;
  }
}

/**
 * Сохранить историю версий сцены
 * Создаёт файл _history.json и добавляет туда новую запись.
 */
export async function saveHistory(filePath: string, html: string): Promise<number> {
  try {
    const res = await window.api.saveHistory(filePath, html);
    if (!res.success) throw new Error(res.error || `Ошибка сохранения истории: ${filePath}`);

    // 🧭 Рассылаем сигнал о новой версии сцены
    eventBus.dispatchEvent(
      new CustomEvent(EVENTS.SCENE_HISTORY_SAVED, {
        detail: {
          filePath,
          time: new Date().toISOString(),
          count: res.data?.count ?? 0,
        },
      })
    );

    return res.data?.count ?? 0;
  } catch (err) {
    console.error("[fileService] saveHistory error:", err);
    throw err;
  }
}
