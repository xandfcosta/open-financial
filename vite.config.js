import { execFileSync } from 'node:child_process'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const builtAt = Date.now()
// O id muda a cada build: é o que faz o service worker trocar os arquivos em cache.
const version = { id: builtAt.toString(36), builtAt, commit: currentCommit() }

function currentCommit() {
  try {
    return execFileSync('git', ['describe', '--always', '--exclude=*', '--dirty= com mudanças'], {
      encoding: 'utf8',
    }).trim()
  } catch {
    return 'commit desconhecido'
  }
}

/** Publica a versão ao lado do app, para o que está instalado saber se ficou para trás. */
const publishVersion = {
  name: 'publish-version',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(version) })
  },
}

export default defineConfig({
  plugins: [tailwindcss(), publishVersion],
  // Copiados como estão para a raiz do site.
  publicDir: 'src/assets',
  define: { APP_VERSION: JSON.stringify(version) },
  build: {
    target: 'es2022',
    modulePreload: false,
    rollupOptions: {
      // Já está pronto em src/assets, e a página inteira precisa usar a mesma cópia dele.
      external: ['/datastar-rocket.js'],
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
