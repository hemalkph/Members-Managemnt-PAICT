import { afterEach, describe, expect, test, vi } from "vitest";
import { downloadFile, saveMethod } from "@/app/receipt/[token]/save-receipt";

describe("saveMethod", () => {
  test("phones with file sharing get the share sheet", () => {
    expect(saveMethod({ canShareFiles: true, touch: true })).toBe("share");
  });
  test("computers download, even when they can share (Windows has no save in its share panel)", () => {
    expect(saveMethod({ canShareFiles: true, touch: false })).toBe("download");
  });
  test("no file sharing → download", () => {
    expect(saveMethod({ canShareFiles: false, touch: true })).toBe("download");
  });
});

describe("downloadFile", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test("clicks a download link and frees the blob URL only afterwards", () => {
    vi.useFakeTimers();
    const a = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
    vi.stubGlobal("document", { createElement: () => a, body: { append: vi.fn() } });
    const revoke = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: revoke });

    downloadFile(new File(["png"], "PAICT-receipt-PS-1.png", { type: "image/png" }));

    expect(a.download).toBe("PAICT-receipt-PS-1.png");
    expect(a.href).toBe("blob:x");
    expect(a.click).toHaveBeenCalled();
    expect(revoke).not.toHaveBeenCalled(); // some Safari/Firefox versions cancel the download otherwise
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith("blob:x");
  });
});
