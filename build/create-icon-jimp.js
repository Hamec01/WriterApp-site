const Jimp = require('jimp').default;
const path = require('path');
const fs = require('fs');

// Create a simple icon using Jimp
async function createIcon() {
  try {
    // Create 256x256 image
    const image = new Jimp({ width: 256, height: 256, color: 0x3b82f6ff }); // Blue background
    
    // Save as PNG
    await image.write(path.join(__dirname, 'icon.png'));
    console.log('✅ Created icon.png');
  } catch (err) {
    console.error('Error creating icon:', err);
  }
}

createIcon();
