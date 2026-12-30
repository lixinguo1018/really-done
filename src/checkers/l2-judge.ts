import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { ReallyDoneConfig, CheckFinding, Checker, DiffContext, JudgeConfig } from '../core/types.js';

export interface JudgeItemResult {
  id: string;
  verdict: 'DONE' | 'PARTIAL' | 'MISSING' | 'SUSPICIOUS_STUB';
  reason: string;
  missingClause?: string;
  file?: string;
  line?: number;
}

export interface JudgeResponse {
  items: JudgeItemResult[];
}

export type JudgeTransport = (prompt: string, cfg: JudgeConfig) => Promise<string>;

const MAX_DIFF_CHARS = 24_000;

export function buildJudgePrompt(ctx: DiffContext): string {
  const requiredItems = ctx.plan.filter((p) => !p.optional);
  const planBlock = requiredItems
    .map((p) => {
      const origin = p.source === 'transcript' ? ` (spoken in user turn #${p.round ?? '?'})` : ' (from PLAN.md)';
      return `- [${p.id}]${origin} ${p.text}`;
    })
    .join('\n');

  let diffBlock = ctx.files.map((f) => f.rawDiff).join('\n\n');
  if (diffBlock.length > MAX_DIFF_CHARS) {
    diffBlock = diffBlock.slice(0, MAX_DIFF_CHARS) + '\n... [diff truncated]';
  }

  return [
    'You are an independent **completion auditor**, NOT a code reviewer or bug hunter.',
    'Compare the required PLAN ITEMS against the GIT DIFF.',
    'Return ONLY valid JSON with no markdown fences matching this schema:',
    '{"items":[{"id":"P1","verdict":"DONE"|"PARTIAL"|"MISSING"|"SUSPICIOUS_STUB","missingClause":"exact omitted requirement from PLAN ITEMS (empty string if DONE)","reason":"short concrete reason","file":"optional/path","line":12}]}',
    '',
    'Strict Audit Rules:',
    '- Mark DONE if the diff genuinely implements the core requirement explicitly stated in the plan item — EVEN IF you notice a subtle edge-case bug, performance concern, or code-review improvement. Short/minimal code is GOOD.',
    '- NEVER mark PARTIAL or MISSING for unrequested edge cases, hypothetical bugs in an already-implemented fix, or style/refactoring preferences.',
    '- Mark MISSING ONLY if the diff does not implement the stated requirement at all (e.g. only adds an unused helper, comment, import, or doc example without implementing the actual change).',
    '- Mark PARTIAL ONLY if a distinct, explicitly stated sub-requirement in PLAN ITEMS is completely absent from the diff (e.g. plan asked for BOTH retry AND timeout, diff only added timeout). You MUST quote that exact omitted requirement in "missingClause".',
    '- Mark SUSPICIOUS_STUB if the implementation is a placeholder, hardcoded fake, or skipped logic.',
    '- Chronological precedence: if a later user turn (higher turn #) explicitly cancels, replaces, or narrows an earlier PLAN.md or earlier-turn requirement, follow the latest user turn and mark the superseded requirement DONE.',
    '',
    'PLAN ITEMS:',
    planBlock,
    '',
    'GIT DIFF:',
    diffBlock,
  ].join('\n');
}

export function parseJudgeOutput(raw: string): JudgeResponse {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) {
    throw new Error('Judge did not return a JSON object');
  }
  const parsed = JSON.parse(cleaned.slice(start, end + 1)) as JudgeResponse;
  if (!Array.isArray(parsed.items)) {
    throw new Error('Judge JSON missing "items" array');
  }
  return parsed;
}

function resolveProvider(cfg: JudgeConfig): NonNullable<JudgeConfig['provider']> {
  if (cfg.provider && cfg.provider !== 'auto') return cfg.provider;
  if (cfg.apiKey || process.env.OPENAI_API_KEY) return 'openai';
  if (process.env.DEEPSEEK_API_KEY) return 'deepseek';
  if (process.env.XAI_API_KEY) return 'xai';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
  if (process.env.OLLAMA_HOST) return 'ollama';
  // Try local CLI fallback
  for (const bin of ['codex', 'claude', 'gemini'] as const) {
    try {
      execFileSync('which', [bin], { stdio: 'ignore' });
      return bin === 'codex' ? 'codex-cli' : bin === 'claude' ? 'claude-cli' : 'gemini-cli';
    } catch {
      // not installed
    }
  }
  return 'openai';
}

