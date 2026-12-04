// Installed-app plumbing: the service worker and its updates, the install prompt, files opened with or shared to
// the installed app, and persistent storage. The worker itself is src/sw/sw.ts.
import { toast } from './ui/drop';
import { esc } from './ui/format';

const SHARED = 'trig-share'; // written by the service worker's share handler

let registration: ServiceWorkerRegistration | undefined;
let reloading = false;
let installPrompt: BeforeInstallPromptEvent | null = null;

/** Call early, before the browser fires beforeinstallprompt. */
export function setupPwa(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // no mini-infobar: on phones it would cover the bottom sheet
    installPrompt = e;
    showInstall(true);
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    showInstall(false);
  });

  // Only in builds (dev serves modules that change under it), and only on https/localhost: browsers don't offer
  // service workers to plain-http LAN addresses.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Also fires when the first worker takes control; reload only when the user asked for the update.
    if (reloading) location.reload();
  });
  // After load, so precaching doesn't compete with the page's own requests.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

async function register(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.register('./sw.js');
    registration = reg;
    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate();
    reg.addEventListener('updatefound', () => {
      const next = reg.installing;
      next?.addEventListener('statechange', () => {
        if (next.state === 'installed' && navigator.serviceWorker.controller) offerUpdate();
      });
    });
    // An installed app can stay open for days: look for a new version when it comes back to the foreground.
    let checked = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - checked < 3600_000) return;
      checked = Date.now();
      reg.update().catch(() => {});
    });
  } catch (err) {
    console.warn('trig: service worker registration failed', err);
  }
}

function offerUpdate(): void {
  toast('A new version of trig is ready. <button class="link" data-action="update">Reload</button>', 0);
}

/** The "Reload" button of the update toast: switch to the waiting worker, then reload once it takes over. */
export function applyUpdate(): void {
  const next = registration?.waiting;
  if (!next) return location.reload();
  reloading = true;
  next.postMessage('skip-waiting');
}

function showInstall(on: boolean): void {
  document.querySelectorAll<HTMLElement>('[data-action="install"]').forEach((el) => (el.hidden = !on));
}

/** The "Install app" links, shown while the browser offers installation (Chrome, Edge). */
export async function install(): Promise<void> {
  const prompt = installPrompt;
  if (!prompt) return;
  installPrompt = null; // a prompt can only be shown once; the browser fires a new one if it offers again
  showInstall(false);
  await prompt.prompt();
}

/**
 * Files opened with the installed app (file_handlers, desktop Chromium) or shared to it from another app
 * (share_target, Android). Call once the store is ready.
 */
export function receiveFiles(onFiles: (files: File[]) => void): void {
  window.launchQueue?.setConsumer(async ({ files }) => {
    if (files.length) onFiles(await Promise.all(files.map((h) => h.getFile())));
  });
  if (new URLSearchParams(location.search).has('share')) {
    history.replaceState(null, '', location.pathname);
    sharedFiles().then(
      (files) => (files.length ? onFiles(files) : toast('No files arrived with the share.')),
      (err) => toast(`Couldn't read the shared files: ${esc((err as Error).message)}`),
    );
  }
}

async function sharedFiles(): Promise<File[]> {
  if (!('caches' in window)) return [];
  const cache = await caches.open(SHARED);
  const files = await Promise.all((await cache.keys()).map(async (req) => {
    const res = (await cache.match(req))!;
    const h = res.headers;
    return new File([await res.blob()], decodeURIComponent(h.get('x-name') || 'shared.csv'),
      { type: h.get('content-type') ?? '', lastModified: Number(h.get('x-modified')) || Date.now() });
  }));
  await caches.delete(SHARED);
  return files;
}

let persistAsked = false;

/**
 * Captures exist only in this browser: ask for storage the browser won't evict under pressure. Called after an
 * import, since Firefox shows a prompt for it. Chrome decides silently (and grants it to installed apps).
 */
export async function persistStorage(): Promise<void> {
  if (persistAsked || !navigator.storage?.persist) return;
  persistAsked = true;
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* not important enough to report */ }
}
