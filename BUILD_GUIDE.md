# WriterApp Windows Installer Build Guide

## 📦 Building the Windows Installer

This project uses **Electron Builder** to create Windows installers (`.exe`) from the Electron + Vite + React application.

### Prerequisites

- Node.js 16+ and npm
- Windows OS (for building Windows installers)
- ~2GB free disk space for build artifacts

### Build Scripts

```bash
# Build the Vite frontend only
npm run build:renderer

# Build Windows installer (NSIS + Portable)
npm run dist:win

# Build all formats (calls build:renderer + electron-builder)
npm run dist

# Build portable EXE only (no installer)
npm run dist:portable
```

### Output

Installers are generated in `dist_electron/`:

```
dist_electron/
├── WriterApp-Setup-0.1.0.exe        # NSIS installer
├── WriterApp-0.1.0.exe              # Portable EXE (no install needed)
└── win-unpacked/                    # Unpacked application files
```

### Installation Experience

**NSIS Installer (`WriterApp-Setup-0.1.0.exe`)**
- User-friendly setup wizard
- Allows custom installation directory
- Creates Start Menu shortcuts
- Creates Desktop shortcut
- Adds "Uninstall" to Control Panel
- Single-click install

**Portable EXE (`WriterApp-0.1.0.exe`)**
- No installation needed
- Run directly from any location
- No uninstall required
- Perfect for USB drives

### Configuration

Build settings are in `electron-builder.yml` and `package.json` build field:

```json
{
  "build": {
    "appId": "com.writerapp.editor",
    "productName": "WriterApp",
    "directories": {
      "buildResources": "build",
      "output": "dist_electron"
    },
    "win": {
      "target": ["nsis", "portable"],
      "icon": "build/icon.svg"
    },
    "nsis": {
      "oneClick": false,
      "allowToChangeInstallationDirectory": true,
      "createDesktopShortcut": true,
      "createStartMenuShortcut": true,
      "shortcutName": "WriterApp"
    }
  }
}
```

### Customizing Icons

Icons are located in `build/` folder:

- `build/icon.svg` - Main application icon (used by electron-builder)
- `build/icons/` - Optional: Pre-generated icon sizes (if you generate them)

To use a custom icon:
1. Replace `build/icon.svg` with your own SVG file
2. Rebuild with `npm run dist:win`

### Troubleshooting

**Issue: "default Electron icon is used"**
- This is a warning - the app will use Electron's default icon
- Solution: Provide a proper `build/icon.svg` file

**Issue: Build times out**
- First build downloads Electron (~113 MB) - takes time
- Subsequent builds are faster (cached)

**Issue: Installer doesn't run on target machine**
- Ensure app has all dependencies bundled
- Check `dist_electron/builder-effective-config.yaml` for included files

### Distribution

**For public release:**
```bash
npm run dist:win   # Generates both NSIS installer and portable EXE
```

Then upload both files to your release channel:
- `dist_electron/WriterApp-Setup-0.1.0.exe` - For traditional installers
- `dist_electron/WriterApp-0.1.0.exe` - For portable/USB installations

### Size Reference

Typical build sizes:
- NSIS Installer: ~300-500 MB (includes Electron 32 + app)
- Portable EXE: ~350-550 MB
- Uncompressed app: ~600-800 MB

### Advanced: Signing the Installer

To add Windows code signing (for production):

1. Obtain a Windows code-signing certificate
2. Update `electron-builder.yml`:
   ```yaml
   win:
     certificateFile: "path/to/certificate.pfx"
     certificatePassword: "password"
   ```

For now, unsigned installers work fine for internal/testing use.

## Architecture

- **Main Process**: `main.js` - Electron lifecycle, IPC handlers, file system
- **Renderer**: Built by Vite into `/dist/renderer/`, served to BrowserWindow
- **Preload**: `preload.js` - Safe IPC bridge between main and renderer
- **Entry**: Electron builder packages `main.js`, `preload.js`, and `/dist/**/*`

See `.github/copilot-instructions.md` for detailed project conventions.
