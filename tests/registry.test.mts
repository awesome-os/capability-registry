/**
 * @file tests/registry.test.mts
 * @description Verifies Awesome-OS Capability Registry search filtering,
 * HTTP server endpoints (`/`, `/mirrors`, `/api/capabilities`, `/api/mirrors`),
 * and SemVer-Triplet `prebuilt/manifest` consistency.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  CapabilityRegistryServer,
  loadCapabilitiesIndex,
  searchCapabilities,
} from '../src/index.mts';

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER_TRIPLET_RE = /^0\.0\.0-t[0-9a-f]{8}\.[0-9a-f]{8}\.[0-9a-f]{8}\.0$/;

describe('capabilities-index.json & search filtering', () => {
  const index = loadCapabilitiesIndex();

  it('lists all required tiers, architectures, and core capabilities with SemVer-Triplet versions', () => {
    const requiredTiers = [
      'awesome-core',
      'awesome-core-v3',
      'awesome-core-v4',
      'awesome-core-znver4',
      'awesome-embedded-aarch64',
      'awesome-embedded-riscv64',
      'awesome-wasi',
    ];
    for (const tier of requiredTiers) {
      assert.ok(index.tiers.includes(tier as never), `Missing tier: ${tier}`);
    }

    const requiredArches = [
      'x86_64',
      'x86_64_v3',
      'x86_64_v4',
      'znver4',
      'aarch64',
      'riscv64',
      'wasm32-wasi',
    ];
    for (const arch of requiredArches) {
      assert.ok(index.architectures.includes(arch as never), `Missing architecture: ${arch}`);
    }

    const names = new Set(index.capabilities.map((c) => c.name));
    for (const name of [
      'buildchain',
      'ttfx-bootloader',
      'kernel-linux',
      'distro',
      'capability-registry',
      'capability-redirector',
    ]) {
      assert.ok(names.has(name), `Missing capability: ${name}`);
    }

    for (const cap of index.capabilities) {
      assert.match(cap.version, SEMVER_TRIPLET_RE, `Invalid SemVer-Triplet for ${cap.name}`);
    }
  });

  it('filters capabilities by query, tier, and architecture', () => {
    const byQuery = searchCapabilities(index, { q: 'bootloader' });
    assert.ok(byQuery.total >= 2);
    assert.ok(byQuery.capabilities.every((c) => c.name === 'ttfx-bootloader'));

    const byTier = searchCapabilities(index, { tier: 'awesome-wasi' });
    assert.ok(byTier.total >= 2);
    assert.ok(byTier.capabilities.every((c) => c.tier === 'awesome-wasi'));

    const byArch = searchCapabilities(index, { arch: 'znver4' });
    assert.ok(byArch.total >= 2);
    assert.ok(byArch.capabilities.every((c) => c.arch === 'znver4'));

    const combined = searchCapabilities(index, {
      q: 'kernel',
      tier: 'awesome-embedded-riscv64',
      arch: 'riscv64',
    });
    assert.equal(combined.total, 1);
    assert.equal(combined.capabilities[0]?.name, 'kernel-linux');
  });
});

describe('CapabilityRegistryServer HTTP endpoints', () => {
  const server = new CapabilityRegistryServer({ host: '127.0.0.1', port: 0 });
  let baseUrl = '';

  before(async () => {
    await server.start();
    baseUrl = server.url();
  });

  after(async () => {
    await server.stop();
  });

  it('serves dark-theme Capability Registry Search UI on GET /', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/html/);
    const html = await res.text();
    assert.match(html, /Awesome-OS Capability Registry Search/);
    assert.match(html, /href="\/mirrors"/);
    for (const arch of [
      'x86_64',
      'x86_64_v3',
      'x86_64_v4',
      'znver4',
      'aarch64',
      'riscv64',
      'wasm32-wasi',
    ]) {
      assert.ok(html.includes(arch), `Missing architecture option in UI: ${arch}`);
    }
    assert.equal(/packages?/i.test(html), false, 'UI must refer to capabilities, never packages');
  });

  it('serves Capability Mirrors health dashboard on GET /mirrors', async () => {
    const res = await fetch(`${baseUrl}/mirrors`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/html/);
    const html = await res.text();
    assert.match(html, /Awesome-OS Capability Mirrors/);
    assert.match(html, /10 \/ 10 synced/);
    assert.match(html, /HEALTHY/);
  });

  it('filters capabilities via GET /api/capabilities?q=&tier=&arch=', async () => {
    const res = await fetch(
      `${baseUrl}/api/capabilities?q=redirector&tier=awesome-core-v4&arch=x86_64_v4`,
    );
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/);
    const body = (await res.json()) as {
      total: number;
      capabilities: Array<{ name: string; tier: string; arch: string; version: string }>;
    };
    assert.equal(body.total, 1);
    assert.equal(body.capabilities[0]?.name, 'capability-redirector');
    assert.equal(body.capabilities[0]?.tier, 'awesome-core-v4');
    assert.equal(body.capabilities[0]?.arch, 'x86_64_v4');
    assert.match(body.capabilities[0]?.version ?? '', SEMVER_TRIPLET_RE);
  });

  it('returns mirror telemetry via GET /api/mirrors', async () => {
    const res = await fetch(`${baseUrl}/api/mirrors`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      total: number;
      healthy: number;
      mirrors: Array<{ syncedCount: number; totalCount: number; status: string }>;
    };
    assert.ok(body.total >= 1);
    assert.equal(body.healthy, body.total);
    for (const mirror of body.mirrors) {
      assert.equal(mirror.syncedCount, 10);
      assert.equal(mirror.totalCount, 10);
      assert.equal(mirror.status, 'HEALTHY');
    }
  });
});

describe('SemVer-Triplet manifest & prebuilt/manifest', () => {
  it('validates manifest.json and prebuilt/manifest consistency', () => {
    const manifest = JSON.parse(readFileSync(join(rootDir, 'manifest.json'), 'utf8')) as {
      id: string;
      license: string;
      version: string;
      kinds: string[];
      isolation: string;
      provides: string[];
      prebuilt: string;
      triplet: { abi: string; signature: string; impl: string };
    };
    assert.equal(manifest.id, 'io.github.awesome-os.capability-registry');
    assert.equal(manifest.license, 'Apache-2.0');
    assert.deepEqual(manifest.kinds, ['service']);
    assert.equal(manifest.isolation, 'section');
    assert.deepEqual(manifest.provides, [
      'registry.search',
      'registry.list',
      'registry.mirrors',
      'registry.serve',
    ]);
    assert.equal(manifest.prebuilt, 'prebuilt/manifest');
    assert.match(manifest.version, SEMVER_TRIPLET_RE);

    const prebuiltPath = join(rootDir, 'prebuilt', 'manifest');
    assert.ok(existsSync(prebuiltPath), 'prebuilt/manifest must exist');
    const prebuiltRaw = readFileSync(prebuiltPath, 'utf8');
    const entries = Object.fromEntries(
      prebuiltRaw
        .split(/\r?\n/)
        .filter((line) => line && !line.startsWith('#') && line.includes('='))
        .map((line) => {
          const idx = line.indexOf('=');
          return [line.slice(0, idx), line.slice(idx + 1)];
        }),
    );

    assert.equal(entries.version, manifest.version);
    assert.equal(entries.abi, manifest.triplet.abi);
    assert.equal(entries.signature, manifest.triplet.signature);
    assert.equal(entries.impl, manifest.triplet.impl);
    assert.match(entries.linux_x86_64 ?? '', /^[0-9a-f]{64}$/);
    assert.match(entries.win32_x86_64 ?? '', /^[0-9a-f]{64}$/);
  });
});
