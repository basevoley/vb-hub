import { vi } from 'vitest';

/**
 * Creates a Supabase query builder mock that supports chaining and is awaitable.
 * Any method call returns the same proxy (enabling fluent chaining), and
 * awaiting the proxy resolves with `resolveValue`.
 */
export function makeSupabaseChain<T>(resolveValue: T) {
  type Chain = PromiseLike<T> & Record<string, (...args: unknown[]) => Chain>;

  const proxy: Chain = new Proxy({} as Chain, {
    get(_target, prop) {
      if (prop === 'then') {
        return (resolve: (v: T) => unknown, reject?: (e: unknown) => unknown) =>
          Promise.resolve(resolveValue).then(resolve, reject);
      }
      if (prop === 'catch') {
        return (reject: (e: unknown) => unknown) =>
          Promise.resolve(resolveValue).catch(reject);
      }
      // Every other method returns the same proxy for further chaining,
      // wrapped in a vi.fn() so call assertions work.
      return vi.fn(() => proxy);
    },
  });

  return proxy;
}

/** Builds a minimal mock Supabase client for route handler tests. */
export function makeMockSupabase({
  user = { id: 'user-1', email: 'test@example.com' } as { id: string; email: string } | null,
  fromResult = { data: [], error: null } as unknown,
} = {}) {
  const getUser = vi.fn().mockResolvedValue({ data: { user } });
  const from = vi.fn(() => makeSupabaseChain(fromResult));
  return { auth: { getUser }, from };
}
