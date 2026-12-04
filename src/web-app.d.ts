// Web app APIs that lib.dom doesn't type yet (Chromium only).

/** https://wicg.github.io/manifest-incubations/#beforeinstallpromptevent-interface */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** https://wicg.github.io/web-app-launch/ (files opened with the installed app, via the manifest's file_handlers) */
interface LaunchParams {
  readonly files: readonly FileSystemFileHandle[];
}
interface LaunchQueue {
  setConsumer(consumer: (params: LaunchParams) => void): void;
}

interface Window {
  readonly launchQueue?: LaunchQueue;
}
interface WindowEventMap {
  beforeinstallprompt: BeforeInstallPromptEvent;
}
