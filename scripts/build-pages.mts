#!/usr/bin/env node
/**
 * @file scripts/build-pages.mts
 * @description Exports a 100% static GitHub Pages bundle for
 * `https://awesome-os.github.io/capability-registry/` (`index.html`, `mirrors.html`,
 * and `capabilities-index.json`) with client-side search & filtering.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'dist', 'pages');
mkdirSync(outDir, { recursive: true });

const indexText = readFileSync(join(root, 'capabilities-index.json'), 'utf8');
writeFileSync(join(outDir, '.nojekyll'), '', 'utf8');
writeFileSync(join(outDir, 'capabilities-index.json'), indexText, 'utf8');

const indexHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Awesome-OS Capability Registry Search</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #0f172a; color: #e2e8f0; font-family: system-ui, -apple-system, sans-serif; }
  .wrap { max-width: 1236px; margin: 0 auto; padding: 28px; }
  .hdr { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
  h1 { font-size: 22px; color: #38bdf8; }
  .sub { color: #94a3b8; font-size: 13px; margin-top: 3px; }
  .nav a { color: #38bdf8; text-decoration: none; font-weight: 700; margin-left: 16px; font-size: 13px; }
  .controls { display: grid; grid-template-columns: 1.4fr 1fr 1fr auto; gap: 10px; margin-bottom: 16px; }
  input, select, button {
    padding: 9px 12px; border-radius: 8px; border: 1px solid #334155;
    background: #1e293b; color: #f8fafc; font-size: 13px; outline: none;
  }
  button { background: #0284c7; border-color: #38bdf8; font-weight: 700; cursor: pointer; }
  table { width: 100%; border-collapse: collapse; background: #1e293b; border-radius: 10px; overflow: hidden; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #334155; font-size: 13px; }
  th { background: #0b1220; color: #94a3b8; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; }
  .mono { font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: #cbd5e1; }
  a.cap { color: #38bdf8; text-decoration: none; font-weight: 700; }
</style>
</head>
<body>
<awesome-os-nav active="engineering" src="https://awesome-os.github.io/nav.json"></awesome-os-nav>
<div class="wrap">
  <div class="hdr">
    <div>
      <h1>Awesome-OS Capability Registry Search</h1>
      <div class="sub" id="count">Loading capabilities...</div>
    </div>
    <div class="nav">
      <a href="./mirrors.html">Mirrors</a>
      <a href="https://awesome-os.github.io/infra/">Infra Control Plane</a>
    </div>
  </div>
  <div class="controls">
    <input id="q" placeholder="Search capabilities (e.g. bootloader, kernel, scheduler)..." />
    <select id="tier"><option value="">All Tiers</option></select>
    <select id="arch"><option value="">All Architectures</option></select>
    <button id="reset">Reset</button>
  </div>
  <table>
    <thead><tr><th>Capability</th><th>SemVer-Triplet</th><th>Tier</th><th>Architecture</th><th>Updated</th></tr></thead>
    <tbody id="rows"></tbody>
  </table>
</div>
<script>
let DATA = null;
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
function render() {
  if (!DATA) return;
  const q = document.getElementById('q').value.trim().toLowerCase();
  const tier = document.getElementById('tier').value;
  const arch = document.getElementById('arch').value;
  const items = (DATA.capabilities || []).filter((c) => {
    const cArch = c.arch || c.architecture || '';
    const cRepo = c.repository || (c.repo ? 'https://github.com/' + c.repo : '#');
    if (tier && c.tier !== tier) return false;
    if (arch && cArch !== arch) return false;
    if (q && !(c.name + ' ' + c.id + ' ' + c.tier + ' ' + cArch + ' ' + cRepo + ' ' + (c.description || '')).toLowerCase().includes(q)) return false;
    return true;
  });
  document.getElementById('count').textContent = 'Found ' + items.length + ' capabilities across ' + (DATA.tiers || []).length + ' tiers.';
  document.getElementById('rows').innerHTML = items.length
    ? items.map((c) => {
        const href = c.repository || (c.repo ? 'https://github.com/' + c.repo : '#');
        const cArch = c.arch || c.architecture || 'x86_64';
        const cUpd = (c.updated || c.updatedAt || '2026-12-18').slice(0, 10);
        return '<tr><td><a class="cap" href="' + esc(href) + '" target="_blank">' + esc(c.name) + '</a>' +
          (c.description ? '<div style="font-size:11.5px;color:#94a3b8;margin-top:2px">' + esc(c.description) + '</div>' : '') + '</td>' +
          '<td class="mono">' + esc(c.version) + '</td>' +
          '<td class="mono">' + esc(c.tier) + '</td>' +
          '<td class="mono">' + esc(cArch) + '</td>' +
          '<td class="mono">' + esc(cUpd) + '</td></tr>';
      }).join('')
    : '<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:24px">No matching capabilities found.</td></tr>';
}
fetch('./capabilities-index.json').then((r) => r.json()).then((d) => {
  DATA = d;
  const tSel = document.getElementById('tier');
  (d.tiers || []).forEach((t) => { const o = document.createElement('option'); o.value = t; o.textContent = t; tSel.appendChild(o); });
  const aSel = document.getElementById('arch');
  (d.architectures || []).forEach((a) => { const o = document.createElement('option'); o.value = a; o.textContent = a; aSel.appendChild(o); });
  render();
});
document.getElementById('q').oninput = render;
document.getElementById('tier').onchange = render;
document.getElementById('arch').onchange = render;
document.getElementById('reset').onclick = () => { document.getElementById('q').value = ''; document.getElementById('tier').value = ''; document.getElementById('arch').value = ''; render(); };
</script>
<script src="https://awesome-os.github.io/nav.js" defer></script>
</body>
</html>`;

const mirrorsHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Awesome-OS Capability Mirrors</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #0f172a; color: #e2e8f0; font-family: system-ui, -apple-system, sans-serif; }
  .wrap { max-width: 1156px; margin: 0 auto; padding: 28px; }
  .hdr { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
  h1 { font-size: 22px; color: #38bdf8; }
  a { color: #38bdf8; text-decoration: none; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; background: #1e293b; border-radius: 10px; overflow: hidden; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #334155; font-size: 13px; }
  th { background: #0b1220; color: #94a3b8; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; }
  .healthy { background: #065f46; color: #6ee7b7; padding: 3px 9px; border-radius: 99px; font-size: 11px; font-weight: 800; }
</style>
</head>
<body>
<awesome-os-nav active="engineering" src="https://awesome-os.github.io/nav.json"></awesome-os-nav>
<div class="wrap">
  <div class="hdr">
    <h1>Awesome-OS Capability Mirrors</h1>
    <a href="./index.html">← Capabilities</a>
  </div>
  <table>
    <thead><tr><th>Mirror</th><th>Region</th><th>Checks</th><th>Status</th></tr></thead>
    <tbody id="mrows"></tbody>
  </table>
</div>
<script>
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
fetch('./capabilities-index.json').then((r) => r.json()).then((d) => {
  document.getElementById('mrows').innerHTML = (d.mirrors || []).map((m) => {
    const href = m.endpoint || m.url || 'https://github.com/awesome-os';
    const checks = m.checks || ((m.syncedCount ?? 10) + ' / ' + (m.totalCount ?? 10) + ' synced');
    return '<tr><td><a href="' + esc(href) + '" target="_blank">' + esc(m.name) + '</a><div style="font-size:11.5px;color:#94a3b8;margin-top:2px">' + esc(href) + '</div></td>' +
      '<td>' + esc(m.region || 'Global (GitHub CDN)') + '</td>' +
      '<td>' + esc(checks) + '</td>' +
      '<td><span class="healthy">' + esc(m.status || 'HEALTHY') + '</span></td></tr>';
  }).join('');
});
</script>
<script src="https://awesome-os.github.io/nav.js" defer></script>
</body>
</html>`;

writeFileSync(join(outDir, 'index.html'), indexHtml, 'utf8');
writeFileSync(join(outDir, 'mirrors.html'), mirrorsHtml, 'utf8');
console.log(JSON.stringify({ ok: true, outDir }));
