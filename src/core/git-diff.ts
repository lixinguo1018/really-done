import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { ChangedFile, DiffHunk, Language } from './types.js';

export function detectLanguage(filePath: string): Language {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.ts' || ext === '.tsx' || ext === '.mts' || ext === '.cts') return 'ts';
  if (ext === '.js' || ext === '.jsx' || ext === '.mjs' || ext === '.cjs') return 'js';
  if (ext === '.py') return 'py';
  return 'other';
}

export function isTestFile(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, '/');
  const base = path.basename(norm);
  if (/\.(test|spec)\.[cm]?[jt]sx?$/i.test(base)) return true;
  if (/^test_.*\.py$/i.test(base) || /_test\.py$/i.test(base)) return true;
  if (/(^|\/)(__tests__|tests?|spec)\//i.test(norm)) {
    const lang = detectLanguage(norm);
    return lang === 'ts' || lang === 'js' || lang === 'py';
  }
  return false;
}

export function parseUnifiedDiff(patch: string): ChangedFile[] {
  const files: ChangedFile[] = [];
  if (!patch.trim()) return files;

  const lines = patch.split(/\r?\n/);
  let current: ChangedFile | null = null;
  let currentHunk: DiffHunk | null = null;
  let oldLine = 0;
  let newLine = 0;
  let rawLines: string[] = [];

  const flush = () => {
    if (current) {
      current.rawDiff = rawLines.join('\n');
      files.push(current);
    }
    current = null;
    currentHunk = null;
    rawLines = [];
  };

  for (const line of lines) {
    if (line.startsWith('diff --git ')) {
      flush();
      const m = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
      const oldPath = m?.[1];
      const newPath = m?.[2] ?? '';
      current = {
        path: newPath,
        oldPath: oldPath && oldPath !== newPath ? oldPath : undefined,
        status: 'modified',
        language: detectLanguage(newPath),
        isTest: isTestFile(newPath),
        hunks: [],
        rawDiff: '',
      };
      rawLines = [line];
      continue;
    }

    if (!current) continue;
    rawLines.push(line);

    if (line.startsWith('new file mode')) {
      current.status = 'added';
      continue;
    }
    if (line.startsWith('deleted file mode')) {
      current.status = 'deleted';
      continue;
    }
    if (line.startsWith('rename from ')) {
      current.status = 'renamed';
      current.oldPath = line.slice('rename from '.length).trim();
      continue;
    }
    if (line.startsWith('rename to ')) {
      current.path = line.slice('rename to '.length).trim();
      current.language = detectLanguage(current.path);
      current.isTest = isTestFile(current.path);
      continue;
    }

    const hunkMatch = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (hunkMatch) {
      oldLine = Number(hunkMatch[1]);
      newLine = Number(hunkMatch[3]);
      currentHunk = {
        oldStart: oldLine,
        oldLines: hunkMatch[2] ? Number(hunkMatch[2]) : 1,
        newStart: newLine,
        newLines: hunkMatch[4] ? Number(hunkMatch[4]) : 1,
        lines: [],
      };
      current.hunks.push(currentHunk);
      continue;
    }

    if (!currentHunk) continue;
    if (line.startsWith('+') && !line.startsWith('+++')) {
      currentHunk.lines.push({ type: 'add', content: line.slice(1), newLine });
      newLine++;
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      currentHunk.lines.push({ type: 'del', content: line.slice(1), oldLine });
      oldLine++;
    } else if (line.startsWith(' ')) {
      currentHunk.lines.push({ type: 'context', content: line.slice(1), oldLine, newLine });
      oldLine++;
      newLine++;
    }
  }

  flush();
  return files;
}

function runGit(repoRoot: string, args: string[]): string {
  try {
    return execFileSync('git', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    return '';
  }
}

function isIgnored(filePath: string, ignorePaths: string[]): boolean {
  const norm = filePath.replace(/\\/g, '/');
  return ignorePaths.some((p) => {
    const clean = p.replace(/\\/g, '/');
    return clean.endsWith('/') ? norm.startsWith(clean) || norm.includes(`/${clean}`) : norm === clean || norm.endsWith(`/${clean}`);
  });
}

export function computeWorkingTreeHash(repoRoot: string, changedPaths: string[]): string {
  const hash = crypto.createHash('sha256');
  const sorted = [...new Set(changedPaths)].sort();
  for (const rel of sorted) {
    const abs = path.join(repoRoot, rel);
    hash.update(rel);
    hash.update('\0');
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      hash.update(fs.readFileSync(abs));
    } else {
      hash.update('__DELETED__');
    }
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 16);
}

export function collectGitChanges(
  repoRoot: string,
  baseRef: string,
  ignorePaths: string[],
  stagedOnly = false,
): { files: ChangedFile[]; treeHash: string } {
  const hasHead = runGit(repoRoot, ['rev-parse', '--verify', 'HEAD']).trim().length > 0;
  const diffArgs = stagedOnly
    ? ['diff', '--cached', '-U3', '--no-color']
    : hasHead
      ? ['diff', baseRef, '-U3', '--no-color']
      : ['diff', '--cached', '-U3', '--no-color'];

  const patch = runGit(repoRoot, diffArgs);
  const files = parseUnifiedDiff(patch).filter((f) => !isIgnored(f.path, ignorePaths));

  // Include untracked files when not staged-only
  if (!stagedOnly) {
    const untrackedRaw = runGit(repoRoot, ['ls-files', '--others', '--exclude-standard']);
    const existingSet = new Set(files.map((f) => f.path));
    for (const rel of untrackedRaw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
      if (existingSet.has(rel) || isIgnored(rel, ignorePaths)) continue;
      const abs = path.join(repoRoot, rel);
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;
      const content = fs.readFileSync(abs, 'utf8');
      const contentLines = content.split(/\r?\n/);
      files.push({
        path: rel,
        status: 'added',
        language: detectLanguage(rel),
        isTest: isTestFile(rel),
        hunks: [
          {
            oldStart: 0,
            oldLines: 0,
            newStart: 1,
            newLines: contentLines.length,
            lines: contentLines.map((c, idx) => ({ type: 'add', content: c, newLine: idx + 1 })),
          },
        ],
        rawDiff: `diff --git a/${rel} b/${rel}\nnew file mode 100644\n${contentLines.map((c) => `+${c}`).join('\n')}`,
        fullContent: content,
      });
    }
  }

  for (const f of files) {
    if (f.status !== 'deleted' && f.fullContent === undefined) {
      const abs = path.join(repoRoot, f.path);
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        f.fullContent = fs.readFileSync(abs, 'utf8');
      }
    }
  }

  const treeHash = computeWorkingTreeHash(
    repoRoot,
    files.map((f) => f.path),
  );
  return { files, treeHash };
}
