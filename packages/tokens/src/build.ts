import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import StyleDictionary from 'style-dictionary';
import type { TransformedToken } from 'style-dictionary/types';
import { formattedVariables } from 'style-dictionary/utils';
import { getTransforms, register } from '@tokens-studio/sd-transforms';
import { loadThemesConfig } from './config.ts';
import { checkContrast, type ContrastConfig } from './contrast.ts';
import { loadTokenSource } from './load.ts';
import { findReferenceProblems, flatten, isToken } from './references.ts';
import { pxTransform } from './transforms.ts';
import type { Collection, ThemesConfig, TokenSource, TokenTree } from './types.ts';

register(StyleDictionary);
StyleDictionary.registerTransform(pxTransform);
StyleDictionary.registerFormat({
  name: 'mds/css-block',
  format: ({ dictionary, options }) => {
    const body = formattedVariables({ format: 'css', dictionary, outputReferences: true, usesDtcg: true });
    return `${options.selector as string} {\n${body}\n}\n`;
  },
});

const TRANSFORMS = [...getTransforms({ platform: 'css' }), 'name/kebab', pxTransform.name];

export interface BuildOptions {
  tokensDir: string;
  outDir: string;
  contrastConfig: string;
  /** Receives contrast warnings and progress lines. */
  log?: (line: string) => void;
}

export interface BuildResult {
  files: string[];
  contrastWarnings: string[];
}

export class TokenBuildError extends Error {}

/** Tags every token with the collection it came from, so one combined dictionary can be split per collection. */
function tag(tree: TokenTree, collection: Collection): TokenTree {
  const out: TokenTree = {};
  for (const [key, node] of Object.entries(tree)) {
    if (typeof node !== 'object' || node === null) continue;
    out[key] = isToken(node) ? ({ ...node, $extensions: { mds: { collection } } } as TokenTree) : tag(node as TokenTree, collection);
  }
  return out;
}

const merge = (...trees: TokenTree[]): TokenTree => {
  const out: TokenTree = {};
  const into = (target: TokenTree, source: TokenTree) => {
    for (const [key, node] of Object.entries(source)) {
      const existing = target[key];
      if (typeof node === 'object' && node !== null && !isToken(node) && typeof existing === 'object' && existing !== null && !isToken(existing)) {
        into(existing as TokenTree, node as TokenTree);
      } else target[key] = node;
    }
  };
  trees.forEach((t) => into(out, t));
  return out;
};

interface Combination {
  brand: string;
  mode: string;
  responsive: string;
}

const label = (c: Combination) => `${c.brand}/${c.mode}/${c.responsive}`;

function combined(source: TokenSource, c: Combination, tagged = false): TokenTree {
  const t = (tree: TokenTree, col: Collection) => (tagged ? tag(tree, col) : tree);
  return merge(
    t(source.core, 'core'),
    t(source.brands[c.brand]!, 'brand'),
    t(source.modes[c.mode]!, 'mode'),
    t(source.responsive[c.responsive]!, 'responsive'),
  );
}

/** Every context of a collection must define the same token paths, or switching brand/mode would leave gaps. */
function findShapeProblems(collection: string, contexts: Record<string, TokenTree>): string[] {
  const entries = Object.entries(contexts).map(([name, tree]) => [name, new Set(flatten(tree).keys())] as const);
  const all = new Set(entries.flatMap(([, paths]) => [...paths]));
  return entries.flatMap(([name, paths]) =>
    [...all].filter((p) => !paths.has(p)).map((p) => `[${collection}/${name}] missing token ${p} (defined in another ${collection} context)`),
  );
}

async function cssBlock(tokens: TokenTree, collection: Collection, selector: string): Promise<{ css: string; tokens: TransformedToken[] }> {
  const collected = new Map<string, TransformedToken>();
  const sd = new StyleDictionary({
    tokens,
    usesDtcg: true,
    log: { verbosity: 'silent', warnings: 'disabled', errors: { brokenReferences: 'throw' } },
    platforms: {
      css: {
        transforms: TRANSFORMS,
        files: [
          {
            destination: 'block.css',
            format: 'mds/css-block',
            options: { selector },
            filter: (token: TransformedToken) => {
              const keep = (token.$extensions as { mds?: { collection?: string } } | undefined)?.mds?.collection === collection;
              if (keep) collected.set(token.name, token);
              return keep;
            },
          },
        ],
      },
    },
  });
  const [file] = await sd.formatPlatform('css');
  return { css: String(file!.output), tokens: [...collected.values()] };
}

