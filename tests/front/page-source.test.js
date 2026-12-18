// Source des pages en particules (page-source.js, docx-text.js, page-canvas.js) : lecture du zip d'un
// DOCX dans le navigateur, garde-fous de taille, texte, mise en page, replis (aucun texte inventé).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  decodeXmlEntities,
  docxXmlToText,
  extractDocxText,
  listZipEntries,
  readZipEntry,
} from '../../front/src/objects/docx-text.js';
import { layoutDocument, looksLikeHeading } from '../../front/src/objects/page-canvas.js';

vi.mock('../../front/src/objects/pdf-render.js', () => ({
  renderPdfPage: vi.fn(async ({ page }) => ({
    canvas: { width: 1000, height: 1414, pdf: true },
    page,
    pages: 3,
  })),
}));

const { decodeText, detectType, letterRect, readTextFile, renderDocumentPage } =
  await import('../../front/src/objects/page-source.js');
const { renderPdfPage } = await import('../../front/src/objects/pdf-render.js');

/** @param {string} name */
const fixture = (name) => readFileSync(join(process.cwd(), 'front/src/lab/fixtures', name));

/**
 * Archive zip minimale (méthode 8 ou 0), comme un DOCX.
 * @param {Array<[string, string | Uint8Array, number?]>} entries nom, contenu, méthode (8 par défaut)
 */
function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content, method = 8] of entries) {
    const data = typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content);
    const body = method === 8 ? deflateRawSync(data) : data;
    const nameBuf = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, body);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, end]));
}

const docxXml = (body) =>
  `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${body}<w:sectPr/></w:body></w:document>`;

describe('zip et DOCX', () => {
  it('lit l’annuaire central et le texte du DOCX d’exemple (deflate, entités, tabulation)', async () => {
    const bytes = new Uint8Array(fixture('demo-procedure.docx'));
    const entries = listZipEntries(bytes);
    expect(entries?.map((e) => e.name)).toContain('word/document.xml');
    const text = await extractDocxText(bytes);
    expect(text?.split('\n')[0]).toBe('Exemple · Procédure de retour produit');
    expect(text).toContain('Un produit abîmé pendant le transport donne lieu à un échange.    Les frais');
    expect(text).toContain('d’origine.');
  });

  it('lit une entrée stockée (méthode 0) et une entrée compressée', async () => {
    const archive = zip([
      ['a.txt', 'stocké', 0],
      ['word/document.xml', docxXml('<w:p><w:r><w:t>Bonjour</w:t></w:r></w:p>')],
    ]);
    const entries = listZipEntries(archive) ?? [];
    expect(entries.map((e) => [e.name, e.method])).toEqual([
      ['a.txt', 0],
      ['word/document.xml', 8],
    ]);
    const stored = await readZipEntry(archive, entries[0]);
    expect(new TextDecoder().decode(stored?.bytes)).toBe('stocké');
    await expect(extractDocxText(archive)).resolves.toBe('Bonjour');
  });

  it('s’arrête à la limite d’octets (bombe de décompression) sans tout décompresser', async () => {
    const zeros = new Uint8Array(8 * 1024 * 1024);
    const archive = zip([['word/document.xml', zeros]]);
    expect(archive.length).toBeLessThan(64 * 1024);
    const [entry] = listZipEntries(archive) ?? [];
    const read = await readZipEntry(archive, entry, { maxBytes: 100000 });
    expect(read?.bytes.length).toBe(100000);
    expect(read?.truncated).toBe(true);
  });

  it('refuse ce qui n’est pas une archive lisible, et un DOCX sans document', async () => {
    expect(listZipEntries(new TextEncoder().encode('pas un zip du tout, vraiment pas'))).toBeNull();
    expect(listZipEntries(new Uint8Array(10))).toBeNull();
    await expect(extractDocxText(zip([['autre.xml', '<x/>']]))).resolves.toBeNull();
    // Entrée chiffrée ou méthode inconnue : illisible.
    const archive = zip([['word/document.xml', 'x']]);
    const [entry] = listZipEntries(archive) ?? [];
    await expect(readZipEntry(archive, { ...entry, method: 12 })).resolves.toBeNull();
    await expect(readZipEntry(archive, { ...entry, encrypted: true })).resolves.toBeNull();
    // Annuaire qui pointe hors de l'archive.
    const broken = archive.slice();
    new DataView(broken.buffer).setUint32(broken.length - 6, 999999, true);
    expect(listZipEntries(broken)).toBeNull();
  });

  it('extrait les paragraphes, sauts de ligne, tableaux et entités ; XML tronqué compris', () => {
    const xml =
      '<w:document><w:body>' +
      '<w:p><w:pPr/><w:r><w:t xml:space="preserve">A &amp; B </w:t></w:r><w:r><w:t>&#233;t&#xE9;</w:t></w:r></w:p>' +
      '<w:p/>' +
      '<w:p><w:r><w:t>ligne</w:t><w:br/><w:t>suite</w:t></w:r></w:p>' +
      '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>cellule</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
      // XML tronqué au milieu d'un texte (lecture limitée en octets).
      '<w:p><w:r><w:t>coupé au mil';
    expect(docxXmlToText(xml)).toBe('A & B été\n\nligne\nsuite\ncellule\ncoupé au mil');
    expect(decodeXmlEntities('&lt;b&gt; &quot;x&quot; &apos;y&apos; &inconnu; &#0;')).toBe(
      '<b> "x" \'y\' &inconnu; ',
    );
    // Limite de caractères : on s'arrête après le paragraphe qui la dépasse.
    const long = docxXml('<w:p><w:r><w:t>un</w:t></w:r></w:p>'.repeat(50));
    expect(docxXmlToText(long, { maxChars: 9 }).split('\n')).toHaveLength(3);
  });
});

