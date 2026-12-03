import { filesFromDrop } from '../import/files';

/** Window-wide drag-and-drop plus file/folder pickers. Everything ends up in `onFiles`. */
export function setupFileInput(onFiles: (files: File[]) => void) {
  const overlay = document.getElementById('drop-overlay')!;
  let depth = 0;
  const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  const hide = () => { depth = 0; overlay.classList.remove('on'); };

  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth++;
    overlay.classList.add('on');
  });
  window.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', (e) => {
    if (hasFiles(e) && --depth <= 0) hide();
  });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    hide();
    filesFromDrop(e.dataTransfer!).then(onFiles);
  });

  const pick = (folder: boolean) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (folder) input.webkitdirectory = true;
    else input.accept = '.csv,.gz,.txt,.log,.wiglecsv';
    input.onchange = () => onFiles([...(input.files ?? [])]);
    input.click();
  };
  return { pickFiles: () => pick(false), pickFolder: () => pick(true) };
}

let toastTimer: number | undefined;
export function toast(html: string, ms = 7000): void {
  const el = document.getElementById('toast')!;
  el.innerHTML = html;
  el.classList.add('on');
  clearTimeout(toastTimer);
  if (ms) toastTimer = window.setTimeout(() => el.classList.remove('on'), ms);
}
