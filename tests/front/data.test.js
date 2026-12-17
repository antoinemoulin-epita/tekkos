import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function jsonResponse(body, { status = 200, type = 'application/json; charset=utf-8' } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? type : null) },
    json: async () => body,
  };
}

const sample = {
  version: 1,
  layout: 'constellations',
  documents: [
    { id: 3, title: 'Contrat', type: 'pdf' },
    { id: 4, title: 'Notes', type: 'odt' },
  ],
  stars: [
    { chunk_id: 30, document_id: 3, position: 0 },
    { chunk_id: 31, document_id: 3, position: 1 },
    { chunk_id: 99, document_id: 77, position: 0 },
  ],
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('bridge/data.js', () => {
  let seen;
  const listener = (event) => seen.push(event.detail);

  beforeEach(() => {
    vi.resetModules();
    seen = [];
    window.addEventListener('tekkos:galaxy', listener);
    document.body.innerHTML = '<div id="app"><div id="page" data-page="dashboard" data-auth="1"></div></div>';
  });

  afterEach(() => {
    window.removeEventListener('tekkos:galaxy', listener);
  });

  it('nettoie la réponse (types inconnus, étoiles orphelines)', async () => {
    const { normalizeGalaxy } = await import('../../front/src/bridge/data.js');
    const data = normalizeGalaxy(sample);
    expect(data.documents[1].type).toBe('txt');
    expect(data.stars).toHaveLength(2);
    expect(normalizeGalaxy({ documents: 'x' })).toBeNull();
    expect(normalizeGalaxy(null)).toBeNull();
  });

  it('appelle galaxy_data.php en GET avec les cookies du site, et émet tekkos:galaxy', async () => {
    const { initGalaxyData, GALAXY_URL } = await import('../../front/src/bridge/data.js');
    const fetchImpl = vi.fn(async () => jsonResponse(sample));
    const stop = initGalaxyData({ fetchImpl });
    await flush();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe(GALAXY_URL);
    expect(options).toMatchObject({ method: 'GET', credentials: 'same-origin' });
    expect(seen).toHaveLength(1);
    expect(seen[0].stars).toHaveLength(2);
    stop();
  });

  it('n’appelle rien si personne n’est connecté', async () => {
    document.getElementById('page').dataset.auth = '0';
    const { initGalaxyData } = await import('../../front/src/bridge/data.js');
    const fetchImpl = vi.fn(async () => jsonResponse(sample));
    const stop = initGalaxyData({ fetchImpl });
    await flush();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(seen).toHaveLength(0);
    stop();
  });

  it('recharge après un dépôt, sans réémettre une galaxie identique', async () => {
    const { initGalaxyData } = await import('../../front/src/bridge/data.js');
    let body = sample;
    const fetchImpl = vi.fn(async () => jsonResponse(body));
    const stop = initGalaxyData({ fetchImpl });
    await flush();
    window.dispatchEvent(new CustomEvent('tekkos:ingested', { detail: {} }));
    await flush();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(seen).toHaveLength(1);
    body = { ...sample, stars: [...sample.stars, { chunk_id: 32, document_id: 3, position: 2 }] };
    window.dispatchEvent(new CustomEvent('tekkos:ingested', { detail: {} }));
    await flush();
    expect(seen).toHaveLength(2);
    expect(seen[1].stars).toHaveLength(3);
    stop();
  });

  it('émet une galaxie vide à la déconnexion', async () => {
    const { initGalaxyData } = await import('../../front/src/bridge/data.js');
    const fetchImpl = vi.fn(async () => jsonResponse(sample));
    const stop = initGalaxyData({ fetchImpl });
    await flush();
    const page = document.getElementById('page');
    page.dataset.auth = '0';
    page.dataset.page = 'login';
    window.dispatchEvent(
      new CustomEvent('tekkos:navigate', { detail: { page: 'login', from: 'dashboard' } }),
    );
    await flush();
    expect(seen.at(-1)).toMatchObject({ documents: [], stars: [] });
    stop();
  });

  it('ignore une réponse HTML (session expirée) ou une erreur', async () => {
    const { initGalaxyData } = await import('../../front/src/bridge/data.js');
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse('<html>', { type: 'text/html' }))
      .mockResolvedValueOnce(jsonResponse({}, { status: 500 }))
      .mockRejectedValueOnce(new TypeError('réseau'));
    const stop = initGalaxyData({ fetchImpl });
    await flush();
    window.dispatchEvent(new CustomEvent('tekkos:ingested', { detail: {} }));
    await flush();
    window.dispatchEvent(new CustomEvent('tekkos:ingested', { detail: {} }));
    await flush();
    expect(seen).toHaveLength(0);
    stop();
  });
});