describe('texte des fichiers', () => {
  it('décode l’UTF-8, sinon Windows-1252, et retire un caractère coupé en fin de tranche', () => {
    expect(decodeText(new TextEncoder().encode('Réunion d’été'))).toBe('Réunion d’été');
    expect(decodeText(new Uint8Array([0x52, 0xe9, 0x75, 0x6e, 0x69, 0x6f, 0x6e]))).toBe('Réunion');
    const cut = new TextEncoder().encode('été').slice(0, 4);
    expect(decodeText(cut)).toBe('ét');
  });

  it('lit seulement le début d’un gros fichier texte', async () => {
    const file = new File(['a'.repeat(200000)], 'gros.txt', { type: 'text/plain' });
    const text = await readTextFile(file, { maxBytes: 1000 });
    expect(text).toHaveLength(1000);
  });

  it('reconnaît le type par le type déclaré, le type MIME, puis l’extension', () => {
    expect(detectType({ type: 'PDF' })).toBe('pdf');
    expect(detectType({ mime: 'text/plain', name: 'x.docx' })).toBe('txt');
    expect(detectType({ name: 'Rapport.DOCX' })).toBe('docx');
    expect(detectType({ name: 'image.png', mime: 'image/png' })).toBeNull();
    expect(detectType()).toBeNull();
  });

  it('calcule le rectangle des lettres autour d’un texte affiché', () => {
    expect(letterRect({ left: 100, top: 50, width: 300, height: 20 }, 20)).toEqual({
      left: 93,
      top: 43,
      width: 314,
      height: 34,
    });
  });
});

