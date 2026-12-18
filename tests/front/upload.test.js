import { describe, expect, it, vi } from 'vitest';
import {
  checkFile,
  createUploadMachine,
  mountUpload,
  nextState,
  successMessage,
  typeFromName,
} from '../../front/src/ui/upload.js';

describe("machine d'états du dépôt", () => {
  it('suit le chemin normal : inactif, envoi, traitement, succès', () => {
    const changes = [];
    const machine = createUploadMachine((state, previous) => changes.push(`${previous}>${state}`));
    expect(machine.state).toBe('idle');
    expect(machine.send('start')).toBe(true);
    expect(machine.busy).toBe(true);
    expect(machine.send('progress')).toBe(true);
    expect(machine.send('sent')).toBe(true);
    expect(machine.send('progress')).toBe(false); // plus de progression d'envoi pendant le traitement
    expect(machine.send('success')).toBe(true);
    expect(machine.busy).toBe(false);
    expect(changes).toEqual(['idle>sending', 'sending>sending', 'sending>processing', 'processing>success']);
  });

  it('refuse les transitions impossibles et permet de recommencer après une fin', () => {
    expect(nextState('idle', 'success')).toBeNull();
    expect(nextState('idle', 'cancel')).toBeNull();
    expect(nextState('sending', 'start')).toBeNull(); // un seul fichier à la fois
    expect(nextState('processing', 'start')).toBeNull();
    expect(nextState('sending', 'fail')).toBe('error');
    expect(nextState('sending', 'cancel')).toBe('cancelled');
    expect(nextState('processing', 'fail')).toBe('error');
    for (const end of ['success', 'error', 'cancelled']) {
      expect(nextState(end, 'start')).toBe('sending');
      expect(nextState(end, 'reset')).toBe('idle');
    }
  });

  it('vérifie le fichier avant envoi et formule le message de succès', () => {
    expect(checkFile(null)).toBe('fichier_manquant');
    expect(checkFile({ size: 11 * 1024 * 1024 })).toBe('fichier_trop_gros');
    expect(checkFile({ size: 10 })).toBeNull();
    expect(typeFromName('Rapport.PDF')).toBe('pdf');
    expect(typeFromName('photo.png')).toBe('');
    expect(successMessage({ document: { title: 'Procédure' }, chunk_count: 12 })).toBe(
      'Document « Procédure » ajouté. 12 passages ajoutés.',
    );
    expect(successMessage({ document: { title: 'Note' }, chunk_count: 1 })).toBe(
      'Document « Note » ajouté. 1 passage ajouté.',
    );
    expect(successMessage({ document: { title: 'Note' }, chunk_count: null })).toBe(
      'Document « Note » ajouté.',
    );
  });
});

/** Doublure de XMLHttpRequest pilotée par le test. */
class FakeXhr {
  constructor() {
    this.listeners = {};
    this.upload = { listeners: {}, addEventListener: (n, f) => (this.upload.listeners[n] ??= []).push(f) };
    this.headers = {};
    this.status = 0;
    this.responseText = '';
    this.responseHeaders = {};
    FakeXhr.last = this;
  }
  open(method, url) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name, value) {
    this.headers[name] = value;
  }
  addEventListener(name, fn) {
    (this.listeners[name] ??= []).push(fn);
  }
  getResponseHeader(name) {
    return this.responseHeaders[name.toLowerCase()] ?? null;
  }
  send(body) {
    this.body = body;
  }
  abort() {
    this.fire('abort');
  }
  fire(name, event = {}) {
    for (const fn of this.listeners[name] ?? []) fn(event);
  }
  fireUpload(name, event = {}) {
    for (const fn of this.upload.listeners[name] ?? []) fn(event);
  }
  respond(status, body) {
    this.status = status;
    this.responseText = JSON.stringify(body);
    this.responseHeaders['content-type'] = 'application/json';
    this.fire('load');
  }
}

function setupPage() {
  document.body.innerHTML = `
    <div id="page" data-csrf="jeton">
      <div data-flash role="status"></div>
      <form data-upload-form>
        <input type="hidden" name="MAX_FILE_SIZE" value="10485760">
        <input type="file" id="file" name="file" aria-describedby="file-help">
        <input type="text" name="title" value="Mon titre">
        <div data-upload-status hidden><label data-upload-label></label><span data-upload-percent></span>
          <progress data-upload-progress max="100"></progress></div>
        <button type="submit">Déposer</button>
        <button type="button" data-upload-cancel hidden>Annuler</button>
        <p data-upload-live></p>
      </form>
      <section data-documents-section><ul></ul></section>
      <div data-drop-overlay hidden></div>
    </div>`;
  return document.getElementById('page');
}

