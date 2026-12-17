/**
 * Bouton « Copier » : [data-copy-target="id"] copie le texte de l'élément #id dans le presse-papiers.
 * Sans JS, le bouton reste caché (classe [.js_&]:inline-flex) et le texte reste sélectionnable.
 * Si le presse-papiers est refusé (contexte non sécurisé, permission), le texte est sélectionné
 * pour une copie manuelle. Le résultat est annoncé dans [data-copy-status] (zone aria-live).
 * Délégation sur document : fonctionne après chaque remplacement de #page par htmx.
 */

/** Sélectionne tout le texte d'un élément (repli quand le presse-papiers est indisponible). */
function selectText(element) {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);
}

function announce(button, message) {
  const status = button.parentElement?.querySelector('[data-copy-status]');
  if (status) status.textContent = message;
}

async function copyFrom(button) {
  const target = document.getElementById(button.dataset.copyTarget ?? '');
  if (!target) return;
  const text = target.textContent?.trim() ?? '';
  try {
    if (!navigator.clipboard) throw new Error('presse-papiers indisponible');
    await navigator.clipboard.writeText(text);
    announce(button, 'Jeton copié dans le presse-papiers.');
  } catch {
    selectText(target);
    announce(
      button,
      'Copie automatique impossible : le jeton est sélectionné, copiez-le avec Ctrl+C ou Cmd+C.',
    );
  }
}

export function initCopy() {
  document.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-copy-target]') : null;
    if (button instanceof HTMLElement) copyFrom(button);
  });
}
