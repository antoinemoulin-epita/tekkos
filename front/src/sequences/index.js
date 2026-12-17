/**
 * Registre des séquences : identifiant vers module ({meta, build, prepare?}).
 * Chargé seulement avec le monde (régisseur) ou par fx-lab : jamais dans le JS de l'interface.
 */
import * as m01 from './m01-ouverture.js';
import * as m02 from './m02-recit.js';
import * as m03 from './m03-plongee.js';
import * as m04 from './m04-depot.js';
import * as m05 from './m05-question.js';
import * as m06 from './m06-source.js';
import * as m07 from './m07-introuvable.js';
import * as m08 from './m08-voix.js';
import * as m09 from './m09-panne.js';
import * as m10 from './m10-finale.js';

/**
 * @typedef {{meta: {id: string, titre: string, palier: number, labels: string[], station: string,
 *   fixtures: string[], errorLabels?: string[]}, build: (ctx: any) => gsap.core.Timeline,
 *   prepare?: (ctx: any) => Promise<unknown>}} SequenceModule
 */

/** @type {Readonly<Record<string, SequenceModule>>} */
export const SEQUENCES = Object.freeze({ m01, m02, m03, m04, m05, m06, m07, m08, m09, m10 });
