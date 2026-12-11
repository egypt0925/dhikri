import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' + outDir 'docs' so GitHub Pages can serve the built app from /docs
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'docs',
  },
});
