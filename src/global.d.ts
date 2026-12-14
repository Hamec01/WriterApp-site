// === src/global.d.ts ===
export {};

declare global {
  /** Унифицированный тип всех IPC-ответов */
  type ApiResponse<T = any> =
    | { success: true; data: T }
    | { success: false; error: string };

  interface Window {
    __writerFlushMap?: () => Promise<void>;
    api: {
  // =====================================================
  // Работа с файлами и директориями
  // =====================================================

      /** Абсолютный путь к директории с книгами */
      getBooksDir(): Promise<ApiResponse<string>>;

      /** Список всех книг (папок) */
      listBooks(): Promise<ApiResponse<string[]>>;

  // =====================================================
  // Работа с файлами (текст, JSON, HTML)
  // =====================================================

      /** Чтение файла как текста */
      readFile(filePath: string): Promise<ApiResponse<string>>;

      /** Запись текстового файла */
      writeFile(filePath: string, content: string): Promise<ApiResponse<"ok">>;

      /** Чтение JSON */
      readJson<T = any>(filePath: string): Promise<ApiResponse<T>>;

      /** Запись JSON */
      writeJson(filePath: string, obj: any): Promise<ApiResponse<"ok">>;

  // =====================================================
  // Автосохранение и история
  // =====================================================

      /** Автосохранение сцены */
      autosaveScene(filePath: string, html: string): Promise<ApiResponse<"ok">>;

      /** Сохранение истории изменений */
      saveHistory(
        filePath: string,
        html: string
      ): Promise<ApiResponse<{ ok: true; count: number }>>;

  // =====================================================
  // Структура книги (главы и сцены)
  // =====================================================

      /** Рекурсивная структура /books/<bookName>/chapters */
      getStructure(
        bookName: string
      ): Promise<
        ApiResponse<
          {
            title: string;
            type: "chapter" | "scene";
            path?: string;
            children?: any[];
          }[]
        >
      >;

      /** Создание новой сцены */
      createScene(
        book: string,
        chapter: string,
        name: string
      ): Promise<ApiResponse<{ filePath: string }>>;

      /** Переименование сцены */
      renameScene(
        book: string,
        oldPath: string,
        newName: string
      ): Promise<ApiResponse<{ oldPath: string; newName: string }>>;

      /** Удаление сцены */
      deleteScene(
        book: string,
        scenePath: string
      ): Promise<ApiResponse<{ deleted: string }>>;

      // =====================================================
      // 🧠 База знаний
      // =====================================================

      /** Чтение базы знаний (knowledge.json) */
      readKnowledge(
        bookName: string
      ): Promise<
        ApiResponse<{
          categories: { name: string; color?: string }[];
          items: {
            id: string;
            type: string;
            title: string;
            description?: string;
          }[];
        }>
      >;

      /** Запись базы знаний */
      writeKnowledge(
        bookName: string,
        data: any
      ): Promise<ApiResponse<"ok">>;

  // =====================================================
  // External links
  // =====================================================
      /** Open URL in external browser (http/https only) */
      openExternal(url: string): Promise<ApiResponse<"ok">>;

  // =====================================================
  // Asset helpers (images/files stored under a book)
  // =====================================================
  /** Save base64 data as an asset under the book folder (returns saved relative path or null) */
  saveAsset(bookName: string, filename: string, base64Data: string): Promise<ApiResponse<string | null>>;
  /** Download a remote URL into the book assets and return the saved relative path */
  saveAssetFromUrl(bookName: string, url: string): Promise<ApiResponse<string | null>>;

  // =====================================================
  // IPC — коммуникация main <-> renderer
  // =====================================================

      /** Отправка сигнала без ожидания ответа */
      send(channel: string, data?: any): void;

      /** Вызов IPC с ожиданием ответа (универсальный метод) */
      invoke(channel: string, ...args: any[]): Promise<ApiResponse<any>>;

  /** Запустить экспорт книги в main-процессе
   * formats: массив строк, например ['html','pdf','docx','md']
   */
  exportRun?(bookName: string, formats: string[], options?: { includeImages?: boolean; chapterTitleFilter?: string; selectedScenePaths?: string[] }): Promise<ApiResponse<{ files: { format: string; path: string }[]; errors?: { format: string; error: string }[]; targetDir: string }>>;

    /** Проверить наличие Calibre ebook-convert (для MOBI/AZW3) */
    checkEbookConvert(): Promise<ApiResponse<{ found: boolean; path?: string; version?: string }>>;

  // =====================================================
  // Grammar and Spell Checking
  // =====================================================

      /** Проверка грамматики через LanguageTool */
      checkGrammarLanguageTool(text: string, language?: 'ru' | 'en'): Promise<ApiResponse<any>>;

      /** Проверка орфографии через Yandex Speller */
      checkSpellingYandex(text: string): Promise<ApiResponse<any>>;

      /** Добавить слово в системный словарь проверки орфографии */
      addWordToDictionary(word: string): Promise<ApiResponse<{ success: boolean; word: string }>>;

      /** Установить язык проверки орфографии */
      setSpellCheckLanguage(language: 'ru' | 'en'): Promise<ApiResponse<{ language: string; success: boolean }>>;

  // =====================================================
  // Локальный EventBus (внутренний обмен в renderer)
  // =====================================================

      /** Подписка на локальное событие */
      on(channel: string, callback: (data: any) => void): () => void;

      /** Отправка события в EventBus */
      emit(channel: string, data?: any): void;

  // =====================================================
  // Получить список mp3-файлов для глобального плеера
  // =====================================================
  listSoundFiles(): Promise<string[]>;
    };

  // =====================================================
  // Remote API (если включено)
  // =====================================================
    remote?: {
      Menu: typeof import("electron").Menu;
      MenuItem: typeof import("electron").MenuItem;
    };
  }
}
