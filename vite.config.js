// Configuration Vite pour un backend PHP (guide « Backend integration » de Vite 8).
// En dev : PHP (http://localhost:8080) charge les scripts depuis le serveur Vite (http://localhost:5173).
// En build : les fichiers vont dans public/build/ et PHP lit public/build/.vite/manifest.json.
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ command }) => ({
  // Entrée unique déclarée au niveau racine : elle sert au dev et au build.
  input: 'front/src/main.js',
  // En production, les URL des fichiers générés commencent par /build/.
  base: command === 'build' ? '/build/' : '/',
  // Assets servis tels quels (modèles 3D, sons, images), copiés dans public/build/.
  publicDir: 'front/public',
  plugins: [tailwindcss()],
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
    target: 'es2022',
  },
}));
