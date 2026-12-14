#!/usr/bin/env node
/**
 * Build portable WriterApp.exe using electron-packager
 * No code signing, no NSIS installer - just a standalone executable
 */

const packager = require('electron-packager');
const path = require('path');
const fs = require('fs');

const iconPath = path.join(__dirname, 'build', 'icon.ico');
const options = {
  dir: path.join(__dirname),
  out: path.join(__dirname, 'dist_electron'),
  name: 'WriterApp',
  platform: 'win32',
  arch: 'x64',
  electronVersion: '30.0.0',  // Updated to use UCRT (no MSVCR120 dependency)
  asar: true,
  overwrite: true,
};

// Only add icon if it exists
if (fs.existsSync(iconPath)) {
  options.icon = iconPath;
  console.log('Using icon from:', iconPath);
} else {
  console.log('Icon not found at:', iconPath, '(using default)');
}

// Add ignore patterns to exclude unnecessary files
options.ignore = [
  /^\/(?!dist|main\.js|preload\.js|lib|node_modules|books|package\.json)/,
  /^\/.*\.git/,
  /^\/build(?!\/icon)/,
  /^\/src/,
  /^\/\.env/,
  /\.map$/,
];

// Disable ASAR to help with DLL loading
options.asar = false;

console.log('Building WriterApp portable executable...');
console.log('Options:', JSON.stringify({...options, ignore: '(see patterns above)'}, null, 2));

packager(options)
  .then(async appPaths => {
    console.log('\n✅ Build successful!');
    console.log('Output:', appPaths);
    
    // Copy all Electron runtime files from dist
    const electronDistPath = path.join(__dirname, 'node_modules', 'electron', 'dist');
    const appDir = appPaths[0]; // First (and only) output path
    const resourcesPath = path.join(appDir, 'resources', 'app');
    for (const directory of ['sounds', 'docs']) {
      await fs.promises.cp(path.join(__dirname, 'src', 'renderer', 'assets', directory),
        path.join(appDir, 'resources', 'assets', directory), { recursive: true });
    }
    
    const filesToCopy = [
      'ffmpeg.dll',
      'icudtl.dat',
      'chrome_100_percent.pak',
      'chrome_200_percent.pak',
      'resources.pak',
      'snapshot_blob.bin',
      'v8_context_snapshot.bin',
      'd3dcompiler_47.dll',
      'libEGL.dll',
      'libGLESv2.dll',
      'vk_swiftshader.dll',
      'vulkan-1.dll'
    ];
    
    console.log('\n📋 Copying Electron runtime files...');
    filesToCopy.forEach(file => {
      const src = path.join(electronDistPath, file);
      const dst = path.join(resourcesPath, file);
      if (fs.existsSync(src)) {
        try {
          fs.copyFileSync(src, dst);
          console.log(`  ✓ ${file}`);
        } catch (err) {
          console.warn(`  ⚠ Failed to copy ${file}:`, err.message);
        }
      }
    });
    
    console.log('\n🎉 App is ready at:', appDir);
    process.exit(0);
  })
  .catch(err => {
    console.error('\n❌ Build failed:', err);
    process.exit(1);
  });
