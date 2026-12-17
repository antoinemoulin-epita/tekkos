import { describe, expect, it } from 'vitest';
import { formatDistance, formatInteger, formatPercent, sourceType } from '../../front/src/ui/format.js';
import { errorFromBody, humanError } from '../../front/src/ui/messages.js';

describe('formats français', () => {
  it('distance avec deux décimales et une virgule', () => {
    expect(formatDistance(0.4312)).toBe('0,43');
    expect(formatDistance(0.5)).toBe('0,50');
    expect(formatDistance(0.587)).toBe('0,59');
    expect(formatDistance(1.2)).toBe('1,20');
    expect(formatDistance(Number.NaN)).toBe('');
  });

  it('entiers et pourcentages', () => {
    expect(formatInteger(12345).replace(/\s/g, ' ')).toBe('12 345');
    expect(formatPercent(0.42).replace(/\s/g, ' ')).toBe('42 %');
    expect(formatPercent(3).replace(/\s/g, ' ')).toBe('100 %');
  });

  it('type du passage par type ou par MIME', () => {
    expect(sourceType({ type: 'pdf' })).toBe('pdf');
    expect(sourceType({ mime_type: 'text/plain; charset=utf-8' })).toBe('txt');
    expect(sourceType({ type: 'exe' })).toBeNull();
  });
});

describe('messages humains', () => {
  it('codes connus, préfixe embed_failed et code inconnu', () => {
    expect(humanError('fichier_trop_gros')).toBe('Ce fichier dépasse 10 Mo.');
    expect(humanError('embed_failed_cohere')).toContain('momentanément indisponible');
    expect(humanError('SQLSTATE')).toBe('Une erreur est survenue. Réessayez.');
  });

  it('préfère le message du serveur, sinon le statut HTTP', () => {
    expect(errorFromBody({ error: 'format_non_supporte', message: 'Format refusé.' }, 422)).toEqual({
      code: 'format_non_supporte',
      message: 'Format refusé.',
    });
    expect(errorFromBody(null, 419)).toEqual({
      code: 'csrf',
      message: 'Votre session a expiré. Rechargez la page.',
    });
    expect(errorFromBody(null, 500).message).toBe('Une erreur est survenue. Réessayez.');
  });
});
