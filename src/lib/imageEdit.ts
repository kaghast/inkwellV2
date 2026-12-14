// Edits made to a picture in the block editor (crop, turn, mirror, colours). The
// file itself is untouched: Blok stores the edits in the block and draws them
// with CSS. Its read-only renderer ignores them, so the same maths live here.

export interface ImageEdit {
  /** Percent of the turned picture's box. */
  crop?: { x: number; y: number; w: number; h: number; round: boolean };
  rotation: 0 | 90 | 180 | 270;
  flipX: boolean;
  straighten: number;
  /** CSS filter, "" for none. */
  filter: string;
  /** Pixel size of the file when the editor saved it. */
  natural?: { w: number; h: number };
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

// Colour looks of Blok's image tool, as [function, value] steps
const LOOKS: Record<string, [string, number][]> = {
  vivid: [["saturate", 1.35], ["contrast", 1.1]],
  "vivid-warm": [["sepia", 0.2], ["saturate", 1.45], ["contrast", 1.1]],
  "vivid-cool": [["saturate", 1.35], ["contrast", 1.1], ["hue-rotate", -12]],
  dramatic: [["contrast", 1.3], ["saturate", 1.15], ["brightness", 0.95]],
  "dramatic-warm": [["contrast", 1.3], ["sepia", 0.2], ["saturate", 1.2], ["brightness", 0.95]],
  "dramatic-cool": [["contrast", 1.3], ["saturate", 1.1], ["hue-rotate", -10], ["brightness", 0.95]],
  chrome: [["contrast", 1.2], ["saturate", 1.25], ["brightness", 1.05]],
  lomo: [["contrast", 1.45], ["saturate", 1.4], ["brightness", 0.92]],
  warm: [["sepia", 0.25], ["saturate", 1.25]],
  golden: [["sepia", 0.35], ["saturate", 1.4], ["brightness", 1.05], ["contrast", 1.05]],
  cool: [["saturate", 1.05], ["hue-rotate", -12], ["brightness", 1.03]],
  dusk: [["sepia", 0.25], ["hue-rotate", -20], ["saturate", 1.15], ["brightness", 0.9]],
  fade: [["contrast", 0.85], ["brightness", 1.08], ["saturate", 0.75]],
  matte: [["contrast", 0.8], ["brightness", 1.1], ["saturate", 0.9]],
  pastel: [["saturate", 0.6], ["brightness", 1.15], ["contrast", 0.85]],
  film: [["contrast", 1.1], ["saturate", 0.85], ["sepia", 0.12], ["brightness", 1.02]],
  vintage: [["sepia", 0.35], ["contrast", 0.9], ["brightness", 1.05], ["saturate", 0.85]],
  retro: [["sepia", 0.4], ["hue-rotate", -15], ["saturate", 1.3], ["contrast", 0.95]],
  sepia: [["sepia", 0.75]],
  mono: [["grayscale", 1]],
  silvertone: [["grayscale", 1], ["sepia", 0.12], ["contrast", 1.1], ["brightness", 1.05]],
  noir: [["grayscale", 1], ["contrast", 1.4], ["brightness", 0.9]],
  "high-key": [["grayscale", 1], ["brightness", 1.2], ["contrast", 0.9]],
};
const NEUTRAL: Record<string, number> = { brightness: 1, contrast: 1, saturate: 1, grayscale: 0, sepia: 0, "hue-rotate": 0 };
const round = (v: number) => Math.round(v * 1e4) / 1e4;

function cssFilter(d: any): string {
  const strength = clamp(num(d.filterStrength) ?? 100, 0, 100) / 100;
  const steps = strength && typeof d.filter === "string" && Object.prototype.hasOwnProperty.call(LOOKS, d.filter) ? LOOKS[d.filter] : [];
  const out = steps.map(([fn, v]) => `${fn}(${round(NEUTRAL[fn] + (v - NEUTRAL[fn]) * strength)}${fn === "hue-rotate" ? "deg" : ""})`);
  const adjust = (k: string) => clamp(num(d.adjust?.[k]) ?? 0, -100, 100);
  if (adjust("brightness")) out.push(`brightness(${round(1 + adjust("brightness") / 200)})`);
  if (adjust("contrast")) out.push(`contrast(${round(1 + adjust("contrast") / 200)})`);
  if (adjust("saturation")) out.push(`saturate(${round(1 + adjust("saturation") / 100)})`);
  return out.join(" ");
}

/** The edits stored in an image block, or undefined when the picture is shown as it is. */
export function imageEditOf(data: any): ImageEdit | undefined {
  const d = data || {};
  let crop: ImageEdit["crop"];
  const c = d.crop;
  if (c && [c.x, c.y, c.w, c.h].every((v) => num(v) !== undefined) && c.w > 0 && c.h > 0) {
    const x = clamp(c.x, 0, 99.9);
    const y = clamp(c.y, 0, 99.9);
    crop = { x, y, w: Math.min(c.w, 100 - x), h: Math.min(c.h, 100 - y), round: c.shape === "circle" || c.shape === "ellipse" };
  }
  const edit: ImageEdit = {
    crop,
    rotation: ([90, 180, 270] as const).find((r) => r === d.rotation) ?? 0,
    flipX: d.flipX === true,
    straighten: clamp(num(d.straighten) ?? 0, -45, 45),
    filter: cssFilter(d),
  };
  if (num(d.naturalWidth)! > 0 && num(d.naturalHeight)! > 0) edit.natural = { w: d.naturalWidth, h: d.naturalHeight };
  const whole = !crop || (crop.w >= 100 && crop.h >= 100 && !crop.round);
  return whole && !edit.rotation && !edit.flipX && !edit.straighten && !edit.filter ? undefined : edit;
}

/** Shape of the visible part, and where the whole picture lies relative to it (percent of the visible part). */
export function editLayout(edit: ImageEdit, natural: { w: number; h: number }) {
  const turned = edit.rotation % 180 === 0 ? natural : { w: natural.h, h: natural.w };
  const c = edit.crop || { x: 0, y: 0, w: 100, h: 100 };
  // The file inside the turned box, centred; then that box scaled so that the crop fills the frame
  const w = (natural.w / turned.w) * 100;
  const h = (natural.h / turned.h) * 100;
  const sx = 100 / c.w;
  const sy = 100 / c.h;
  return {
    aspect: (c.w * turned.w) / (c.h * turned.h),
    width: w * sx,
    height: h * sy,
    left: ((100 - w) / 2 - c.x) * sx,
    top: ((100 - h) / 2 - c.y) * sy,
    transform: `rotate(${edit.rotation + edit.straighten}deg)${edit.flipX ? " scaleX(-1)" : ""}`,
  };
}
