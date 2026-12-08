import { describe, expect, it } from "vitest";
import { autoLoads, fresh } from "@/lib/review/file-links";

describe("file links cache", () => {
  it("reuses links while at least 10 seconds remain", () => {
    expect(fresh({ expiresAt: 100_000 }, 89_000)).toBe(true);
    expect(fresh({ expiresAt: 100_000 }, 91_000)).toBe(false);
    expect(fresh(undefined, 0)).toBe(false);
  });
  it("loads images by itself, PDFs and other files on click", () => {
    expect(autoLoads("image")).toBe(true);
    expect(autoLoads("pdf")).toBe(false);
    expect(autoLoads("file")).toBe(false);
  });
});
