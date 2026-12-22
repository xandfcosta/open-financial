import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [tailwindcss()],
  // Copiados como estão para a raiz do site.
  publicDir: 'src/assets',
  // Nome novo a cada build: é o que faz o service worker trocar os arquivos em cache.
  define: { BUILD_ID: JSON.stringify(Date.now().toString(36)) },
  build: {
    target: 'es2022',
    modulePreload: false,
    rollupOptions: {
      input: {
        index: 'index.html',
        sw: 'src/sw.ts',
        client: 'src/client.ts',
        'drive-callback': 'src/drive-callback.ts',
        styles: 'src/app/styles.css',
      },
      output: {
        // O service worker precisa sair na raiz, com nome fixo, para controlar o site inteiro.
        entryFileNames: (chunk) => (chunk.name === 'sw' ? 'sw.js' : 'assets/[name].js'),
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
})
