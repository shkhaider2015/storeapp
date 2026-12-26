import { readFile } from 'node:fs/promises';
import { type Locale, LOCALE_DIRECTION } from '@storeapp/shared';
import { type Html } from './html';

interface Face {
  family: string;
  file: string;
  weight: number;
  range: string;
}

const LATIN = 'U+0000-00FF, U+2000-206F, U+20A8, U+2122';
const ARABIC = 'U+0600-06FF, U+0750-077F, U+200C-200F, U+FB50-FDFF, U+FE70-FEFC';

const face = (family: string, name: string, subset: string, weight: number, range: string) => ({
  family,
  file: `@fontsource/${name}/files/${name}-${subset}-${weight}-normal.woff2`,
  weight,
  range,
});

const FACES: readonly Face[] = [400, 700].flatMap((weight) => [
  face('Nunito', 'nunito', 'latin', weight, LATIN),
  face('Noto Nastaliq Urdu', 'noto-nastaliq-urdu', 'arabic', weight, ARABIC),
]);

let fonts: Promise<string> | undefined;

/** Inside the page: the renderer has no network. */
function fontFaces(): Promise<string> {
  fonts ??= Promise.all(
    FACES.map(async ({ family, file, weight, range }) => {
      const data = (await readFile(require.resolve(file))).toString('base64');
      return `@font-face { font-family: '${family}'; font-weight: ${weight}; unicode-range: ${range}; src: url(data:font/woff2;base64,${data}) format('woff2'); }`;
    }),
  ).then((faces) => faces.join('\n'));
  return fonts;
}

/** Black on white, whatever the theme: papers are printed. */
const STYLES = `
* { box-sizing: border-box; }
body { margin: 0; font: 10pt/1.45 'Nunito', 'Noto Nastaliq Urdu', sans-serif; color: black; }
:lang(ur) body { font-family: 'Nunito', 'Noto Nastaliq Urdu', serif; font-size: 9.5pt; line-height: 2.1; }
h1, h2, p { margin: 0; }
h1 { font-size: 16pt; }
h2 { font-size: 9pt; font-weight: 700; }
header, .parties { display: flex; justify-content: space-between; gap: 10mm; margin-block-end: 7mm; }
.parties > div { flex: 1; }
.brand { font-size: 14pt; }
table { border-collapse: collapse; }
th { text-align: start; font-weight: 700; }
.facts th { font-weight: 400; padding-inline-end: 5mm; }
.items { inline-size: 100%; }
.items thead { display: table-header-group; }
.items tr { break-inside: avoid; }
.items th, .items td { padding: 1.6mm 1mm; border-block-end: 0.2mm solid; vertical-align: top; }
.items small { display: block; font-size: 8.5pt; }
.number { text-align: end; white-space: nowrap; }
.totals { margin-block-start: 5mm; margin-inline-start: auto; break-inside: avoid; }
.totals th { font-weight: 400; padding-inline-end: 10mm; }
.totals td { text-align: end; white-space: nowrap; }
.totals .total th, .totals .total td { font-weight: 700; font-size: 12pt; border-block-start: 0.3mm solid; }
.end { margin-block-start: 8mm; }
.contact { white-space: nowrap; }
`;

export async function documentPage(body: Html, locale: Locale): Promise<string> {
  return `<!doctype html><html lang="${locale}" dir="${LOCALE_DIRECTION[locale]}"><head><meta charset="utf-8"><style>${await fontFaces()}${STYLES}</style></head><body>${body.text}</body></html>`;
}
