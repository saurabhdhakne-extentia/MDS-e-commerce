import { resolveValue, type FlatTokens } from './references.ts';

export interface ContrastRule {
  /** Text token paths. `{name}` placeholders are expanded from `variables`; a trailing `.*` matches every token below. */
  text: string[];
  background: string[];
}

export interface ContrastConfig {
  minRatio: number;
  variables?: Record<string, string[]>;
  rules: ContrastRule[];
}

export interface ContrastIssue {
  text: string;
  background: string;
  ratio: number;
}

type Rgba = [number, number, number, number];

export function parseColor(value: string): Rgba | undefined {
  const hex = /^#([0-9a-f]{3,8})$/i.exec(value.trim());
  if (hex) {
    let h = hex[1]!;
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return undefined;
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(value.trim());
  if (rgb) {
    const a = rgb[4] === undefined ? 1 : rgb[4].endsWith('%') ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4]);
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), a];
  }
  return undefined;
}

const luminance = ([r, g, b]: Rgba) => {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

const over = (fg: Rgba, bg: Rgba): Rgba => {
  const a = fg[3];
  return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1];
};

/** WCAG 2.x contrast ratio. Translucent colours are composited (background over white, text over background). */
export function contrastRatio(text: Rgba, background: Rgba): number {
  const bg = over(background, [255, 255, 255, 1]);
  const fg = over(text, bg);
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Every assignment of the `{name}` placeholders a rule uses, so `{status}` means the same value on both sides. */
function assignments(rule: ContrastRule, variables: Record<string, string[]>): Record<string, string>[] {
  const used = Object.keys(variables).filter((name) =>
    [...rule.text, ...rule.background].some((p) => p.includes(`{${name}}`)),
  );
  let result: Record<string, string>[] = [{}];
  for (const name of used) result = result.flatMap((a) => variables[name]!.map((v) => ({ ...a, [name]: v })));
  return result;
}

function expand(patterns: string[], assignment: Record<string, string>, paths: string[]): string[] {
  const out = new Set<string>();
  for (const pattern of patterns) {
    const p = Object.entries(assignment).reduce((acc, [name, v]) => acc.replaceAll(`{${name}}`, v), pattern);
    if (p.endsWith('.*')) paths.filter((x) => x.startsWith(p.slice(0, -1))).forEach((x) => out.add(x));
    else if (paths.includes(p)) out.add(p);
  }
  return [...out];
}

/** Returns every configured text/background pair whose contrast is below `minRatio`. */
export function checkContrast(tokens: FlatTokens, config: ContrastConfig): ContrastIssue[] {
  const paths = [...tokens.keys()];
  const variables = config.variables ?? {};
  const issues: ContrastIssue[] = [];
  const seen = new Set<string>();
  for (const rule of config.rules) {
    for (const assignment of assignments(rule, variables)) {
    for (const text of expand(rule.text, assignment, paths)) {
      for (const background of expand(rule.background, assignment, paths)) {
        const key = `${text}|${background}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const fg = parseColor(String(resolveValue(tokens, text)));
        const bg = parseColor(String(resolveValue(tokens, background)));
        if (!fg || !bg) continue;
        const ratio = contrastRatio(fg, bg);
        if (ratio < config.minRatio) issues.push({ text, background, ratio });
      }
    }
    }
  }
  return issues;
}
