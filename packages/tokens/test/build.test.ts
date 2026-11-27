import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildTokens } from '../src/build.ts';
import { checkContrast, contrastRatio, parseColor } from '../src/contrast.ts';
import { findReferenceProblems, flatten } from '../src/references.ts';
import { needsPx } from '../src/transforms.ts';

const pkg = resolve(import.meta.dirname, '..');
const repoTokens = resolve(pkg, '../../tokens');
const contrastConfig = join(pkg, 'contrast.config.json');

/** A minimal Tokens Studio single-file export, in a temp tokens dir. */
function tokensStudioFixture(overrides: Record<string, unknown> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mds-tokens-'));
  cpSync(join(repoTokens, 'themes.config.json'), join(dir, 'themes.config.json'));
  const doc = {
    'Core/Mode 1': {
      Grey: { '100': { value: '#ffffff', type: 'color' }, '900': { value: '#111111', type: 'color' } },
      Scale: { '100': { value: 4, type: 'number' } },
      Weight: { bold: { value: 700, type: 'fontWeights' } },
    },
    'Brand/ocean': { Neutral: { light: { value: '{Grey.100}', type: 'color' }, dark: { value: '{Grey.900}', type: 'color' } }, Spacing: { sm: { value: '{Scale.100}', type: 'spacing' } } },
    'Brand/natural': { Neutral: { light: { value: '{Grey.100}', type: 'color' }, dark: { value: '{Grey.900}', type: 'color' } }, Spacing: { sm: { value: 8, type: 'spacing' } } },
    'Semantic/Light': { text: { default: { body: { value: '{Neutral.dark}', type: 'color' } } }, surface: { page: { value: '{Neutral.light}', type: 'color' } } },
    'Semantic/Dark': { text: { default: { body: { value: '{Neutral.light}', type: 'color' } } }, surface: { page: { value: '{Neutral.dark}', type: 'color' } } },
    'Responsive/Desktop': { 'Frame-Width': { value: 1440, type: 'number' }, Font: { body: { 'line-height': { value: 24, type: 'number' } } } },
    'Responsive/Mobile': { 'Frame-Width': { value: 375, type: 'number' }, Font: { body: { 'line-height': { value: 20, type: 'number' } } } },
    $themes: [],
    $metadata: {},
    ...overrides,
  };
  writeFileSync(join(dir, 'tokens.json'), JSON.stringify(doc));
  return dir;
}

const build = (tokensDir: string) => {
  const outDir = mkdtempSync(join(tmpdir(), 'mds-out-'));
  return buildTokens({ tokensDir, outDir, contrastConfig }).then((r) => ({ ...r, outDir, read: (f: string) => readFileSync(join(outDir, f), 'utf8') }));
};

describe('repository tokens', () => {
  it('builds all.css, one file per brand and the TypeScript export', async () => {
    const { files, read } = await build(repoTokens);
    expect(files).toEqual(['css/all.css', 'css/ocean.css', 'css/natural.css', 'index.js', 'index.d.ts']);
    const all = read('css/all.css');
    expect(all).toMatch(/\[data-brand="ocean"\] \{/);
    expect(all).toMatch(/\[data-brand="natural"\] \{/);
    expect(all).toMatch(/\[data-theme="dark"\] \{/);
    expect(all).toMatch(/@media \(max-width: 767px\) \{\n {2}:root \{/);
    // References stay as variables so any brand works with either mode.
    expect(all).toMatch(/--text-default-heading: var\(--neutral-950\);/);
    const ocean = read('css/ocean.css');
    expect(ocean).not.toContain('data-brand');
    expect(ocean).toContain('[data-theme="dark"]');
  });
});

describe('Tokens Studio single-file export', () => {
  it('adds px to lengths but not to font weights', async () => {
    const { read } = await build(tokensStudioFixture());
    const css = read('css/all.css');
    expect(css).toContain('--scale-100: 4px;');
    expect(css).toContain('--spacing-sm: 8px;');
    expect(css).toContain('--frame-width: 1440px;');
    expect(css).toContain('--font-body-line-height: 20px;');
    expect(css).toContain('--weight-bold: 700;');
    expect(css).toContain('--spacing-sm: var(--scale-100);');
  });

  it('fails on a broken reference', async () => {
    const dir = tokensStudioFixture({ 'Semantic/Dark': { text: { default: { body: { value: '{Neutral.missing}', type: 'color' } } }, surface: { page: { value: '{Neutral.dark}', type: 'color' } } } });
    await expect(build(dir)).rejects.toThrow(/broken reference: text\.default\.body → \{Neutral\.missing\}/);
  });

  it('fails on a circular reference', async () => {
    const dir = tokensStudioFixture({ 'Core/Mode 1': { Grey: { '100': { value: '{Grey.900}', type: 'color' }, '900': { value: '{Grey.100}', type: 'color' } }, Scale: { '100': { value: 4, type: 'number' } }, Weight: { bold: { value: 700, type: 'fontWeights' } } } });
    await expect(build(dir)).rejects.toThrow(/circular reference/);
  });

  it('warns about low contrast without failing', async () => {
    const dir = tokensStudioFixture({ 'Semantic/Light': { text: { default: { body: { value: '{Neutral.light}', type: 'color' } } }, surface: { page: { value: '{Neutral.light}', type: 'color' } } } });
    const { contrastWarnings } = await build(dir);
    expect(contrastWarnings).toHaveLength(2); // ocean/light and natural/light
    expect(contrastWarnings[0]).toMatch(/text\.default\.body on surface\.page is 1\.00:1/);
  });

  it('picks up a new brand from themes.config.json alone', async () => {
    const dir = tokensStudioFixture();
    const doc = JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8'));
    doc['Brand/forest'] = doc['Brand/natural'];
    writeFileSync(join(dir, 'tokens.json'), JSON.stringify(doc));
    const config = JSON.parse(readFileSync(join(dir, 'themes.config.json'), 'utf8'));
    config.brands.push('forest');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'themes.config.json'), JSON.stringify(config));
    const { files, read } = await build(dir);
    expect(files).toContain('css/forest.css');
    expect(read('css/all.css')).toContain('[data-brand="forest"]');
  });
});

describe('helpers', () => {
  it('needsPx only matches unitless lengths', () => {
    expect(needsPx({ path: ['Spacing', 'sm'], $type: 'spacing', $value: 8 })).toBe(true);
    expect(needsPx({ path: ['Border-Radius', 'sm'], $type: 'number', $value: 4 })).toBe(true);
    expect(needsPx({ path: ['Font', 'weight'], $type: 'number', $value: 700 })).toBe(false);
    expect(needsPx({ path: ['Spacing', 'sm'], $type: 'dimension', $value: '8px' })).toBe(false);
    expect(needsPx({ path: ['Opacity', 'half'], $type: 'number', $value: 0.5 })).toBe(false);
  });

  it('computes WCAG contrast', () => {
    expect(contrastRatio(parseColor('#000')!, parseColor('#fff')!)).toBeCloseTo(21, 5);
    expect(contrastRatio(parseColor('rgba(0, 0, 0, 0)')!, parseColor('#fff')!)).toBeCloseTo(1, 5);
  });

  it('reports each cycle once', () => {
    const tokens = flatten({ a: { $value: '{b}' }, b: { $value: '{a}' } });
    expect(findReferenceProblems(tokens, 'x')).toHaveLength(1);
    expect(checkContrast(tokens, { minRatio: 4.5, rules: [] })).toEqual([]);
  });
});
