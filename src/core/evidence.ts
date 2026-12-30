import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { EvidenceRecord } from './types.js';
import { collectGitChanges } from './git-diff.js';

const EVIDENCE_REL = path.join('.really-done', 'evidence.json');

export function readEvidence(repoRoot: string): EvidenceRecord[] {
  const filePath = path.join(repoRoot, EVIDENCE_REL);
  if (!fs.existsSync(filePath)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(data) ? (data as EvidenceRecord[]) : [];
  } catch {
    return [];
  }
}

export function appendEvidence(repoRoot: string, record: EvidenceRecord): void {
  const filePath = path.join(repoRoot, EVIDENCE_REL);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const list = readEvidence(repoRoot);
  list.push(record);
  // Keep latest 50 records
  const trimmed = list.slice(-50);
  fs.writeFileSync(filePath, JSON.stringify(trimmed, null, 2) + '\n', 'utf8');
}

export function runCommandWithEvidence(
  repoRoot: string,
  command: string,
  ignorePaths: string[],
  baseRef = 'HEAD',
): { exitCode: number; record: EvidenceRecord } {
  const start = Date.now();
  const res = spawnSync(command, {
    cwd: repoRoot,
    shell: true,
    stdio: 'inherit',
  });
  const exitCode = res.status ?? 1;
  const durationMs = Date.now() - start;
  const { treeHash } = collectGitChanges(repoRoot, baseRef, ignorePaths);

  const record: EvidenceRecord = {
    command,
    exitCode,
    treeHash,
    timestamp: new Date().toISOString(),
    durationMs,
  };
  appendEvidence(repoRoot, record);
  return { exitCode, record };
}
