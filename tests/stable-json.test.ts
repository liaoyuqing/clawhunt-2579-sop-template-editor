import { describe, expect, it } from "vitest";
import { deepEqual, sortKeysDeep, stringifyCompact, stringifyStable } from "../src/lib/stable-json";

describe("stable json helpers", () => {
  it("sorts nested keys but preserves primitives", () => {
    expect(sortKeysDeep({ z: 1, a: { y: 2, b: 3 } })).toEqual({ a: { b: 3, y: 2 }, z: 1 });
    expect(sortKeysDeep([3, "x", null])).toEqual([3, "x", null]);
    expect(sortKeysDeep("plain")).toBe("plain");
  });

  it("emits a trailing newline so the on-disk file is diff friendly", () => {
    expect(stringifyStable({ a: 1 }).endsWith("}\n")).toBe(true);
  });

  it("compares deeply regardless of key insertion order", () => {
    expect(deepEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(stringifyCompact({ a: 1 })).toBe('{"a":1}');
  });
});
