#!/usr/bin/env node
// PreToolUse (Edit|Write|MultiEdit|NotebookEdit)
// Bloque l'écriture : dans les secrets, dans les fichiers générés, et dans les fichiers
// d'un autre rôle que celui de la session (TEKKOS_ROLE). Règles : .claude/ownership.json.
// Contournement ponctuel, décidé par un humain : TEKKOS_ALLOW_FOREIGN=1.
import {
  readInput,
  block,
  repoPath,
  loadOwnership,
  ruleFor,
  currentRole,
} from './lib.mjs';

const input = readInput();
if (input === null) block('Bloqué : entrée du hook illisible (guard-ownership).');

const toolInput = input.tool_input || {};
const target = toolInput.file_path || toolInput.notebook_path;
if (!target) process.exit(0);

const { rel, top } = repoPath(target, input);
if (!rel) process.exit(0); // hors du dépôt : les permissions de Claude Code s'appliquent

let ownership;
try {
  ownership = loadOwnership(top);
} catch {
  process.exit(0); // pas de fichier de propriété : pas de contrôle
}

const rule = ruleFor(rel, ownership);

if (rule.owner === 'secret') {
  block(
    `Bloqué : ${rel} contient des secrets. Claude ne lit ni n'écrit ce fichier. ` +
      `Ajoute la variable (valeur vide) dans .env.example et indique à l'humain quoi mettre dans ${rel}.`,
  );
}

if (rule.owner === 'generated') {
  block(
    `Bloqué : ${rel} est généré ou contient des données (${rule.why || 'non versionné'}). ` +
      `Modifie la source à la place : ${rule.source || 'voir la documentation du dossier'}.`,
  );
}

const role = currentRole(top);
if (!role) process.exit(0); // aucun rôle déclaré : pas de contrôle de propriété
if (process.env.TEKKOS_ALLOW_FOREIGN === '1') process.exit(0);
if (rule.owner === 'shared' || rule.owner === role) process.exit(0);

if (rule.owner === 'unknown') {
  block(
    `Bloqué : ${rel} n'a pas de propriétaire connu (règle « ${rule.glob} »). ` +
      `${rule.hint ? `${rule.hint} ` : ''}` +
      `Si ce fichier revient bien au rôle ${role}, demande à l'humain de compléter .claude/ownership.json.`,
  );
}

const who = ownership.roles?.[rule.owner]?.who || `le rôle ${rule.owner}`;
block(
  `Bloqué : ${rel} appartient à ${who} (rôle ${rule.owner}) ; cette session travaille pour le rôle ${role}. ` +
    `Ne modifie pas ce fichier. Utilise le skill /demande pour écrire une demande dans docs/requests/, ` +
    `puis continue avec un repli dans les fichiers du rôle ${role}.`,
);
