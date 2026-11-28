// Canonical JSON helpers.
//
// The export format has to be byte-identical for the same template so that
// "export -> import -> export" can be asserted with a plain string comparison.
// Two rules give us that: object keys are emitted in sorted order, and the
// template writer emits top level keys in a fixed, documented order.

/** Recursively sort object keys; arrays keep their order. */
export function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === "object") {
    const src = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(src).sort()) out[key] = sortKeysDeep(src[key]);
    return out;
  }
  return value;
}

/** Deterministic stringify: sorted keys, two space indent, trailing newline. */
export function stringifyStable(value: unknown): string {
  return JSON.stringify(sortKeysDeep(value), null, 2) + "\n";
}

/** Compact deterministic stringify, used for equality probes in tests. */
export function stringifyCompact(value: unknown): string {
  return JSON.stringify(sortKeysDeep(value));
}

export function deepEqual(a: unknown, b: unknown): boolean {
  return stringifyCompact(a) === stringifyCompact(b);
}
