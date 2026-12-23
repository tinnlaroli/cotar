import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const PUBLIC_FILES = ['/logo.svg', '/manifest.webmanifest', '/icons/192.png'];

/** Genera sw.js con la lista exacta de archivos compilados; cambia de versión solo si algo cambió. */
const serviceWorker = (): Plugin => ({
  name: 'cotar-sw', apply: 'build', enforce: 'post',
  generateBundle(_options, bundle) {
    const source = readFileSync(new URL('./sw.js', import.meta.url), 'utf8');
    const hash = createHash('sha256').update(source);
    for (const name of Object.keys(bundle).sort()) {
      const file = bundle[name]!;
      hash.update(name).update(file.type === 'chunk' ? file.code : file.source);
    }
    // El español solo usa los alfabetos latinos; los demás se piden si hicieran falta.
    const files = ['/', ...PUBLIC_FILES, ...Object.keys(bundle)
      .filter((f) => /\.(js|css|woff2)$/.test(f) && !/cyrillic|greek|vietnamese/.test(f)).map((f) => `/${f}`)];
    this.emitFile({
      type: 'asset', fileName: 'sw.js',
      source: source.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files)),
    });
  },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
  // La CSP no admite data: en fuentes ni imágenes.
  build: { assetsInlineLimit: 0 },
});
