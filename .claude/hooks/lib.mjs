// Fonctions communes aux hooks Tekkos. Aucune dépendance npm : Node 18 ou plus récent suffit.
// Documentation des hooks : https://code.claude.com/docs/en/hooks.md
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

/** Lit le JSON envoyé par Claude Code sur l'entrée standard. Renvoie null si illisible. */
export function readInput() {
  try {
    const raw = readFileSync(0, 'utf8');
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return null;
  }
}

/** Bloque l'action : code 2, le message sur stderr est renvoyé à Claude. */
export function block(message) {
  process.stderr.write(`${message.trim()}\n`);
  process.exit(2);
}

/** Demande une confirmation à l'humain au lieu de bloquer (PreToolUse). */
export function ask(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'ask',
        permissionDecisionReason: reason,
      },
    }),
  );
  process.exit(0);
}

function git(cwd, args) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

/** Dossier existant le plus proche : le fichier visé peut ne pas encore exister. */
function nearestExistingDir(absPath) {
  let dir = path.dirname(absPath);
  while (!existsSync(dir)) {
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return dir;
}

/**
 * Chemin du fichier relatif à la racine du dépôt git qui le contient (un worktree compte
 * comme une racine). rel vaut null si le fichier est hors de tout dépôt.
 */
export function repoPath(filePath, input) {
  const base = input?.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const abs = path.resolve(base, filePath);
  const dir = nearestExistingDir(abs);
  const top = dir ? git(dir, ['rev-parse', '--show-toplevel']) : null;
  if (!top) return { abs, top: null, rel: null };
  const rel = path.relative(top, abs).split(path.sep).join('/');
  if (!rel || rel.startsWith('..')) return { abs, top, rel: null };
  return { abs, top, rel };
}

/** Racine du dépôt principal (et non du worktree) : c'est là que vit settings.local.json. */
export function mainRoot(top) {
  const common = git(top, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  return common ? path.dirname(common) : top;
}

/** Charge .claude/ownership.json depuis la racine du dépôt (ou du dépôt principal). */
export function loadOwnership(top) {
  for (const root of [top, mainRoot(top)]) {
    const file = path.join(root, '.claude', 'ownership.json');
    if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  }
  throw new Error('ownership.json introuvable');
}

/** Glob vers RegExp : **, *, ? ; les accolades ne sont pas gérées (inutiles ici). */
export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${re}$`);
}

/** Première règle de ownership.json qui correspond au chemin relatif. */
export function ruleFor(rel, ownership) {
  for (const rule of ownership.rules || []) {
    if (globToRegExp(rule.glob).test(rel)) return rule;
  }
  return { glob: '(aucune règle)', owner: 'shared' };
}

/**
 * Rôle de la session : variable TEKKOS_ROLE, sinon clé env.TEKKOS_ROLE de
 * .claude/settings.local.json (dans le worktree puis dans le dépôt principal).
 */
export function currentRole(top) {
  const fromEnv = (process.env.TEKKOS_ROLE || '').trim().toUpperCase();
  if (fromEnv) return fromEnv;
  const roots = top ? [top, mainRoot(top)] : [process.env.CLAUDE_PROJECT_DIR || process.cwd()];
  for (const root of roots) {
    try {
      const settings = JSON.parse(
        readFileSync(path.join(root, '.claude', 'settings.local.json'), 'utf8'),
      );
      const role = String(settings?.env?.TEKKOS_ROLE || '').trim().toUpperCase();
      if (role) return role;
    } catch {
      // fichier absent ou illisible : on essaie la racine suivante
    }
  }
  return null;
}
