import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { ThemesConfig, Token, TokenSource, TokenTree } from './types.ts';

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Loads the token sets the build needs from the tokens directory.
 *
 * Two source layouts are supported, so the build keeps working whichever exporter wrote the files:
 *  - `tokens.json`: a Tokens Studio single-file export, one top-level key per set
 *    ("Core/Mode 1", "Brand/ocean", "Semantic/Light", "Responsive/Desktop"). Preferred when present.
 *  - `tokens.resolver.json`: a DTCG resolver document (Figma's native variable export) whose sets and
 *    modifier contexts point at one JSON file each.
 *
 * Brands, modes and responsive contexts are looked up by the names in themes.config.json, so adding a
 * brand is a config change only.
 */
export function loadTokenSource(tokensDir: string, config: ThemesConfig): TokenSource {
  const singleFile = join(tokensDir, 'tokens.json');
  const resolverFile = join(tokensDir, 'tokens.resolver.json');
  let sets: Map<string, Json>;
  let origin: string;
  if (existsSync(singleFile)) {
    sets = readTokensStudioSets(singleFile);
    origin = singleFile;
  } else if (existsSync(resolverFile)) {
    sets = readResolverSets(resolverFile);
    origin = resolverFile;
  } else {
    throw new Error(`No token source found: expected ${singleFile} or ${resolverFile}`);
  }

  const { collections: c } = config;
  const find = (collection: string, context?: string): TokenTree => {
    const want = (context ? `${collection}/${context}` : collection).toLowerCase();
    for (const [name, tree] of sets) {
      const have = name.toLowerCase();
      // The core collection has a single mode, whatever it is called ("Mode 1", "mode-1", ...).
      if (context ? have === want : have === want || have.startsWith(`${want}/`)) return normalizeTree(tree, name);
    }
    throw new Error(
      `Token set "${context ? `${collection}/${context}` : collection}" not found in ${origin}. ` +
        `Available sets: ${[...sets.keys()].join(', ')}`,
    );
  };

  const contexts = [config.responsive.base, ...config.responsive.overrides.map((o) => o.context)];
  return {
    origin,
    core: find(c.core),
    brands: Object.fromEntries(config.brands.map((b) => [b, find(c.brand, b)])),
    modes: Object.fromEntries(config.modes.map((m) => [m, find(c.mode, m)])),
    responsive: Object.fromEntries(contexts.map((r) => [r, find(c.responsive, r)])),
  };
}

function readTokensStudioSets(file: string): Map<string, Json> {
  const doc = JSON.parse(readFileSync(file, 'utf8')) as Json;
  const sets = new Map<string, Json>();
  for (const [name, tree] of Object.entries(doc)) {
    if (name.startsWith('$') || !isObject(tree)) continue; // $themes, $metadata
    sets.set(name, tree);
  }
  return sets;
}

function readResolverSets(file: string): Map<string, Json> {
  const doc = JSON.parse(readFileSync(file, 'utf8')) as Json;
  const base = dirname(file);
  const readSources = (sources: unknown, label: string): Json => {
    if (!Array.isArray(sources)) throw new Error(`${file}: "${label}" has no sources array`);
    const merged: Json = {};
    for (const source of sources) {
      const ref = isObject(source) ? source.$ref : undefined;
      if (typeof ref !== 'string' || ref.startsWith('#')) throw new Error(`${file}: "${label}" has an unsupported source`);
      deepMerge(merged, JSON.parse(readFileSync(resolve(base, ref), 'utf8')) as Json);
    }
    return merged;
  };

  const sets = new Map<string, Json>();
  for (const [name, set] of Object.entries(isObject(doc.sets) ? doc.sets : {})) {
    sets.set(name, readSources(isObject(set) ? set.sources : undefined, `sets.${name}`));
  }
  for (const [name, modifier] of Object.entries(isObject(doc.modifiers) ? doc.modifiers : {})) {
    const contexts = isObject(modifier) && isObject(modifier.contexts) ? modifier.contexts : {};
    for (const [context, sources] of Object.entries(contexts)) {
      sets.set(`${name}/${context}`, readSources(sources, `modifiers.${name}.contexts.${context}`));
    }
  }
  return sets;
}

function deepMerge(target: Json, source: Json): void {
  for (const [key, value] of Object.entries(source)) {
    const existing = target[key];
    if (isObject(existing) && isObject(value) && !('$value' in value)) deepMerge(existing, value);
    else target[key] = value;
  }
}

/**
 * Converts a raw set into plain DTCG tokens with CSS-ready values:
 *  - Tokens Studio `value`/`type` keys become `$value`/`$type`.
 *  - DTCG 2025.10 colour objects become hex (or rgb() with alpha); dimension objects become "16px".
 *  - Exporter metadata ($extensions) is dropped. `$type` set on a group is inherited by its tokens.
 */
export function normalizeTree(tree: Json, setName: string, inheritedType?: string): TokenTree {
  const out: TokenTree = {};
  const groupType = typeof tree.$type === 'string' ? tree.$type : (typeof tree.type === 'string' && !('value' in tree) ? tree.type : inheritedType);
  for (const [key, node] of Object.entries(tree)) {
    if (key.startsWith('$') || !isObject(node)) continue;
    const isToken = '$value' in node || ('value' in node && ('type' in node || !isObject(node.value)));
    if (!isToken) {
      out[key] = normalizeTree(node, setName, groupType);
      continue;
    }
    const type = (node.$type ?? node.type ?? groupType) as string | undefined;
    const raw = '$value' in node ? node.$value : node.value;
    const token: Token = { $value: normalizeValue(raw, type, `${setName}: ${key}`) };
    if (type) token.$type = type;
    const description = node.$description ?? node.description;
    if (typeof description === 'string' && description) token.$description = description;
    out[key] = token;
  }
  return out;
}

function normalizeValue(value: unknown, type: string | undefined, where: string): string | number {
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (isObject(value) && type === 'color' && Array.isArray(value.components)) return colorToCss(value, where);
  if (isObject(value) && 'value' in value && 'unit' in value && typeof value.value === 'number') {
    return `${value.value}${String(value.unit)}`;
  }
  throw new Error(`Unsupported ${type ?? 'untyped'} value at ${where}: ${JSON.stringify(value)}`);
}

function colorToCss(value: Json, where: string): string {
  const space = value.colorSpace ?? 'srgb';
  if (space !== 'srgb') throw new Error(`Unsupported colour space "${String(space)}" at ${where}; only srgb is handled`);
  const [r, g, b] = (value.components as unknown[]).map((c) => Math.round((typeof c === 'number' ? c : 0) * 255));
  const alpha = typeof value.alpha === 'number' ? value.alpha : 1;
  if (alpha < 1) return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  return `#${[r, g, b].map((c) => c!.toString(16).padStart(2, '0')).join('')}`;
}
