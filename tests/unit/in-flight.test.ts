import { describe, expect, it } from "vitest";
import { inFlight } from "@/lib/core/in-flight";

describe("inFlight", () => {
  it("drops a second call for the same key while the first runs", async () => {
    const guard = inFlight();
    let calls = 0;
    let release!: () => void;
    const first = guard.run("a", () => new Promise<string>((r) => ((release = () => r("done")), calls++)));
    expect(guard.has("a")).toBe(true);
    expect(await guard.run("a", async () => (calls++, "again"))).toBeNull();
    release();
    expect(await first).toBe("done");
    expect(calls).toBe(1);
    expect(guard.has("a")).toBe(false);
  });
  it("lets other keys run and frees the key after a failure", async () => {
    const guard = inFlight();
    await expect(guard.run("a", async () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    expect(await guard.run("a", async () => 1)).toBe(1);
    expect(await guard.run("b", async () => 2)).toBe(2);
  });
});
