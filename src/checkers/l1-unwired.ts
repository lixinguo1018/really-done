import fs from 'node:fs';
import path from 'node:path';
import type { ReallyDoneConfig, CheckFinding, Checker, DiffContext } from '../core/types.js';

const ENTRYPOINT_BASENAMES = new Set([
  'index.ts',
  'index.js',
  'cli.ts',
  'cli.js',
  'main.ts',
  'main.js',
  'server.ts',
  'server.js',
  'app.ts',
  'app.js',
  'main.py',
  '__init__.py',
  '__main__.py',
  'app.py',
  'server.py',
  'manage.py',
  'cli.py',
]);

function extractExportedSymbols(content: string, lang: 'ts' | 'js' | 'py'): string[] {
  const symbols: string[] = [];
  if (lang === 'py') {
    for (const m of content.matchAll(/^(?:async\s+)?(?:def|class)\s+([A-Za-z][A-Za-z0-9_]*)\b/gm)) {
      if (!m[1].startsWith('_')) symbols.push(m[1]);
    }
  } else {
    for (const m of content.matchAll(
      /^export\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|class|interface|type)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm,
    )) {
      symbols.push(m[1]);
    }
  }
  return [...new Set(symbols)];
}

function walkRepoSources(dir: string, ignorePaths: string[], out: Record<string, string>, root = dir): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(root, full).replace(/\\/g, '/');
    if (entry.name.startsWith('.') || ignorePaths.some((ig) => rel.startsWith(ig.replace(/\/$/, '')))) {
      continue;
    }
    if (entry.isDirectory()) {
      walkRepoSources(full, ignorePaths, out, root);
    } else if (/\.(ts|tsx|js|jsx|mjs|cjs|py)$/i.test(entry.name)) {
      try {
        out[rel] = fs.readFileSync(full, 'utf8');
      } catch {
        // ignore unreadable files
      }
    }
  }
}

export const unwiredExportChecker: Checker = {
  id: 'l1-unwired',
  layer: 1,
  languages: ['ts', 'js', 'py'],

  async run(ctx: DiffContext, config: ReallyDoneConfig): Promise<CheckFinding[]> {
    if (!config.enableUnwired) return [];

    const newSrcFiles = ctx.files.filter(
      (f) =>
        f.status === 'added' &&
        !f.isTest &&
        (f.language === 'ts' || f.language === 'js' || f.language === 'py') &&
        !ENTRYPOINT_BASENAMES.has(path.basename(f.path)),
    );
    if (newSrcFiles.length === 0) return [];

    const corpus: Record<string, string> = {};
    if (ctx.repoFiles) {
      Object.assign(corpus, ctx.repoFiles);
    } else if (ctx.repoRoot && fs.existsSync(ctx.repoRoot)) {
      walkRepoSources(ctx.repoRoot, config.ignorePaths, corpus);
    }
    for (const f of ctx.files) {
      if (f.status === 'deleted') continue;
      if (f.fullContent !== undefined) {
        corpus[f.path] = f.fullContent;
      } else {
        corpus[f.path] = f.hunks
          .flatMap((h) => h.lines)
          .filter((l) => l.type !== 'del')
          .map((l) => l.content)
          .join('\n');
      }
    }

    const findings: CheckFinding[] = [];
    for (const file of newSrcFiles) {
      const content =
        file.fullContent ??
        file.hunks
          .flatMap((h) => h.lines)
          .filter((l) => l.type === 'add')
          .map((l) => l.content)
          .join('\n');

      const symbols = extractExportedSymbols(content, file.language as 'ts' | 'js' | 'py');
      const stem = path.basename(file.path, path.extname(file.path));
      if (symbols.length === 0) continue;

      let referenced = false;
      for (const [otherPath, otherContent] of Object.entries(corpus)) {
        if (otherPath === file.path) continue;
        if (otherContent.includes(stem) || symbols.some((s) => new RegExp(`\\b${s}\\b`).test(otherContent))) {
          referenced = true;
          break;
        }
      }

      if (!referenced) {
        findings.push({
          code: 'C5',
          checker: this.id,
          severity: 'block',
          file: file.path,
          line: 1,
          message: `Newly created module "${file.path}" (exports: ${symbols.slice(0, 3).join(', ')}) is not imported or referenced anywhere.`,
          fixHint: `Wire "${file.path}" into its caller/entrypoint or add tests importing it.`,
          evidence: `unreferenced exports: ${symbols.join(', ')}`,
        });
      }
    }

    return findings;
  },
};