const indent = (css: string) => css.trimEnd().replace(/^/gm, '  ');

export async function buildTokens(options: BuildOptions): Promise<BuildResult> {
  const log = options.log ?? (() => {});
  const config: ThemesConfig = loadThemesConfig(join(options.tokensDir, 'themes.config.json'));
  const source = loadTokenSource(options.tokensDir, config);
  log(`Tokens: ${source.origin}`);
  const { brands, modes, defaultBrand, defaultMode } = config;
  const base = config.responsive.base;
  const responsiveContexts = Object.keys(source.responsive);

  // 1. Structural checks: fail on any broken or circular reference in any brand × mode × viewport.
  const problems = [
    ...findShapeProblems('brand', source.brands),
    ...findShapeProblems('mode', source.modes),
    ...findShapeProblems('responsive', source.responsive),
  ];
  for (const brand of brands)
    for (const mode of modes)
      for (const responsive of responsiveContexts) {
        const c = { brand, mode, responsive };
        problems.push(...findReferenceProblems(flatten(combined(source, c)), label(c)));
      }
  const unique = [...new Set(problems)];
  if (unique.length) throw new TokenBuildError(`Token build failed with ${unique.length} problem(s):\n  ${unique.join('\n  ')}`);

  // 2. Contrast: warn only.
  const contrast = JSON.parse(readFileSync(options.contrastConfig, 'utf8')) as ContrastConfig;
  const contrastWarnings: string[] = [];
  for (const brand of brands)
    for (const mode of modes)
      for (const issue of checkContrast(flatten(combined(source, { brand, mode, responsive: base })), contrast))
        contrastWarnings.push(`${brand}/${mode}: ${issue.text} on ${issue.background} is ${issue.ratio.toFixed(2)}:1 (needs ${contrast.minRatio}:1)`);
  contrastWarnings.forEach((w) => log(`warning: contrast ${w}`));

  // 3. CSS blocks. References stay as var(--…), so each block only needs its own collection's tokens.
  const at = (c: Partial<Combination>) => combined(source, { brand: defaultBrand, mode: defaultMode, responsive: base, ...c }, true);
  const core = await cssBlock(at({}), 'core', ':root');
  const brandBlocks = Object.fromEntries(
    await Promise.all(
      brands.map(async (b) => [b, await cssBlock(at({ brand: b }), 'brand', b === defaultBrand ? `:root,\n[data-brand="${b}"]` : `[data-brand="${b}"]`)] as const),
    ),
  );
  const brandOwnBlocks = Object.fromEntries(
    await Promise.all(brands.map(async (b) => [b, (await cssBlock(at({ brand: b }), 'brand', ':root')).css] as const)),
  );
  const modeBlocks = await Promise.all(
    modes.map((m) => cssBlock(at({ mode: m }), 'mode', m === defaultMode ? `:root,\n[data-theme="${m}"]` : `[data-theme="${m}"]`)),
  );
  const responsiveBase = await cssBlock(at({}), 'responsive', ':root');
  const responsiveOverrides = await Promise.all(
    config.responsive.overrides.map(async (o) => `@media ${o.media} {\n${indent((await cssBlock(at({ responsive: o.context }), 'responsive', ':root')).css)}\n}\n`),
  );

  const header = (what: string) =>
    `/**\n * ${what}\n * Generated by @saurabhdhakne-extentia/tokens from tokens/. Do not edit.\n */\n\n`;
  const section = (title: string, css: string) => `/* ${title} */\n${css}`;
  const shared = [
    ...modeBlocks.map((b, i) => section(`Semantic: ${modes[i]}`, b.css)),
    section(`Responsive: ${base}`, responsiveBase.css),
    ...responsiveOverrides.map((css, i) => section(`Responsive: ${config.responsive.overrides[i]!.context}`, css)),
  ];

  const cssDir = join(options.outDir, 'css');
  rmSync(options.outDir, { recursive: true, force: true });
  mkdirSync(cssDir, { recursive: true });
  const files: Record<string, string> = {
    'css/all.css':
      header(`All brands and modes. Set data-brand (${brands.join(', ')}) and data-theme (${modes.join(', ')}) on <html>.`) +
      [section('Core', core.css), ...brands.map((b) => section(`Brand: ${b}`, brandBlocks[b]!.css)), ...shared].join('\n'),
  };
  for (const b of brands) {
    files[`css/${b}.css`] =
      header(`Brand "${b}". Light and dark modes via data-theme (${modes.join(', ')}) on <html>.`) +
      [section('Core', core.css), section(`Brand: ${b}`, brandOwnBlocks[b]!), ...shared].join('\n');
  }

  // 4. TypeScript export of token names.
  const all = [core, brandBlocks[defaultBrand]!, modeBlocks[0]!, responsiveBase].flatMap((block, i) =>
    block.tokens.map((t) => ({
      name: t.name,
      path: t.path,
      type: String(t.$type ?? ''),
      collection: (['core', 'brand', 'mode', 'responsive'] as const)[i]!,
    })),
  );
  const json = (v: unknown) => JSON.stringify(v, null, 2);
  files['index.js'] =
    `// Generated by @saurabhdhakne-extentia/tokens. Do not edit.\n` +
    `export const brands = ${json(brands)};\nexport const modes = ${json(modes)};\n` +
    `export const defaultBrand = ${json(defaultBrand)};\nexport const defaultMode = ${json(defaultMode)};\n` +
    `export const tokens = ${json(all)};\n` +
    `export const tokenNames = tokens.map((t) => t.name);\n` +
    `export const cssVar = (name) => \`var(--\${name})\`;\n`;
  const union = (xs: string[]) => xs.map((x) => json(x)).join(' | ') || 'never';
  files['index.d.ts'] =
    `// Generated by @saurabhdhakne-extentia/tokens. Do not edit.\n` +
    `export type Brand = ${union(brands)};\nexport type Mode = ${union(modes)};\n` +
    `export type TokenName =\n  | ${all.map((t) => json(t.name)).join('\n  | ')};\n` +
    `export type TokenCollection = 'core' | 'brand' | 'mode' | 'responsive';\n` +
    `export interface TokenInfo {\n  name: TokenName;\n  path: string[];\n  type: string;\n  /** core = primitives, brand = per-brand, mode = Semantic light/dark, responsive = desktop/mobile. */\n  collection: TokenCollection;\n}\n` +
    `export declare const brands: readonly Brand[];\nexport declare const modes: readonly Mode[];\n` +
    `export declare const defaultBrand: Brand;\nexport declare const defaultMode: Mode;\n` +
    `export declare const tokens: readonly TokenInfo[];\nexport declare const tokenNames: readonly TokenName[];\n` +
    `/** \`var(--name)\` for a token. */\nexport declare function cssVar(name: TokenName): string;\n`;

  for (const [path, content] of Object.entries(files)) writeFileSync(join(options.outDir, path), content);
  log(`Wrote ${Object.keys(files).map((f) => `dist/${f}`).join(', ')} (${all.length} tokens)`);
  return { files: Object.keys(files), contrastWarnings };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const pkg = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  buildTokens({
    tokensDir: resolve(pkg, '../../tokens'),
    outDir: join(pkg, 'dist'),
    contrastConfig: join(pkg, 'contrast.config.json'),
    log: (line) => {
      if (!line.startsWith('warning')) return console.log(line);
      // Shows up as an annotation on the pull request in GitHub Actions.
      console.warn(process.env.GITHUB_ACTIONS ? `::warning title=Low contrast::${line.replace(/^warning: contrast /, '')}` : line);
    },
  }).catch((error: unknown) => {
    console.error(error instanceof TokenBuildError ? error.message : error);
    process.exit(1);
  });
}
