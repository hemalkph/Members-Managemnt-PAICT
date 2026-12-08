type NavigatorLike = { userAgentData?: { brands?: { brand: string }[] } } | undefined;

/**
 * Whether the browser draws an SVG filter inside `backdrop-filter`, which the liquid glass rim needs.
 * Only Chromium does today; Safari and Firefox keep the frosted glass alone.
 * shortcut: brand sniffing, replace with a feature test once Safari or Firefox ship SVG backdrop filters
 */
export function canRefract(nav: NavigatorLike): boolean {
  return nav?.userAgentData?.brands?.some((b) => b.brand === "Chromium") ?? false;
}
