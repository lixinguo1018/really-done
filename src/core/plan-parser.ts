import fs from 'node:fs';
import path from 'node:path';
import type { PlanItem } from './types.js';

const OPTIONAL_PATTERN =
  /\b(optional|nice[\s-]to[\s-]have|follow[\s-]?up|phase\s*[2-9]|future|stretch\s*goal|out\s+of\s+scope|non[\s-]?goals?)\b|可选|后续迭代|非目标/i;

export function parsePlanMarkdown(markdown: string): PlanItem[] {
  const lines = markdown.split(/\r?\n/);
  const checkboxItems: PlanItem[] = [];
  const numberedItems: PlanItem[] = [];

  let inFence = false;
  let currentSection = '';
  let sectionIsOptional = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^(`{3,}|~{3,})/.test(trimmed)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const headingMatch = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      currentSection = headingMatch[1].trim();
      sectionIsOptional = OPTIONAL_PATTERN.test(currentSection);
      continue;
    }

    // Markdown task list: - [ ] foo, * [x] bar, 1. [ ] baz
    const cbMatch = trimmed.match(/^(?:[-*+]|\d+\.)\s+\[([ xX])\]\s+(.+)$/);
    if (cbMatch) {
      const checked = cbMatch[1].toLowerCase() === 'x';
      const text = cbMatch[2].trim();
      checkboxItems.push({
        id: `P${checkboxItems.length + 1}`,
        text,
        checked,
        optional: sectionIsOptional || OPTIONAL_PATTERN.test(text),
        sourceLine: i + 1,
        section: currentSection || undefined,
      });
      continue;
    }

    // Fallback numbered items (used by Layer 2 semantic judge when no checkboxes exist)
    const numMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (numMatch) {
      const text = numMatch[1].trim();
      if (text.length >= 4) {
        numberedItems.push({
          id: `P${numberedItems.length + 1}`,
          text,
          checked: undefined,
          optional: sectionIsOptional || OPTIONAL_PATTERN.test(text),
          sourceLine: i + 1,
          section: currentSection || undefined,
        });
      }
    }
  }

  return checkboxItems.length > 0 ? checkboxItems : numberedItems;
}

function findLatestRecentMd(dirPath: string, maxAgeMs: number): string | undefined {
  if (!fs.existsSync(dirPath)) return undefined;
  const now = Date.now();
  const candidates = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const full = path.join(dirPath, f);
      const stat = fs.statSync(full);
      return { full, mtimeMs: stat.mtimeMs };
    })
    .filter((c) => now - c.mtimeMs <= maxAgeMs)
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates[0]?.full;
}

export function discoverPlan(
  repoRoot: string,
  explicitPath?: string,
  configPlanPath?: string,
): { planPath?: string; items: PlanItem[] } {
  const tryRead = (p: string): { planPath: string; items: PlanItem[] } | undefined => {
    const abs = path.isAbsolute(p) ? p : path.join(repoRoot, p);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return undefined;
    const raw = fs.readFileSync(abs, 'utf8');
    return { planPath: abs, items: parsePlanMarkdown(raw) };
  };

  if (explicitPath) {
    const found = tryRead(explicitPath);
    if (found) return found;
  }
  if (configPlanPath) {
    const found = tryRead(configPlanPath);
    if (found) return found;
  }

  const dayMs = 24 * 60 * 60 * 1000;
  for (const relDir of ['.claude/plans', '.cursor/plans']) {
    const latest = findLatestRecentMd(path.join(repoRoot, relDir), dayMs);
    if (latest) {
      const found = tryRead(latest);
      if (found) return found;
    }
  }

  const rootPlan = tryRead('PLAN.md');
  if (rootPlan) return rootPlan;

  // GitHub Actions PR body fallback
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (eventPath && fs.existsSync(eventPath)) {
    try {
      const event = JSON.parse(fs.readFileSync(eventPath, 'utf8')) as {
        pull_request?: { body?: string };
      };
      const body = event.pull_request?.body;
      if (body) {
        return { planPath: 'github:pr-body', items: parsePlanMarkdown(body) };
      }
    } catch {
      // ignore malformed event payload
    }
  }

  return { items: [] };
}
