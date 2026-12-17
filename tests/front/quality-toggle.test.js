// Un seul exemplaire des modules : les écouteurs délégués sur document survivent d'un test à l'autre.
import { beforeEach, describe, expect, it } from 'vitest';
import { detectQuality } from '../../front/src/boot/quality.js';
import { initQualityToggle, syncQualityMenus } from '../../front/src/ui/quality-toggle.js';

const MENU = `
  <div id="page" data-page="dashboard">
    <form data-quality-menu hidden>
      <label for="quality-select">Effets</label>
      <select id="quality-select" name="quality">
        <option value="auto">Automatique</option>
        <option value="ultra">Ultra</option>
        <option value="haute">Haute</option>
        <option value="basse">Basse</option>
        <option value="repli">Sans 3D</option>
      </select>
      <span data-quality-current></span>
    </form>
  </div>`;

function choose(value) {
  const select = document.getElementById('quality-select');
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('menu « Effets »', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    // Profil GPU déjà sondé dans la session : jsdom n'a pas WebGL.
    sessionStorage.setItem('tekkos.gpu', JSON.stringify({ webgl2: true, renderer: 'Apple M1' }));
    document.body.innerHTML = MENU;
    initQualityToggle();
    detectQuality({ search: '?quality=haute' });
  });

  it('affiche le menu et reflète la préférence', () => {
    localStorage.setItem('tekkos.quality', 'basse');
    syncQualityMenus();
    expect(document.querySelector('[data-quality-menu]').hidden).toBe(false);
    expect(document.getElementById('quality-select').value).toBe('basse');
    expect(document.querySelector('[data-quality-current]').textContent).toBe('haute');
  });

  it('un choix du menu est mémorisé et émet tekkos:quality', () => {
    const seen = [];
    const listener = (event) => seen.push(event.detail);
    window.addEventListener('tekkos:quality', listener);
    choose('repli');
    window.removeEventListener('tekkos:quality', listener);
    expect(seen).toEqual([{ quality: 'repli', reason: 'user' }]);
    expect(localStorage.getItem('tekkos.quality')).toBe('repli');
    expect(document.querySelector('[data-quality-current]').textContent).toBe('sans 3D');
  });

  it('« Automatique » efface la préférence et revient au niveau détecté', () => {
    choose('basse');
    expect(localStorage.getItem('tekkos.quality')).toBe('basse');
    choose('auto');
    expect(localStorage.getItem('tekkos.quality')).toBe(null);
    expect(document.querySelector('[data-quality-current]').textContent).toBe('haute');
  });

  it('le formulaire du menu n’est jamais envoyé', () => {
    const form = document.querySelector('[data-quality-menu]');
    const event = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('remet le menu à jour après une navigation htmx (nouveau pied de page)', () => {
    localStorage.setItem('tekkos.quality', 'ultra');
    document.body.innerHTML = MENU;
    window.dispatchEvent(
      new CustomEvent('tekkos:navigate', { detail: { page: 'documents', from: 'dashboard' } }),
    );
    expect(document.querySelector('[data-quality-menu]').hidden).toBe(false);
    expect(document.getElementById('quality-select').value).toBe('ultra');
  });
});
