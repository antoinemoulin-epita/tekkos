// Étiquettes (troika remplacé par une doublure), recherche du passage dans un PDF, page de la source.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Mesh, PerspectiveCamera, Vector3 } from 'three';

// Appels de configureTextBuilder relevés hors des vi.fn() (remis à zéro entre les tests).
const troikaConfig = vi.hoisted(() => []);

vi.mock('troika-three-text', async () => {
  const { Mesh: BaseMesh } = await import('three');
  // Comme troika 0.54 : sync() n'appelle son rappel que s'il y a quelque chose à mettre en page.
  class Text extends BaseMesh {
    constructor() {
      super();
      this._text = '';
      this._needsSync = true;
      this._isSyncing = false;
      this.sync = vi.fn((callback) => {
        if (!this._needsSync) return;
        this._needsSync = false;
        callback?.();
        this.dispatchEvent({ type: 'synccomplete' });
      });
      this.dispose = vi.fn();
    }
    get text() {
      return this._text;
    }
    set text(value) {
      if (value === this._text) return;
      this._text = value;
      this._needsSync = true;
    }
  }
  class BatchedText extends Text {
    constructor() {
      super();
      this.members = new Set();
      this.sync = vi.fn((callback) => {
        for (const member of this.members) member.sync();
        callback?.();
      });
    }
    add(...objects) {
      for (const object of objects) {
        if (object instanceof Text) this.members.add(object);
        else super.add(object);
      }
      return this;
    }
    remove(...objects) {
      for (const object of objects) this.members.delete(object);
      return this;
    }
  }
  return {
    Text,
    BatchedText,
    configureTextBuilder: (config) => troikaConfig.push(config),
    preloadFont: vi.fn((_options, callback) => callback()),
  };
});

// Page typographiée : jsdom n'a pas de canvas 2D, on rend un faux canvas aux proportions A4.
vi.mock('../../front/src/objects/page-canvas.js', () => ({
  typesetPage: vi.fn(async ({ width = 1024 }) => ({ width, height: Math.round(width * Math.SQRT2) })),
}));

const renderPassagePage = vi.fn();
vi.mock('../../front/src/objects/pdf-render.js', () => ({
  renderPassagePage: (...args) => renderPassagePage(...args),
  releasePdf: vi.fn(),
}));

const { formatDistance, sanitizeLabelText, sanitizeTitleText, monoFontUrl } =
  await import('../../front/src/objects/text.js');
const { Labels } = await import('../../front/src/objects/Labels.js');
const { MapLabels } = await import('../../front/src/objects/MapLabels.js');
const pdfText = await import('../../front/src/objects/pdf-text.js');
const { PdfPage, NOT_LOCATED } = await import('../../front/src/objects/PdfPage.js');
const { typesetPage } = await import('../../front/src/objects/page-canvas.js');

describe('étiquettes de distance', () => {
  it('formate les distances à la française, deux décimales', () => {
    expect(formatDistance(0.4312)).toBe('0,43');
    expect(formatDistance(0.5)).toBe('0,50');
    expect(formatDistance(0.005)).toBe('0,01');
    expect(formatDistance(Number.NaN)).toBe('');
  });

  it('configure troika sans worker et une police auto-hébergée en .woff', () => {
    expect(troikaConfig).toEqual([{ useWorker: false }]);
    expect(monoFontUrl).toMatch(/jetbrains-mono-latin-400-normal\.woff$/);
    expect(monoFontUrl).not.toMatch(/^https?:/);
  });

  it('ne garde que des caractères couverts par la police (pas de police de secours en ligne)', () => {
    expect(sanitizeLabelText('0,43\u202F€ 漢字')).toBe('0,43  ');
  });

  it('pose une étiquette par étoile du top, chaude sous le seuil et froide au-delà', () => {
    const labels = new Labels({ quality: 'haute' });
    const n = labels.setLabels(
      [
        { position: new Vector3(1, 2, 3), distance: 0.4312, chunkId: 1 },
        { position: [4, 5, 6], distance: 0.58, chunkId: 2 },
      ],
      { threshold: 0.5 },
    );
    expect(n).toBe(2);
    expect(labels.items[0].text.text).toBe('0,43');
    expect(labels.items[1].text.text).toBe('0,58');
    expect(labels.items[0].text.font).toBe(monoFontUrl);
    expect(labels.items[0].text.color).not.toBe(labels.items[1].text.color);
    expect(labels.items[1].local.toArray()).toEqual([4, 5, 6]);
    expect(labels.items[0].text.sync).toHaveBeenCalled();
    return expect(labels.whenReady()).resolves.toBeUndefined();
  });

  it('whenReady() se résout même quand une étiquette réutilisée garde le même texte', async () => {
    const labels = new Labels({ quality: 'haute' });
    const items = [{ position: new Vector3(), distance: 0.43 }];
    labels.setLabels(items);
    await labels.whenReady();
    // Même texte « 0,43 » : troika ne resynchronise pas et n'appelle pas le rappel de sync().
    labels.setLabels(items);
    expect(labels.items[0].text._needsSync).toBe(false);
    const outcome = await Promise.race([
      labels.whenReady().then(() => 'prêt'),
      new Promise((resolve) => setTimeout(() => resolve('bloqué'), 50)),
    ]);
    expect(outcome).toBe('prêt');
  });

  it('n’affiche aucune étiquette 3D en basse', () => {
    const labels = new Labels({ quality: 'basse' });
    expect(labels.setLabels([{ position: new Vector3(), distance: 0.4 }])).toBe(0);
    expect(labels.object3d.children).toHaveLength(0);
  });

  it('libère les textes et le matériau à dispose() et au passage en basse', () => {
    const labels = new Labels({ quality: 'haute' });
    labels.setLabels([{ position: new Vector3(), distance: 0.4 }]);
    const text = labels.pool[0];
    labels.setQuality('basse');
    expect(text.dispose).toHaveBeenCalled();
    expect(labels.pool).toHaveLength(0);
    const material = vi.spyOn(labels.baseMaterial, 'dispose');
    labels.dispose();
    expect(material).toHaveBeenCalled();
  });
});

