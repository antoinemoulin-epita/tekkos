#!/usr/bin/env node
// PreToolUse (Bash)
// Les règles de permission ne regardent que le début d'une commande. Ce hook cherche les
// commandes dangereuses pour ce projet n'importe où dans la ligne.
import { readInput, block, ask } from './lib.mjs';

const input = readInput();
if (input === null) block('Bloqué : entrée du hook illisible (guard-bash).');

const cmd = String(input?.tool_input?.command || '');
if (!cmd.trim()) process.exit(0);

// 1. Motifs sur la ligne entière
if (/(^|[\s;&|("'`])(ssh|scp|sftp|rsync|mosh)(\s|$)/.test(cmd)) {
  block(
    "Bloqué : accès distant. Claude n'agit jamais sur le serveur. " +
      "Écris le script ou la procédure dans infra/ ; l'humain l'exécute lui-même.",
  );
}
if (/(^|[\s"'=:/<>(])\.env(\.local|\.production)?(?=$|[\s"';|&)<>])/.test(cmd)) {
  block(
    'Bloqué : la commande touche au fichier .env (secrets). Claude ne le lit, ne le copie ni ne le crée. ' +
      "Utilise .env.example et indique à l'humain les valeurs à remplir.",
  );
}
if (/\b(curl|wget)\b[^|;&]*\|\s*(sudo\s+)?(ba|z|da)?sh\b/.test(cmd)) {
  block("Bloqué : exécution directe d'un script téléchargé.");
}
if (/\bDROP\s+(DATABASE|SCHEMA|TABLE)\b|\bTRUNCATE\s+TABLE\b/i.test(cmd)) {
  block(
    "Bloqué : commande SQL destructrice. Écris une migration et laisse l'humain décider de la lancer.",
  );
}

// 2. Analyse sous-commande par sous-commande
const RM_ALLOWED = [
  /^public\/build(\/|$)/,
  /^test-results(\/|$)/,
  /^playwright-report(\/|$)/,
  /^coverage(\/|$)/,
  /^node_modules\/\.vite(\/|$)/,
  /^\.tmp(\/|$)/,
  /^assets\/export(\/|$)/,
];

const segments = cmd
  .split(/&&|\|\||;|\||\n|\$\(|`/)
  .map((s) => s.trim())
  .filter(Boolean);

for (const raw of segments) {
  // retire les préfixes : variables d'environnement, sudo, nohup, time, command, exec
  const segment = raw.replace(
    /^(?:(?:sudo|nohup|time|command|exec)\s+|[A-Za-z_][A-Za-z0-9_]*=\S*\s+)+/,
    '',
  );
  const [bin = '', ...args] = segment.split(/\s+/);
  const name = bin.split('/').pop();
  const rest = args.join(' ');

  if (name === 'git') {
    const pushes = /(^|\s)push(\s|$)/.test(rest);
    if (pushes && /(--force\b|--force-with-lease|(^|\s)-f(\s|$)|(^|\s)\+\S)/.test(rest)) {
      block('Bloqué : push forcé interdit.');
    }
    if (pushes && /(^|[\s:])(main|master)(\s|$)/.test(rest)) {
      block(
        'Bloqué : pas de push sur main. Pousse ta branche et ouvre une PR (relecture croisée obligatoire).',
      );
    }
    if (/(^|\s)reset\s.*--hard/.test(rest)) {
      block("Bloqué : git reset --hard peut détruire du travail. Demande à l'humain.");
    }
    if (/(^|\s)clean(\s|$)/.test(rest) && /(^|\s)-[a-zA-Z]*f/.test(rest)) {
      block(
        'Bloqué : git clean -f efface les fichiers non suivis (CLAUDE.local.md, .env, docs/private). ' +
          "Demande à l'humain.",
      );
    }
    if (/(^|\s)(rebase|filter-branch|filter-repo)(\s|$)/.test(rest)) {
      block("Bloqué : pas de réécriture d'historique.");
    }
    if (/(^|\s)branch\s.*(-D|--delete --force)(\s|$)/.test(rest)) {
      ask('Suppression forcée de branche : confirmer ?');
    }
  }

  if (name === 'rm' && args.some((a) => /^-[a-zA-Z]*[rR]/.test(a) || a === '--recursive')) {
    const targets = args.filter((a) => !a.startsWith('-')).map((a) => a.replace(/^\.\//, ''));
    const allowed =
      targets.length > 0 && targets.every((t) => RM_ALLOWED.some((re) => re.test(t)));
    if (!allowed) {
      block(
        `Bloqué : suppression récursive de « ${targets.join(' ') || '?'} ». ` +
          'Autorisé seulement pour : public/build, test-results, playwright-report, coverage, ' +
          'node_modules/.vite, .tmp, assets/export.',
      );
    }
  }

  if (['npm', 'pnpm', 'yarn'].includes(name) && /(^|\s)publish(\s|$)/.test(rest)) {
    block('Bloqué : publication de paquet.');
  }

  if (name === 'docker' && /compose\b.*\bdown\b.*(\s-v\b|--volumes)/.test(rest)) {
    ask('Cette commande efface la base locale Docker (volumes). Confirmer ?');
  }
}

process.exit(0);
