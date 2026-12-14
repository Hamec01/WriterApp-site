# WriterApp 📚✍️

**Offline editor for books and worlds**

A portable Windows application built with Electron, React, and Vite for creative writing without distractions.

## Quick Links

- **[RELEASE_NOTES.md](RELEASE_NOTES.md)** ← Start here for user guide
- **[BUILD_GUIDE_FINAL.md](BUILD_GUIDE_FINAL.md)** ← Developer build instructions
- **[dist_electron/WriterApp.exe](dist_electron/WriterApp.exe)** ← Download the app

## Features

✅ **Offline-first** - All books stored locally  
✅ **Rich text editor** - TipTap with spell-check  
✅ **30+ templates** - Paper formats, social media, books  
✅ **Knowledge base** - Organize characters, places, concepts  
✅ **Multiple export formats** - EPUB, FB2, HTML, Markdown  
✅ **Autosave** - Every 2 seconds  
✅ **Dark mode** - Multiple themes included  

## Building

### For Users
Just download and run `WriterApp.exe` - no installation needed!

### For Developers

```bash
# Install dependencies
npm install

# Development mode (hot reload)
npm run dev

# Build portable executable
npm run pack

# Output: dist_electron/WriterApp.exe
```

See [BUILD_GUIDE_FINAL.md](BUILD_GUIDE_FINAL.md) for details.

## Project Structure

```
WriterApp/
├── main.js                 # Electron main process
├── preload.js             # Secure IPC bridge
├── src/renderer/          # React frontend (TypeScript)
├── dist/                  # Compiled frontend (build output)
├── dist_electron/         # Built .exe (build output)
├── books/                 # User book projects
├── build-portable.js      # Build script
├── BUILD_GUIDE_FINAL.md   # Build documentation
└── RELEASE_NOTES.md       # User guide
```

## Technology Stack

- **Frontend:** React 18 + TypeScript + TipTap + Vite
- **Desktop:** Electron 30 + Node.js IPC
- **Editor:** TipTap (ProseMirror-based)
- **Storage:** JSON files in local `books/` folder
- **Build:** electron-packager (portable .exe)

## Development

### Prerequisites
- Node.js 16+ 
- npm or yarn

### First Run
```bash
npm install
npm run dev
```

This starts:
- Vite dev server (port 5173) for hot reload
- Electron app with debugging tools

### Making Changes

**Frontend (React/TypeScript):**
```bash
src/renderer/          # Edit here
npm run dev            # Hot reload automatically
```

**Backend (Electron):**
```bash
main.js, preload.js    # Edit here
npm run dev            # Restart required
```

### Building for Distribution

```bash
npm run pack           # Creates dist_electron/WriterApp.exe
```

Output is a standalone ~169 MB executable.

## Key Files

- **main.js** - Electron main process, IPC handlers, filesystem ops
- **preload.js** - Safe IPC bridge to renderer
- **src/renderer/App.tsx** - React app root
- **src/renderer/Editor.tsx** - Main editor component
- **src/renderer/KnowledgeBase.tsx** - Knowledge base UI
- **src/renderer/services/** - High-level API wrappers

## Architecture

### IPC Channels (main.js ↔ renderer)
- `readFile`, `writeFile` - File operations
- `readJSON`, `writeJSON` - JSON data
- `autosaveScene` - Auto-save logic
- `saveHistory` - Undo/redo history

### Event Bus (renderer internal)
- `SCENE_SELECTED`, `SCENE_SAVED` - Scene updates
- `KB_UPDATED` - Knowledge base changes
- `HIGHLIGHT_TOGGLE` - UI highlights

### Data Structure
```
books/
├── BookName/
│   ├── book.json          # Metadata
│   ├── structure.json     # Table of contents
│   ├── knowledge.json     # KB data
│   ├── timeline.json      # Timeline data
│   ├── chapters/
│   │   ├── Scene1.html
│   │   └── Scene1_history.json
│   └── assets/
│       ├── sounds/
│       └── images/
```

## Troubleshooting

### Build Issues
See [BUILD_GUIDE_FINAL.md](BUILD_GUIDE_FINAL.md) for common build problems.

### Runtime Issues
See [RELEASE_NOTES.md](RELEASE_NOTES.md) for user troubleshooting.

### Development Issues
- Clear `dist_electron/` and rebuild
- Check Node version: `node --version` (should be 16+)
- Restart dev server: `npm run dev`

## Contributing

This is a personal project. For suggestions or improvements:
1. Test thoroughly
2. Document changes
3. Commit with clear messages

## License

MIT - Feel free to use, modify, and distribute.

## Version History

- **0.1.0** (Nov 2, 2025) - First stable release
  - Electron-packager build (no signing issues)
  - 30+ paper templates
  - Full i18n support
  - Export formats (EPUB, FB2, HTML, MD)

---

**Made for writers who want to focus on writing, not distractions.** 📚✍️