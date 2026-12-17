/**
 * Jeton CSRF de la session.
 * On lit d'abord #page[data-csrf], remplacé à chaque navigation htmx, puis la balise meta du <head>
 * (qui, elle, n'est pas remplacée par hx-select="#page").
 * @returns {string} le jeton, ou une chaîne vide s'il est absent
 */
export function csrfToken() {
  const page = document.getElementById('page');
  if (page?.dataset.csrf) return page.dataset.csrf;
  return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ?? '';
}
