import fs from 'fs';

import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const hostConfig = {
  host: 'dev.dotyou.cloud',
  port: 3000,
};

/** In kB, minified: 1,750 before the video player and the dialogs were split off. Look for what came along before raising it */
const MAX_FIRST_LOAD = 1150;

/** Stops the build when a page needs too much code before it can be drawn */
const firstLoad = (): Plugin => ({
  name: 'first-load',
  apply: 'build',
  generateBundle(_, bundle) {
    const filesOf = (name: string, files = new Set<string>()) => {
      const file = bundle[name];
      if (file?.type !== 'chunk' || files.has(name)) return files;
      files.add(name);
      file.imports.forEach((other) => filesOf(other, files));
      return files;
    };
    const kB = (files: Set<string>) =>
      [...files].reduce((sum, name) => sum + (bundle[name] as { code: string }).code.length, 0) /
      1000;

    for (const entry of Object.values(bundle)) {
      if (entry.type !== 'chunk' || !entry.isEntry) continue;
      for (const name of entry.dynamicImports) {
        const page = bundle[name];
        if (page?.type !== 'chunk' || !page.facadeModuleId?.includes('/src/templates/')) continue;
        const size = kB(filesOf(name, filesOf(entry.fileName)));
        if (size > MAX_FIRST_LOAD)
          this.error(
            `${page.name} needs ${Math.round(size)} kB of code first, and may ${MAX_FIRST_LOAD}`
          );
      }
    }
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
