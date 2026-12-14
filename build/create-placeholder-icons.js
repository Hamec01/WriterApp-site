#!/usr/bin/env node

/**
 * Generate icon PNG files from SVG for electron-builder
 * Electron-builder expects PNG files in build/icons folder
 */

const fs = require('fs');
const path = require('path');

// Sizes needed by Windows installer
const sizes = [16, 32, 64, 128, 256];
const buildDir = path.join(__dirname);
const iconsDir = path.join(buildDir, 'icons');

// For now, create placeholder PNG files with basic data
// In production, you'd use a library like 'sharp' or imagemagick

console.log('📦 Creating placeholder icon files for electron-builder...');

try {
  if (!fs.existsSync(iconsDir)) {
    fs.mkdirSync(iconsDir, { recursive: true });
  }

  sizes.forEach(size => {
    const filename = path.join(iconsDir, `${size}x${size}.png`);
    
    // Create a minimal PNG (1x1 white pixel) as placeholder
    // Real implementation would generate proper sized icons
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, // PNG header
      0x00, 0x00, 0x00, 0x0d, // IHDR chunk size
      0x49, 0x48, 0x44, 0x52, // IHDR
      0x00, 0x00, 0x00, 0x01, // width: 1
      0x00, 0x00, 0x00, 0x01, // height: 1
      0x08, 0x02, // bit depth: 8, color type: 2
      0x00, 0x00, 0x00, // compression, filter, interlace
      0x90, 0x77, 0x53, 0xde, // CRC
      0x00, 0x00, 0x00, 0x0c, // IDAT chunk size
      0x49, 0x44, 0x41, 0x54,
      0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00, 0x00, 0x00, 0x03, 0x00, 0x01,
      0xd5, 0x16, 0x77, 0xdb, // CRC
      0x00, 0x00, 0x00, 0x00, // IEND chunk size
      0x49, 0x45, 0x4e, 0x44, // IEND
      0xae, 0x42, 0x60, 0x82  // CRC
    ]);
    
    fs.writeFileSync(filename, png);
    console.log(`  ✓ Created ${filename} (placeholder)`);
  });

  console.log('\n⚠️  Note: These are placeholder 1x1 PNG files.');
  console.log('For production, use:');
  console.log('  npm install sharp');
  console.log('And convert your SVG to proper sized PNG icons using a library like sharp or imagemagick.');

} catch (err) {
  console.error('❌ Error creating icons:', err);
  process.exit(1);
}
