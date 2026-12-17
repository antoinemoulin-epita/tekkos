# API vérifiées pour le front de la partie A

Vérification faite le 17 décembre 2026, avant toute installation.

Méthode :
- documentation via Context7 (identifiant de bibliothèque noté pour chaque point) ;
- versions via `npm view` ;
- quand Context7 était muet, ambigu ou non versionné, lecture du paquet publié (`npm pack`, extrait dans un dossier temporaire, rien d'installé dans le projet). Ces cas sont marqués « paquet ».

Node local : v24.12.0. Il convient à Vite 8 (Node 20.19 ou 22.12 et plus) et à pdfjs-dist 6 (Node 22.13 et plus).

---

## 1. Versions

| Bibliothèque | Version vérifiée | Paquet npm exact | Doc Context7 utilisée | Remarque |
|---|---|---|---|---|
| htmx | 2.0.11 | `htmx.org` | `/bigskysoftware/htmx` (v2.0.11, versionnée) | le tag `next` est htmx 4.0.2 : épingler `^2.0.11`. Le paquet `htmx` (sans `.org`) est un vieux paquet cassé |
| GSAP | 3.15.1 | `gsap` | `/websites/gsap`, `/greensock/gsap` | une 4.0.0-beta.6 existe : épingler `^3.15.1` |
| three.js | 0.187.0 | `three` | `/mrdoob/three.js` (branche dev, non versionnée) + paquet | voir la contrainte de postprocessing |
| postprocessing | 6.39.6 | `postprocessing` | `/websites/pmndrs_github_io_postprocessing_public` (doc v6) | dépendance pair `three >= 0.168.0 < 0.188.0`. La branche main du dépôt (`/pmndrs/postprocessing`) décrit la future v7 (`GeometryPass`) : ne pas la suivre |
| troika-three-text | 0.54.0 | `troika-three-text` | `/protectwise/troika` (main) | pair `three >= 0.125.0` |
| PDF.js | 6.5.438 | `pdfjs-dist` | `/mozilla/pdfjs-dist`, `/mozilla/pdf.js` (master) + paquet | la doc Context7 est en retard sur la v6 (voir section 3) |
| Vite | 8.4.4 | `vite` | `/vitejs/vite` (main) + paquet | Vite 8 utilise Rolldown |
| Tailwind CSS | 4.3.5 | `tailwindcss` + `@tailwindcss/vite` (4.3.5) | `/tailwindlabs/tailwindcss.com` | le plugin accepte `vite ^5.2 \|\| ^6 \|\| ^7 \|\| ^8` |
| Basecoat | 1.4.7 | `basecoat-css` | `/hunvreus/basecoat` | |
| Lenis | 1.3.31 | `lenis` | `/darkroomengineering/lenis` (doc 1.3.30) | l'ancien paquet `@studio-freight/lenis` (1.0.42) est obsolète |
| Howler | 2.2.4 | `howler` | `/goldfire/howler.js` | dernière publication : septembre 2023 |
| vite-plugin-glsl | 1.6.4 | `vite-plugin-glsl` | non interrogé | pair `vite >= 3.x`, `esbuild` optionnel : compatible Vite 8 |

---

## 2. Points confirmés

### 2.1 htmx 2 (`htmx.org` 2.0.11)

**hx-boost.** Sans autre attribut, un lien ou un formulaire boosté vise `body` en `innerHTML`. On peut tout changer sauf le déclencheur `click`. `hx-target`, `hx-select` et `hx-swap` s'héritent. La configuration du plan sur `body` est donc valide. Pour l'annuler sur un enfant : `hx-select="unset"`, `hx-boost="unset"` ou `hx-disinherit`.

**hx-preserve.** Garde un élément tel quel pendant un échange, s'il a un `id` stable. L'attribut ne s'hérite pas. Il marche aussi lors d'une restauration d'historique. Il ne convient pas aux `<input type="text">` (focus et curseur perdus). Il ne faut pas l'utiliser avec `hx-swap="none"`.

**htmx:afterSettle.** `detail.elt`, `detail.xhr`, `detail.target`, `detail.requestConfig`.

**htmx:historyRestore.** `detail.path`, `detail.cacheMiss`, `detail.serverResponse` (si le cache n'avait pas la page), `detail.item` (si le cache l'avait).

**Historique.** La capture et la restauration se font sur `body`, sauf si un élément porte `hx-history-elt`. Cet élément doit exister sur toutes les pages.

**Valeurs par défaut de la configuration (2.0.11) :**

| Option | Défaut | Commentaire |
|---|---|---|
| `allowEval` | `true` | à mettre à `false` : coupe les filtres d'événements, `hx-on:`, `hx-vals` et `hx-headers` en `js:` |
| `includeIndicatorStyles` | `true` | injecte une balise `<style>` en ligne : à mettre à `false` avec la CSP stricte |
| `selfRequestsOnly` | `true` | déjà le défaut en htmx 2 |
| `allowScriptTags` | `true` | exécute les `<script>` du contenu reçu |
| `historyCacheSize` | `10` | |
| `historyRestoreAsHxRequest` | `true` | la doc recommande `false` |
| `responseHandling` | 204 : pas d'échange ; 2xx et 3xx : échange ; 4xx et 5xx : pas d'échange, erreur | voir section 4 |

```html
<meta name="htmx-config"
      content='{"allowEval":false,"includeIndicatorStyles":false,"selfRequestsOnly":true,"historyRestoreAsHxRequest":false}'>
```

**Import.** Le paquet a pour `main` `dist/htmx.esm.js`, qui finit par `export default htmx` (paquet).

```js
import htmx from 'htmx.org';

document.addEventListener('htmx:configRequest', (event) => {
  const token = document.querySelector('meta[name="csrf-token"]')?.content;
  if (token) event.detail.headers['X-CSRF-Token'] = token;
});
```

### 2.2 GSAP 3 (`gsap` 3.15.1)

**Paquet unique.** Tous les plugins sont dans le paquet public `gsap`, gratuits, y compris pour un usage commercial (« merci à Webflow »). Le dépôt privé `npm.greensock.com` n'est plus maintenu ; il faut GSAP 3.13 ou plus. Licence : « Standard 'no charge' license » (champ `license` du paquet, texte complet sur gsap.com/standard-license, non relu ici).

Le paquet 3.15.1 contient bien `ScrollTrigger.js`, `SplitText.js`, `Flip.js`, `MorphSVGPlugin.js`, `CustomEase.js`, `DrawSVGPlugin.js` (paquet). Il contient aussi `ScrollSmoother.js`, une alternative à Lenis.

La doc conseille un module unique qui importe et enregistre les plugins, puis les réexporte :

```js
// front/src/sequences/gsap.js
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { Flip } from 'gsap/Flip';
import { CustomEase } from 'gsap/CustomEase';
import { MorphSVGPlugin } from 'gsap/MorphSVGPlugin';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';

gsap.registerPlugin(ScrollTrigger, SplitText, Flip, CustomEase, MorphSVGPlugin, DrawSVGPlugin);
export { gsap, ScrollTrigger, SplitText, Flip, CustomEase, MorphSVGPlugin, DrawSVGPlugin };
```

**SplitText, option `aria`.** Valeurs `"auto"` (défaut), `"hidden"`, `"none"`.
- `"auto"` : `aria-label` sur l'élément découpé (rempli avec son `textContent`) et `aria-hidden` sur chaque ligne, mot ou lettre. Les éléments imbriqués (liens) perdent leur sens pour les lecteurs d'écran.
- `"hidden"` : tout est masqué ; il faut alors une copie lisible par les lecteurs d'écran.
- `revert()` rétablit le HTML d'origine et appelle `kill()`.
- `autoSplit: true` redécoupe au chargement des polices et au changement de largeur ; les animations doivent alors être créées et renvoyées dans `onSplit()`.
- `mask: "lines"` (depuis 3.13) ajoute un conteneur `overflow: clip`.
- Compatible CSP : les styles des éléments créés passent par `el.style` (CSSOM), pas par un attribut `style` (paquet, `SplitText.js`).

```js
const split = SplitText.create(field, { type: 'chars', aria: 'auto' });
// ... animation des split.chars ...
split.revert();
```

**Nettoyage.** `gsap.context(fn)` puis `ctx.revert()`. La fonction peut renvoyer une fonction de nettoyage. `gsap.matchMedia()` accepte des conditions nommées, dont `"(prefers-reduced-motion: reduce)"`, et annule tout quand une condition change. `ScrollTrigger.refresh(true)` attend au moins une image (jusqu'à environ 200 ms) avant de recalculer.

**Ticker.** `gsap.ticker.add(fn)` : la fonction reçoit `time` (en secondes), `deltaTime` (en millisecondes) et `frame`. `lagSmoothing` est actif par défaut (seuil 500 ms, saut ramené à 33 ms). `gsap.ticker.lagSmoothing(0)` le coupe.

### 2.3 Lenis (`lenis` 1.3.31)

- `autoRaf` vaut `false` par défaut (tableau des réglages du README).
- Intégration officielle avec ScrollTrigger : Lenis prévient ScrollTrigger à chaque défilement, et le ticker de GSAP fait avancer Lenis.
- La feuille `lenis/dist/lenis.css` est « toujours à importer ». Son absence est la première cause de panne.
- Options utiles : `lerp` (0,1), `duration` et `easing` (passent en mode temporel), `smoothWheel` (vrai), `syncTouch` (faux, instable sur iOS avant 16), `anchors`, `prevent`, `allowNestedScroll`, `autoResize` (vrai, par ResizeObserver), `stopInertiaOnNavigate`.
- `respectReducedMotion` vaut `true` : avec mouvement réduit, Lenis ne lisse plus et `scrollTo` devient instantané. `lenis.prefersReducedMotion` expose la préférence.
- Méthodes : `scrollTo(cible, { offset, duration, immediate, lock, force, onComplete })`, `start()`, `stop()`, `resize()`, `reset()`, `destroy()`.

```js
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { gsap, ScrollTrigger } from './gsap.js';

const lenis = new Lenis({ autoRaf: false });
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((time) => lenis.raf(time * 1000)); // GSAP donne des secondes, Lenis veut des ms
gsap.ticker.lagSmoothing(0);
```

### 2.4 three.js (`three` 0.187.0)

**MeshPhysicalMaterial.** `transmission`, `thickness` (0 : paroi fine), `ior` (1,0 à 2,333, défaut 1,5), `dispersion` (défaut 0), `attenuationColor`, `attenuationDistance` (défaut Infinity), `roughness`. La dispersion existe bien en 0.187 (paquet, `MeshPhysicalMaterial.js`). Elle multiplie par 3 l'échantillonnage de la transmission (une réfraction par canal).

```js
const glass = new THREE.MeshPhysicalMaterial({
  transmission: 1, thickness: 0.6, ior: 1.5, dispersion: 0.3, roughness: 0.02,
});
```

**Mise à jour partielle d'attributs.** `addUpdateRange(start, count)` compte en éléments du tableau, pas en sommets. Les plages s'appliquent au prochain envoi déclenché par `needsUpdate = true`, puis le moteur les vide lui-même (`clearUpdateRanges()`). Les plages voisines sont fusionnées. L'ancienne propriété `updateRange` n'existe plus en 0.187 (paquet).

```js
const color = geometry.getAttribute('aColor');
color.setUsage(THREE.DynamicDrawUsage);
color.addUpdateRange(starIndex * 3, 3);
color.needsUpdate = true;
```

**MeshSurfaceSampler.**

```js
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';

const sampler = new MeshSurfaceSampler(logoMesh).build(); // setWeightAttribute(nom) en option, avant build()
const p = new THREE.Vector3();
for (let i = 0; i < count; i++) { sampler.sample(p); positions.set([p.x, p.y, p.z], i * 3); }
```

**GLTFLoader et MeshoptDecoder.**

```js
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
```

Les deux chemins `three/addons/*` et `three/examples/jsm/*` existent dans la table `exports` du paquet. `three/addons/*` est celui de la doc actuelle.

**Autres points.**
- `RGBELoader` est renommé `HDRLoader` depuis r180. L'ancien nom affiche un avertissement.
- `renderer.compileAsync(scene, camera)` est conseillé plutôt que `compile()` (extension `KHR_parallel_shader_compile`).
- `Timer` (dans `three`) remplace `Clock`. `timer.connect(document)` évite les gros écarts quand l'onglet est caché.

```js
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
const env = await new HDRLoader().loadAsync(url);
env.mapping = THREE.EquirectangularReflectionMapping;
```

### 2.5 postprocessing (`postprocessing` 6.39.6)

**Tone mapping.** Avec postprocessing, `renderer.toneMapping` reste à `NoToneMapping` (le défaut). On active des tampons haute précision. On place un `ToneMappingEffect` à la fin de la chaîne. Sinon les couleurs sont ramenées à [0, 1] dès le début. Le mode par défaut de `ToneMappingEffect` est `ToneMappingMode.AGX` en 6.39.

**Renderer conseillé :** `powerPreference: "high-performance"`, `antialias: false` (l'anticrénelage du canvas ne sert à rien dans une chaîne de post-traitement), `stencil: false`, `depth: false`.

**EffectComposer.**
- `frameBufferType: HalfFloatType` : tampons haute précision, moins de bandes dans les scènes sombres ; conseillé sur ordinateur.
- `multisampling` : MSAA en WebGL2.

**BloomEffect.** Défauts : `luminanceThreshold: 1.0`, `luminanceSmoothing: 0.03`, `mipmapBlur: true`, `intensity: 1.0`, `radius: 0.85`, `levels: 8`. `kernelSize` et `resolutionScale` sont dépréciés.

**ChromaticAberrationEffect.** Défauts : `offset` `Vector2(1e-3, 5e-4)`, `radialModulation: false`, `modulationOffset: 0.15`.

**Règle des passes.** Un seul effet de convolution par `EffectPass`, sinon l'erreur « Convolution effects cannot be merged ». Dans le paquet 6.39.6 :
- `ChromaticAberrationEffect` et `SMAAEffect` sont des convolutions ;
- `BloomEffect`, `NoiseEffect`, `VignetteEffect` et `ToneMappingEffect` peuvent partager une passe.

Un effet qui transforme les UV ne peut pas non plus partager une passe avec une convolution.

```js
import { HalfFloatType, NoToneMapping, WebGLRenderer } from 'three';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, ChromaticAberrationEffect,
  NoiseEffect, VignetteEffect, ToneMappingEffect, ToneMappingMode,
} from 'postprocessing';

const renderer = new WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false, stencil: false, depth: false });
renderer.toneMapping = NoToneMapping; // le défaut : ne pas le changer
const composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType, multisampling: 4 });
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new EffectPass(camera, new BloomEffect({ mipmapBlur: true })));
composer.addPass(new EffectPass(camera, new ChromaticAberrationEffect())); // convolution : passe à part
composer.addPass(new EffectPass(camera, new NoiseEffect(), new VignetteEffect(), new ToneMappingEffect({ mode: ToneMappingMode.AGX })));
gsap.ticker.add((time, deltaMs) => composer.render(deltaMs / 1000));
```

L'ordre exact des passes et leur réglage se valident dans fx-lab.

### 2.6 troika-three-text (`troika-three-text` 0.54.0)

- `Text` est un `Mesh`. On règle ses propriétés (`text`, `font`, `fontSize`, `color`, `anchorX`, `anchorY`, `outlineWidth`, `sdfGlyphSize` (défaut 64)...), puis on appelle `sync()`. Sans appel, la synchronisation se fait au rendu suivant. `sync(callback)` prévient quand c'est fini.
- Il faut appeler `dispose()` après `scene.remove(text)`, sinon la mémoire fuit.
- `preloadFont({ font, characters }, callback)` prépare les glyphes à l'avance.
- `material` est remplacé par un matériau dérivé. Il faut donc modifier `text.material`, pas l'objet d'origine.
- `BatchedText` regroupe plusieurs `Text` en un seul appel de dessin. Il existe dans le code source ; sa doc est sommaire.
- **CSP :** le worker de troika reçoit des fonctions sous forme de texte et les réévalue. Une CSP stricte le bloque. La doc dit d'appeler `configureTextBuilder({ useWorker: false })` avant de créer le premier `Text`. Le calcul reste asynchrone, sur le fil principal.
- **Police :** formats `.ttf`, `.otf`, `.woff` ; **`.woff2` non géré**. Par défaut, la police est Roboto, chargée depuis le CDN de Google Fonts. Les polices de secours Unicode viennent de jsDelivr (`unicodeFontsURL` pour les héberger soi-même ; le jeu complet pèse près de 300 Mo).

```js
import { Text, configureTextBuilder } from 'troika-three-text';
import monoUrl from '../../public/fonts/JetBrainsMono-Regular.woff?url'; // chemin à définir, police auto-hébergée

configureTextBuilder({ useWorker: false }); // une fois, avant tout Text

const label = new Text();
label.font = monoUrl;
label.text = '0,43';
label.fontSize = 0.18;
label.anchorX = 'center';
label.sync();
// démontage
scene.remove(label);
label.dispose();
```

### 2.7 PDF.js (`pdfjs-dist` 6.5.438)

**Fichiers du paquet.** `build/pdf.mjs` (le `main`), `build/pdf.worker.mjs`, `build/pdf.worker.min.mjs`, plus une variante `legacy/build/`. Le paquet n'a pas de table `exports` : l'import profond `pdfjs-dist/build/pdf.worker.min.mjs?url` marche (paquet).

**Worker.** `GlobalWorkerOptions.workerSrc` (chemin du worker) ou `GlobalWorkerOptions.workerPort` (un `Worker` déjà créé, prioritaire). Côté Vite, le suffixe `?url` renvoie l'URL publique du fichier, copié dans le build sur notre domaine.

**Rendu.** En v6, `page.render()` attend `canvas`. `canvasContext` n'est gardé que pour la compatibilité (types du paquet).

```js
// front/src/objects/PdfPage.js, chargé par import() seulement à l'ouverture d'une source
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const pdf = await pdfjs.getDocument({ url: fileUrl, useWasm: false }).promise;
const page = await pdf.getPage(n);
const viewport = page.getViewport({ scale: 1.5 });
await page.render({ canvas, viewport }).promise;
const { items } = await page.getTextContent(); // items[i].str, .transform, .width, .height, .hasEOL
```

`useWasm` vaut `true` par défaut en v6. Voir la section 3 pour `isEvalSupported` et WebAssembly.

### 2.8 Vite (`vite` 8.4.4)

**Manifest.** `build.manifest: true` écrit `.vite/manifest.json` dans `build.outDir`. Une chaîne de caractères change ce chemin.

**Entrée.** En Vite 8, `build.rollupOptions` est un alias déprécié de `build.rolldownOptions`. La doc recommande l'option de premier niveau `input`, utilisée aussi en dev. Elle existe dans les types de 8.4.4 (paquet).

**server.origin.** Définit l'origine des URL d'assets générées en dev. Le guide d'intégration à un backend donne deux solutions pour que les assets se chargent : proxy des fichiers statiques vers Vite, ou `server.origin`.

**server.cors.** Le défaut accepte `localhost`, `127.0.0.1` et `::1` sur tout port, donc `http://localhost:8080`. `cors: true` est déconseillé (n'importe quel site pourrait lire le code).

**publicDir.** Servi à la racine en dev, copié tel quel à la racine de `outDir` au build. On le référence par un chemin absolu.

**Worker.** `new Worker(new URL('./w.js', import.meta.url))` est géré au build.

```js
// vite.config.js (à adapter au prompt 03a)
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/build/' : '/',
  publicDir: 'front/public',
  input: 'front/src/main.js',
  plugins: [tailwindcss()],
  server: { origin: 'http://localhost:5173' }, // cors : le défaut couvre http://localhost:8080
  build: { outDir: 'public/build', emptyOutDir: true, manifest: true },
}));
```

**Format du manifest.** Chaque entrée suit `ManifestChunk` : `file`, `src`, `name`, `isEntry`, `isDynamicEntry`, `imports`, `dynamicImports`, `css`, `assets`, `isWorker`, `isWorkerEntry`.
- Clé d'une entrée : son chemin source depuis la racine (`front/src/main.js`).
- Clé d'un morceau partagé : `_` suivi du nom du fichier généré.

Ordre conseillé pour le PHP :
1. un `<link rel="stylesheet">` par fichier de `css` de l'entrée ;
2. la même chose, récursivement, pour les `imports` ;
3. un `<script type="module">` pour `file` ;
4. en option, un `modulepreload` par import.

En dev, on charge `http://localhost:5173/@vite/client` puis l'entrée.

```json
{
  "front/src/main.js": {
    "file": "assets/main-AbC123.js",
    "src": "front/src/main.js",
    "isEntry": true,
    "imports": ["_vendor-XyZ.js"],
    "dynamicImports": ["front/src/world/World.js"],
    "css": ["assets/main-Def456.css"]
  }
}
```

### 2.9 Tailwind CSS 4 avec Vite (`tailwindcss` et `@tailwindcss/vite` 4.3.5)

- Plugin : `import tailwindcss from '@tailwindcss/vite'`, puis `plugins: [tailwindcss()]`.
- Feuille principale : `@import "tailwindcss";`.
- Détection automatique des classes à partir du **dossier courant**. Elle ignore ce que liste `.gitignore` et les fichiers binaires.
- `@import "tailwindcss" source("../chemin")` fixe la base. `source(none)` coupe la détection automatique. `@source "chemin"` ajoute un dossier. `@source not "chemin"` en retire un. Les chemins sont relatifs à la feuille.
- `@theme { --color-x: ...; --font-y: ...; }` crée les utilitaires `bg-x`, `text-x`, `font-y`. `@theme inline` sert quand la valeur pointe vers une autre variable CSS.

```css
/* front/src/styles/app.css */
@import "tailwindcss" source(none);
@import "basecoat-css";
@source "../../../templates";
@source "../../../public";
@source not "../../../public/build";
@source "../";

@theme inline {
  --color-void: var(--c-void);
  --color-surface: var(--c-surface);
  --color-answer: var(--c-answer);
}
```

### 2.10 Basecoat (`basecoat-css` 1.4.7)

**CSS.** `@import "tailwindcss";` puis `@import "basecoat-css";`. Le bundle par défaut est le style « Vega ». D'autres styles existent : `basecoat-css/nova`, `maia`, `lyra`, `mira`, `luma`, `sera`, `rhea`. On peut aussi partir d'une base sans style : `basecoat-css/base`. Basecoat est construit pour Tailwind 4.

**JS.** `import "basecoat-css/all";` charge tout. Chaque composant peut aussi être importé seul (`basecoat-css/basecoat` pour le cœur, puis `basecoat-css/dropdown-menu`, `basecoat-css/tabs`...).

**Cycle de vie.**
- Un `MutationObserver` posé sur `body` initialise les composants ajoutés et détruit ceux qui sont retirés. Les échanges htmx sont donc pris en charge.
- `basecoat.initAll({ force: true })` réinitialise les composants restaurés depuis un cache.

**Thème.**
- Variables de style shadcn : `--background`, `--foreground`, `--primary`, `--muted`, `--border`, `--input`, `--ring`...
- Elles sont définies sur `:root` (clair) et `.dark` (sombre). On les redéfinit après l'import de Basecoat.
- `basecoat.theme` lit et pose la classe `dark` sur `<html>`.

**Composants (feuilles CSS du paquet) :** accordion, alert, attachment, avatar, badge, breadcrumb, bubble, button, button-group, calendar, card, carousel, chart, checkbox, code-block, collapsible, combobox, command, context-menu, dialog, drawer, dropdown-menu, empty, field, form, hover-card, input, input-group, input-otp, item, kbd, label, marker, menubar, message, native-select, navigation-menu, popover, progress, questionnaire, radio, range, resizable, scrollbar, select, sheet, shimmer, sidebar, skeleton, switch, table, tabs, textarea, toast, tooltip, trace.

Composants avec JS : accordion, carousel, chart, code-block, combobox, command, context-menu, date-picker, drawer, dropdown-menu, input-otp, menubar, navigation-menu, popover, range, resizable, select, sidebar, tabs, toast. La boîte de dialogue repose sur `<dialog>` natif et `showModal()`.

```js
import 'basecoat-css/all';

// éléments restaurés depuis le cache d'historique htmx : déjà marqués « initialisés »
document.addEventListener('htmx:historyRestore', () => window.basecoat?.initAll({ force: true }));
```

### 2.11 Howler (`howler` 2.2.4)

**Options de `Howl`.**
- `src` : tableau par ordre de préférence.
- `sprite` : `{ nom: [début_ms, durée_ms, boucle?] }`.
- `volume`, `loop`, `preload`, `html5` (pour les longs fichiers), `pool`, `format`, `xhr`.

**Lecture.** `play(nomOuId)` renvoie un identifiant de son. `fade(de, à, durée_ms, id?)`. `Howler.mute(bool)` coupe tout.

**Chargement.** En Web Audio, les fichiers sont chargés par XHR (`connect-src 'self'` suffit).

**Déverrouillage.** Le navigateur bloque l'audio jusqu'à une interaction. Howler tente de le débloquer seul au premier `touchend` (`Howler.autoUnlock = false` pour couper). Les événements `playerror` et `unlock` permettent de relancer un son.

```js
import { Howl, Howler } from 'howler'; // le paquet est en CommonJS : import nommé via l'interop de Vite, à vérifier au build

const sfx = new Howl({
  src: ['/build/audio/tekkos.webm', '/build/audio/tekkos.mp3'],
  sprite: { probe: [0, 900], shock: [1000, 1400], ambience: [3000, 20000, true] },
});
Howler.mute(!soundEnabled);
sfx.play('probe');
```

---

## 3. Hypothèses de THE_PLAN fausses ou obsolètes

Chaque entrée : citation courte, ce qui est vrai, source. Quelques entrées viennent des prompts ou des règles qui reprennent le plan ; leur fichier est indiqué.

### 3.1 Le canvas n'est pas protégé lors du retour arrière

- **Plan (§4.5)** : « Le canvas `#world` est hors de `#page` : htmx ne le remplace jamais. »
- **Vrai** : c'est juste pour la navigation boostée (cible `#page`). C'est faux pour l'historique. Sans `hx-history-elt`, htmx capture et restaure **`body`** en `innerHTML`. Au retour arrière ou avant, le canvas vivant est remplacé par une copie vide. Si la page n'est pas en cache, la page complète renvoyée par le serveur remplace le contenu de `body`. Le monde est perdu dans les deux cas.
- **Correction** : `hx-history-elt` sur un conteneur de `#page`, présent sur toutes les pages, et le canvas hors de ce conteneur. En cas de cache manquant, htmx 2.0.11 extrait l'élément `[hx-history-elt]` de la réponse (paquet, `swap()`). Autre option : `hx-preserve` avec un `id` sur le canvas.
- **Piège** : la restauration remplace l'**intérieur** de l'élément d'historique. Si `hx-history-elt` est posé sur `#page` lui-même, son attribut `data-page` n'est pas restauré. Il faut donc un conteneur.

```html
<body hx-boost="true" hx-target="#page" hx-select="#page" hx-swap="outerHTML">
  <canvas id="world" aria-hidden="true"></canvas>
  <div id="app" hx-history-elt>
    <main id="page" data-page="dashboard">...</main>
  </div>
</body>
```

- **Source** : Context7 `/bigskysoftware/htmx` v2.0.11 (hx-boost, hx-history-elt, History Support) ; code de `htmx.org` 2.0.11 (`restoreHistory`, `loadHistoryFromServer`).

### 3.2 Double montage des contrôleurs de page

- **Plan (§4.5)** : « `bridge/pages.js` écoute `htmx:afterSettle` (et `htmx:historyRestore`) ».
- **Vrai** : en 2.0.11, la restauration passe par le même `swap()` que les requêtes. `htmx:afterSettle` est émis (délai 0) **avant** `htmx:historyRestore`. Écouter les deux sans garde monte deux fois le contrôleur, donc deux timelines et deux `ScrollTrigger`.
- **Correction** : rendre le montage idempotent (comparer l'élément `#page` courant au dernier monté).

```js
let mountedPage = null;
function mountCurrentPage() {
  const page = document.getElementById('page');
  if (!page || page === mountedPage) return;
  mountedPage = page;
  // démonter le précédent (ctx.revert()), monter le suivant selon page.dataset.page
}
document.addEventListener('htmx:afterSettle', mountCurrentPage);
document.addEventListener('htmx:historyRestore', mountCurrentPage);
```

- **Source** : code de `htmx.org` 2.0.11 (`dist/htmx.esm.js`, `restoreHistory` puis `swap` puis `doSettle`). Context7 décrit les deux événements mais pas leur ordre.

### 3.3 `isEvalSupported: false` n'existe plus dans PDF.js 6

- **Plan (§4.7)** : « PDF.js : `isEvalSupported: false` » (repris dans `docs/prompts/05c`, `.claude/agents/security-reviewer.md`).
- **Vrai** : dans `pdfjs-dist` 6.5.438, l'option a disparu des types (`types/src/display/api.d.ts`). Le worker ne contient plus de `new Function(`. Le risque que l'option couvrait n'existe plus. La passer est sans effet. Le contrôle de sécurité doit viser autre chose : le worker servi par notre domaine, et WebAssembly (3.5).
- **Source** : Context7 `/mozilla/pdfjs-dist` liste encore `isEvalSupported` (défaut `true`). C'est une doc « master » non versionnée, **en retard sur la v6**. Le paquet 6.5.438 fait foi.

### 3.4 Le worker de troika ne passe pas avec la CSP stricte

- **Prompt 04** : « aucune violation (le worker de troika passe par blob:) ».
- **Vrai** : le README de troika dit qu'une CSP restrictive bloque la création de son worker, parce qu'il évalue des fonctions reçues sous forme de texte. `worker-src blob:` ne suffit pas. Il faudrait `'unsafe-eval'`, que la CSP du plan interdit.
- **Correction** : `configureTextBuilder({ useWorker: false })` avant le premier `Text`. `blob:` dans `worker-src` devient alors inutile pour troika.
- **Même source, deux autres points :**
  - la police par défaut vient du CDN de Google Fonts : il faut une police auto-hébergée en `.woff`, `.ttf` ou `.otf` (pas `.woff2`) ;
  - un caractère absent de la police déclenche un téléchargement depuis jsDelivr, ce qui viole `connect-src 'self'`. C'est un risque pour les noms de documents (M10), écrits par l'utilisateur.
- **Source** : Context7 `/protectwise/troika` (README de troika-three-text, « Disabling web worker », `font`, « Unicode Fallback Fonts » ; README de troika-worker-utils).

### 3.5 Les GLB compressés en meshopt ne se chargent pas avec `script-src 'self'`

- **Plan (§4.3, §4.7) et ASSETS.md** : GLB compressés avec `--compress meshopt`, CSP `script-src 'self'`.
- **Vrai** : `MeshoptDecoder` (three 0.187, `examples/jsm/libs/meshopt_decoder.module.js`) appelle `WebAssembly.instantiate`, sur le fil principal ou dans des workers `blob:`. Sous CSP, la compilation WebAssembly demande `'wasm-unsafe-eval'` dans `script-src` (règle de la CSP, pas de three).
- **Choix** :
  1. ajouter `'wasm-unsafe-eval'` à `script-src` (autorise WebAssembly, pas `eval` du JS) ;
  2. ne pas utiliser meshopt : quantification seule, sans décodeur.
- **Même question pour PDF.js 6** : `useWasm` vaut `true` par défaut (décodeurs JBIG2, OpenJPEG, QCMS). Pour des PDF texte, mettre `useWasm: false` est le plus simple. Le paquet contient des replis JS (`*_nowasm_fallback.js`).
- **Source** : code de `three` 0.187.0 et de `pdfjs-dist` 6.5.438 (paquets). Context7 ne parle pas de CSP pour ces deux points. **À confirmer** par le test du site construit avec la CSP stricte.

### 3.6 Les URL d'assets en dev

- **Plan P1-01 (§7) et prompt 04** : « `import.meta.env.BASE_URL` pour les URL d'assets ».
- **Vrai** : `BASE_URL` est un chemin (`/` en dev, `/build/` au build), pas une origine. En dev, le HTML vient d'Apache (`:8080`) alors que Vite sert `front/public` (`:5173`). `fetch(BASE_URL + 'models/prism.glb')` part vers Apache et échoue.
- **Correction**, selon la doc Vite : `server.origin` pointé sur le serveur Vite, et assets importés (`import url from './prism.glb?url'`), réécrits par Vite. Autre solution : un proxy des chemins d'assets vers Vite. `BASE_URL` seul ne marche qu'au build.
- **Source** : Context7 `/vitejs/vite` (Backend Integration, `server.origin`, The public Directory).

### 3.7 Points du plan qui restent vrais mais qu'il faut préciser

| Citation | Précision | Source |
|---|---|---|
| §4.5 « `selfRequestsOnly: true` » | c'est déjà le défaut en htmx 2 ; le garder pour la lisibilité | C7 htmx v2.0.11 |
| §4.3 « postprocessing (pmndrs) » | pair `three < 0.188.0` : épingler `three` à `~0.187.0` jusqu'à la prochaine version de postprocessing | `npm view` |
| §4.3 « htmx 2 » | htmx 4 est sur le tag `next` : épingler `^2.0.11` | `npm view` |
| §4.8 « compilés avant la première séquence (`renderer.compile`) » | préférer `renderer.compileAsync(scene, camera)` | C7 three.js |
| Prompt 04 « HDRI (RGBE ou HDR selon la version de three) » | `HDRLoader` depuis r180 ; `RGBELoader` est déprécié | C7 three.js (guide de migration 179 vers 180) |
| Prompt 04 « dispersion si la version la gère » | elle est gérée en 0.187 | paquet three |
| `.claude/rules/three-webgl.md` « tone mapping ... dans le composer : vérifier » | confirmé : `NoToneMapping` sur le renderer, `ToneMappingEffect` en fin de chaîne, `HalfFloatType` | C7 postprocessing v6 |
| `.claude/rules/three-webgl.md` « `addUpdateRange` ou équivalent » | `addUpdateRange(start, count)` en éléments ; plages vidées après envoi ; `updateRange` n'existe plus | C7 three.js + paquet |
| ASSETS.md « `three/examples/jsm/libs/meshopt_decoder.module.js` » | toujours valide ; la doc utilise `three/addons/libs/...` | `exports` du paquet three |
| Prompt 03a « vite.config.js (entrée front/src/main.js...) » | Vite 8 : option `input` de premier niveau ; `rollupOptions` déprécié au profit de `rolldownOptions` | C7 Vite + types 8.4.4 |

---

## 4. Points absents du plan, à ajouter

1. **Erreurs htmx non affichées.** Par défaut, htmx n'échange pas les réponses 4xx et 5xx. Une navigation boostée qui reçoit la page humaine 404, 419 ou 429 (P0-15) n'affiche rien. Il faut une règle `responseHandling` (ou `htmx:beforeSwap`) qui échange ces codes. *Source : C7 htmx, QUIRKS et Response Handling.*

   ```json
   {"responseHandling":[{"code":"204","swap":false},{"code":"[23]..","swap":true},{"code":"(403|404|419|422|429|500)","swap":true,"error":false},{"code":"[45]..","swap":false,"error":true},{"code":"...","swap":false}]}
   ```

   Le motif des codes est une expression rationnelle. Le format exact est à tester.
2. **Cache d'historique.** La doc htmx parle de `localStorage`. Le code 2.0.11 utilise `sessionStorage` (clé `htmx-history-cache`). Les pages en cache contiennent des données privées (documents, réponses). Pour les pages sensibles : `hx-history="false"`, ou `historyCacheSize: 0`. *Source : C7 htmx (hx-history) + paquet.*
3. **Basecoat et CSP.** Les exemples de la doc utilisent `onclick="..."` en ligne (ouverture des `<dialog>`). La CSP `script-src 'self'` les bloque. Il faut des écouteurs délégués dans `ui/` (par exemple `data-dialog-open="id"`). *Source : C7 Basecoat (dialog).*
4. **Basecoat et historique htmx.** Après une restauration, appeler `basecoat.initAll({ force: true })`. *Source : C7 Basecoat (JavaScript Lifecycle).*
5. **Thème sombre unique avec Basecoat.** Poser `class="dark"` sur `<html>`, ou redéfinir les variables de Basecoat sur `:root` à partir de la palette §3.2. *Source : C7 Basecoat (Customization, basecoat.theme).*
6. **`gsap.ticker.lagSmoothing(0)`**, demandé par Lenis, s'applique à toutes les animations GSAP. Après une longue image (compilation de shaders, onglet caché), les timelines sautent au lieu de ralentir. C'est cohérent avec la règle des 800 ms, mais à savoir pour fx-lab. *Source : C7 GSAP (ticker) et Lenis.*
7. **CSP en build.** Si troika passe sur le fil principal et PDF.js charge son worker depuis `/build/assets/`, `worker-src 'self'` suffit. `blob:` ne reste utile que pour MeshoptDecoder en mode workers (`useWorkers`), qu'on peut ne pas activer.
8. **Tailwind et PHP.** Les classes construites en PHP (`'bg-' . $type`) ne sont pas détectées. Écrire les noms complets dans les gabarits. *Source : C7 Tailwind (Detecting classes).*

---

## 5. Ce qui n'a pas été vérifié

- Le texte complet de la licence GSAP (seuls le README et le champ `license` ont été lus).
- Le comportement exact de Howler au déverrouillage et la création de l'`AudioContext`. Le README parle de `touchend` ; un avertissement de Chrome en console est possible si l'`AudioContext` est créé avant une interaction. À tester avec le bouton « Son ».
- Le JS de Basecoat sous CSP stricte (positionnement des popovers). À tester en build.
- L'ordre idéal entre SMAA, aberration chromatique et tone mapping. Il dépend du rendu voulu (fx-lab).
- Les docs Context7 de three.js, Vite, troika et postprocessing (dépôt) ne sont pas versionnées : elles décrivent la branche principale. Les points sensibles ont été recoupés dans les paquets publiés (three 0.187.0, vite 8.4.4, postprocessing 6.39.6, pdfjs-dist 6.5.438, htmx.org 2.0.11, gsap 3.15.1).
