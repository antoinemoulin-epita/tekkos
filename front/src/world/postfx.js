/**
 * Post-traitement par niveau de qualité (postprocessing 6.39) : sobre, l'image reste nette.
 *
 * - ultra et haute : tampons HalfFloat (les particules additives s'accumulent sans écrêtage), puis
 *   1. RenderPass (scène) ;
 *   2. sonde (LambdaPass) qui relève renderer.info juste après la scène : appels de dessin hors post-traitement ;
 *   3. une seule EffectPass : aberration chromatique (nulle au repos), bloom léger et seuillé (seules les
 *      accumulations les plus vives, top-K, arêtes du prisme, bord éclairé de l'orbe, en reçoivent un halo
 *      chaud, court), grain du brouillage
 *      (éteint au repos), tone mapping en fin de chaîne.
 *   Ni vignette, ni grain, ni aberration visibles au repos, ni SMAA (qui adoucirait les grains d'un pixel).
 *   Tone mapping linéaire (aucune courbe) : le fond reste exactement #05060A, les teintes des grains restent
 *   justes ; seules les accumulations au-delà de 1 saturent vers le blanc (la silhouette « dessinée par la
 *   lumière »). Le renderer reste en NoToneMapping : c'est ToneMappingEffect qui fait le travail.
 * - basse : aucun post-traitement ; rendu direct, sans tone mapping non plus (mêmes couleurs).
 *
 * Brouillage de la panne (M9 seulement) : setGlitch(0 à 1) fait apparaître l'aberration chromatique (dont la
 * direction tourne lentement, sans à-coup) et un grain visible même sur le fond noir. Aucun flash : rien ne
 * clignote. Sans effet en basse (pas de composer) ; la valeur est gardée et réappliquée si le niveau remonte.
 */
