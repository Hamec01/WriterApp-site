// soundService.ts
// Сервис для получения списка mp3-файлов из assets/sounds выбранной книги

export async function listSoundFiles(): Promise<string[]> {
  return await window.api.listSoundFiles();
}
