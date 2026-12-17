import { afterEach, describe, expect, it } from 'vitest';
import { csrfToken } from '../../front/src/bridge/csrf.js';

describe('csrfToken', () => {
  afterEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  it('préfère #page[data-csrf], remplacé à chaque navigation', () => {
    document.head.innerHTML = '<meta name="csrf-token" content="ancien">';
    document.body.innerHTML = '<div id="page" data-csrf="nouveau"></div>';
    expect(csrfToken()).toBe('nouveau');
  });

  it('retombe sur la balise meta, puis sur une chaîne vide', () => {
    document.head.innerHTML = '<meta name="csrf-token" content="meta">';
    expect(csrfToken()).toBe('meta');
    document.head.innerHTML = '';
    expect(csrfToken()).toBe('');
  });
});
