/**
 * Point d'entrée du front de Tekkos.
 * Couche 2 (interface HTML) : styles, htmx, jeton CSRF, cycle de vie des pages, navigation mobile.
 * Le monde 3D (couche 1) est chargé ensuite, de façon différée, sans retarder l'HTML.
 */
import './styles/app.css';
import htmx from 'htmx.org';
import { csrfToken } from './bridge/csrf.js';
import { initPages } from './bridge/pages.js';
import { initNav } from './ui/nav.js';
import { initCopy } from './ui/copy.js';
import { initSoundToggle } from './ui/sound-toggle.js';
import { initOpening } from './ui/opening.js';
// Contrôleurs de page (registerPage à l'import) : chat (flux, cadran, panneau de source, voix, bascule),
// documents (dépôt XHR), carte (filtres de la liste, liens avec la 3D) et statut IA (interrupteur de panne).
import './ui/chat.js';
import './ui/upload.js';
import './ui/map.js';
import './ui/ai-status.js';
// Importé avant initPages() : enregistre aussi le contrôleur de la page fx-lab.
import { startWorld } from './boot/world-loader.js';

document.documentElement.classList.add('js');
// Ouverture (M1) : la couche s'affiche avant tout le reste, une fois par session.
initOpening();
window.htmx = htmx;

// Chaque requête htmx porte le jeton CSRF dans l'en-tête X-CSRF-Token (les formulaires ont aussi le champ _csrf).
document.addEventListener('htmx:configRequest', (event) => {
  const token = csrfToken();
  if (token) event.detail.headers['X-CSRF-Token'] = token;
});

initNav();
initCopy();
initSoundToggle();
initPages();

// Monde 3D (couche 1) : chargé après le premier affichage, jamais au niveau « repli ».
startWorld();
