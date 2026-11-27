import type { Token, TokenTree } from './types.ts';

export type FlatTokens = Map<string, Token>;

const REFERENCE = /\{([^{}]+)\}/g;

export const isToken = (node: unknown): node is Token =>
  typeof node === 'object' && node !== null && '$value' in node;

/** Flattens a token tree into dot-path → token. */
export function flatten(tree: TokenTree, prefix: string[] = [], out: FlatTokens = new Map()): FlatTokens {
  for (const [key, node] of Object.entries(tree)) {
    if (key.startsWith('$') || typeof node !== 'object' || node === null) continue;
    const path = [...prefix, key];
    if (isToken(node)) out.set(path.join('.'), node);
    else flatten(node, path, out);
  }
  return out;
}

export function referencesIn(value: string | number): string[] {
  return typeof value === 'string' ? [...value.matchAll(REFERENCE)].map((m) => m[1]!) : [];
}

/**
 * Checks every reference in `tokens` resolves, and that none is circular.
 * Returns human-readable problems; an empty list means the set is sound.
 */
export function findReferenceProblems(tokens: FlatTokens, label: string): string[] {
  const problems: string[] = [];
  const state = new Map<string, 'visiting' | 'done'>();
  const reportedCycles = new Set<string>();

  const visit = (path: string, trail: string[]) => {
    if (state.get(path) === 'done') return;
    if (state.get(path) === 'visiting') {
      const cycle = [...trail.slice(trail.indexOf(path)), path];
      const key = [...cycle.slice(0, -1)].sort().join('|');
      if (!reportedCycles.has(key)) {
        reportedCycles.add(key);
        problems.push(`[${label}] circular reference: ${cycle.join(' → ')}`);
      }
      return;
    }
    state.set(path, 'visiting');
    for (const ref of referencesIn(tokens.get(path)!.$value)) {
      if (!tokens.has(ref)) problems.push(`[${label}] broken reference: ${path} → {${ref}} does not exist`);
      else visit(ref, [...trail, path]);
    }
    state.set(path, 'done');
  };

  for (const path of tokens.keys()) visit(path, []);
  return problems;
}

/** Fully resolves a token's value (references substituted), assuming the set has no reference problems. */
export function resolveValue(tokens: FlatTokens, path: string): string | number {
  const value = tokens.get(path)!.$value;
  const refs = referencesIn(value);
  if (refs.length === 0) return value;
  if (typeof value === 'string' && refs.length === 1 && value.trim() === `{${refs[0]}}`) return resolveValue(tokens, refs[0]!);
  return String(value).replace(REFERENCE, (_, ref: string) => String(resolveValue(tokens, ref)));
}
