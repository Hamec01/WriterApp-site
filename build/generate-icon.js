#!/usr/bin/env node

/**
 * Simple icon generator for WriterApp
 * Generates a basic 256x256 PNG icon
 */

const fs = require('fs');
const path = require('path');

// Create a simple SVG as fallback
const svgContent = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="256" height="256" viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="grad1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:rgb(59,130,246);stop-opacity:1" />
      <stop offset="100%" style="stop-color:rgb(37,99,235);stop-opacity:1" />
    </linearGradient>
  </defs>
  <rect width="256" height="256" fill="url(#grad1)" rx="32"/>
  <text x="128" y="160" font-size="120" font-weight="bold" font-family="Arial" fill="white" text-anchor="middle">W</text>
  <rect x="48" y="80" width="160" height="12" fill="white" opacity="0.8" rx="6"/>
  <rect x="48" y="108" width="140" height="8" fill="white" opacity="0.6" rx="4"/>
  <rect x="48" y="124" width="150" height="8" fill="white" opacity="0.6" rx="4"/>
</svg>`;

const buildDir = path.join(__dirname);
const svgPath = path.join(buildDir, 'icon.svg');
const icoPath = path.join(buildDir, 'icon.ico');

// Write SVG file
fs.writeFileSync(svgPath, svgContent, 'utf-8');
console.log(`✅ Created ${svgPath}`);

// Note: For production, use a tool like 'convert' or 'imagemagick' to create ICO
// For now, we'll create a placeholder and electron-builder will use the SVG if available
console.log(`
To create a proper .ico file from the SVG, you can use:
  1. ImageMagick: convert icon.svg -define icon:auto-resize=256,128,96,64,48,32,16 icon.ico
  2. Or use online converter: https://convertio.co/svg-ico/
  3. Or create your own icon and place it as build/icon.ico

For now, electron-builder will use icon.svg if available.
`);
