import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Chemins relatifs : le site fonctionne aussi bien sur GitHub Pages
  // (https://<user>.github.io/trackshot/) qu'à la racine d'un serveur.
  base: './',
  // Three.js pèse ~500 ko : c'est normal, on relève le seuil d'alerte.
  build: { chunkSizeWarningLimit: 800 },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
