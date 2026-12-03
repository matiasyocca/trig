import { defineConfig } from 'vitest/config';

// Listen on all interfaces so other devices on the LAN can open it, at the machine's IP or its
// mDNS name (e.g. http://knight.local:5173). IPs and localhost are always allowed; .local names
// have to be listed because Vite rejects unknown Host headers (DNS-rebinding protection).
const lan = { host: true, port: 5173, strictPort: true, allowedHosts: ['.local'] };

export default defineConfig({
  base: './',
  server: lan,
  preview: { ...lan, port: 4173 },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
