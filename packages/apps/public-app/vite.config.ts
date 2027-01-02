import fs from 'fs';

import { defineConfig, type Plugin, type Rollup } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const hostConfig = {
  host: 'dev.dotyou.cloud',
  port: 3000,
};

/** In kB, minified, without the reader of articles, which a page fetches after this. Look for what came along before raising it */
const MAX_FIRST_LOAD = 1100;

const firstLoad = (): Plugin => ({
  name: 'first-load',
  apply: 'build',
  generateBundle(_, bundle) {
    const chunksOf = (name: string, chunks = new Set<Rollup.OutputChunk>()) => {
      const chunk = bundle[name];
      if (chunk?.type !== 'chunk' || chunks.has(chunk)) return chunks;
      chunks.add(chunk);
      chunk.imports.forEach((other) => chunksOf(other, chunks));
      return chunks;
    };

    let pages = 0;
    for (const entry of Object.values(bundle)) {
      if (entry.type !== 'chunk' || !entry.isEntry) continue;
      for (const name of entry.dynamicImports) {
        const page = bundle[name];
        if (page?.type !== 'chunk' || !/\/src\/(templates|cards)\//.test(page.facadeModuleId ?? ''))
          continue;
        pages++;
        const chunks = [...chunksOf(name, chunksOf(entry.fileName))];
        const size = Math.round(chunks.reduce((sum, { code }) => sum + code.length, 0) / 1000);
        if (size > MAX_FIRST_LOAD)
          this.error(`${page.name} needs ${size} kB of code first, and may ${MAX_FIRST_LOAD}`);
      }
    }
    if (!pages) this.error('No page was found to check what it needs first');
  },
});

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), firstLoad()],
  server: {
    ...hostConfig,
    https: {
      key: fs.readFileSync('../../../dev-dotyou-cloud.key'),
      cert: fs.readFileSync('../../../dev-dotyou-cloud.crt'),
    },
    fs: {
      // One level up, and the repo root's node_modules: the reader's fonts (Inter, KaTeX) are
      // hoisted there, and their files are fetched by url, not imported
      allow: ['..', '../../../node_modules'],
    },
  },
  preview: { ...hostConfig },
  build: {
    rollupOptions: {
      onwarn(warning, warn) {
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE') return;
        warn(warning);
      },
      // output: {
      //   manualChunks(id) {
      //     if (
      //       id.includes('lucide-react') ||
      //       id.includes('@radix-ui') ||
      //       id.includes('react-remove-scroll') ||
      //       id.includes('react-style-singleton') ||
      //       id.includes('rich-text-editor') ||
      //       id.includes('@floating-ui') ||
      //       id.includes('rich-text-editor')
      //     ) {
      //       return 'rich-text-editor';
      //     }
      //   },
      // },
    },
  },
});