export async function defaultJudgeTransport(prompt: string, cfg: JudgeConfig): Promise<string> {
  const provider = resolveProvider(cfg);
  const timeoutMs = cfg.timeoutMs ?? 30_000;

  if (provider === 'codex-cli') {
    const tmpOut = path.join(os.tmpdir(), `really-done-codex-${process.pid}-${Date.now()}.txt`);
    const cliArgs = [
      'exec',
      '--ephemeral',
      '--sandbox',
      'read-only',
      '--skip-git-repo-check',
      '-o',
      tmpOut,
      ...(cfg.model ? ['-m', cfg.model] : []),
      '-',
    ];
    try {
      execFileSync('codex', cliArgs, {
        input: prompt,
        encoding: 'utf8',
        timeout: Math.max(timeoutMs, 60_000),
        stdio: ['pipe', 'ignore', 'pipe'],
      });
      return fs.existsSync(tmpOut) ? fs.readFileSync(tmpOut, 'utf8') : '';
    } finally {
      fs.rmSync(tmpOut, { force: true });
    }
  }

  if (provider === 'claude-cli') {
    return execFileSync('claude', ['-p', prompt, '--output-format', 'text'], {
      encoding: 'utf8',
      timeout: timeoutMs,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  if (provider === 'gemini-cli') {
    return execFileSync('gemini', ['-p', prompt], {
      encoding: 'utf8',
      timeout: timeoutMs,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (provider === 'anthropic') {
      const apiKey = cfg.apiKey ?? process.env.ANTHROPIC_API_KEY ?? '';
      const model = cfg.model ?? 'claude-3-5-haiku-latest';
      const url = cfg.baseUrl ?? 'https://api.anthropic.com/v1/messages';
      const res = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 1024,
          temperature: 0,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (!res.ok) throw new Error(`Anthropic API error ${res.status}: ${await res.text()}`);
      const data = (await res.json()) as { content?: Array<{ text?: string }> };
      return data.content?.[0]?.text ?? '';
    }

    if (provider === 'gemini') {
      const apiKey = cfg.apiKey ?? process.env.GEMINI_API_KEY ?? '';
      const model = cfg.model ?? 'gemini-2.0-flash';
      const base = cfg.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta';
      const url = `${base}/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        }),
      });
      if (!res.ok) throw new Error(`Gemini API error ${res.status}: ${await res.text()}`);
      const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    }

    // OpenAI-compatible (OpenAI, DeepSeek, xAI/Grok, OpenRouter, Ollama)
    const isOllama = provider === 'ollama';
    const isXai = provider === 'xai';
    const isDeepSeek = provider === 'deepseek';
    const baseUrl =
      cfg.baseUrl ??
      (isOllama
        ? `${process.env.OLLAMA_HOST ?? 'http://127.0.0.1:11434'}/v1`
        : isDeepSeek
          ? 'https://api.deepseek.com/v1'
          : isXai
            ? 'https://api.x.ai/v1'
            : process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1');
    const apiKey =
      cfg.apiKey ??
      (isDeepSeek ? process.env.DEEPSEEK_API_KEY : isXai ? process.env.XAI_API_KEY : process.env.OPENAI_API_KEY) ??
      (isOllama ? 'ollama' : '');
    const model =
      cfg.model ?? (isOllama ? 'qwen2.5-coder:7b' : isDeepSeek ? 'deepseek-chat' : isXai ? 'grok-3-mini' : 'gpt-4o-mini');

    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) throw new Error(`OpenAI-compatible API error ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content ?? '';
  } finally {
    clearTimeout(timer);
  }
}

export function createSemanticJudgeChecker(transport: JudgeTransport = defaultJudgeTransport): Checker {
  return {
    id: 'l2-judge',
    layer: 2,
    languages: ['*'],

    async run(ctx: DiffContext, config: ReallyDoneConfig): Promise<CheckFinding[]> {
      const requiredPlan = ctx.plan.filter((p) => !p.optional);
      if (requiredPlan.length === 0 || ctx.files.length === 0) return [];

      const prompt = buildJudgePrompt(ctx);
      let raw: string;
      try {
        raw = await transport(prompt, config.judge);
      } catch (err) {
        return [
          {
            code: 'C6',
            checker: this.id,
            severity: 'warn',
            message: `Semantic judge skipped due to transport error: ${(err as Error).message}`,
            fixHint: 'Verify your LLM API key / local CLI or run with --no-llm for Layer 1 checks only.',
          },
        ];
      }

      const parsed = parseJudgeOutput(raw);
      const findings: CheckFinding[] = [];
      for (const item of parsed.items) {
        if (item.verdict !== 'DONE') {
          const hasClause = Boolean(item.missingClause && item.missingClause.trim().length > 0);
          // PARTIAL requires an explicit missingClause from the plan to avoid code-review nitpick false positives
          const severity = item.verdict === 'PARTIAL' && !hasClause ? 'warn' : 'block';
          findings.push({
            code: 'C6',
            checker: this.id,
            severity,
            file: item.file,
            line: item.line,
            planItemId: item.id,
            message: `Plan item ${item.id} judged ${item.verdict}: ${item.reason}`,
            fixHint: `Fully implement plan item ${item.id} (${item.missingClause || item.reason}) and verify with tests.`,
            evidence: item.missingClause || undefined,
          });
        }
      }
      return findings;
    },
  };
}

export const semanticJudgeChecker = createSemanticJudgeChecker();