describe('noms des documents sur la carte (M10)', () => {
  const documents = [
    { id: 1, title: 'Exemple · Contrat d’entretien “annuel”', type: 'pdf', center: [0, 0, 9] },
    { id: 2, title: 'Notes 漢字 de réunion', type: 'txt', center: [3, 3, 6] },
    {
      id: 3,
      title: 'Un titre beaucoup trop long pour tenir sur la carte des documents',
      type: 'docx',
      center: [0, 0, -9],
    },
  ];

  it('nettoie les titres : apostrophes, caractères hors police, coupe avec « … »', () => {
    expect(sanitizeTitleText('Contrat d’entretien “annuel”')).toBe('Contrat d\'entretien "annuel"');
    expect(sanitizeTitleText('Notes 漢字 de réunion')).toBe('Notes de réunion');
    const long = sanitizeTitleText('x'.repeat(60), 34);
    expect([...long]).toHaveLength(34);
    expect(long.endsWith('…')).toBe(true);
  });

  it('pose un nom par document dans un seul BatchedText (un appel de dessin)', async () => {
    const names = new MapLabels({ quality: 'haute' });
    expect(names.setDocuments(documents)).toBe(3);
    expect(names.batch.members.size).toBe(3);
    expect(names.object3d.children).toEqual([names.batch]);
    expect(names.items[0].text.font).toBe(monoFontUrl);
    expect(names.items[0].text.text).toBe('Exemple · Contrat d\'entretien "annuel"');
    // Décalé vers l'extérieur de la coquille.
    expect(names.items[0].local.z).toBeGreaterThan(9);
    await expect(names.whenReady()).resolves.toBeUndefined();
    // Nouveau jeu de documents : les anciens membres sont retirés et libérés.
    const old = names.items[0].text;
    names.setDocuments(documents.slice(0, 1));
    expect(old.dispose).toHaveBeenCalled();
    expect(names.batch.members.size).toBe(1);
  });

  it('estompe les types filtrés et les documents hors de la mise en avant', () => {
    const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 200);
    camera.position.set(0, 0, 20);
    camera.updateMatrixWorld();
    const names = new MapLabels({ quality: 'haute', camera });
    names.setDocuments(documents);
    names.opacity = 1;
    names.setTypeFilter(['pdf']);
    names.focus(1);
    for (let i = 0; i < 60; i++) names.update(1 / 60);
    expect(names.items[0].text.fillOpacity).toBeGreaterThan(0.2);
    expect(names.items[1].text.fillOpacity).toBeLessThan(0.01);
    expect(names.items[1].text.visible).toBe(false);
    expect(names.items[0].text.quaternion.equals(camera.quaternion)).toBe(true);
    // Constellation de la face cachée (derrière l'horizon de la coquille) : nom effacé.
    expect(names.items[2].text.fillOpacity).toBeLessThan(0.01);
  });

  it('deux noms superposés à l’écran : le plus proche garde sa place', () => {
    const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 200);
    camera.position.set(0, 0, 30);
    camera.updateMatrixWorld();
    const names = new MapLabels({ quality: 'haute', camera });
    names.setDocuments([
      { id: 1, title: 'Loin', type: 'pdf', center: [0, 0, 4] },
      { id: 2, title: 'Près', type: 'pdf', center: [0, 0, 9] },
    ]);
    names.opacity = 1;
    for (let i = 0; i < 60; i++) names.update(1 / 60);
    expect(names.items[1].text.fillOpacity).toBeGreaterThan(0.5);
    expect(names.items[0].text.fillOpacity).toBeLessThan(0.01);
    // Mise en avant : le document choisi passe devant.
    names.focus(1);
    for (let i = 0; i < 60; i++) names.update(1 / 60);
    expect(names.items[0].text.fillOpacity).toBeGreaterThan(0.5);
  });

  it('aucun nom 3D en basse ; dispose() libère lot, membres et matériau', () => {
    expect(new MapLabels({ quality: 'basse' }).setDocuments(documents)).toBe(0);
    const names = new MapLabels({ quality: 'haute' });
    names.setDocuments(documents);
    const member = names.items[0].text;
    const spies = [vi.spyOn(names.material, 'dispose')];
    names.dispose();
    expect(member.dispose).toHaveBeenCalled();
    expect(names.batch.dispose).toHaveBeenCalled();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });
});

