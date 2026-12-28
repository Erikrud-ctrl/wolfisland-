import { defineConfig } from 'vite'

// Relativ bas så att spelet fungerar under valfri adress, t.ex. GitHub Pages.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 4000 },
})
