/**
 * Texte d'un DOCX lu dans le navigateur, sans dépendance (page-source.js) : un DOCX est une archive zip ;
 * le texte est dans word/document.xml.
 *
 * - Zip : lecture minimale de l'annuaire central (fin d'archive, entrées, en-tête local) ; méthodes 0
 *   (stockée) et 8 (deflate) seulement ; zip64 et archives chiffrées refusés (null).
 * - Décompression : DecompressionStream('deflate-raw') du navigateur, en flux, arrêtée dès que la limite
 *   d'octets voulue est atteinte : une archive piégée (bombe de décompression) ne coûte que cette limite.
 * - XML : analyse par motifs (paragraphes w:p, textes w:t, tabulations, sauts de ligne), sans DOMParser ni
 *   résolution d'entités externes ; seules les cinq entités XML et les références numériques sont décodées.
 *
 * Fonctions pures et asynchrones, testées par Vitest (tests/front/page-source.test.js).
 */

/** Taille maximale d'une archive lue (octets). */
export const MAX_ZIP_BYTES = 32 * 1024 * 1024;
/** XML décompressé au plus (octets) : la première page n'en demande qu'une petite partie. */
export const MAX_XML_BYTES = 2 * 1024 * 1024;
/** Fenêtre de recherche de la fin d'archive : 22 octets plus un commentaire de 65 535 octets au plus. */
const EOCD_SEARCH = 22 + 0xffff;

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

/**
 * @typedef {object} ZipEntry
 * @property {string} name
 * @property {number} method 0 (stockée) ou 8 (deflate)
 * @property {number} compressedSize
 * @property {number} size taille décompressée annoncée
 * @property {number} offset position de l'en-tête local
 * @property {boolean} encrypted
 */

/**
 * Entrées de l'annuaire central d'une archive zip.
 * @param {ArrayBuffer | Uint8Array} input
 * @returns {ZipEntry[] | null} null si ce n'est pas une archive lisible (pas de fin d'archive, zip64,
 *   annuaire hors des bornes)
 */
export function listZipEntries(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 22 || bytes.length > MAX_ZIP_BYTES) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  const stop = Math.max(0, bytes.length - EOCD_SEARCH);
  for (let i = bytes.length - 22; i >= stop; i--) {
    if (view.getUint32(i, true) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = view.getUint16(eocd + 10, true);
  const size = view.getUint32(eocd + 12, true);
  const start = view.getUint32(eocd + 16, true);
  // Zip64 (valeurs saturées) : non géré.
  if (count === 0xffff || size === 0xffffffff || start === 0xffffffff) return null;
  if (start + size > eocd || start + size > bytes.length) return null;
  /** @type {ZipEntry[]} */
  const entries = [];
  const decoder = new TextDecoder('utf-8');
  let p = start;
  for (let n = 0; n < count; n++) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== SIG_CENTRAL) return null;
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const fileSize = view.getUint32(p + 24, true);
    const nameLength = view.getUint16(p + 28, true);
    const extraLength = view.getUint16(p + 30, true);
    const commentLength = view.getUint16(p + 32, true);
    const offset = view.getUint32(p + 42, true);
    if (p + 46 + nameLength > bytes.length) return null;
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLength));
    entries.push({
      name,
      method,
      compressedSize,
      size: fileSize,
      offset,
      encrypted: (flags & 1) === 1,
    });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/**
 * Contenu d'une entrée, décompressé jusqu'à `maxBytes` octets (au-delà : tronqué, jamais plus en mémoire).
 * @param {ArrayBuffer | Uint8Array} input
 * @param {ZipEntry} entry
 * @param {{maxBytes?: number}} [options]
 * @returns {Promise<{bytes: Uint8Array, truncated: boolean} | null>} null si l'entrée est illisible
 */
export async function readZipEntry(input, entry, { maxBytes = MAX_XML_BYTES } = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (entry.encrypted || (entry.method !== 0 && entry.method !== 8)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = entry.offset;
  if (at + 30 > bytes.length || view.getUint32(at, true) !== SIG_LOCAL) return null;
  const nameLength = view.getUint16(at + 26, true);
  const extraLength = view.getUint16(at + 28, true);
  const dataStart = at + 30 + nameLength + extraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.length) return null;
  const data = bytes.subarray(dataStart, dataEnd);
  if (entry.method === 0) {
    const truncated = data.length > maxBytes;
    return { bytes: data.slice(0, Math.min(data.length, maxBytes)), truncated };
  }
  return inflateRaw(data, maxBytes);
}

