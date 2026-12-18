#!/usr/bin/env node
/**
 * @file src/server.mts
 * @description Zero-dependency HTTP server for the Awesome-OS Capability Registry
 * Search UI (`GET /`), Mirror Health Dashboard (`GET /mirrors`), and JSON APIs
 * (`GET /api/capabilities`, `GET /api/mirrors`).
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  listMirrors,
  loadCapabilitiesIndex,
  searchCapabilities,
  type CapabilitiesIndex,
  type SearchResult,
} from './index.mts';

export interface CapabilityRegistryServerOptions {
  host?: string;
  port?: number;
  index?: CapabilitiesIndex;
  indexPath?: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const SHARED_STYLES = `
:root {
  --bg: #0b0f17;
  --surface: #121826;
  --surface-elevated: #182134;
  --border: #26324a;
  --text: #e6edf7;
  --muted: #8ea0bc;
  --accent: #38bdf8;
  --accent-soft: rgba(56, 189, 248, 0.14);
  --healthy: #22c55e;
  --healthy-soft: rgba(34, 197, 94, 0.15);
  --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --sans: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  background: radial-gradient(circle at top right, #142038 0%, var(--bg) 52%);
  color: var(--text);
  font-family: var(--sans);
  min-height: 100vh;
}
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
.shell {
  max-width: 1180px;
  margin: 0 auto;
  padding: 28px 20px 56px;
}
.topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--border);
  margin-bottom: 24px;
}
.brand {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.brand h1 {
  margin: 0;
  font-size: 1.55rem;
  letter-spacing: -0.02em;
}
.brand p {
  margin: 0;
  color: var(--muted);
  font-size: 0.92rem;
}
.nav {
  display: flex;
  align-items: center;
  gap: 12px;
}
.nav a {
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-size: 0.9rem;
  font-weight: 500;
}
.nav a.active, .nav a:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
  text-decoration: none;
}
.controls {
  display: grid;
  grid-template-columns: 2fr 1fr 1fr;
  gap: 12px;
  margin-bottom: 20px;
  background: var(--surface);
  padding: 16px;
  border-radius: 12px;
  border: 1px solid var(--border);
}
@media (max-width: 760px) {
  .controls { grid-template-columns: 1fr; }
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field label {
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--muted);
}
.field input, .field select {
  background: var(--bg);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 0.94rem;
  outline: none;
}
.field input:focus, .field select:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}
.meta-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  color: var(--muted);
  font-size: 0.88rem;
}
.table-wrap {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  overflow-x: auto;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.92rem;
}
th {
  text-align: left;
  padding: 13px 16px;
  font-size: 0.76rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--muted);
  background: var(--surface-elevated);
  border-bottom: 1px solid var(--border);
}
td {
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
  vertical-align: top;
}
tr:last-child td { border-bottom: none; }
tbody tr:hover { background: rgba(56, 189, 248, 0.05); }
.cap-name {
  font-weight: 600;
  color: var(--text);
}
.cap-desc {
  color: var(--muted);
  font-size: 0.82rem;
  margin-top: 3px;
}
.mono {
  font-family: var(--mono);
  font-size: 0.84rem;
}
.pill {
  display: inline-block;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-family: var(--mono);
  background: var(--accent-soft);
  color: var(--accent);
  border: 1px solid rgba(56, 189, 248, 0.3);
}
.badge-healthy {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  background: var(--healthy-soft);
  color: var(--healthy);
  border: 1px solid rgba(34, 197, 94, 0.35);
}
.empty {
  text-align: center;
  padding: 32px;
  color: var(--muted);
}
`;

export function renderRegistryHtml(index: CapabilitiesIndex, initial: SearchResult): string {
  const tierOptions = [
    `<option value="">All Tiers</option>`,
    ...index.tiers.map(
      (t) =>
        `<option value="${escapeHtml(t)}"${initial.query.tier === t ? ' selected' : ''}>${escapeHtml(t)}</option>`,
    ),
  ].join('\n');

  const archOptions = [
    `<option value="">All Architectures</option>`,
    ...index.architectures.map(
      (a) =>
        `<option value="${escapeHtml(a)}"${initial.query.arch === a ? ' selected' : ''}>${escapeHtml(a)}</option>`,
    ),
  ].join('\n');

  const rowsHtml =
    initial.capabilities.length === 0
      ? `<tr><td colspan="5" class="empty">No matching capabilities found.</td></tr>`
      : initial.capabilities
          .map(
            (cap) => `<tr>
  <td>
    <div class="cap-name"><a href="${escapeHtml(cap.repository)}" target="_blank" rel="noreferrer">${escapeHtml(cap.name)}</a></div>
    <div class="cap-desc">${escapeHtml(cap.description)}</div>
  </td>
  <td class="mono">${escapeHtml(cap.version)}</td>
  <td><span class="pill">${escapeHtml(cap.tier)}</span></td>
  <td class="mono">${escapeHtml(cap.arch)}</td>
  <td class="mono">${escapeHtml(cap.updated)}</td>
</tr>`,
          )
          .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Awesome-OS Capability Registry Search</title>
  <style>${SHARED_STYLES}</style>
</head>
<body>
  <div class="shell">
    <header class="topbar">
      <div class="brand">
        <h1>Awesome-OS Capability Registry Search</h1>
        <p>SemVer-Triplet OCI-CAS capability directory across microarchitecture, embedded, and WASI tiers.</p>
      </div>
      <nav class="nav">
        <a href="/" class="active">Capabilities</a>
        <a href="/mirrors">Mirrors Health</a>
        <a href="/api/capabilities">JSON API</a>
      </nav>
    </header>

    <section class="controls" aria-label="Capability Search Filters">
      <div class="field">
        <label for="q">Search Capabilities</label>
        <input id="q" name="q" type="search" placeholder="Filter by capability name, ID, version, or description..." value="${escapeHtml(initial.query.q)}" />
      </div>
      <div class="field">
        <label for="tier">Repository / Tier</label>
        <select id="tier" name="tier">
          ${tierOptions}
        </select>
      </div>
      <div class="field">
        <label for="arch">Architecture</label>
        <select id="arch" name="arch">
          ${archOptions}
        </select>
      </div>
    </section>

    <div class="meta-bar">
      <span id="count">Showing ${initial.total} capabilities</span>
      <span>Mirror replication: <a href="/mirrors">View Capability Mirrors &rarr;</a></span>
    </div>

    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Capability Name</th>
            <th>SemVer-Triplet Version</th>
            <th>Tier</th>
            <th>Architecture</th>
            <th>Updated</th>
          </tr>
        </thead>
        <tbody id="cap-rows">
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  </div>

  <script>
    const qInput = document.getElementById('q');
    const tierSelect = document.getElementById('tier');
    const archSelect = document.getElementById('arch');
    const rowsEl = document.getElementById('cap-rows');
    const countEl = document.getElementById('count');

    function esc(s) {
      return String(s)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
    }

    async function refresh() {
      const params = new URLSearchParams();
      if (qInput.value.trim()) params.set('q', qInput.value.trim());
      if (tierSelect.value) params.set('tier', tierSelect.value);
      if (archSelect.value) params.set('arch', archSelect.value);
      const res = await fetch('/api/capabilities?' + params.toString());
      const data = await res.json();
      countEl.textContent = 'Showing ' + data.total + ' capabilities';
      if (!data.capabilities.length) {
        rowsEl.innerHTML = '<tr><td colspan="5" class="empty">No matching capabilities found.</td></tr>';
        return;
      }
      rowsEl.innerHTML = data.capabilities.map((cap) => (
        '<tr>' +
          '<td><div class="cap-name"><a href="' + esc(cap.repository) + '" target="_blank" rel="noreferrer">' + esc(cap.name) + '</a></div>' +
          '<div class="cap-desc">' + esc(cap.description) + '</div></td>' +
          '<td class="mono">' + esc(cap.version) + '</td>' +
          '<td><span class="pill">' + esc(cap.tier) + '</span></td>' +
          '<td class="mono">' + esc(cap.arch) + '</td>' +
          '<td class="mono">' + esc(cap.updated) + '</td>' +
        '</tr>'
      )).join('');
    }

    qInput.addEventListener('input', refresh);
    tierSelect.addEventListener('change', refresh);
    archSelect.addEventListener('change', refresh);
  </script>
</body>
</html>
`;
}

export function renderMirrorsHtml(index: CapabilitiesIndex): string {
  const mirrors = listMirrors(index);
  const rowsHtml = mirrors
    .map(
      (m) => `<tr>
  <td>
    <div class="cap-name">${escapeHtml(m.name)}</div>
    <div class="cap-desc mono">${escapeHtml(m.endpoint)}</div>
  </td>
  <td>${escapeHtml(m.region)}</td>
  <td class="mono">${m.syncedCount} / ${m.totalCount} synced</td>
  <td><span class="badge-healthy">${escapeHtml(m.status)}</span></td>
  <td class="mono">${m.latencyMs} ms</td>
  <td class="mono">${escapeHtml(m.lastSync)}</td>
</tr>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Awesome-OS Capability Mirrors</title>
  <style>${SHARED_STYLES}</style>
</head>
<body>
  <div class="shell">
    <header class="topbar">
      <div class="brand">
        <h1>Awesome-OS Capability Mirrors</h1>
        <p>Global OCI-CAS mirror replication health and SHA-256 sync telemetry.</p>
      </div>
      <nav class="nav">
        <a href="/">Capabilities</a>
        <a href="/mirrors" class="active">Mirrors Health</a>
        <a href="/api/mirrors">JSON API</a>
      </nav>
    </header>

    <div class="meta-bar">
      <span>${mirrors.length} active capability mirrors</span>
      <a href="/">&larr; Back to Capability Registry Search</a>
    </div>

    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Mirror</th>
            <th>Region</th>
            <th>Sync Status</th>
            <th>Health</th>
            <th>Latency</th>
            <th>Last Sync</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  </div>
</body>
</html>
`;
}

export class CapabilityRegistryServer {
  private readonly host: string;
  private readonly port: number;
  private readonly index: CapabilitiesIndex;
  private server: Server | null = null;

  constructor(options: CapabilityRegistryServerOptions = {}) {
    this.host = options.host ?? '127.0.0.1';
    this.port = options.port ?? 0;
    this.index = options.index ?? loadCapabilitiesIndex(options.indexPath);
  }

  handleRequest(req: IncomingMessage, res: ServerResponse): void {
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Method Not Allowed' }));
      return;
    }

    if (url.pathname === '/') {
      const result = searchCapabilities(this.index, {
        q: url.searchParams.get('q') ?? undefined,
        tier: url.searchParams.get('tier') ?? undefined,
        arch: url.searchParams.get('arch') ?? undefined,
      });
      const html = renderRegistryHtml(this.index, result);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(method === 'HEAD' ? undefined : html);
      return;
    }

    if (url.pathname === '/mirrors') {
      const html = renderMirrorsHtml(this.index);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(method === 'HEAD' ? undefined : html);
      return;
    }

    if (url.pathname === '/api/capabilities') {
      const result = searchCapabilities(this.index, {
        q: url.searchParams.get('q') ?? undefined,
        tier: url.searchParams.get('tier') ?? undefined,
        arch: url.searchParams.get('arch') ?? undefined,
      });
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(method === 'HEAD' ? undefined : JSON.stringify(result));
      return;
    }

    if (url.pathname === '/api/mirrors') {
      const mirrors = listMirrors(this.index);
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(
        method === 'HEAD'
          ? undefined
          : JSON.stringify({
              total: mirrors.length,
              healthy: mirrors.filter((m) => m.status === 'HEALTHY').length,
              mirrors,
            }),
      );
      return;
    }

    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(method === 'HEAD' ? undefined : JSON.stringify({ ok: true }));
      return;
    }

    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    res.end(method === 'HEAD' ? undefined : JSON.stringify({ error: 'Not Found' }));
  }

  async start(): Promise<AddressInfo> {
    if (this.server) {
      return this.server.address() as AddressInfo;
    }
    const server = createServer((req, res) => this.handleRequest(req, res));
    await new Promise<void>((resolvePromise, reject) => {
      server.once('error', reject);
      server.listen(this.port, this.host, () => {
        server.off('error', reject);
        resolvePromise();
      });
    });
    this.server = server;
    return server.address() as AddressInfo;
  }

  url(): string {
    if (!this.server) {
      throw new Error('CapabilityRegistryServer is not running.');
    }
    const addr = this.server.address() as AddressInfo;
    const host = addr.address === '::' ? '127.0.0.1' : addr.address;
    return `http://${host}:${addr.port}`;
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    await new Promise<void>((resolvePromise, reject) => {
      srv.close((err) => (err ? reject(err) : resolvePromise()));
    });
  }
}

export function createCapabilityRegistryServer(
  options: CapabilityRegistryServerOptions = {},
): CapabilityRegistryServer {
  return new CapabilityRegistryServer(options);
}

const isMain =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const port = Number(process.env.PORT ?? 4173);
  const host = process.env.HOST ?? '127.0.0.1';
  const srv = new CapabilityRegistryServer({ host, port });
  const addr = await srv.start();
  console.log(`Awesome-OS Capability Registry listening on http://${addr.address}:${addr.port}`);
}
