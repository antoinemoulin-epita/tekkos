// Configuration Vitest : tests unitaires de la logique du front (tests/front/), sans WebGL.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/front/**/*.test.js'],
    environment: 'jsdom',
  },
});
