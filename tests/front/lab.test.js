import { beforeEach, describe, expect, it } from 'vitest';
import { readLabParams } from '../../front/src/lab/fx-lab.js';
import { PRESETS, presetId } from '../../front/src/lab/presets.js';
import { stationFor, STATIONS } from '../../front/src/world/camera-rig.js';

function params(json) {
  document.body.innerHTML = `<script type="application/json" id="fx-lab-params">${json}</script>`;
  return readLabParams(document);
}

describe('paramètres de fx-lab', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('lit les paramètres validés par la page PHP', () => {
    expect(
      params('{"play":"galaxie","seed":7,"quality":"basse","data":"empty","t":2.4,"freeze":1,"debug":null}'),
    ).toEqual({
      play: 'galaxie',
      seed: 7,
      quality: 'basse',
      data: 'empty',
      t: 2.4,
      freeze: true,
      debug: false,
    });
  });

  it('remplace les valeurs absentes ou invalides par des valeurs sûres', () => {
    expect(
      params('{"play":"<img>","seed":-1,"quality":"max","data":"../x","t":"abc","freeze":"oui"}'),
    ).toEqual({
      play: 'monde',
      seed: 1,
      quality: null,
      data: 'demo',
      t: 0,
      freeze: false,
      debug: false,
    });
    expect(params('pas du JSON').play).toBe('monde');
    document.body.innerHTML = '';
    expect(readLabParams(document).seed).toBe(1);
  });
});

describe('préréglages statiques du palier 2 (?preset=)', () => {
  it('préfère un préréglage connu passé par preset à play', () => {
    expect(params('{"play":null,"preset":"onde"}').play).toBe('onde');
    expect(params('{"play":"galaxie","preset":"papier-dissolution"}').play).toBe('papier-dissolution');
    expect(params('{"play":"galaxie","preset":"inconnu"}').play).toBe('galaxie');
    expect(params('{"preset":"constructor"}').play).toBe('monde');
  });

  it('déclare des fixtures connues pour chaque préréglage qui en charge', () => {
    for (const preset of Object.values(PRESETS)) {
      for (const name of preset.fixtures ?? []) expect(['retrieval', 'notfound', 'ingest']).toContain(name);
    }
  });
});

describe('préréglages et stations', () => {
  it('chaque préréglage vise une station existante', () => {
    for (const preset of Object.values(PRESETS)) expect(STATIONS[preset.station]).toBeDefined();
    expect(presetId('prisme')).toBe('prisme');
    expect(presetId('toString')).toBe('monde');
  });

  it('associe chaque page à une station', () => {
    expect(stationFor('home')).toBe('home');
    expect(stationFor('login')).toBe('auth');
    expect(stationFor('dashboard')).toBe('dashboard');
    expect(stationFor('documents')).toBe('documents');
    expect(stationFor('chat')).toBe('chat');
    expect(stationFor('galaxy')).toBe('map');
    expect(stationFor('profile')).toBe('default');
    expect(stationFor(null)).toBe('default');
  });
});
