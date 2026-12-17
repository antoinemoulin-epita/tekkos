// Configuration Vite pour un backend PHP (guide « Backend integration » de Vite 8).
// En dev : PHP (http://localhost:8080) charge les scripts depuis le serveur Vite (http://localhost:5173).
// En build : les fichiers vont dans public/build/ et PHP lit public/build/.vite/manifest.json.
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import glsl from 'vite-plugin-glsl';

export default defineConfig(({ command }) => ({
  // Entrée unique déclarée au niveau racine : elle sert au dev et au build.
  input: 'front/src/main.js',
  // En production, les URL des fichiers générés commencent par /build/.
  base: command === 'build' ? '/build/' : '/',
  // Assets servis tels quels (modèles 3D, sons, images), copiés dans public/build/.
  publicDir: 'front/public',
  // Shaders .glsl importés comme chaînes, avec #include "chunks/…" (les #include <…> de three restent intacts).
  plugins: [tailwindcss(), glsl()],
  server: {
    port: 5173,
    strictPort: true,
    // Les URL d'assets générées en dev pointent vers le serveur Vite, pas vers PHP.
    origin: 'http://localhost:5173',
    cors: { origin: 'http://localhost:8080' },
  },
  build: {
    outDir: 'public/build',
    emptyOutDir: true,
    manifest: true,
    // Aucun fichier intégré en data: (polices comprises) : la CSP stricte n'autorise que 'self'.
    assetsInlineLimit: 0,
    // Le morceau du monde (three, postprocessing, gsap) dépasse 500 Ko minifié ; il est chargé à part, après
    // le premier affichage. Budget THE_PLAN §4.8 : 600 Ko gzip. On garde une alerte au-delà de 1 Mo minifié.
    chunkSizeWarningLimit: 1000,
    target: 'es2022',
  },
}));
