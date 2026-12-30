import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface InitTargets {
  claude?: boolean;
  cursor?: boolean;
  git?: boolean;
  github?: boolean;
  skill?: boolean;
}

function readJsonOrEmpty(filePath: string): Record<string, unknown> {
  if (!fs.existsSync(filePath)) return {};
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function installHooks(repoRoot: string, targets: InitTargets): string[] {
  const installed: string[] = [];
  const anyExplicit = Object.values(targets).some(Boolean);

  const wantClaude = targets.claude || (!anyExplicit && (fs.existsSync(path.join(repoRoot, '.claude')) || true));
  const wantCursor = targets.cursor || (!anyExplicit && fs.existsSync(path.join(repoRoot, '.cursor')));
  const wantGit = targets.git || (!anyExplicit && fs.existsSync(path.join(repoRoot, '.git')));
  const wantGithub = targets.github ?? false;
  const wantSkill = targets.skill || !anyExplicit;

  if (wantClaude) {
    const settingsPath = path.join(repoRoot, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    const cfg = readJsonOrEmpty(settingsPath);
    const hooks = ((cfg.hooks as Record<string, unknown[]>) ?? {});

    const stopHooks = Array.isArray(hooks.Stop) ? hooks.Stop : [];
    const hasStop = JSON.stringify(stopHooks).includes('really-done');
    if (!hasStop) {
      stopHooks.push({
        matcher: '',
        hooks: [{ type: 'command', command: 'really-done check --hook claude-stop' }],
      });
    }
    hooks.Stop = stopHooks;

    const preHooks = Array.isArray(hooks.PreToolUse) ? hooks.PreToolUse : [];
    const hasPre = JSON.stringify(preHooks).includes('claude-pre-bash');
    if (!hasPre) {
      preHooks.push({
        matcher: 'Bash',
        hooks: [{ type: 'command', command: 'really-done check --hook claude-pre-bash' }],
      });
    }
    hooks.PreToolUse = preHooks;

    cfg.hooks = hooks;
    fs.writeFileSync(settingsPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
    installed.push('.claude/settings.json (Stop + PreToolUse)');
  }

  if (wantCursor) {
    const cursorPath = path.join(repoRoot, '.cursor', 'hooks.json');
    fs.mkdirSync(path.dirname(cursorPath), { recursive: true });
    const cfg = readJsonOrEmpty(cursorPath);
    const hooks = ((cfg.hooks as Record<string, unknown[]>) ?? {});
    const stopHooks = Array.isArray(hooks.stop) ? hooks.stop : [];
    if (!JSON.stringify(stopHooks).includes('really-done')) {
      stopHooks.push({ command: 'really-done check --hook cursor-stop' });
    }
    hooks.stop = stopHooks;
    cfg.version = cfg.version ?? 1;
    cfg.hooks = hooks;
    fs.writeFileSync(cursorPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
    installed.push('.cursor/hooks.json (stop)');
  }

  if (wantGit && fs.existsSync(path.join(repoRoot, '.git'))) {
    const hookPath = path.join(repoRoot, '.git', 'hooks', 'pre-commit');
    fs.mkdirSync(path.dirname(hookPath), { recursive: true });
    const snippet = [
      '',
      '# really-done pre-commit gate',
      'if [ "${REALLY_DONE_BYPASS:-0}" != "1" ]; then',
      '  really-done check --staged',
      'fi',
      '',
    ].join('\n');

    if (fs.existsSync(hookPath)) {
      const existing = fs.readFileSync(hookPath, 'utf8');
      if (!existing.includes('really-done check')) {
        fs.writeFileSync(hookPath, existing + snippet, { mode: 0o755 });
      }
    } else {
      fs.writeFileSync(hookPath, `#!/usr/bin/env sh\nset -e\n${snippet}`, { mode: 0o755 });
    }
    installed.push('.git/hooks/pre-commit');
  }

  if (wantGithub) {
    const wfPath = path.join(repoRoot, '.github', 'workflows', 'really-done.yml');
    fs.mkdirSync(path.dirname(wfPath), { recursive: true });
    const yml = [
      'name: really-done',
      'on:',
      '  pull_request:',
      '    types: [opened, synchronize, edited]',
      'jobs:',
      '  audit:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - uses: actions/checkout@v4',
      '        with:',
      '          fetch-depth: 0',
      '      - uses: actions/setup-node@v4',
      '        with:',
      '          node-version: 22',
      '      - run: npx --yes github:lixinguo1018/really-done check --base origin/${{ github.base_ref }}',
      '',
    ].join('\n');
    fs.writeFileSync(wfPath, yml, 'utf8');
    installed.push('.github/workflows/really-done.yml');
  }

  if (wantSkill) {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const srcSkill = path.resolve(here, '..', '..', 'skills', 'really-done', 'SKILL.md');
    if (fs.existsSync(srcSkill)) {
      const destSkill = path.join(repoRoot, '.agents', 'skills', 'really-done', 'SKILL.md');
      fs.mkdirSync(path.dirname(destSkill), { recursive: true });
      fs.copyFileSync(srcSkill, destSkill);
      installed.push('.agents/skills/really-done/SKILL.md');
    }
  }

  return installed;
}
