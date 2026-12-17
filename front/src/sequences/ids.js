/**
 * Identifiants des séquences écrites (fx-lab les accepte dans ?play=). Module sans dépendance : fx-lab et
 * ses tests le lisent sans charger GSAP ni les séquences.
 */
export const SEQUENCE_IDS = Object.freeze([
  'm01',
  'm02',
  'm03',
  'm04',
  'm05',
  'm06',
  'm07',
  'm08',
  'm09',
  'm10',
]);

/**
 * @param {unknown} id
 * @returns {boolean}
 */
export function isSequenceId(id) {
  return typeof id === 'string' && SEQUENCE_IDS.includes(id);
}
