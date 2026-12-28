import { defineConfig } from 'vite';

export default defineConfig({
  // Committed runtime assets (models, audio, portraits) live under assets/ and
  // are served at the site root (/models/..., /audio/..., /portraits/...).
  publicDir: 'assets',
  build: {
    chunkSizeWarningLimit: 800,
  },
});
