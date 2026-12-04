import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';

const SW = 'sw.js';

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const path = join(dir, d.name);
    return d.isDirectory() ? walk(path) : [path];
  });
}

/**
 * Builds `entry` (src/sw/sw.ts) to sw.js at the root of the output, and prepends `self.__TRIG_SW__`:
 * every file of the build to precache (bundle and public/) and a version hashed from their contents.
 * Any change to the app changes sw.js, which is what makes browsers install the new version.
 */
export function serviceWorker(entry: string): Plugin {
  let publicDir = '';
  return {
    name: 'trig:service-worker',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    buildStart() {
      this.emitFile({ type: 'chunk', id: entry, fileName: SW });
    },
    generateBundle: {
      order: 'post', // after Vite has emitted index.html
      handler(_options, bundle) {
        const sw = bundle[SW];
        if (sw?.type !== 'chunk') return this.error(`${SW} is missing from the bundle`);
        if (sw.imports.length || sw.dynamicImports.length) return this.error(`${SW} can't import other chunks`);
        if (!bundle['index.html']) return this.error('index.html is missing from the bundle');

        const entries = new Map<string, string | Uint8Array>();
        for (const [name, out] of Object.entries(bundle)) {
          if (name !== SW && !name.endsWith('.map')) entries.set(name, out.type === 'chunk' ? out.code : out.source);
        }
        if (publicDir) {
          for (const path of walk(publicDir)) entries.set(relative(publicDir, path).split(sep).join('/'), readFileSync(path));
        }
        const files = [...entries.keys()].sort();
        const hash = createHash('sha256').update(sw.code);
        for (const name of files) hash.update(name).update(entries.get(name)!);
        const version = hash.digest('hex').slice(0, 12);

        sw.code = `self.__TRIG_SW__=${JSON.stringify({ version, files })};\n${sw.code}`;
      },
    },
  };
}
