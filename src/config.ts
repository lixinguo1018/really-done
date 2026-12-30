import fs from 'node:fs';
import path from 'node:path';
import type { ReallyDoneConfig } from './core/types.js';

export const DEFAULT_CONFIG: ReallyDoneConfig = {
  requireEvidence: false,
  failFast: true,
  maxBlocks: 3,
  enableUnwired: false,
  disabledCheckers: [],
  ignorePaths: [
    'node_modules/',
    'dist/',
    'build/',
    '.really-done/',
    'package-lock.json',
    'pnpm-lock.yaml',
    'yarn.lock',
  ],
  judge: {
    enabled: false,
    provider: 'auto',
    timeoutMs: 30_000,
  },
};

function parseSimpleYaml(raw: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  let currentSection: Record<string, unknown> | null = null;
  let currentArrayKey: string | null = null;
  let currentArrayTarget: Record<string, unknown> = result;

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '');
    if (!line.trim()) continue;
    const indent = line.length - line.trimStart().length;
    const trimmed = line.trim();

    if (trimmed.startsWith('- ')) {
      if (currentArrayKey) {
        const arr = (currentArrayTarget[currentArrayKey] as unknown[]) ?? [];
        arr.push(parseScalar(trimmed.slice(2).trim()));
        currentArrayTarget[currentArrayKey] = arr;
      }
      continue;
    }

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    const valStr = trimmed.slice(colonIdx + 1).trim();

    if (indent === 0) {
      currentSection = null;
      currentArrayKey = null;
      currentArrayTarget = result;
      if (valStr === '') {
        const nested: Record<string, unknown> = {};
        result[key] = nested;
        currentSection = nested;
        currentArrayKey = key;
        currentArrayTarget = result;
      } else {
        result[key] = parseScalar(valStr);
      }
    } else if (currentSection) {
      if (valStr === '') {
        currentSection[key] = [];
        currentArrayKey = key;
        currentArrayTarget = currentSection;
      } else {
        currentSection[key] = parseScalar(valStr);
        currentArrayKey = null;
      }
    }
  }
  return result;
}

function parseScalar(v: string): unknown {
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((s) => parseScalar(s.trim()));
  }
  return v;
}

export function loadConfig(repoRoot: string, overrides: Partial<ReallyDoneConfig> = {}): ReallyDoneConfig {
  let fileCfg: Partial<ReallyDoneConfig> = {};
  const jsonPath = path.join(repoRoot, '.really-done.json');
  const ymlPath = path.join(repoRoot, '.really-done.yml');

  if (fs.existsSync(jsonPath)) {
    fileCfg = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as Partial<ReallyDoneConfig>;
  } else if (fs.existsSync(ymlPath)) {
    fileCfg = parseSimpleYaml(fs.readFileSync(ymlPath, 'utf8')) as Partial<ReallyDoneConfig>;
  }

  return {
    ...DEFAULT_CONFIG,
    ...fileCfg,
    ...overrides,
    judge: {
      ...DEFAULT_CONFIG.judge,
      ...(fileCfg.judge ?? {}),
      ...(overrides.judge ?? {}),
    },
    disabledCheckers: overrides.disabledCheckers ?? fileCfg.disabledCheckers ?? DEFAULT_CONFIG.disabledCheckers,
    ignorePaths: overrides.ignorePaths ?? fileCfg.ignorePaths ?? DEFAULT_CONFIG.ignorePaths,
  };
}
