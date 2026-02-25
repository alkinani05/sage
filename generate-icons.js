#!/usr/bin/env node

/**
 * SAGE Icon Generator
 *
 * Generates PNG icons from the SVG source at various sizes required by the PWA manifest.
 *
 * Usage:
 *   node generate-icons.js
 *
 * Requirements:
 *   - Node.js 16+
 *   - sharp (npm install sharp)
 *
 * If sharp is not available, the script falls back to creating SVG files at each size
 * that browsers can use as icon references.
 */

const fs = require('fs');
const path = require('path');

const ICON_SIZES = [72, 96, 128, 144, 152, 192, 384, 512];
const ICONS_DIR = path.join(__dirname, 'icons');
const SVG_SOURCE = path.join(ICONS_DIR, 'icon.svg');

async function generateWithSharp() {
  const sharp = require('sharp');
  const svgBuffer = fs.readFileSync(SVG_SOURCE);

  for (const size of ICON_SIZES) {
    const outputPath = path.join(ICONS_DIR, `icon-${size}.png`);
    await sharp(svgBuffer)
      .resize(size, size)
      .png()
      .toFile(outputPath);
    console.log(`Generated: icon-${size}.png`);
  }

  console.log('\nAll PNG icons generated successfully.');
}

function generateSVGFallbacks() {
  const svgContent = fs.readFileSync(SVG_SOURCE, 'utf-8');

  for (const size of ICON_SIZES) {
    const sized = svgContent.replace(
      'viewBox="0 0 512 512"',
      `viewBox="0 0 512 512" width="${size}" height="${size}"`
    );
    const outputPath = path.join(ICONS_DIR, `icon-${size}.svg`);
    fs.writeFileSync(outputPath, sized, 'utf-8');
    console.log(`Generated SVG fallback: icon-${size}.svg`);
  }

  console.log('\nSVG fallback icons generated.');
  console.log('For PNG icons, install sharp: npm install sharp');
  console.log('Then re-run this script.');
}

async function main() {
  if (!fs.existsSync(SVG_SOURCE)) {
    console.error(`Error: SVG source not found at ${SVG_SOURCE}`);
    process.exit(1);
  }

  if (!fs.existsSync(ICONS_DIR)) {
    fs.mkdirSync(ICONS_DIR, { recursive: true });
  }

  try {
    require.resolve('sharp');
    await generateWithSharp();
  } catch (e) {
    console.log('sharp module not found, generating SVG fallbacks instead.\n');
    generateSVGFallbacks();
  }
}

main().catch(err => {
  console.error('Error generating icons:', err);
  process.exit(1);
});
