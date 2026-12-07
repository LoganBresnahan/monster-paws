import { describe, expect, it, vi } from "vitest";
import { staleWhileRevalidate } from "@/core/stale-cache";

/** The cache in front of browse's facet grid (ADR-0015 as amended 2026-12-07), on a clock the test owns. */

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

function setup(maxEntries = 8) {
  let t = 0;
  const errors: unknown[] = [];
  const cache = staleWhileRevalidate<string>({
    ttlMs: 1000,
    maxEntries,
    now: () => t,
    onRefreshError: (err) => errors.push(err),
  });
  return { cache, errors, advance: (ms: number) => (t += ms) };
}

describe("staleWhileRevalidate", () => {
  it("loads a key once and answers from memory until it is stale", async () => {
    const { cache, advance } = setup();
    const load = vi.fn(async () => "v1");
    expect(await cache.get("k", load)).toBe("v1");
    advance(999);
    expect(await cache.get("k", load)).toBe("v1");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("answers a stale key with its old value at once, and refreshes it behind the caller, once", async () => {
    const { cache, advance } = setup();
    await cache.get("k", async () => "v1");
    advance(1000);
    const next = deferred<string>();
    const load = vi.fn(() => next.promise);
    expect(await cache.get("k", load)).toBe("v1");
    expect(await cache.get("k", load)).toBe("v1");
    expect(load).toHaveBeenCalledTimes(1);
    next.resolve("v2");
    await settle();
    expect(await cache.get("k", load)).toBe("v2");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("gives callers waiting on a key's first load the same load", async () => {
    const { cache } = setup();
    const first = deferred<string>();
    const load = vi.fn(() => first.promise);
    const a = cache.get("k", load);
    const b = cache.get("k", load);
    first.resolve("v1");
    expect(await Promise.all([a, b])).toEqual(["v1", "v1"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("keeps the old value when a refresh fails, reports it, and tries again on the next request", async () => {
    const { cache, errors, advance } = setup();
    await cache.get("k", async () => "v1");
    advance(1000);
    const boom = new Error("database away");
    expect(await cache.get("k", () => Promise.reject(boom))).toBe("v1");
    await settle();
    expect(errors).toEqual([boom]);
    const load = vi.fn(async () => "v2");
    expect(await cache.get("k", load)).toBe("v1");
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
    expect(await cache.get("k", load)).toBe("v2");
  });

  it("never keeps a failed first load: the caller sees the error and the next request loads again", async () => {
    const { cache } = setup();
    await expect(cache.get("k", () => Promise.reject(new Error("no")))).rejects.toThrow("no");
    expect(cache.size).toBe(0);
    expect(await cache.get("k", async () => "v1")).toBe("v1");
  });

  it("holds at most maxEntries keys, dropping the least recently used", async () => {
    const { cache } = setup(2);
    await cache.get("a", async () => "a1");
    await cache.get("b", async () => "b1");
    await cache.get("a", async () => "unused");
    await cache.get("c", async () => "c1");
    expect(cache.size).toBe(2);
    expect(await cache.get("a", async () => "a2")).toBe("a1");
    expect(await cache.get("b", async () => "b2")).toBe("b2");
  });

  it("forgets everything on clear", async () => {
    const { cache } = setup();
    await cache.get("k", async () => "v1");
    cache.clear();
    expect(cache.size).toBe(0);
    expect(await cache.get("k", async () => "v2")).toBe("v2");
  });
});
