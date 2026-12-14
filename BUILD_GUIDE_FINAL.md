# WriterApp Build Guide - Final

## ✅ Quick Start (Recommended Method)

### Build Portable Windows Executable
```bash
npm run pack
```

This creates a standalone `WriterApp.exe` (~177 MB) with **no code-signing issues**.

**Output:** `dist_electron/WriterApp.exe`

## 📋 Prerequisites

- Node.js 16+ and npm
- Windows 10/11
- ~500 MB free disk space

## Build Scripts

| Command | Purpose | Output |
|---------|---------|--------|
| `npm run dev` | Start dev server + Electron | Hot reload, debugging |
| `npm run build:renderer` | Build React frontend only | `dist/renderer/` |
| `npm run pack` | ✅ **Recommended** - Build portable .exe | `dist_electron/WriterApp.exe` |
| `npm run dist:win` | Alternative - Use electron-builder | May have signing issues |

## How It Works

### `npm run pack` (electron-packager)
1. Builds React frontend with Vite (`npm run build:renderer`)
2. Packages entire app into Windows executable using **electron-packager**
3. Automatically copies `ffmpeg.dll` from Electron dist (required for media support)
4. Bundles all assets, fonts, books into app archive
5. No code-signing required = No symlink errors
6. Creates standalone, portable `WriterApp.exe`

### Output Structure
```
dist_electron/
├── WriterApp.exe                    # ← Use this!
└── WriterApp-win32-x64/
    ├── WriterApp.exe
    ├── resources/
    │   ├── app.asar                # Compressed app code
    │   └── views/
    ├── locales/
    ├── chrome_100_percent.pak
    └── ...other Electron files
```

## Running the App

### From Development
```bash
npm run pack
./dist_electron/WriterApp.exe
```

### For Distribution
Simply copy `dist_electron/WriterApp.exe` to users - it's completely portable and requires no installation.

## Troubleshooting

### "Cannot create symbolic link" Error
**Cause:** electron-builder trying to download winCodeSign
**Solution:** Use `npm run pack` instead (electron-packager doesn't need code signing)

### "ffmpeg.dll not found" Error
**Cause:** Electron requires ffmpeg.dll for media support
**Solution:** The `build-portable.js` script now copies it automatically
**Manual fix:** Copy `node_modules/electron/dist/ffmpeg.dll` to the build folder

### Build Takes 2-3 Minutes
This is normal - electron-packager compresses 200+ MB of node_modules + assets into app.asar

### App Doesn't Start After Build
1. Check that `dist/renderer/` was created
2. Verify `main.js` has no errors
3. Run with verbose output: `WriterApp.exe --verbose`
4. Check Event Viewer for DLL loading errors

### Large File Size (177 MB)
This includes:
- Electron (~100 MB)
- React + dependencies (~30 MB)
- All fonts, assets, books (~20 MB)
- app.asar compression helps but can't be reduced much

To reduce:
- Remove unused fonts from `src/renderer/themes/`
- Exclude large books from build (use separate data folder)
- Use `asar: false` in `build-portable.js` for debugging only

## Advanced Usage

### Customize Build Settings (Edit `build-portable.js`)

```javascript
// Change app name
options.name = 'MyApp';

// Use custom icon
options.icon = './build/my-icon.ico';

// Disable compression (faster build, larger exe)
options.asar = false;

// Include specific files only
options.ignore = [/\.git/, /node_modules/];
```

Then run: `node build-portable.js`

### Build Multiple Architectures
To build for both x64 and arm64 (future):
```javascript
options.arch = ['x64', 'arm64'];  // or just 'arm64'
```

## Version Management

Current: **0.1.0**

To change version:
1. Update `package.json` → `"version": "0.2.0"`
2. Rebuild: `npm run pack`
3. Output will be at same location (overwritten)

## Distribution

### Option 1: Direct Distribution
- Share `dist_electron/WriterApp.exe` directly
- No installer needed
- User runs it directly

### Option 2: Compressed
```bash
# Windows PowerShell
Compress-Archive -Path dist_electron\WriterApp.exe -DestinationPath WriterApp-0.1.0.zip
```

### Option 3: Future - NSIS Installer
(Requires fixing electron-builder symlink issues)
Would create a traditional `.exe` installer with shortcuts, Start Menu entry, etc.

## CI/CD Integration

To use in automated pipelines:

```bash
# Set environment (prevents winCodeSign download)
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"

# Build
npm run pack
```

GitHub Actions example:
```yaml
- name: Build WriterApp
  env:
    CSC_IDENTITY_AUTO_DISCOVERY: false
  run: npm run pack

- name: Upload Artifact
  uses: actions/upload-artifact@v3
  with:
    name: WriterApp.exe
    path: dist_electron/WriterApp.exe
```

## Project Structure

```
WriterApp/
├── main.js                  # Electron main process
├── preload.js              # Secure IPC bridge
├── package.json            # npm config + build settings
├── build-portable.js       # ← Packager script (run by npm run pack)
├── dist/                   # Vite output (built by npm run build:renderer)
├── dist_electron/          # ← Final .exe output goes here
├── src/renderer/           # React frontend source
└── books/                  # User books (packaged into app.asar)
```

## Tips & Best Practices

1. **Test After Build:** Always run the built .exe to verify it works
2. **Include README:** Provide instructions for first-time users
3. **Version Your Builds:** Keep copies of each release
4. **Check File Integrity:** Verify .exe size (~177 MB) to catch issues
5. **Build Locally First:** Before CI/CD, ensure build works on your machine

## FAQ

**Q: Why is it 177 MB?**
A: Electron + Node.js + all assets bundled. This is typical for Electron apps.

**Q: Can I distribute the whole `WriterApp-win32-x64/` folder instead?**
A: Yes! It works the same as the single .exe, just take more space.

**Q: What if user doesn't want to install Node.js?**
A: Perfect - they don't need it. The .exe is fully self-contained.

**Q: Can I code-sign it?**
A: Yes, after build: `signtool sign /f cert.pfx dist_electron/WriterApp.exe`

**Q: What about macOS/Linux builds?**
A: `build-portable.js` can be extended to support them. Currently Windows only.

## Success Checklist

- [ ] `npm run pack` completes without errors
- [ ] `dist_electron/WriterApp.exe` exists (~177 MB)
- [ ] Can double-click and app launches
- [ ] Books and settings are accessible
- [ ] No console errors when running