function events(names) {
  const seen = [];
  const offs = names.map((name) => {
    const fn = (e) => seen.push([name, e.detail]);
    window.addEventListener(`tekkos:${name}`, fn);
    return () => window.removeEventListener(`tekkos:${name}`, fn);
  });
  return { seen, stop: () => offs.forEach((off) => off()) };
}

function chooseFile(root, file) {
  const input = root.querySelector('input[type="file"]');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  root.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

describe('dépôt par XHR', () => {
  it('envoie, suit la progression, puis met la liste à jour et affiche le message', async () => {
    const root = setupPage();
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      text: async () =>
        '<div id="page"><section data-documents-section><ul><li data-document-id="5"><h3>Procédure</h3></li></ul></section></div>',
    }));
    const unmount = mountUpload(root, { createXhr: () => new FakeXhr(), fetchImpl });
    const { seen, stop } = events(['upload-start', 'upload-progress', 'ingested', 'upload-error']);
    chooseFile(root, new File(['bonjour'], 'procedure.txt', { type: 'text/plain' }));

    const xhr = FakeXhr.last;
    expect(xhr.url).toBe('/upload.php');
    expect(xhr.headers['X-CSRF-Token']).toBe('jeton');
    expect(xhr.body.get('title')).toBe('Mon titre');
    const form = root.querySelector('form');
    expect(form.dataset.uploadState).toBe('sending');
    expect(root.querySelector('[type="submit"]').disabled).toBe(true);
    expect(root.querySelector('[data-upload-cancel]').hidden).toBe(false);

    xhr.fireUpload('progress', { lengthComputable: true, loaded: 50, total: 100 });
    expect(root.querySelector('[data-upload-progress]').value).toBe(50);
    xhr.fireUpload('load');
    expect(form.dataset.uploadState).toBe('processing');
    expect(root.querySelector('[data-upload-progress]').hasAttribute('value')).toBe(false);

    xhr.respond(201, { document: { id: 5, title: 'Procédure', type: 'txt' }, chunk_count: 3, chunks: [] });
    await vi.waitFor(() => expect(form.dataset.uploadState).toBe('success'));
    await vi.waitFor(() =>
      expect(root.querySelector('[data-flash]').textContent).toContain('3 passages ajoutés'),
    );
    expect(root.querySelector('[data-document-id="5"]')).not.toBeNull();
    expect(seen.map(([n]) => n)).toEqual(['upload-start', 'upload-progress', 'ingested']);
    expect(seen[0][1]).toMatchObject({ name: 'procedure.txt', type: 'txt', title: 'Mon titre' });
    // Le File lui-même part avec l'événement : M4 rend sa première page dans le navigateur.
    expect(seen[0][1].file).toBeInstanceOf(File);
    stop();
    unmount();
  });

  it("affiche l'erreur du serveur, liée au champ, et émet tekkos:upload-error", async () => {
    const root = setupPage();
    const unmount = mountUpload(root, { createXhr: () => new FakeXhr(), fetchImpl: vi.fn() });
    const { seen, stop } = events(['upload-error']);
    chooseFile(root, new File(['x'], 'image.png', { type: 'image/png' }));
    FakeXhr.last.respond(422, { error: 'format_non_supporte', message: 'Format non pris en charge.' });
    await vi.waitFor(() =>
      expect(root.querySelector('[role="alert"]')?.textContent).toBe('Format non pris en charge.'),
    );
    const input = root.querySelector('input[type="file"]');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('file-help upload-error');
    expect(seen[0][1]).toEqual({ code: 'format_non_supporte', message: 'Format non pris en charge.' });
    expect(root.querySelector('form').dataset.uploadState).toBe('error');
    stop();
    unmount();
  });

  it("annule l'envoi en cours et refuse un fichier trop gros sans l'envoyer", async () => {
    const root = setupPage();
    const createXhr = vi.fn(() => new FakeXhr());
    const unmount = mountUpload(root, { createXhr, fetchImpl: vi.fn() });
    chooseFile(root, new File(['x'], 'a.txt'));
    root.querySelector('[data-upload-cancel]').click();
    await vi.waitFor(() => expect(root.querySelector('form').dataset.uploadState).toBe('cancelled'));

    const big = new File(['x'], 'gros.pdf');
    Object.defineProperty(big, 'size', { value: 20 * 1024 * 1024 });
    chooseFile(root, big);
    expect(createXhr).toHaveBeenCalledTimes(1);
    expect(root.querySelector('[role="alert"]')?.textContent).toBe('Ce fichier dépasse 10 Mo.');
    unmount();
  });
});