import { HalfFloatType, NoToneMapping, Vector2 } from 'three';
import {
  BlendFunction,
  BloomEffect,
  ChromaticAberrationEffect,
  EffectComposer,
  EffectPass,
  LambdaPass,
  NoiseEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';

/**
 * Brouillage maximal : longueur du décalage de l'aberration (UV) et opacité du grain. Le grain est mêlé
 * avant le tone mapping (valeurs linéaires) : sur le fond presque noir, l'encodage sRGB le relève fortement,
 * d'où une opacité faible.
 */
const GLITCH = Object.freeze({ aberration: 0.006, grain: 0.016 });
/** Rotation de la direction de l'aberration pendant le brouillage (radians par seconde). */
const GLITCH_SPIN = 1.7;
/** Direction de départ de l'aberration. */
const GLITCH_ANGLE = Math.atan2(0.0003, 0.0006);

/** Tone mapping de fin de chaîne : linéaire (une courbe filmique écrasait le fond et ternissait les teintes). */
const TONE_MAPPING = ToneMappingMode.LINEAR;

/** Réglages par niveau. Les valeurs se règlent dans fx-lab (?debug). */
const SETTINGS = Object.freeze({
  ultra: { bloomLevels: 6, bloomIntensity: 0.26 },
  haute: { bloomLevels: 5, bloomIntensity: 0.24 },
});

/** Bloom seuillé : seules les luminances au-dessus de 0,9 (linéaire) diffusent, sur un rayon court. */
const BLOOM = Object.freeze({ threshold: 0.84, smoothing: 0.22, radius: 0.5 });

export class PostFX {
  /**
   * @param {import('three').WebGLRenderer} renderer
   * @param {import('three').Scene} scene
   * @param {import('three').Camera} camera
   * @param {string} level
   */
  constructor(renderer, scene, camera, level) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.level = level;
    /** Relevé de renderer.info juste après le rendu de la scène (hors post-traitement). */
    this.sceneInfo = { calls: 0, triangles: 0, points: 0, lines: 0 };
    /** @type {EffectComposer | null} */
    this.composer = null;
    this.effects = /** @type {Record<string, any>} */ ({});
    this._glitch = 0;
    this._glitchAngle = GLITCH_ANGLE;
    this._build();
  }

  /** Brouillage de la panne, 0 (aucun) à 1 (animable). */
  get glitch() {
    return this._glitch;
  }
  set glitch(value) {
    this.setGlitch(value);
  }

  /**
   * Brouillage de la panne (M9) : aberration chromatique et grain.
   * @param {number} amount 0 à 1
   */
  setGlitch(amount) {
    this._glitch = Math.max(0, Math.min(1, Number(amount) || 0));
    this._applyGlitch();
  }

  /** Intensité du bloom (paramètre animable). */
  get bloom() {
    return this.effects.bloom?.intensity ?? 0;
  }
  set bloom(value) {
    if (this.effects.bloom) this.effects.bloom.intensity = value;
  }

  /** @param {string} level */
  setQuality(level) {
    if (level === this.level) return;
    this.level = level;
    this._dispose();
    this._build();
  }

  /**
   * @param {number} width taille CSS
   * @param {number} height
   */
  setSize(width, height) {
    this.composer?.setSize(width, height, false);
  }

  /** @param {number} dt secondes */
  render(dt) {
    if (this.composer) {
      if (this._glitch > 0) {
        this._glitchAngle += dt * GLITCH_SPIN;
        this._applyGlitch();
      }
      this.composer.render(dt);
      return;
    }
    this.renderer.render(this.scene, this.camera);
    const r = this.renderer.info.render;
    this.sceneInfo.calls = r.calls;
    this.sceneInfo.triangles = r.triangles;
    this.sceneInfo.points = r.points;
    this.sceneInfo.lines = r.lines;
  }

  dispose() {
    this._dispose();
  }

  _build() {
    const settings = SETTINGS[this.level];
    if (!settings) {
      this.renderer.toneMapping = NoToneMapping;
      // EffectComposer coupe autoClear ; sans lui, le rendu direct doit effacer l'image lui-même.
      this.renderer.autoClear = true;
      return;
    }
    this.renderer.toneMapping = NoToneMapping;
    const composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType, multisampling: 0 });
    composer.addPass(new RenderPass(this.scene, this.camera));
    composer.addPass(
      new LambdaPass(() => {
        const r = this.renderer.info.render;
        this.sceneInfo.calls = r.calls;
        this.sceneInfo.triangles = r.triangles;
        this.sceneInfo.points = r.points;
        this.sceneInfo.lines = r.lines;
      }),
    );

    // Aberration (convolution : une seule par passe) nulle au repos, montée par le brouillage de M9.
    const aberration = new ChromaticAberrationEffect({
      offset: new Vector2(0, 0),
      radialModulation: true,
      modulationOffset: 0.3,
    });
    const bloom = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: BLOOM.threshold,
      luminanceSmoothing: BLOOM.smoothing,
      intensity: settings.bloomIntensity,
      radius: BLOOM.radius,
      levels: settings.bloomLevels,
    });
    // Grain du brouillage : non prémultiplié (visible sur le noir), éteint au repos.
    const glitchNoise = new NoiseEffect({ blendFunction: BlendFunction.SCREEN, premultiply: false });
    glitchNoise.blendMode.opacity.value = 0;
    const toneMapping = new ToneMappingEffect({ mode: TONE_MAPPING });
    composer.addPass(new EffectPass(this.camera, aberration, bloom, glitchNoise, toneMapping));

    this.composer = composer;
    this.effects = { aberration, bloom, glitchNoise, toneMapping };
    this._applyGlitch();
  }

  _applyGlitch() {
    const { aberration, glitchNoise } = this.effects;
    if (!aberration) return;
    const g = this._glitch;
    const length = GLITCH.aberration * g;
    const angle = g > 0 ? this._glitchAngle : GLITCH_ANGLE;
    aberration.offset.set(Math.cos(angle) * length, Math.sin(angle) * length);
    glitchNoise.blendMode.opacity.value = GLITCH.grain * g;
  }

  _dispose() {
    if (this.composer) {
      // dispose() du composer libère les passes, donc les effets qu'elles contiennent.
      this.composer.dispose();
      this.composer = null;
    }
    this.effects = {};
  }
}