describe('mise en page d’un document', () => {
  const measure = (s) => s.length * 10;
  const options = {
    maxWidth: 200,
    maxHeight: 200,
    bodyLine: 20,
    headingLine: 30,
    gap: 10,
    measureBody: measure,
    measureHeading: measure,
  };

  it('repère les titres (courts, sans ponctuation finale) sans changer le texte', () => {
    expect(looksLikeHeading('1. Premiers pas')).toBe(true);
    expect(looksLikeHeading('Le contrat est conclu pour un an.')).toBe(false);
    expect(looksLikeHeading('- élément de liste')).toBe(false);
    expect(looksLikeHeading('x'.repeat(90))).toBe(false);
  });

  it('coupe le corps à la largeur, espace les paragraphes et s’arrête quand la page est pleine', () => {
    const lines = layoutDocument(
      'Titre\n\nUn paragraphe assez long pour tenir sur deux lignes.\nFin.',
      options,
    );
    expect(lines.map((l) => [l.kind, l.text])).toEqual([
      ['heading', 'Titre'],
      ['body', 'Un paragraphe assez'],
      ['body', 'long pour tenir sur'],
      ['body', 'deux lignes.'],
      ['body', 'Fin.'],
    ]);
    // Lignes de base croissantes, dans la zone.
    for (let i = 1; i < lines.length; i++) expect(lines[i].y).toBeGreaterThan(lines[i - 1].y);
    const full = layoutDocument('Une phrase qui se répète.\n'.repeat(40), options);
    expect(full.length).toBeGreaterThan(0);
    expect(full.at(-1)?.y).toBeLessThanOrEqual(200);
    // Tout le texte affiché vient du document.
    for (const line of full) expect('Une phrase qui se répète.').toContain(line.text);
  });
});

describe('renderDocumentPage', () => {
  beforeEach(() => {
    // jsdom n'a pas de canvas 2D : les canvas restent vides, seul le chemin choisi compte ici.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.mocked(renderPdfPage).mockClear();
  });

  it('rend un PDF choisi au dépôt avec PDF.js (octets du fichier)', async () => {
    const file = new File([fixture('demo-page.pdf')], 'guide.pdf', {
      type: 'application/pdf',
    });
    const out = await renderDocumentPage({ file }, { width: 800, page: 2 });
    expect(out?.kind).toBe('pdf');
    expect(out?.page).toBe(2);
    const call = vi.mocked(renderPdfPage).mock.calls[0][0];
    expect(call.url).toBeUndefined();
    expect(call.data?.byteLength).toBeGreaterThan(1000);
    expect(call.width).toBe(800);
  });

  it('rend un PDF déjà déposé par son URL, et la page de repli si PDF.js échoue', async () => {
    await renderDocumentPage({ url: '/file.php?doc=12', type: 'pdf', title: 'Contrat' });
    expect(vi.mocked(renderPdfPage).mock.calls[0][0].url).toBe('/file.php?doc=12');
    vi.mocked(renderPdfPage).mockRejectedValueOnce(new Error('PDF illisible'));
    const out = await renderDocumentPage({ url: '/file.php?doc=13', type: 'pdf', title: 'Contrat' });
    expect(out?.kind).toBe('fallback');
    expect(out?.type).toBe('pdf');
  });

  it('met en page un TXT et un DOCX ; page de repli pour un fichier vide ou illisible', async () => {
    const txt = new File(['Notes\n\nPremier point.'], 'notes.txt', { type: 'text/plain' });
    expect((await renderDocumentPage({ file: txt }))?.kind).toBe('text');
    const docx = new File([fixture('demo-procedure.docx')], 'procedure.docx');
    const out = await renderDocumentPage({ file: docx });
    expect(out?.kind).toBe('text');
    expect(out?.type).toBe('docx');
    expect((await renderDocumentPage({ file: new File([''], 'vide.txt') }))?.kind).toBe('fallback');
    const broken = new File(['ceci n’est pas un zip'], 'faux.docx');
    expect((await renderDocumentPage({ file: broken, title: 'Faux' }))?.kind).toBe('fallback');
    // Texte déjà connu (passage, document existant) : pas de fichier à lire.
    expect((await renderDocumentPage({ text: 'Bonjour.', type: 'txt' }))?.kind).toBe('text');
  });

  it('s’arrête sans rien rendre si l’appel est annulé', async () => {
    const controller = new AbortController();
    controller.abort();
    const txt = new File(['Notes'], 'notes.txt');
    await expect(renderDocumentPage({ file: txt }, { signal: controller.signal })).resolves.toBeNull();
  });
});
