import { defineConfig } from 'vite'

// O service worker precisa sair na raiz, com nome fixo, para controlar o site inteiro.
export default defineConfig({
  build: {
    target: 'es2022',
    modulePreload: false,
    rollupOptions: {
      input: { index: 'index.html', sw: 'src/sw.ts', 'drive-callback': 'src/drive-callback.ts' },
      output: { entryFileNames: (c) => (c.name === 'sw' ? 'sw.js' : 'assets/[name].js') },
    },
  },
})
