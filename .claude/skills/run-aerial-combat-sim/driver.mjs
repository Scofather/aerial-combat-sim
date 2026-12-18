#!/usr/bin/env node
// Line-oriented driver for the Archipelago Flight Sandbox (docs/).
// Serves docs/ on a local port, opens it in headless Chromium via Playwright, then reads
// one command per line from stdin. Pipe a heredoc for a scripted run, or run it under tmux
// and send-keys commands one at a time. Every command ends with a line "ok> <command>".
//
//   node .claude/skills/run-aerial-combat-sim/driver.mjs [--offline] [--port 8123] < script
//
// Commands (type `help` at the prompt for the same list):
//   launch [aircraft] [spawn]  pick aircraft/spawn in the hangar and click LAUNCH
//   state                      one JSON line: aircraft, speed, altitude, throttle, gear, flaps, ...
//   hold <Code> <ms>           hold a key (KeyboardEvent.code: KeyW, ShiftLeft, Space, ...)
//   key <Code>                 tap a key
//   down <Code> / up <Code>    press / release a key
//   wait <ms>                  let the simulation run
//   click <css>                click an element
//   ss [name]                  screenshot -> $SHOTS (default /tmp/aerial-shots)/<name>.png
//   eval <js>                  evaluate in the page; `game` is window.__flightSandbox
//   errors                     console errors/warnings and page errors seen so far
//   quit                       close the browser and stop the server
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const docsDir = path.resolve(here, '../../../docs');
const args = process.argv.slice(2);
const offline = args.includes('--offline');
const portArg = args.indexOf('--port');
const port = portArg >= 0 ? Number(args[portArg + 1]) : 8123;
const shotsDir = process.env.SHOTS || '/tmp/aerial-shots';
fs.mkdirSync(shotsDir, { recursive: true });

// Playwright is pre-installed globally in the container, not in this repo.
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); }
catch { playwright = createRequire(path.join(process.env.NODE_PATH || '/usr/lib/node_modules', 'x')).require('playwright'); }

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.zip': 'application/zip' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.join(docsDir, rel);
  if (!file.startsWith(docsDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', ok));

// SwiftShader gives headless Chromium a working WebGL context; without it the game drops to its software renderer.
const browser = await playwright.chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(String(e)));

const url = `http://127.0.0.1:${port}/${offline ? 'AerialCombatSim-Offline.html' : 'index.html'}`;
await page.goto(url);
await page.waitForFunction(() => !!window.__flightSandbox, null, { timeout: 30000 });
console.log(`ready> ${url}  shots: ${shotsDir}`);

const state = () => page.evaluate(() => {
  const g = window.__flightSandbox, p = g.player, b = p.body, t = b.telemetry || {};
  const r = (v, d = 1) => (typeof v === 'number' ? Number(v.toFixed(d)) : v);
  return {
    inFlight: g.inFlight, paused: g.paused, aircraft: b.spec.id,
    speedKts: r((t.airspeed ?? t.speed ?? 0) * 1.94384), altitudeM: r(b.position.y), aglM: r(t.agl),
    throttle: r(p.throttle, 2), gearDown: b.gearDown, flaps: r(b.flaps01, 2),
    onGround: !!b.onGround, stalling: !!t.isStalling, aoaDeg: r(t.aoaDeg), gLoad: r(t.gLoad, 2),
    renderer: g.renderer?.constructor?.name,
  };
});

const commands = {
  async launch(aircraft, spawn) {
    if (await page.locator('#hangar-overlay').isHidden()) await page.keyboard.press('Escape');
    if (aircraft) await page.click(`.aircraft-card[data-spec="${aircraft}"]`);
    if (spawn) await page.click(`#spawn-grid [data-spawn="${spawn}"]`);
    await page.click('#launch-btn');
    await page.waitForFunction(() => window.__flightSandbox.inFlight && !window.__flightSandbox.paused);
    console.log(JSON.stringify(await state()));
  },
  async state() { console.log(JSON.stringify(await state())); },
  async hold(code, ms) { await page.keyboard.down(code); await page.waitForTimeout(Number(ms) || 500); await page.keyboard.up(code); },
  async key(code) { await page.keyboard.press(code); },
  async down(code) { await page.keyboard.down(code); },
  async up(code) { await page.keyboard.up(code); },
  async wait(ms) { await page.waitForTimeout(Number(ms) || 1000); },
  async click(...sel) { await page.click(sel.join(' ')); },
  async ss(name = `shot-${Date.now()}`) {
    const file = path.join(shotsDir, `${name}.png`);
    await page.screenshot({ path: file });
    console.log(file);
  },
  async eval(...code) {
    const out = await page.evaluate((src) => { const game = window.__flightSandbox; return eval(src); }, code.join(' '));
    console.log(JSON.stringify(out));
  },
  async errors() { console.log(errors.length ? errors.join('\n') : '(no errors)'); },
  async help() { console.log(Object.keys(commands).join(' ')); },
  async quit() { await shutdown(); },
};

async function shutdown() {
  await browser.close().catch(() => {});
  server.close();
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
for await (const raw of rl) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const [cmd, ...rest] = line.split(/\s+/);
  const fn = commands[cmd];
  try {
    if (!fn) console.log(`unknown command: ${cmd} (try help)`);
    else await fn(...rest);
  } catch (e) {
    console.log(`error: ${e.message.split('\n')[0]}`);
  }
  console.log(`ok> ${line}`);
}
await shutdown();
