import { defineConfig, type Plugin } from 'vite';
import { execSync } from 'node:child_process';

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

export default defineConfig({
  base: './',
  define: {
    __BUILD_ID__: JSON.stringify(BUILD.id),
    __BUILD_TIME__: JSON.stringify(BUILD.time),
  },
  plugins: [versionFile()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  },
});
