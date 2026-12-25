import { type Theme, type ThemeTokens } from '@storeapp/shared';
import { alpha, mix } from './color';

export type ThemeMode = 'light' | 'dark';

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/** Horizontal offsets multiply by --sa-dir so clay light comes from the reading start. */
function x(px: number): string {
  return px === 0 ? '0' : `calc(var(--sa-dir) * ${px}px)`;
}

/** Clay shadows and tints for one mode (docs/10 §4), derived from the palette. */
function clayVars(t: ThemeTokens, mode: ThemeMode): Record<string, string> {
  const light = mode === 'light';
  const shade = light ? t.text : t.background;
  const highlight = light ? t.background : mix(t.surface, t.text, 0.12);
  const outer = light ? 0.12 : 0.7;
  const glow = light ? 0.85 : 0.06;
  return {
    'clay-shadow-1': [
      `${x(8)} 10px 24px ${alpha(shade, outer)}`,
      `${x(-6)} -6px 16px ${alpha(highlight, glow)}`,
      `inset ${x(-2)} -3px 6px ${alpha(shade, light ? 0.06 : 0.35)}`,
      `inset ${x(2)} 3px 6px ${alpha(highlight, light ? 0.7 : 0.08)}`,
    ].join(', '),
    'clay-shadow-2': [
      `${x(4)} 6px 12px ${alpha(shade, outer + 0.04)}`,
      `${x(-3)} -3px 8px ${alpha(highlight, glow)}`,
      `inset ${x(-1)} -2px 4px ${alpha(shade, light ? 0.08 : 0.4)}`,
      `inset ${x(1)} 2px 4px ${alpha(highlight, light ? 0.6 : 0.08)}`,
    ].join(', '),
    'clay-shadow-pressed': [
      `inset ${x(3)} 3px 6px ${alpha(shade, light ? 0.14 : 0.55)}`,
      `inset ${x(-3)} -3px 6px ${alpha(highlight, light ? 0.8 : 0.06)}`,
    ].join(', '),
    'clay-tint-primary': mix(t.surface, t.primary, light ? 0.1 : 0.16),
    'clay-tint-accent': mix(t.surface, t.accent, light ? 0.1 : 0.16),
    'clay-tint-success': mix(t.surface, t.success, light ? 0.1 : 0.16),
    'clay-disabled': mix(t.surface, t.textMuted, light ? 0.12 : 0.2),
  };
}

/** Every --sa-* variable for one mode. */
export function themeVariables(tokens: ThemeTokens, mode: ThemeMode): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [name, value] of Object.entries(tokens)) vars[kebab(name)] = value;
  return { ...vars, ...clayVars(tokens, mode) };
}

function block(selector: string, vars: Record<string, string>): string {
  const body = Object.entries(vars)
    .map(([name, value]) => `--sa-${name}:${value}`)
    .join(';');
  return `${selector}{${body}}`;
}

/**
 * The <style> the root layout renders in <head>: both themes, so switching only flips
 * `data-theme` (docs/10 §5). Values come from validated #rrggbb tokens, so nothing here
 * can break out of the style element.
 */
export function themeStylesheet(theme: Theme): string {
  return [
    block(':root[data-theme="light"]', themeVariables(theme.light, 'light')),
    block(':root[data-theme="dark"]', themeVariables(theme.dark, 'dark')),
  ].join('\n');
}
