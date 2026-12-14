// ─────────────────────────────────────────────────────────────
// 📁 projectService.ts
// Работа с проектами, структурой книги и загрузкой сцен
// ─────────────────────────────────────────────────────────────

/**
 * 🔹 Получить список всех доступных книг
 * Возвращает string[]
 */
export async function listBooks(): Promise<string[]> {
  try {
    const res = await window.api.listBooks();
    if (!res || res.success !== true || !Array.isArray(res.data)) {
      const msg = (res && (res as any).error) || "Некорректный ответ: ожидается массив книг";
      throw new Error(msg);
    }
    return res.data;
  } catch (err) {
    console.error("listBooks error:", err);
    throw err;
  }
}

/**
 * 🔹 Получить структуру книги (главы / сцены)
 */
export async function getStructure(bookName: string): Promise<any> {
  try {
    const res = await window.api.getStructure(bookName);
    if (!res || res.success !== true) {
      const msg = (res && (res as any).error) || "Ошибка при получении структуры книги";
      throw new Error(msg);
    }
    return res.data;
  } catch (err) {
    console.error("getStructure error:", err);
    throw err;
  }
}

/**
 * 🔹 Открыть сцену (читать HTML содержимое)
 */
export async function openScene(path: string): Promise<string> {
  try {
    const res = await window.api.readFile(path);
    if (!res || res.success !== true) {
      const msg = (res && (res as any).error) || `Ошибка открытия сцены: ${path}`;
      throw new Error(msg);
    }
    return String(res.data ?? "");
  } catch (err) {
    console.error("openScene error:", err);
    throw err;
  }
}