describe('recherche du passage dans une page PDF', () => {
  it('normalise espaces, ligatures, tirets de coupure, apostrophes et casse', () => {
    const { normalizeForSearch } = pdfText;
    expect(normalizeForSearch('Le préﬁxe de l’article')).toBe('lepréfixedelarticle');
    expect(normalizeForSearch('s’en-\ngage   à  ré­tablir')).toBe('sengageàrétablir');
    expect(normalizeForSearch('ÉTÉ')).toBe('été');
  });

  it('retire les points de suspension des extraits', () => {
    expect(pdfText.stripEllipsis('… texte du passage …')).toBe('texte du passage');
    expect(pdfText.stripEllipsis('... texte...')).toBe('texte');
  });

  it('cherche les 80 premiers caractères normalisés, puis des aiguilles plus tolérantes', () => {
    const passage =
      'L’intervention du technicien a lieu dans un délai de quatre heures ouvrées après l’appel au support, du lundi au vendredi.';
    const { needles, length } = pdfText.passageNeedles(passage);
    expect(needles[0].text).toHaveLength(pdfText.NEEDLE_LENGTH);
    expect(needles[0].offset).toBe(0);
    expect(needles.at(-1).offset).toBeGreaterThan(0);
    expect(length).toBe(pdfText.normalizeForSearch(passage).length);
    expect(pdfText.passageNeedles('trop court').needles).toEqual([]);
  });

  it('retrouve le passage coupé entre plusieurs éléments de texte et désigne ceux à surligner', () => {
    const items = [
      { str: 'Article 3 - Délais', hasEOL: true },
      { str: 'L’intervention du technicien a lieu dans un délai de quatre heures ouvrées', hasEOL: true },
      { str: 'après l’appel au support. Le prestataire s’en-', hasEOL: true },
      { str: 'gage à rétablir le fonctionnement.', hasEOL: true },
      { str: 'Article 4 - Prêt', hasEOL: true },
    ];
    const index = pdfText.buildPageIndex(items);
    const passage =
      "L'intervention du technicien a lieu dans un délai de quatre heures ouvrées après l'appel au support. Le prestataire s'engage à rétablir le fonctionnement.";
    const { needles, length } = pdfText.passageNeedles(passage);
    const match = pdfText.findInIndex(index, needles[0], length);
    expect(match).not.toBeNull();
    expect(match.items).toEqual([1, 2, 3]);
    expect(pdfText.findInIndex(index, { text: 'passageabsentdecettepagedutout', offset: 0 }, 30)).toBeNull();
  });

  it('coupe le texte en lignes (mesure fournie) et coupe les mots trop longs', () => {
    const measure = (s) => s.length * 10;
    expect(pdfText.wrapText('un deux trois quatre', 100, measure)).toEqual(['un deux', 'trois', 'quatre']);
    expect(pdfText.wrapText('abcdefghijklmnop', 50, measure)).toEqual(['abcde', 'fghij', 'klmno', 'p']);
    expect(pdfText.wrapText('ligne 1\nligne 2', 1000, measure)).toEqual(['ligne 1', 'ligne 2']);
  });

  it('refuse un fichier hors de notre domaine', () => {
    expect(pdfText.isSameOriginUrl('/file.php?doc=3', 'https://antoine.moulin.13h37.io/chat.php')).toBe(true);
    expect(pdfText.isSameOriginUrl('https://exemple.org/a.pdf', 'https://antoine.moulin.13h37.io/')).toBe(
      false,
    );
    expect(pdfText.isSameOriginUrl('javascript:alert(1)', 'https://antoine.moulin.13h37.io/')).toBe(false);
  });
});

