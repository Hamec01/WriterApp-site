<!-- .github/copilot-instructions.md -->
WriterApp — quick instructions for AI coding agents

Keep this short, practical and code-aware. Only include facts you can infer from the repository.

- Project type: Electron + Vite + React (renderer in `src/renderer`, main process entry `main.js`).
- Short goal: offline book/world editor. Books are stored under a `books/` folder at repo root.

Key places to read before editing code
- `main.js` — Electron main process, IPC handlers, application lifecycle and privileged "book:" protocol registration. Many filesystem operations (read/write JSON, autosave, history, scene management) are implemented here. Respect security helper `isInsideBooksDir()` when modifying file access.
- `preload.js` — Exposes `window.api` to the renderer. All renderer code uses that bridge (safe invoke wrapper) — change here only with great care.
- `src/renderer/services/*` — High-level renderer helpers that call `window.api` (examples: `fileService.ts`, `projectService.ts`, `knowledgeService.ts`). Follow their error handling pattern (wrap, rethrow) and eventBus usage.
- `src/renderer/utils/eventBus.ts` — App-wide event constants and subscribe/emit helpers. Use EVENTS constants (HIGHLIGHT_TOGGLE, KB_UPDATED, SCENE_SAVED, SCENE_HISTORY_SAVED, SCENE_SELECTED) rather than ad-hoc strings.
- `src/renderer/*` — React components and editor integration (Tiptap, ProseMirror). Prefer adding logic to services and emitting events instead of having components call low-level APIs directly.

Dev workflow and commands (from package.json)
- Development (hot reload renderer + Electron): npm run dev
  - Internally runs: `vite --config vite.config.js` and `electron .` after waiting for Vite on tcp:5173
- Build renderer: npm run build:renderer (runs `vite build --config vite.config.js`)
- Start packaged app (development run of main): npm start (runs `electron .`)

Bridge & IPC conventions (important to follow)
- All IPC calls from renderer go through `window.api` defined in `preload.js`. That API returns a uniform shape: { success: boolean, data?, error? } via invokeSafe.
- Renderer service functions (e.g., `readText`, `writeText`, `autosaveScene`, `saveHistory`) always check `res.success` and throw when false — preserve this pattern so UI components can rely on exceptions for errors.
- Main handlers in `main.js` use `safeIpc(handler)` wrapper returning { success, data } or { success:false, error } and call `broadcast()` to notify renderer windows when something changed (event channels: "kb-updated", "scene-saved", "scene-history-saved"). If adding new handlers, mirror this structure.

Project-specific data shapes and files
- Books layout: `books/<BookName>/` with at least: `chapters/` (scene HTML files), `knowledge.json` (KB data with { categories: [], items: [] }), `structure.json` and `book.json` seen in example books.
- Knowledge base shape: see `src/renderer/services/knowledgeService.ts` types: KBData { categories: KBCategory[], items: KBItem[] } where KBItem has fields (id,type,title,description,term,category,color,aliases).

Event-driven patterns
- Use `eventBus.emit(EVENTS.X, payload)` inside renderer code for intra-renderer communication. Do not rely on raw string event names; import EVENTS.
- When main process performs a change that might affect renderer state, call `broadcast(channel, payload)` (main) so `preload.js` maps these to local EventBus emits — components subscribe through `window.api.on` or eventBus utilities.

Conventions and small rules for code changes
- Keep file access restricted to `books` directory. Use or respect `isInsideBooksDir()` checks in `main.js` for any new FS operations.
- Add new IPC channels consistently: register handler in `main.js` with `ipcMain.handle('my-channel', safeIpc(async (...) => { ... }))`, expose via `preload.js` with a method on `api`, and create a typed wrapper in `src/renderer/services/*` that checks response and throws on failure.
- Use the EventBus (replace direct window.api.on usage with `src/renderer/utils/eventBus` when wiring internal components).
- Keep user-visible strings in Russian already present; mirror language when adding UI text unless instructed otherwise.

Examples (copy-paste friendly)
- Read a scene (renderer):
  const res = await window.api.readFile(path);
  if (!res.success) throw new Error(res.error);

- Add IPC handler (main):
  ipcMain.handle('my-op', safeIpc(async (_, arg) => { /* validate with isInsideBooksDir if touching FS */ return { result: 1 }; }));

Files to reference when working on features or bugfixes
- main.js — main process + IPC
- preload.js — safe invoke + window.api mapping
- src/renderer/services/*.ts — canonical wrappers for window.api
- src/renderer/utils/eventBus.ts — event constants and helpers
- src/renderer/KnowledgeBase.tsx, Editor.tsx, TextEditor.tsx — components that integrate KB and scene editing

When in doubt
- Prefer adding a renderer service wrapper and using eventBus for coordination rather than making components call `window.api` directly.
- Preserve the uniform IPC response shape. Changing it requires updates in `preload.js` and all callers in `src/renderer/services`.

If you modified runtime behavior, run:
  npm run dev
and verify the renderer console logs and main process console for broadcast messages (preload logs kb-updated/scene-saved messages).

Feedback
- If any instruction is unclear or you want more examples (tests, types, or new IPC conventions), tell me which area to expand.
