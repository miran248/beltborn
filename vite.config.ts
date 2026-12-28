import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages serves this project site under /beltborn/, so the production
  // build in CI (GITHUB_ACTIONS set) uses /beltborn/ as Vite's base; local dev
  // and local builds keep / at the site root. Runtime asset URLs go through
  // assetUrl() in src/presentation/assets.ts, which resolves against BASE_URL.
  base: process.env.GITHUB_ACTIONS ? '/beltborn/' : '/',
  // Committed runtime assets (models, audio, portraits) live under assets/ and
  // are served at /models/..., /audio/..., /portraits/... under the Vite base.
  publicDir: 'assets',
  build: {
    chunkSizeWarningLimit: 800,
  },
});
