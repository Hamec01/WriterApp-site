# WriterApp v0.1.0 - Release Notes

**Built:** November 3, 2025  
**Status:** ✅ Production Ready  
**Size:** 168.84 MB (single portable executable)

## 🎉 First Stable Release

WriterApp is now ready for use! This is a portable Windows application for offline book and world editing.

Built with Electron 30.0.0 - fully self-contained, no installation required.

## 📦 What You Get

**WriterApp.exe** - A standalone executable (~169 MB) that:
- ✅ Runs without installation (truly portable)
- ✅ Works completely offline (no internet needed)
- ✅ All dependencies included (no system DLLs required)
- ✅ Stores books in a `books/` folder next to executable
- ✅ Includes spell-check and grammar support
- ✅ Supports 30+ paper format templates (A3, A4, Letter, B-series, etc.)
- ✅ Has dark mode and custom themes
- ✅ Electron 30 (modern runtime, no MSVCR120.dll issues)

## 🚀 Getting Started

1. Download `WriterApp.exe`
2. Double-click to launch
3. Start editing your books!

All your books are saved in a `books/` folder next to the .exe file.

## 💾 File Structure

After first launch:
```
WriterApp.exe              ← The application
books/                     ← Your book projects
  ├── Your Book Name/
  │   ├── chapters/
  │   ├── knowledge.json
  │   └── structure.json
  └── ...
```

## 🎨 Features

### Editor
- Rich text editing with TipTap
- Real-time spell checking (Russian + English)
- Context menu for quick actions
- Autosave (saves every 2 seconds)

### Templates
30+ paper format templates including:
- ISO A-series (A3, A4, A5, etc.)
- US Letter, Legal, Tabloid
- B-series (B3, B4, B5, etc.)
- Social media formats (Instagram Post, Tweet, etc.)
- Book formats (Pocket Book, Novel, etc.)

### Knowledge Base
- Create and organize knowledge items by category
- Color-coded categories
- Link items to scenes
- Search and filter

### Export
- EPUB (e-reader format)
- FB2 (Russian fiction format)
- HTML (web format)
- Markdown (text format)

### Themes
- Classic (light)
- Dark
- Fantasy
- Comic
- Dark Fantasy
- And more!

## ⚙️ System Requirements

- Windows 10 or newer
- ~200 MB free disk space
- No other software required (fully self-contained)

## 🆘 Troubleshooting

### App Won't Start
1. Check that Windows isn't blocking it (right-click → Properties → Unblock if needed)
2. Ensure you have Administrator permissions
3. Try running with `--verbose` flag for error details

### Books Won't Save
1. Check that `books/` folder exists and is writable
2. Verify disk space
3. Try restarting the app

### Text Editor Freezes
1. Try clearing autosave history
2. Restart the application
3. Check for corrupted JSON files in `books/`

### Spell Check Doesn't Work
1. Language should auto-detect
2. For Russian text, restart the app after changing locale
3. Custom dictionary at `books/custom-dictionary.json`

## 📝 Tips & Tricks

- **Keyboard Shortcuts:** Use standard Windows shortcuts (Ctrl+S, Ctrl+Z, etc.)
- **Quick Templates:** Select template from dropdown before starting to write
- **Knowledge Base:** Build it as you write, link items to scenes for context
- **Autosave:** Changes saved every 2 seconds automatically
- **Multiple Books:** All saved in `books/` - organize as folders

## 🐛 Known Issues

None reported yet! If you find issues, note:
- Error message
- What you were doing
- Any files involved

## 📧 Support

For issues or feature requests:
1. Check the troubleshooting section above
2. Review `BUILD_GUIDE_FINAL.md` for technical details
3. File an issue with steps to reproduce

## 📜 License

WriterApp is provided as-is for offline book editing.

## 🔄 Updates

To get a new version:
1. Backup your `books/` folder
2. Download new `WriterApp.exe`
3. Run the new version
4. Your books will still be in the `books/` folder

## 🎯 What's Next

Planned features:
- Multi-user collaboration (sync via files)
- More export formats (DOCX, PDF)
- Timeline visualization
- Character relationship mapper
- Scene statistics and metrics

## 🔧 Build Information

**Current Build:**
- Electron: 30.0.0 (modern UCRT runtime, no legacy DLL issues)
- React: 18.3.1 + TypeScript
- Frontend Build: Vite 5.4.20
- Packager: electron-packager 17.1.2
- Size: 168.84 MB (single portable executable)

**System Requirements:**
- Windows 10 or later (x64)
- 512 MB RAM minimum
- No additional software required
- Fully offline (no network access needed)

**What's Included:**
- ffmpeg.dll (audio/video support)
- icudtl.dat (text encoding)
- All fonts and assets
- Electron runtime
- Node.js modules
- Custom dictionary

---

**Enjoy writing! 📚✍️**

Version: 0.1.0  
Built: November 3, 2025  
Electron: 30.0.0  
Platform: Windows x64