/**
 * Décompression deflate brute en flux, arrêtée à `maxBytes`.
 * @param {Uint8Array} data
 * @param {number} maxBytes
 * @returns {Promise<{bytes: Uint8Array, truncated: boolean} | null>}
 */
export async function inflateRaw(data, maxBytes) {
  if (typeof DecompressionStream === 'undefined' || typeof ReadableStream === 'undefined') return null;
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(data);
      controller.close();
    },
  });
  const stream = source.pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  /** @type {Uint8Array[]} */
  const chunks = [];
  let total = 0;
  let truncated = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const room = maxBytes - total;
      if (value.length > room) {
        // Assez lu : le reste n'est jamais décompressé.
        chunks.push(value.subarray(0, room));
        total += room;
        truncated = true;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.length;
    }
  } catch {
    // Flux corrompu : ce qui a été lu reste utilisable s'il y en a.
    if (total === 0) return null;
    truncated = true;
  }
  const out = new Uint8Array(total);
  let p = 0;
  for (const chunk of chunks) {
    out.set(chunk, p);
    p += chunk.length;
  }
  return { bytes: out, truncated };
}

const ENTITIES = Object.freeze({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" });

/**
 * Décode les entités XML (les cinq prédéfinies et les références numériques).
 * @param {string} text
 */
export function decodeXmlEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name[0] === '#') {
      const code =
        name[1] === 'x' || name[1] === 'X'
          ? Number.parseInt(name.slice(2), 16)
          : Number.parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    return Object.hasOwn(ENTITIES, name) ? ENTITIES[/** @type {keyof typeof ENTITIES} */ (name)] : whole;
  });
}

/**
 * Texte de word/document.xml : un paragraphe par ligne, tabulations et sauts de ligne gardés. Les tableaux
 * donnent un paragraphe par cellule. Un XML tronqué donne le texte de ses paragraphes complets, plus le
 * début du dernier.
 * @param {string} xml
 * @param {{maxChars?: number}} [options] s'arrêter après environ `maxChars` caractères de texte
 * @returns {string}
 */
export function docxXmlToText(xml, { maxChars = 20000 } = {}) {
  const body = xml.indexOf('<w:body');
  const source = body >= 0 ? xml.slice(body) : xml;
  /** @type {string[]} */
  const paragraphs = [];
  let length = 0;
  const paragraph = /<w:p[\s>][\s\S]*?(?:<\/w:p>|$)|<w:p\/>/g;
  for (const match of source.matchAll(paragraph)) {
    const text = paragraphText(match[0]);
    paragraphs.push(text);
    length += text.length + 1;
    if (length >= maxChars) break;
  }
  return paragraphs
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** @param {string} xml paragraphe w:p */
function paragraphText(xml) {
  let out = '';
  // Texte d'un w:t jusqu'à la balise suivante (jamais de « < » dans le texte : il est échappé) : un texte
  // non fermé en fin de XML tronqué est gardé.
  const token = /<w:t(?:\s[^>]*)?>([^<]*)|<w:tab\/>|<w:(?:br|cr)(?:\s[^>]*)?\/>/g;
  for (const match of xml.matchAll(token)) {
    if (match[1] !== undefined) out += decodeXmlEntities(match[1]);
    else if (match[0].startsWith('<w:tab')) out += '\t';
    else out += '\n';
  }
  return out.replace(/[ \t]+/g, (s) => (s.includes('\t') ? '    ' : ' '));
}

/**
 * Texte d'un DOCX (début du document).
 * @param {ArrayBuffer | Uint8Array} input
 * @param {{maxChars?: number, maxBytes?: number}} [options]
 * @returns {Promise<string | null>} null si l'archive ou word/document.xml est illisible
 */
export async function extractDocxText(input, { maxChars = 20000, maxBytes = MAX_XML_BYTES } = {}) {
  const entries = listZipEntries(input);
  const entry = entries?.find((e) => e.name === 'word/document.xml');
  if (!entry) return null;
  const read = await readZipEntry(input, entry, { maxBytes });
  if (!read) return null;
  // Un caractère UTF-8 coupé en fin de lecture tronquée devient un caractère de remplacement : retiré.
  const xml = new TextDecoder('utf-8').decode(read.bytes).replace(/�+$/, '');
  return docxXmlToText(xml, { maxChars });
}
