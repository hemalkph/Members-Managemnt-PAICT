import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";

describe("SlidingNumber", () => {
  it("paints a still number as plain text, without the digit wheels", () => {
    const html = renderToStaticMarkup(createElement(SlidingNumber, { number: 1234 }));
    expect(html).toContain("1,234");
    expect(html).not.toContain('data-slot="sliding-number"');
  });
});
