/** One call per key at a time: a second call while the first is still running returns null at once. */
export function inFlight() {
  const running = new Set<string>();
  return {
    has: (key: string) => running.has(key),
    async run<T>(key: string, fn: () => Promise<T>): Promise<T | null> {
      if (running.has(key)) return null;
      running.add(key);
      try {
        return await fn();
      } finally {
        running.delete(key);
      }
    },
  };
}
