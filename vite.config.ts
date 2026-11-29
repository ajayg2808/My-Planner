import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base keeps the build portable: works on GitHub Pages project sites,
// user sites, and when opened from any sub-path.
export default defineConfig({
  base: './',
  plugins: [react()],
  // The repository lives behind a directory junction; without this Vite resolves
  // sources to the link target and cannot find them during dev.
  resolve: {
    preserveSymlinks: true,
  },
  server: {
    watch: {
      ignored: ['**/data/*.csv'],
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
