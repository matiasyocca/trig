import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { serviceWorker } from './build/service-worker.ts';

// Listen on all interfaces so other devices on the LAN can open it, at the machine's IP or its
// mDNS name (e.g. http://knight.local:5173). IPs and localhost are always allowed; .local names
// have to be listed because Vite rejects unknown Host headers (DNS-rebinding protection).
const lan = { host: true, port: 5173, strictPort: true, allowedHosts: ['.local'] };

export default defineConfig({
  // Relative URLs, so the build works from any path (GitHub Pages serves it at /trig/).
  base: './',
  plugins: [serviceWorker(fileURLToPath(new URL('./src/sw/sw.ts', import.meta.url)))],
  server: lan,
  preview: { ...lan, port: 4173 },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
