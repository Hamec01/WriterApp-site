// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const mainPath = fileURLToPath(new URL('../main.js', import.meta.url));
const nativeRequire = createRequire(mainPath);
let root: string;
let handlers: Map<string, (...args: any[]) => Promise<any>>;
const invoke = (channel: string, ...args: any[]) => handlers.get(channel)!({}, ...args);

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'writerapp-ipc-test-'));
  await fs.mkdir(path.join(root, 'books'));
  handlers = new Map();
  const electron = {
    app: { isPackaged: false, whenReady: () => new Promise(() => {}), on: vi.fn() },
    ipcMain: { handle: (name: string, handler: any) => handlers.set(name, handler) },
    protocol: { registerSchemesAsPrivileged: vi.fn() },
    BrowserWindow: { getAllWindows: () => [] },
  };
  vm.runInNewContext(await fs.readFile(mainPath, 'utf8'), {
    require: (name: string) => name === 'electron' ? electron : nativeRequire(name),
    __dirname: path.dirname(mainPath),
    process: { cwd: () => root, platform: process.platform, resourcesPath: root },
    console: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
    Buffer, URL, setTimeout, clearTimeout,
  }, { filename: mainPath });
});

afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });

describe('book IPC and filesystem', () => {
  it('creates a new book and rejects a duplicate without changing existing data', async () => {
    const data = { name: 'Book', title: 'Book title', description: 'Description' };
    expect((await invoke('create-book', data)).success).toBe(true);
    const kbPath = path.join(root, 'books/Book/knowledge.json');
    const knowledge = JSON.stringify({ categories: [], items: [{ id: 'keep-me' }] });
    await fs.writeFile(kbPath, knowledge);
    const duplicate = await invoke('create-book', { ...data, title: 'Overwrite attempt' });
    expect(duplicate.success).toBe(false);
    expect(await fs.readFile(kbPath, 'utf8')).toBe(knowledge);
    expect(JSON.parse(await fs.readFile(path.join(root, 'books/Book/book.json'), 'utf8')).title).toBe('Book title');
  });

  it('rejects concurrent creates and paths outside the library', async () => {
    const results = await Promise.all([
      invoke('create-book', { name: 'Book', title: 'First' }),
      invoke('create-book', { name: 'Book', title: 'Second' }),
    ]);
    expect(results.filter(result => result.success)).toHaveLength(1);
    expect((await invoke('create-book', { name: '../outside', title: 'Escape' })).success).toBe(false);
  });

  it('keeps history separate from a legacy text scene', async () => {
    await invoke('create-book', { name: 'Book', title: 'Book' });
    const scene = path.join(root, 'books/Book/scene.txt');
    await fs.writeFile(scene, 'Original legacy text');
    expect((await invoke('save-history', scene, 'Edited text')).success).toBe(true);
    expect(await fs.readFile(scene, 'utf8')).toBe('Original legacy text');
    expect(JSON.parse(await fs.readFile(path.join(root, 'books/Book/scene_history.json'), 'utf8'))).toHaveLength(1);
  });

  it('autosave does not recreate deleted files and truncates shorter edits correctly', async () => {
    await invoke('create-book', { name: 'Book', title: 'Book' });
    const scene = path.join(root, 'books/Book/scene.html');
    await fs.writeFile(scene, 'Long original scene text');
    expect((await invoke('autosave-scene', scene, 'Short')).success).toBe(true);
    expect(await fs.readFile(scene, 'utf8')).toBe('Short');
    await fs.unlink(scene);
    expect((await invoke('autosave-scene', scene, 'Should not return')).success).toBe(false);
    await expect(fs.stat(scene)).rejects.toThrow();
  });

  it('exports HTML and Markdown and reports a failed format', async () => {
    await invoke('create-book', { name: 'Book', title: 'Book' });
    const bookDir = path.join(root, 'books/Book');
    await fs.mkdir(path.join(bookDir, 'chapters'));
    await fs.writeFile(path.join(bookDir, 'chapters/scene.html'), '<p>Exported scene</p>');
    await fs.writeFile(path.join(bookDir, 'structure.json'), JSON.stringify([
      { type: 'chapter', title: 'Chapter', path: 'chapters/scene.html', children: [] },
    ]));
    const result = await invoke('export-run', { bookName: 'Book', formats: ['html', 'md', 'pdf', 'epub'], options: {} });
    expect(result.success).toBe(true);
    expect(result.data.files.map((file: any) => file.format)).toEqual(['html', 'epub', 'md']);
    expect(result.data.errors.map((error: any) => error.format)).toEqual(['pdf']);
    expect(await fs.readFile(path.join(bookDir, 'export/Book.html'), 'utf8')).toContain('Exported scene');
    const zip = await nativeRequire('jszip').loadAsync(await fs.readFile(path.join(bookDir, 'export/Book.epub')));
    for (const name of Object.keys(zip.files).filter(name => /\.(xml|xhtml|opf)$/.test(name))) {
      const xml = await zip.file(name).async('string');
      expect(() => new (nativeRequire('jsdom').JSDOM)(xml, { contentType: 'application/xhtml+xml' })).not.toThrow();
    }
  });
});
