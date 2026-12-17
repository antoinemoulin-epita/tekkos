/**
 * Messages humains des codes d'erreur côté navigateur (CONTRACTS §7, mêmes textes que human_error() en PHP).
 * Le serveur envoie déjà un message humain dans ses réponses d'erreur : cette table sert de repli quand
 * la réponse n'en contient pas (réseau coupé, page HTML à la place du JSON, statut HTTP sans corps).
 */

export const HUMAN_ERRORS = Object.freeze({
  fichier_manquant: 'Aucun fichier reçu. Choisissez un fichier TXT, PDF ou DOCX.',
  fichier_trop_gros: 'Ce fichier dépasse 10 Mo.',
  format_non_supporte: 'Format non pris en charge. Formats acceptés : TXT, PDF (texte) et DOCX.',
  document_vide: "Aucun texte n'a pu être extrait. S'il s'agit d'un PDF scanné, il n'est pas pris en charge.",
  docx_illisible: 'Ce fichier DOCX est illisible ou endommagé.',
  pdf_illisible: "Ce fichier PDF est protégé ou endommagé : il n'a pas pu être lu.",
  document_trop_long: 'Ce document est trop long pour être analysé (environ 300 000 caractères au plus).',
  stockage_impossible: "Le fichier n'a pas pu être enregistré. Réessayez plus tard.",
  trop_de_questions: 'Vous avez posé beaucoup de questions en peu de temps. Patientez quelques minutes.',
  trop_de_depots: 'Vous avez déposé beaucoup de documents en peu de temps. Réessayez dans une heure.',
  quota_epuise: "Vous n'avez plus de crédits.",
  credits_insuffisants: "Vous n'avez plus de crédits.",
  delai_depasse: 'La réponse a pris trop de temps. Réessayez.',
  fournisseur_indisponible: "Le service d'IA est indisponible pour le moment. Réessayez plus tard.",
  erreur_reseau: "Problème de connexion au service d'IA. Réessayez.",
  reponse_invalide: 'La réponse reçue était inutilisable. Réessayez.',
  csrf: 'Votre session a expiré. Rechargez la page.',
  non_connecte: 'Votre session a expiré. Reconnectez-vous.',
  introuvable: 'Ce passage ou ce document est introuvable.',
  // Codes propres au navigateur.
  hors_ligne: 'Connexion impossible. Vérifiez votre réseau, puis réessayez.',
  flux_interrompu: 'La réponse a été interrompue. Réessayez.',
  depot_trop_long: 'Le dépôt a pris trop de temps. Réessayez.',
  un_seul_fichier: 'Déposez un seul fichier à la fois.',
});

export const HUMAN_ERROR_DEFAULT = 'Une erreur est survenue. Réessayez.';

/** Codes pour lesquels l'interface propose le lien « Plus de crédits ». */
export const NO_CREDIT_CODES = new Set(['quota_epuise', 'credits_insuffisants']);

/**
 * Message humain d'un code d'erreur ; message générique pour un code inconnu.
 * @param {string} code
 * @returns {string}
 */
export function humanError(code) {
  if (typeof code === 'string' && code.startsWith('embed_failed')) {
    return "Le service d'analyse des documents est momentanément indisponible. Réessayez dans quelques minutes.";
  }
  return HUMAN_ERRORS[code] ?? HUMAN_ERROR_DEFAULT;
}

/**
 * Code d'erreur d'un statut HTTP sans corps exploitable.
 * @param {number} status
 * @returns {string}
 */
export function codeFromStatus(status) {
  if (status === 401) return 'non_connecte';
  if (status === 404) return 'introuvable';
  if (status === 413) return 'fichier_trop_gros';
  if (status === 419) return 'csrf';
  if (status === 429) return 'trop_de_questions';
  if (status === 504) return 'delai_depasse';
  return 'erreur';
}

/**
 * Lit {error, message} dans une réponse JSON d'erreur ; message de repli sinon.
 * Le message du serveur est déjà humain (CONTRACTS §7) ; il n'est jamais inséré autrement qu'en texte.
 * @param {unknown} body
 * @param {number} status
 * @param {string} [fallbackCode] code à utiliser si le statut ne dit rien de précis
 * @returns {{code: string, message: string}}
 */
export function errorFromBody(body, status, fallbackCode) {
  const raw = body && typeof body === 'object' ? /** @type {any} */ (body) : {};
  let code = typeof raw.error === 'string' && raw.error !== '' ? raw.error : codeFromStatus(status);
  if (code === 'erreur' && fallbackCode) code = fallbackCode;
  const message =
    typeof raw.message === 'string' && raw.message.trim() !== '' ? raw.message.trim() : humanError(code);
  return { code, message };
}