describe('PdfPage', () => {
  beforeEach(() => {
    renderPassagePage.mockReset();
    vi.mocked(typesetPage).mockClear();
  });

  function page() {
    // Mouvement réduit : dépliage immédiat, pas besoin de faire tourner la boucle.
    return new PdfPage({ quality: 'haute', reducedMotion: true });
  }

  it('typographie une page DOCX ou TXT à partir du texte du passage', async () => {
    const p = page();
    const result = await p.open(
      { type: 'docx', text: '… Texte du passage …', title: 'Procédure', position: 3 },
      new Vector3(1, 1, 1),
    );
    expect(result).toEqual({ located: false, page: null });
    expect(typesetPage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'docx',
        text: 'Texte du passage',
        title: 'Procédure',
        position: 3,
        notice: null,
      }),
    );
    expect(p.isOpen).toBe(true);
    expect(p.texture).not.toBeNull();
  });

  it('rend la page PDF qui contient le passage', async () => {
    renderPassagePage.mockResolvedValue({ canvas: { width: 1024, height: 1325 }, page: 2 });
    const p = page();
    const result = await p.open(
      { type: 'pdf', fileUrl: '/file.php?doc=101', text: 'passage' },
      new Vector3(),
    );
    expect(result).toEqual({ located: true, page: 2 });
    expect(renderPassagePage).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/file.php?doc=101', width: 1024 }),
    );
    expect(typesetPage).not.toHaveBeenCalled();
  });

  it('montre la carte « page non localisée » si le passage est introuvable ou le PDF illisible', async () => {
    renderPassagePage.mockResolvedValueOnce(null);
    const p = page();
    expect(await p.open({ type: 'pdf', fileUrl: '/file.php?doc=1', text: 'x' })).toEqual({
      located: false,
      page: null,
    });
    expect(typesetPage).toHaveBeenLastCalledWith(expect.objectContaining({ notice: NOT_LOCATED }));
    renderPassagePage.mockRejectedValueOnce(new Error('PDF illisible'));
    expect(await p.open({ type: 'pdf', fileUrl: '/file.php?doc=1', text: 'x' })).toEqual({
      located: false,
      page: null,
    });
  });

  it('close() libère la texture ; une nouvelle ouverture remplace la précédente', async () => {
    const p = page();
    await p.open({ type: 'txt', text: 'un' });
    const first = vi.spyOn(p.texture, 'dispose');
    await p.open({ type: 'txt', text: 'deux' });
    expect(first).toHaveBeenCalled();
    const second = vi.spyOn(p.texture, 'dispose');
    const closing = p.close();
    p.update(0.5);
    await closing;
    expect(second).toHaveBeenCalled();
    expect(p.isOpen).toBe(false);
    expect(p.object3d.visible).toBe(false);
  });

  it('anime opacité et surlignage ; le masque du passage est libéré avec la page', async () => {
    // jsdom n'a pas de canvas 2D : contexte factice pour dessiner le masque.
    const fillRect = vi.fn();
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(/** @type {any} */ ({ fillRect, fillStyle: '' }));
    renderPassagePage.mockResolvedValue({
      canvas: { width: 1024, height: 1325 },
      page: 1,
      highlights: [
        [0.1, 0.2, 0.8, 0.23],
        [0.1, 0.24, 0.6, 0.27],
      ],
    });
    const p = page();
    expect(p.highlight).toBe(1);
    await p.open({ type: 'pdf', fileUrl: '/file.php?doc=1', text: 'passage' });
    expect(p.highlightCount).toBe(2);
    expect(p.mask).not.toBeNull();
    expect(p.material.uniforms.uMask.value).toBe(p.mask);
    // Fond noir puis deux rectangles blancs.
    expect(fillRect).toHaveBeenCalledTimes(3);
    p.highlight = 0.4;
    expect(p.material.uniforms.uHighlight.value).toBeCloseTo(0.4);
    p.highlight = 3;
    expect(p.highlight).toBe(1);
    p.opacity = 0.5;
    expect(p.material.uniforms.uOpacity.value).toBe(0.5);
    p.update(1 / 60);
    expect(p.opacity).toBe(0.5);
    const mask = vi.spyOn(p.mask, 'dispose');
    p.reset();
    expect(mask).toHaveBeenCalled();
    expect(p.mask).toBeNull();
    expect(p.highlightCount).toBe(0);
    getContext.mockRestore();
  });

  it('dispose() libère géométrie et matériau', () => {
    const p = page();
    expect(p.object3d).toBeInstanceOf(Mesh);
    const spies = [vi.spyOn(p.object3d.geometry, 'dispose'), vi.spyOn(p.material, 'dispose')];
    p.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });
});
