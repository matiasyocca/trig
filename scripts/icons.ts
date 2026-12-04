// Renders the app icons in public/icons/ from the trig mark (the same one as the favicon and wordmark in
// index.html). Run `npm run icons` after changing the mark; the outputs are committed.
import { mkdirSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const BG = '#0b0e11';
const EDGE = '#2a313a';

// The mark in a 24-unit box: a triangle with a dot on each vertex.
const MARK = `<path d="M12 4.5 20.5 19h-17Z" fill="none" stroke="#e8ecef" stroke-width="1.7" stroke-linejoin="round"/>
  <circle cx="12" cy="4.5" r="2.3" fill="#ff8559"/><circle cx="3.5" cy="19" r="2.1" fill="#5d80a8"/><circle cx="20.5" cy="19" r="2.1" fill="#e3cf78"/>`;
// Center of the mark's bounding box (dots included), so it sits optically centered.
const CX = 12, CY = 11.65, MARK_W = 21.2;

/**
 * A 512×512 icon. `rounded`: its own rounded square with a hairline edge, for platforms that show icons as they are.
 * Otherwise full bleed, for platforms that apply their own mask (Android maskable, iOS). `width`: the mark's width as
 * a fraction of the icon.
 */
function icon(rounded: boolean, width: number): string {
  const s = (512 * width) / MARK_W;
  const bg = rounded
    ? `<rect x="2" y="2" width="508" height="508" rx="112" fill="${BG}" stroke="${EDGE}" stroke-width="4"/>`
    : `<rect width="512" height="512" fill="${BG}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  ${bg}
  <g transform="translate(${(256 - CX * s).toFixed(2)} ${(256 - CY * s).toFixed(2)}) scale(${s.toFixed(4)})">
  ${MARK}
  </g>
</svg>
`;
}

const png = (svg: string, size: number) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();

const dir = new URL('../public/icons/', import.meta.url);
mkdirSync(dir, { recursive: true });
const any = icon(true, 0.62);
// Maskable: the mark has to stay inside the central circle of 80% diameter that every mask keeps.
const masked = icon(false, 0.46);
const files: Record<string, string | Buffer> = {
  'icon.svg': any,
  'icon-192.png': png(any, 192),
  'icon-512.png': png(any, 512),
  'maskable-512.png': png(masked, 512),
  'apple-touch-icon.png': png(icon(false, 0.56), 180),
};
for (const [name, data] of Object.entries(files)) {
  writeFileSync(new URL(name, dir), data);
  console.log(`public/icons/${name}`);
}
