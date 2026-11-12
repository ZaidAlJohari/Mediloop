// Geometry of the MediLoop figure-eight, shared by the loader and the opening animation.
// A 1:2 Lissajous curve (x = sin t, y = sin 2t) gives the infinity shape with round loops and
// a single crossing in the middle, like the logo ribbon. The path is a closed polyline, so its
// length is exact, and a dash pattern with period === length wraps with no visible seam.

export type LoopGeometry = { d: string; length: number; width: number; height: number; pad: number };

/**
 * @param width  drawing width in px (curve spans width - 2 * pad)
 * @param ratio  height / width of the curve itself
 * @param pad    inset so a thick, round-capped stroke is not clipped
 */
export function loopGeometry(width: number, ratio = 0.46, pad = 0, samples = 160): LoopGeometry {
  const w = Math.max(1, width - 2 * pad), h = w * ratio;
  const cx = pad + w / 2, cy = pad + h / 2;
  let d = '', length = 0, px = 0, py = 0;
  for (let i = 0; i <= samples; i++) {
    // Start at the crossing, heading up into the right loop (as the logo's mint end).
    const a = (i / samples) * 2 * Math.PI;
    const x = cx + (w / 2) * Math.sin(a), y = cy - (h / 2) * Math.sin(2 * a);
    const rx = Math.round(x * 100) / 100, ry = Math.round(y * 100) / 100;
    if (i === 0) d = `M${rx} ${ry}`;
    else { d += `L${rx} ${ry}`; length += Math.hypot(rx - px, ry - py); }
    px = rx; py = ry;
  }
  return { d: d + 'Z', length, width: w + 2 * pad, height: h + 2 * pad, pad };
}

/**
 * Dash for a segment of `segment` px whose leading edge sits at fraction `head` (0..1) of the
 * path. Period equals the path length, so head = 0 and head = 1 render identically.
 */
export function cometDash(length: number, segment: number, head: number) {
  const seg = Math.min(segment, length * 0.98);
  return { dasharray: [seg, length - seg] as const, offset: seg - head * length };
}

/**
 * Gentle easing for an endless loop: speed varies ±amount around constant but never stops, and
 * position and speed both match at the wrap (f(0)=0, f(1)=1, f'(0)=f'(1)), so there is no jump.
 */
export function loopEase(t: number, amount = 0.35) {
  'worklet';
  return t - (amount * Math.sin(2 * Math.PI * t)) / (2 * Math.PI);
}
