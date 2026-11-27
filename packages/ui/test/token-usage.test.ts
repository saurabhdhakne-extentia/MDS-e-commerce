import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { tokenNames } from '@saurabhdhakne-extentia/tokens';
import { describe, expect, it } from 'vitest';

const src = join(import.meta.dirname, '../src');
const cssFiles = (readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith('.css'));
const known = new Set<string>(tokenNames);

describe('component styles', () => {
  it.each(cssFiles)('%s only uses variables that exist in the tokens package', (file) => {
    const css = readFileSync(join(src, file), 'utf8');
    const used = [...css.matchAll(/var\(\s*--([a-z0-9-]+)/gi)].map((m) => m[1]!);
    const unknown = used.filter((name) => !known.has(name));
    expect(unknown, `${relative(process.cwd(), join(src, file))} uses unknown tokens`).toEqual([]);
  });
});
