import sharp from 'sharp';
import { type DemoProduct } from './demo-catalog';

const WIDTH = 1200;
const HEIGHT = 1500;

/** Simple outlines on a 120 x 150 grid. */
const SHAPES: Record<DemoProduct['shape'], (fill: string) => string> = {
  kurta: (fill) => `
    <path d="M44 28 L30 36 L18 78 L30 82 L38 58 L36 130 L84 130 L82 58 L90 82 L102 78 L90 36 L76 28
             Q60 40 44 28 Z" fill="${fill}" stroke="#3A3A3A" stroke-width="0.8"/>
    <path d="M60 34 V64" stroke="#3A3A3A" stroke-width="0.6"/>`,
  shirt: (fill) => `
    <path d="M44 34 L26 42 L16 66 L30 72 L36 62 L36 116 L84 116 L84 62 L90 72 L104 66 L94 42 L76 34
             L60 44 Z" fill="${fill}" stroke="#3A3A3A" stroke-width="0.8"/>
    <path d="M60 44 V116 M44 34 L52 50 L60 44 L68 50 L76 34" fill="none" stroke="#3A3A3A"
          stroke-width="0.6"/>`,
  bottle: (fill) => `
    <rect x="50" y="26" width="20" height="18" rx="3" fill="#C9A24B"/>
    <rect x="54" y="44" width="12" height="6" fill="#B8923F"/>
    <rect x="34" y="50" width="52" height="72" rx="9" fill="${fill}" stroke="#3A3A3A"
          stroke-width="0.8"/>
    <rect x="42" y="72" width="36" height="28" rx="2" fill="#FFFFFF" fill-opacity="0.75"/>`,
};

/** A placeholder photo, so the demo store has pictures without shipping any files. */
export function demoPicture(shape: DemoProduct['shape'], fill: string): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150"
      width="${WIDTH}" height="${HEIGHT}">
    <rect width="120" height="150" fill="#ECE7E1"/>
    <ellipse cx="60" cy="134" rx="34" ry="3.5" fill="#000000" fill-opacity="0.12"/>
    ${SHAPES[shape](fill)}
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}
