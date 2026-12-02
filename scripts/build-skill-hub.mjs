#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'skills', 'tapeid-agent');
const publicSkills = join(root, 'apps', 'web', 'public', 'skills');
const target = join(publicSkills, 'tapeid-agent');
const archive = join(publicSkills, 'tapeid-agent.zip');

if (!existsSync(join(source, 'SKILL.md'))) {
  throw new Error(`missing skill source: ${source}`);
}

rmSync(target, { recursive: true, force: true });
rmSync(archive, { force: true });
mkdirSync(target, { recursive: true });

for (const entry of ['SKILL.md', 'agents', 'scripts', 'references', 'package.json', 'package-lock.json']) {
  const from = join(source, entry);
  if (existsSync(from)) cpSync(from, join(target, entry), { recursive: true });
}

const skill = readFileSync(join(target, 'SKILL.md'), 'utf8');
if (!skill.startsWith('---\nname: tapeid-agent\n')) {
  throw new Error('SKILL.md has the wrong name or frontmatter');
}

execFileSync('zip', ['-qr', archive, 'tapeid-agent'], { cwd: publicSkills });
console.log(`published ${target}`);
console.log(`archive   ${archive}`);
