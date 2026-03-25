import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  css: {
    // Inline PostCSS config — prevents Vite from walking up to D:\postcss.config.mjs
    postcss: {
      plugins: [],
    },
  },
})
