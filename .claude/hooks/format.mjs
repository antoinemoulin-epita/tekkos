#!/usr/bin/env node
// PostToolUse (Edit|Write|MultiEdit)
// Formate le fichier modifié, seulement s'il appartient au rôle de la session : on ne
// reformate jamais le code des autres. Ne bloque jamais (sortie 0 dans tous les cas).
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { readInput, repoPath, loadOwnership, ruleFor, currentRole } from './lib.mjs';

const WIN = process.platform === 'win32';
const PRETTIER_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.css', '.json', '.html']);

try {
  const input = readInput();
  const target = input?.tool_input?.file_path;
  if (target) {
    const { abs, rel, top } = repoPath(target, input);
    const role = rel ? currentRole(top) : null;
    if (rel && role && existsSync(abs) && ruleFor(rel, loadOwnership(top)).owner === role) {
      const ext = path.extname(rel).toLowerCase();
      const run = (bin, args) =>
        spawnSync(bin, args, { cwd: top, stdio: 'ignore', timeout: 20000, shell: WIN });
      const prettier = path.join(top, 'node_modules', '.bin', WIN ? 'prettier.cmd' : 'prettier');
      const pint = path.join(top, 'vendor', 'bin', WIN ? 'pint.bat' : 'pint');

      if (PRETTIER_EXT.has(ext) && existsSync(prettier)) {
        run(prettier, ['--write', '--log-level', 'warn', abs]);
      } else if (ext === '.php' && existsSync(pint)) {
        run(pint, ['--quiet', abs]);
      }
    }
  }
} catch {
  // le formatage ne doit jamais gêner le travail
}
process.exit(0);
