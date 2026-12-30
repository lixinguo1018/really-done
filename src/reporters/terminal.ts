import type { GateVerdict } from '../core/types.js';

export function formatTerminalReport(verdict: GateVerdict): string {
  const lines: string[] = [];
  const header =
    verdict.status === 'pass'
      ? verdict.degraded
        ? 'REALLY_DONE WARN (DEGRADED PASS — HUMAN REVIEW NEEDED)'
        : 'REALLY_DONE PASS — No cap detected'
      : 'REALLY_DONE BLOCKED — Incomplete or suspicious changes detected';

  lines.push(header);
  lines.push(
    `Checked ${verdict.metrics.filesChanged} file(s), ${verdict.metrics.planItemsTotal} plan item(s) in ${verdict.metrics.durationMs}ms [${verdict.metrics.checkersRun.join(', ')}]`,
  );

  if (verdict.degradedReason) {
    lines.push(`Warning: ${verdict.degradedReason}`);
  }

  if (verdict.findings.length > 0) {
    lines.push('');
    for (const f of verdict.findings) {
      const loc = f.file ? (f.line ? `${f.file}:${f.line}` : f.file) : 'repo';
      lines.push(`[${f.severity.toUpperCase()}][${f.code}] ${loc} — ${f.message}`);
      if (f.evidence) lines.push(`  evidence: ${f.evidence}`);
      lines.push(`  fix: ${f.fixHint}`);
    }
  }

  return lines.join('\n');
}

export function formatAgentFollowup(verdict: GateVerdict): string {
  const blocking = verdict.findings.filter((f) => f.severity === 'block');
  const items = blocking.map((f, idx) => {
    const loc = f.file ? (f.line ? `${f.file}:${f.line}` : f.file) : 'repo';
    return `${idx + 1}. [${f.code}] ${loc}: ${f.message}\n   Action: ${f.fixHint}`;
  });
  return [
    'really-done blocked completion. Fix these gaps before claiming done (do NOT skip tests or bypass hooks):',
    ...items,
  ].join('\n');
}
