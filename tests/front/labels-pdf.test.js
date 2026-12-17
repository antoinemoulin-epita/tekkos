// Étiquettes (troika remplacé par une doublure), recherche du passage dans un PDF, page de la source.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Mesh, Vector3 } from 'three';

// Appels de configureTextBuilder relevés hors des vi.fn() (remis à zéro entre les tests).
const troikaConfig = vi.hoisted(() => []);

vi.mock('troika-three-text', async () => {
  const { Mesh: BaseMesh } = await import('three');
  class Text extends BaseMesh {
    constructor() {
      super();
      this.text = '';
      this.sync = vi.fn((callback) => callback?.());
      this.dispose = vi.fn();
    }
  }
  return {
    Text,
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

const { formatDistance, sanitizeLabelText, monoFontUrl } = await import('../../front/src/objects/text.js');
const { Labels } = await import('../../front/src/objects/Labels.js');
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

  it('dispose() libère géométrie et matériau', () => {
    const p = page();
    expect(p.object3d).toBeInstanceOf(Mesh);
    const spies = [vi.spyOn(p.object3d.geometry, 'dispose'), vi.spyOn(p.material, 'dispose')];
    p.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });
});
