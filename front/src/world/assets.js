/**
 * Chargement des assets du monde, avec cache et progression (la progression servira au fil de M1).
 *
 * Contraintes de la CSP stricte (script-src 'self', pas de 'wasm-unsafe-eval') :
 * - GLTFLoader simple, sans MeshoptDecoder ni Draco (décodeurs WebAssembly) : les GLB sont quantifiés
 *   (KHR_mesh_quantization, géré nativement) avec des textures WebP (docs/ASSETS.md) ;
 * - environnement : HDRLoader (nom de RGBELoader depuis r180) si une HDRI est fournie, sinon RoomEnvironment
 *   passé dans PMREMGenerator (aucune HDRI n'existe encore).
 * Les URL viennent d'imports `?url` (Vite gère base et server.origin), jamais de BASE_URL seul.
 * Les chargeurs sont importés à la demande : ils ne pèsent rien tant qu'aucun GLB ni HDRI n'est utilisé.
 */
import { EquirectangularReflectionMapping, LoadingManager, PMREMGenerator } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export class Assets {
  /**
   * @param {import('three').WebGLRenderer} renderer
   */
  constructor(renderer) {
    this.renderer = renderer;
    this.manager = new LoadingManager();
    /** Progression du chargement, 0 à 1 (1 quand rien n'est en cours). */
    this.progress = 1;
    /** @type {Map<string, Promise<any>>} */
    this._gltf = new Map();
    /** Cible de rendu PMREM : c'est elle qu'il faut libérer (libérer sa seule texture laisse le tampon GPU). */
    /** @type {import('three').WebGLRenderTarget | null} */
    this._environment = null;
    /** @type {Set<(progress: number) => void>} */
    this._listeners = new Set();

    this.manager.onStart = () => this._setProgress(0);
    this.manager.onProgress = (_url, loaded, total) => this._setProgress(total > 0 ? loaded / total : 1);
    this.manager.onLoad = () => this._setProgress(1);
  }

  /**
   * @param {(progress: number) => void} listener
   * @returns {() => void} désabonnement
   */
  onProgress(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  /**
   * Charge un GLB (une seule fois par URL).
   * @param {string} url URL obtenue par `import url from '…/x.glb?url'`
   * @returns {Promise<import('three/addons/loaders/GLTFLoader.js').GLTF>}
   */
  gltf(url) {
    if (!this._gltf.has(url)) {
      const promise = import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) =>
        new GLTFLoader(this.manager).loadAsync(url),
      );
      this._gltf.set(url, promise);
      promise.catch(() => this._gltf.delete(url));
    }
    return this._gltf.get(url);
  }

  /**
   * Carte d'environnement préfiltrée (PMREM), pour un objet à reflets. Aucun objet ne s'en sert depuis le
   * prisme de lumière en particules (plus de verre) ; gardée pour un modèle éventuel.
   * @param {string | null} [hdrUrl] HDRI facultative ; RoomEnvironment sinon
   * @returns {Promise<import('three').Texture>}
   */
  async environment(hdrUrl = null) {
    if (this._environment) return this._environment.texture;
    const pmrem = new PMREMGenerator(this.renderer);
    try {
      if (hdrUrl) {
        const { HDRLoader } = await import('three/addons/loaders/HDRLoader.js');
        const hdr = await new HDRLoader(this.manager).loadAsync(hdrUrl);
        hdr.mapping = EquirectangularReflectionMapping;
        this._environment = pmrem.fromEquirectangular(hdr);
        hdr.dispose();
      } else {
        const room = new RoomEnvironment();
        this._environment = pmrem.fromScene(room, 0.04);
        room.dispose();
      }
    } finally {
      pmrem.dispose();
    }
    return this._environment.texture;
  }

  /**
   * Oublie la carte d'environnement (contexte WebGL restauré : son contenu GPU est perdu, il faut la refaire).
   */
  resetEnvironment() {
    this._environment?.dispose();
    this._environment = null;
  }

  /** Libère tout ce qui a été chargé. */
  async dispose() {
    this.resetEnvironment();
    const loaded = await Promise.allSettled(this._gltf.values());
    for (const result of loaded) {
      if (result.status === 'fulfilled') disposeObject(result.value.scene);
    }
    this._gltf.clear();
    this._listeners.clear();
  }

  _setProgress(value) {
    this.progress = value;
    for (const listener of this._listeners) listener(value);
  }
}

/**
 * Libère géométries, matériaux et textures d'une hiérarchie d'objets.
 * @param {import('three').Object3D} root
 */
export function disposeObject(root) {
  root.traverse((object) => {
    const mesh = /** @type {any} */ (object);
    mesh.geometry?.dispose?.();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value && value.isTexture) value.dispose();
      }
      material.dispose();
    }
  });
}
