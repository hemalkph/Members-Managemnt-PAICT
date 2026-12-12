/**
 * Studio-lit 3D empty printroom shelf visual for the "No tutes yet" empty state.
 * Soft radial edge-fade keeps the edges blended into both light and dark page surfaces.
 */
export function EmptyRackArt() {
  const maskStyle = {
    maskImage: "radial-gradient(closest-side, black 72%, transparent 100%)",
    WebkitMaskImage: "radial-gradient(closest-side, black 72%, transparent 100%)",
  };

  return (
    <div className="relative h-36 w-64 select-none" style={maskStyle}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Local static WebP empty-state render */}
      <img
        src="/rack/empty-rack-light.webp"
        alt="An empty light-oak printroom storage shelf waiting for its first booklets"
        width={640}
        height={360}
        draggable={false}
        decoding="async"
        className="size-full object-contain dark:hidden"
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- Local static WebP empty-state render */}
      <img
        src="/rack/empty-rack-dark.webp"
        alt="An empty dark graphite printroom storage shelf waiting for its first booklets"
        width={640}
        height={360}
        draggable={false}
        decoding="async"
        className="hidden size-full object-contain dark:block"
      />
    </div>
  );
}
