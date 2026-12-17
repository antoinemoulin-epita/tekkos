import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('cycle de vie des pages', () => {
  beforeEach(() => {
    vi.resetModules();
    document.body.innerHTML = '<div id="app"><div id="page" data-page="login"><h1>Connexion</h1></div></div>';
  });

  it('monte le contrôleur de la page et le démonte à la navigation suivante', async () => {
    const { initPages, registerPage } = await import('../../front/src/bridge/pages.js');
    const unmount = vi.fn();
    const mountLogin = vi.fn(() => unmount);
    const mountDashboard = vi.fn();
    registerPage('login', mountLogin);
    registerPage('dashboard', mountDashboard);
    initPages();
    expect(mountLogin).toHaveBeenCalledTimes(1);

    const next = document.createElement('div');
    next.id = 'page';
    next.dataset.page = 'dashboard';
    next.innerHTML = '<h1>Tableau de bord</h1>';
    document.getElementById('page').replaceWith(next);
    next.dispatchEvent(new CustomEvent('htmx:afterSettle', { bubbles: true, detail: { target: next } }));

    expect(unmount).toHaveBeenCalledTimes(1);
    expect(mountDashboard).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.textContent).toBe('Tableau de bord');
  });

  it('ne monte pas deux fois la même page (afterSettle puis historyRestore)', async () => {
    const { initPages, registerPage } = await import('../../front/src/bridge/pages.js');
    const mount = vi.fn();
    registerPage('login', mount);
    initPages();
    const page = document.getElementById('page');
    page.dispatchEvent(new CustomEvent('htmx:afterSettle', { bubbles: true, detail: { target: page } }));
    document.dispatchEvent(new CustomEvent('htmx:historyRestore'));
    expect(mount).toHaveBeenCalledTimes(1);
  });

  it('émet tekkos:navigate avec la page et la précédente', async () => {
    const { initPages } = await import('../../front/src/bridge/pages.js');
    const seen = [];
    window.addEventListener('tekkos:navigate', (event) => seen.push(event.detail));
    initPages();
    expect(seen.at(-1)).toEqual({ page: 'login', from: null });
  });
});
