#!/usr/bin/env node
// Bundles docs/ into a zero-dependency, single-file offline playable HTML5 game (docs/AerialCombatSim-Offline.html)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stampCacheName } from './cache-version.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const docsDir = path.join(rootDir, 'docs');

const css = fs.readFileSync(path.join(docsDir, 'css/styles.css'), 'utf8');
const moduleOrder = [
  'js/math3d.js',
  'js/physics.js',
  'js/meshes.js',
  'js/renderer.js',
  'js/audio.js',
  'js/ai.js',
  'js/hud.js',
  'js/scoring.js',
  'js/approach.js',
  'js/input.js',
  'js/challenges.js',
  'js/ghost.js',
  'js/touch.js',
  'js/game.js'
];

let combinedJs = '(function() {\n"use strict";\nwindow.__AERIAL_OFFLINE_BUNDLE__ = true;\n\n';
for (const rel of moduleOrder) {
  let code = fs.readFileSync(path.join(docsDir, rel), 'utf8');
  // Strip ES module imports and export keywords since all symbols are distinct in bundle scope
  code = code.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
  code = code.replace(/^\s*export\s+(class|function|const|let|var)\s+/gm, '$1 ');
  combinedJs += `// --- ${rel} ---\n${code}\n\n`;
}
combinedJs += '})();\n';

let html = fs.readFileSync(path.join(docsDir, 'index.html'), 'utf8');
html = html.replace(
  /<link\s+rel="stylesheet"\s+href="\.\/css\/styles\.css"\s*\/?>/,
  () => `<style>\n${css}\n</style>`
);
html = html.replace(
  /<script\s+type="module"\s+src="\.\/js\/game\.js"><\/script>/,
  () => `<script>\n${combinedJs}\n</script>`
);

const outPath = path.join(docsDir, 'AerialCombatSim-Offline.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Bundled standalone offline game -> ${outPath} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
console.log(`Service worker cache -> ${stampCacheName(docsDir)}`);
