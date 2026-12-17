/**
 * Lecture des e-mails de test dans Mailpit (local uniquement).
 * API HTTP de Mailpit v1 : GET /api/v1/search?query=to:"adresse" (résumés, plus récents d'abord),
 * GET /api/v1/message/{ID} (message complet, champs Text et HTML).
 */
import { expect } from '@playwright/test';

const MAILPIT = process.env.TEKKOS_MAILPIT_URL ?? 'http://localhost:8025';

async function getJson(path) {
  const response = await fetch(`${MAILPIT}${path}`);
  if (!response.ok) throw new Error(`Mailpit ${path} : HTTP ${response.status}`);
  return response.json();
}

/**
 * Attend le premier e-mail reçu par `to` après `since` dont le sujet contient `subject`.
 * Renvoie le message complet ({ Subject, Text, HTML, To… }).
 */
export async function waitForMail(to, subject, { since = new Date(0), timeout = 15_000 } = {}) {
  const query = encodeURIComponent(`to:"${to}"`);
  let found = null;
  await expect
    .poll(
      async () => {
        const result = await getJson(`/api/v1/search?query=${query}&limit=20`);
        found =
          result.messages.find(
            (message) => message.Subject.includes(subject) && new Date(message.Created) >= since,
          ) ?? null;
        return found !== null;
      },
      { timeout, message: `e-mail « ${subject} » pour ${to}` },
    )
    .toBe(true);
  return getJson(`/api/v1/message/${encodeURIComponent(found.ID)}`);
}

/** Nombre d'e-mails reçus par `to` depuis `since` (pour vérifier qu'aucun e-mail n'est parti). */
export async function countMails(to, { since = new Date(0) } = {}) {
  const query = encodeURIComponent(`to:"${to}"`);
  const result = await getJson(`/api/v1/search?query=${query}&limit=50`);
  return result.messages.filter((message) => new Date(message.Created) >= since).length;
}

/** Premier lien absolu vers `path` (ex. /verify.php) trouvé dans la version texte d'un e-mail. */
export function linkFrom(message, path) {
  const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = message.Text.match(new RegExp(`https?://\\S+${escaped}\\?token=[a-f0-9]{64}`));
  if (!match) throw new Error(`lien ${path} absent de l'e-mail « ${message.Subject} »`);
  return match[0];
}
