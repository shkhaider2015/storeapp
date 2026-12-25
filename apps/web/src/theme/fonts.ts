import { Noto_Nastaliq_Urdu, Nunito, Poppins } from 'next/font/google';

/** Headings in English (docs/10 §3). */
export const poppins = Poppins({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  display: 'swap',
  variable: '--font-poppins',
});

/** Body and UI in English (variable font: one file for 400–700). */
export const nunito = Nunito({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-nunito',
});

/**
 * Urdu everywhere. Not preloaded: the browser fetches it only when Urdu text renders
 * (`[lang="ur"]` pages and Urdu fields), so English storefront pages never download it.
 */
export const nastaliq = Noto_Nastaliq_Urdu({
  subsets: ['arabic'],
  weight: ['400', '700'],
  display: 'swap',
  preload: false,
  variable: '--font-nastaliq',
  fallback: ['Jameel Noori Nastaleeq', 'Urdu Typesetting', 'serif'],
});

/**
 * Nunito for Latin text inside Urdu (brand names, emails, digits), first in
 * `--sa-font-urdu`. Its faces cover Latin scripts only, so Urdu falls through to Nastaliq.
 * No metric fallback: that face is local Arial, which has Arabic glyphs and would catch
 * Urdu before Nastaliq. (Nastaliq's own font file also has Latin glyphs, so it can't go
 * first.) Same files as `nunito`, so nothing extra downloads.
 */
export const nunitoLatin = Nunito({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  variable: '--font-nunito-latin',
});

/** Class names that define the --font-* variables, for <html>. */
export const fontVariables = [
  poppins.variable,
  nunito.variable,
  nunitoLatin.variable,
  nastaliq.variable,
].join(' ');
