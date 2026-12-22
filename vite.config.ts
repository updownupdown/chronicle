import { defineConfig, type Plugin } from 'vite';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { creditFile } from './src/lib/shard';

/** Names this build, so a running app can tell when a newer one is on the site. */
function buildId(): { id: string; time: string } {
  let sha = process.env.GITHUB_SHA ?? '';
  if (!sha) {
    try {
      sha = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      sha = 'dev';
    }
  }
  const time = new Date().toISOString();
  return { id: `${sha.slice(0, 7)}-${time}`, time };
}

const BUILD = buildId();

/** Writes version.json next to the page; the app reads it to look for updates. */
function versionFile(): Plugin {
  return {
    name: 'chronicle-version',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(BUILD) });
    },
  };
}

/** Lists the app's code, styles and fonts, so the service worker can store all of it on the first visit. */
function offlineList(): Plugin {
  return {
    name: 'chronicle-offline-list',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const files = Object.keys(bundle).filter((f) => f.startsWith('assets/'));
        this.emitFile({ type: 'asset', fileName: 'offline.json', source: JSON.stringify(files) });
      },
    },
  };
}

/** Splits the picture credits into small files, so a card fetches a few kilobytes instead of all of them. */
function creditFiles(): Plugin {
  const split = () => {
    const all = JSON.parse(readFileSync(new URL('./src/data/art-meta.json', import.meta.url), 'utf8')) as Record<string, { originalUrl?: string }>;
    const files: Record<string, Record<string, unknown>> = {};
    for (const [id, meta] of Object.entries(all)) {
      (files[creditFile(id)] ??= {})[id] = { ...meta, ...(meta.originalUrl ? { originalUrl: meta.originalUrl.replace(/\?.*$/, '') } : {}) };
    }
    return files;
  };
  return {
    name: 'chronicle-credits',
    generateBundle() {
      for (const [fileName, part] of Object.entries(split())) this.emitFile({ type: 'asset', fileName, source: JSON.stringify(part) });
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = (req.url ?? '').split('?')[0].replace(/^\//, '');
        const part = name.startsWith('credits/') ? split()[name] : undefined;
        if (!part) return next();
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(part));
      });
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __BUILD_ID__: JSON.stringify(BUILD.id),
    __BUILD_TIME__: JSON.stringify(BUILD.time),
  },
  plugins: [versionFile(), creditFiles(), offlineList()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  },
});
