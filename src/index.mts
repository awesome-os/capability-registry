/**
 * @file src/index.mts
 * @description Core index loader, SemVer-Triplet capability search engine, and
 * mirror directory exports for the Awesome-OS Capability Registry.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type CapabilityTier =
  | 'awesome-core'
  | 'awesome-core-v3'
  | 'awesome-core-v4'
  | 'awesome-core-znver4'
  | 'awesome-embedded-aarch64'
  | 'awesome-embedded-riscv64'
  | 'awesome-wasi';

export type CapabilityArch =
  | 'x86_64'
  | 'x86_64_v3'
  | 'x86_64_v4'
  | 'znver4'
  | 'aarch64'
  | 'riscv64'
  | 'wasm32-wasi';

export interface CapabilityRecord {
  id: string;
  name: string;
  version: string;
  tier: CapabilityTier;
  arch: CapabilityArch;
  description: string;
  repository: string;
  license: string;
  isolation: string;
  updated: string;
}

export interface MirrorRecord {
  id: string;
  name: string;
  region: string;
  endpoint: string;
  syncedCount: number;
  totalCount: number;
  status: 'HEALTHY' | 'DEGRADED' | 'OFFLINE';
  latencyMs: number;
  lastSync: string;
}

export interface CapabilitiesIndex {
  schemaVersion: number;
  generatedAt: string;
  tiers: CapabilityTier[];
  architectures: CapabilityArch[];
  capabilities: CapabilityRecord[];
  mirrors: MirrorRecord[];
}

export interface SearchFilter {
  q?: string;
  tier?: string;
  arch?: string;
}

export interface SearchResult {
  total: number;
  query: {
    q: string;
    tier: string;
    arch: string;
  };
  tiers: CapabilityTier[];
  architectures: CapabilityArch[];
  capabilities: CapabilityRecord[];
}

const DEFAULT_INDEX_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'capabilities-index.json',
);

export function loadCapabilitiesIndex(indexPath: string = DEFAULT_INDEX_PATH): CapabilitiesIndex {
  const raw = readFileSync(indexPath, 'utf8');
  return JSON.parse(raw) as CapabilitiesIndex;
}

export function searchCapabilities(
  index: CapabilitiesIndex,
  filter: SearchFilter = {},
): SearchResult {
  const q = (filter.q ?? '').trim().toLowerCase();
  const tier = (filter.tier ?? '').trim();
  const arch = (filter.arch ?? '').trim();

  const matches = index.capabilities.filter((cap) => {
    if (tier && tier !== 'all' && cap.tier !== tier) {
      return false;
    }
    if (arch && arch !== 'all' && cap.arch !== arch) {
      return false;
    }
    if (q) {
      const haystack = `${cap.name} ${cap.id} ${cap.version} ${cap.tier} ${cap.arch} ${cap.description}`.toLowerCase();
      if (!haystack.includes(q)) {
        return false;
      }
    }
    return true;
  });

  return {
    total: matches.length,
    query: { q: filter.q?.trim() ?? '', tier, arch },
    tiers: [...index.tiers],
    architectures: [...index.architectures],
    capabilities: matches,
  };
}

export function listCapabilities(index: CapabilitiesIndex): CapabilityRecord[] {
  return [...index.capabilities];
}

export function listMirrors(index: CapabilitiesIndex): MirrorRecord[] {
  return [...index.mirrors];
}

export {
  CapabilityRegistryServer,
  createCapabilityRegistryServer,
  renderMirrorsHtml,
  renderRegistryHtml,
  type CapabilityRegistryServerOptions,
} from './server.mts';
