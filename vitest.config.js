// Configuration Vitest : tests unitaires de la logique du front (tests/front/), sans WebGL.
import { defineConfig } from 'vitest/config';
import glsl from 'vite-plugin-glsl';

export default defineConfig({
  // Les objets 3D importent leurs shaders : le plugin les transforme en chaînes (aucun WebGL dans les tests).
  plugins: [glsl()],
  // Même dossier public que vite.config.js : les imports `?url` de front/public (sons) se résolvent aussi en test.
  publicDir: 'front/public',
  test: {
    include: ['tests/front/**/*.test.js'],
    environment: 'jsdom',
  },
});
