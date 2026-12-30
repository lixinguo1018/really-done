import fs from 'node:fs';
import type { PlanItem } from './types.js';

const OPTIONAL_PATTERN =
  /\b(optional|nice[\s-]to[\s-]have|follow[\s-]?up|phase\s*[2-9]|future|stretch\s*goal)\b|可选|后续再说/i;

const TRIVIAL_ACK_RE =
  /^(?:ok|okay|yes|yep|sure|go|go ahead|continue|proceed|thanks|thank you|lgtm|looks good|done|好的|好|行|可以|继续|嗯|谢谢|收到)[.!?。！]*$/i;

interface RawContentBlock {
  type?: string;
  text?: string;
}

interface TranscriptEntry {
  type?: string;
  role?: string;
  isMeta?: boolean;
  message?: {
    role?: string;
    content?: string | RawContentBlock[];
  };
  content?: string | RawContentBlock[];
}

function extractTextContent(content: string | RawContentBlock[] | undefined): string {
  if (!content) return '';
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  // Only keep real text blocks (skip tool_result, image, thinking, etc.)
  return content
    .filter((b) => b && (b.type === 'text' || (!b.type && typeof b.text === 'string')))
    .map((b) => b.text ?? '')
    .join('\n');
}

function cleanUserText(raw: string): string {
  return raw
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, '')
    .replace(/<command-message>[\s\S]*?<\/command-message>/gi, '')
    .replace(/<command-name>[\s\S]*?<\/command-name>/gi, '')
    .replace(/<local-command-stdout>[\s\S]*?<\/local-command-stdout>/gi, '')
    .trim();
}

function parseRawEntries(raw: string): TranscriptEntry[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed);
      return Array.isArray(arr) ? (arr as TranscriptEntry[]) : [];
    } catch {
      return [];
    }
  }
  const entries: TranscriptEntry[] = [];
  for (const line of trimmed.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    try {
      entries.push(JSON.parse(t) as TranscriptEntry);
    } catch {
      // skip malformed JSONL line
    }
  }
  return entries;
}

function splitTurnIntoItems(text: string, round: number, startIdx: number): PlanItem[] {
  const items: PlanItem[] = [];
  const lines = text.split(/\r?\n/);
  const bulletItems: string[] = [];

  for (const line of lines) {
    const t = line.trim();
    const m = t.match(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.+)$/);
    if (m && m[1].trim().length >= 6) {
      bulletItems.push(m[1].trim());
    }
  }

  // Also handle inline numbered lists on a single paragraph, e.g. "1. foo 2. bar 3. baz"
  if (bulletItems.length < 2) {
    const inlineParts = text
      .split(/(?:^|\s+)(?=\d+[.)]\s+)/)
      .map((s) => s.trim())
      .filter((s) => /^\d+[.)]\s+/.test(s))
      .map((s) => s.replace(/^\d+[.)]\s+/, '').trim())
      .filter((s) => s.length >= 6);
    if (inlineParts.length >= 2) {
      bulletItems.push(...inlineParts);
    }
  }

  if (bulletItems.length >= 2) {
    for (const b of bulletItems) {
      items.push({
        id: `T${startIdx + items.length + 1}`,
        text: b.length > 600 ? b.slice(0, 597) + '...' : b,
        checked: undefined,
        optional: OPTIONAL_PATTERN.test(b),
        sourceLine: round,
        source: 'transcript',
        round,
      });
    }
    return items;
  }

  // Keep full user requirement without aggressive 400-char truncation (cap generously at 1500 chars)
  const compact = text.replace(/\s+/g, ' ').trim();
  if (compact.length < 8 || TRIVIAL_ACK_RE.test(compact)) return [];
  items.push({
    id: `T${startIdx + 1}`,
    text: compact.length > 1500 ? compact.slice(0, 1497) + '...' : compact,
    checked: undefined,
    optional: OPTIONAL_PATTERN.test(compact),
    sourceLine: round,
    source: 'transcript',
    round,
  });
  return items;
}

export function parseTranscriptContent(raw: string): PlanItem[] {
  const entries = parseRawEntries(raw);
  const items: PlanItem[] = [];
  let userRound = 0;

  for (const entry of entries) {
    if (entry.isMeta) continue;
    const role = entry.message?.role ?? entry.role ?? (entry.type === 'user' ? 'user' : undefined);
    if (role !== 'user') continue;

    const rawText = extractTextContent(entry.message?.content ?? entry.content);
    const cleaned = cleanUserText(rawText);
    if (!cleaned) continue;

    userRound++;
    const turnItems = splitTurnIntoItems(cleaned, userRound, items.length);
    items.push(...turnItems);
  }

  return items;
}

export function parseTranscriptFile(transcriptPath: string): PlanItem[] {
  if (!transcriptPath || !fs.existsSync(transcriptPath)) return [];
  try {
    const raw = fs.readFileSync(transcriptPath, 'utf8');
    return parseTranscriptContent(raw);
  } catch {
    return [];
  }
}

function normalizeForDedup(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim();
}

export function mergePlanAndTranscript(planItems: PlanItem[], transcriptItems: PlanItem[]): PlanItem[] {
  const taggedPlan = planItems.map((p) => ({ ...p, source: p.source ?? ('plan' as const) }));
  const seen = new Set(taggedPlan.map((p) => normalizeForDedup(p.text)));
  const merged: PlanItem[] = [...taggedPlan];

  for (const ti of transcriptItems) {
    const norm = normalizeForDedup(ti.text);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    merged.push(ti);
  }

  return merged;
}
