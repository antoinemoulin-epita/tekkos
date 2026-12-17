/**
 * Menu de navigation mobile. Sans JS, la navigation reste visible.
 * Avec JS, sous 768 px, le bouton [data-nav-toggle] ouvre et ferme #nav-menu ; Échap le ferme.
 * Délégation sur document : fonctionne après chaque remplacement de #page par htmx.
 */
const MOBILE = window.matchMedia('(max-width: 767px)');

function sync() {
  const toggle = document.querySelector('[data-nav-toggle]');
  const menu = document.getElementById('nav-menu');
  if (!toggle || !menu) return;
  const open = toggle.getAttribute('aria-expanded') === 'true';
  menu.hidden = MOBILE.matches && !open;
}

function setOpen(open) {
  const toggle = document.querySelector('[data-nav-toggle]');
  if (!toggle) return;
  toggle.setAttribute('aria-expanded', String(open));
  sync();
}

export function initNav() {
  document.addEventListener('click', (event) => {
    const toggle = event.target instanceof Element ? event.target.closest('[data-nav-toggle]') : null;
    if (toggle) setOpen(toggle.getAttribute('aria-expanded') !== 'true');
  });
  // Un appui en dehors du bouton et du menu ferme le menu ouvert.
  document.addEventListener('pointerdown', (event) => {
    const toggle = document.querySelector('[data-nav-toggle]');
    if (toggle?.getAttribute('aria-expanded') !== 'true') return;
    const target = event.target instanceof Element ? event.target : null;
    if (target && (target.closest('[data-nav-toggle]') || target.closest('#nav-menu'))) return;
    setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const toggle = document.querySelector('[data-nav-toggle]');
    if (toggle?.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      toggle.focus();
    }
  });
  document.addEventListener('htmx:afterSettle', () => setOpen(false));
  MOBILE.addEventListener('change', sync);
  sync();
}
