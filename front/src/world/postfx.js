/**
 * Post-traitement par niveau de qualité (postprocessing 6.39, API-VERIFIEES §2.5).
 *
 * - ultra et haute : tampons HalfFloat, puis
 *   1. RenderPass (scène) ;
 *   2. sonde (LambdaPass) qui relève renderer.info juste après la scène : appels de dessin hors post-traitement ;
 *   3. aberration chromatique légère puis bloom (une seule convolution par passe : l'aberration) ;
 *   4. vignette, bruit, tone mapping AgX en fin de chaîne HDR ;
 *   5. SMAA sur l'image finale (convolution : passe à part ; HIGH en ultra, MEDIUM en haute).
 *   Le renderer reste en NoToneMapping : c'est ToneMappingEffect qui fait le travail.
 * - basse : aucun post-traitement ; rendu direct, tone mapping AgX sur le renderer.
 *
 * Brouillage de la panne (M9) : setGlitch(0 à 1) renforce l'aberration chromatique (dont la direction
 * tourne lentement, sans à-coup) et ajoute un grain visible même sur le fond noir (second bruit, non
 * prémultiplié, éteint au repos). Aucun flash : rien ne clignote. Sans effet en basse (pas de composer) ;
 * la valeur est gardée et réappliquée si le niveau remonte.
 */
import { AgXToneMapping, HalfFloatType, NoToneMapping, Vector2 } from 'three';
import {
  BlendFunction,
  BloomEffect,
  ChromaticAberrationEffect,
  EffectComposer,
  EffectPass,
  LambdaPass,
  NoiseEffect,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';

/** Aberration chromatique au repos (décalage UV). */
const ABERRATION = Object.freeze({ x: 0.0006, y: 0.0003 });
/**
 * Brouillage maximal : aberration multipliée, opacité du grain ajouté. Le grain est mêlé avant le tone
 * mapping (valeurs linéaires) : sur le fond presque noir, l'encodage sRGB le relève fortement, d'où une
 * opacité faible.
 */
const GLITCH = Object.freeze({ aberration: 14, grain: 0.03 });
/** Rotation de la direction de l'aberration pendant le brouillage (radians par seconde). */
const GLITCH_SPIN = 1.7;

/** Réglages par niveau. Les valeurs se règlent dans fx-lab (?debug). */
const SETTINGS = Object.freeze({
  ultra: { bloomLevels: 8, bloomIntensity: 1.1, smaa: SMAAPreset.HIGH, aberration: true },
  haute: { bloomLevels: 6, bloomIntensity: 0.95, smaa: SMAAPreset.MEDIUM, aberration: true },
});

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
    this._glitchAngle = Math.atan2(ABERRATION.y, ABERRATION.x);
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
   * Brouillage de la panne (M9) : aberration chromatique et grain renforcés.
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
      this.renderer.toneMapping = AgXToneMapping;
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

    const bloom = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: 0.7,
      luminanceSmoothing: 0.2,
      intensity: settings.bloomIntensity,
      radius: 0.7,
      levels: settings.bloomLevels,
    });
    const aberration = new ChromaticAberrationEffect({
      offset: new Vector2(ABERRATION.x, ABERRATION.y),
      radialModulation: true,
      modulationOffset: 0.3,
    });
    composer.addPass(new EffectPass(this.camera, aberration, bloom));

    const vignette = new VignetteEffect({ offset: 0.32, darkness: 0.55 });
    const noise = new NoiseEffect({ premultiply: true });
    noise.blendMode.opacity.value = 0.35;
    // Grain du brouillage : non prémultiplié (visible sur le noir), éteint au repos.
    const glitchNoise = new NoiseEffect({ blendFunction: BlendFunction.SCREEN, premultiply: false });
    glitchNoise.blendMode.opacity.value = 0;
    const toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
    composer.addPass(new EffectPass(this.camera, vignette, noise, glitchNoise, toneMapping));

    const smaa = new SMAAEffect({ preset: settings.smaa });
    composer.addPass(new EffectPass(this.camera, smaa));

    this.composer = composer;
    this.effects = { bloom, aberration, vignette, noise, glitchNoise, toneMapping, smaa };
    this._applyGlitch();
  }

  _applyGlitch() {
    const { aberration, glitchNoise } = this.effects;
    if (!aberration) return;
    const g = this._glitch;
    const base = Math.hypot(ABERRATION.x, ABERRATION.y);
    const angle = g > 0 ? this._glitchAngle : Math.atan2(ABERRATION.y, ABERRATION.x);
    const length = base * (1 + GLITCH.aberration * g);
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
