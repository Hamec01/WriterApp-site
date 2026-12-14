#!/usr/bin/env node

const { buildIcons } = require('electron-icon-builder');
const path = require('path');

// Generate icons from SVG
buildIcons({
  input: path.join(__dirname, 'icon.svg'),
  output: path.join(__dirname),
  flatten: true
}).then(() => {
  console.log('✅ Icons generated successfully');
}).catch((err) => {
  console.error('Error generating icons:', err);
  process.exit(1);
});
