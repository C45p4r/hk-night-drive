/**
 * Gantry panels as canvas textures, following the TD rules in the skill:
 * expressway green with a white border, English above Traditional Chinese, the exit
 * number white on a black plate, the route number black on a yellow shield, and a
 * down arrow over each lane the panel stands over.
 *
 * A panel spans one or more lanes: over the exit lane, the exit's destinations (up
 * to two, long English names wrapping); over the mainline, Route 4 to Central. The
 * advance signs (AIS, ADS) carry a distance beside the lane's arrow, as TPDM Vol. 3
 * Diagram 3.3.3.2 (i) draws it ("500m", bottom left).
 *
 * Fonts: "Inter Sign" stands in for the Transport face (Inter with its tailed l)
 * and "Noto Sans TC Sign" for the Chinese; both are self-hosted OFL subsets (fonts.ts).
 */
import { CanvasTexture, SRGBColorSpace } from 'three/webgpu';
import { SIGN_CJK, SIGN_LATIN } from '../fonts';
import type { Destination } from '../road/exits';
import { LANE } from '../road/layout';

/** Panel height, and the gap between neighbouring panels (m). */
export const PANEL = { height: 3.8, gap: 0.3 } as const;
const PX = 160;
const H = Math.round(PANEL.height * PX);

export const EXPRESSWAY_GREEN = '#00703C';
const LATIN = SIGN_LATIN;
const CJK = SIGN_CJK;

export type PanelSpec = {
  /** Exit number on a black plate, and/or the route number on a yellow shield. */
  exit?: string;
  route?: string;
  destinations: readonly Destination[];
  /** Lanes the panel stands over, each with a down arrow. */
  lanes: number;
  /** Distance legend left of the arrow on an advance sign ("1km", "500m"). */
  distance?: string;
};

/** Width of a panel over `lanes` lanes (m). */
export function panelWidth(lanes: number): number {
  return lanes * LANE - PANEL.gap;
}

const INSET = 34;
/** The arrows' band at the bottom of the panel (px). */
const ARROW_TOP = H - 138;
const ARROW_BOTTOM = H - 32;
/** Where the plates sit, and where the text may go (px). */
const PLATE_TOP = 30;
const PLATE_H = 70;
const TEXT_TOP = PLATE_TOP + PLATE_H + 14;
const TEXT_BOTTOM = ARROW_TOP - 16;

type Line = { text: string; font: string; size: number };

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

/** Largest size from `size` down to `min` at which `text` fits `maxWidth`, or `min`. */
function fitSize(c: CanvasRenderingContext2D, text: string, font: (size: number) => string, size: number, min: number, maxWidth: number) {
  let s = size;
  c.font = font(s);
  while (c.measureText(text).width > maxWidth && s > min) {
    s -= 2;
    c.font = font(s);
  }
  return s;
}

const latin = (s: number) => `700 ${s}px ${LATIN}`;
const cjk = (s: number) => `600 ${s}px ${CJK}`;

/**
 * The text lines for the destinations: English over Chinese for each. One
 * destination is set large; two are set smaller, and an English name too long for
 * the width even at the smallest size wraps at a space.
 */
function textLines(c: CanvasRenderingContext2D, destinations: readonly Destination[], maxWidth: number): Line[] {
  const one = destinations.length === 1;
  const en = one ? 104 : 64;
  const zh = one ? 96 : 60;
  const minEn = one ? 70 : 46;
  const out: Line[] = [];
  for (const d of destinations) {
    let size = fitSize(c, d.english, latin, en, minEn, maxWidth);
    c.font = latin(size);
    if (c.measureText(d.english).width > maxWidth) {
      // Wrap at the last space that leaves a first line that fits, at a size both lines share.
      const words = d.english.split(' ');
      let cut = words.length - 1;
      while (cut > 1 && c.measureText(words.slice(0, cut).join(' ')).width > maxWidth) cut--;
      const first = words.slice(0, cut).join(' ');
      const rest = words.slice(cut).join(' ');
      size = Math.min(fitSize(c, first, latin, en, minEn, maxWidth), fitSize(c, rest, latin, en, minEn, maxWidth));
      out.push({ text: first, font: latin(size), size }, { text: rest, font: latin(size), size });
    } else out.push({ text: d.english, font: latin(size), size });
    const zs = fitSize(c, d.chinese, cjk, zh, 40, maxWidth);
    out.push({ text: d.chinese, font: cjk(zs), size: zs });
  }
  return out;
}

function downArrow(c: CanvasRenderingContext2D, cx: number, top: number, bottom: number) {
  const shaft = 26;
  const headW = 96;
  const headL = 66;
  c.beginPath();
  c.moveTo(cx - shaft / 2, top);
  c.lineTo(cx + shaft / 2, top);
  c.lineTo(cx + shaft / 2, bottom - headL);
  c.lineTo(cx + headW / 2, bottom - headL);
  c.lineTo(cx, bottom);
  c.lineTo(cx - headW / 2, bottom - headL);
  c.lineTo(cx - shaft / 2, bottom - headL);
  c.closePath();
  c.fill();
}

/** The plates' total width (px); draws them from `x` when `draw` is set. */
function plates(c: CanvasRenderingContext2D, spec: PanelSpec, x: number, draw: boolean): number {
  let w = 0;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if (spec.exit) {
    c.font = `700 56px ${LATIN}`;
    const pw = Math.max(PLATE_H, c.measureText(spec.exit).width + 26);
    if (draw) {
      c.fillStyle = '#000000';
      c.fillRect(x, PLATE_TOP, pw, PLATE_H);
      c.fillStyle = '#ffffff';
      c.fillText(spec.exit, x + pw / 2, PLATE_TOP + PLATE_H / 2 + 2);
    }
    w += pw + 14;
  }
  if (spec.route) {
    const sx = x + w;
    const sw = 76;
    if (draw) {
      c.fillStyle = '#ffd200';
      roundRect(c, sx, PLATE_TOP, sw, PLATE_H, 10);
      c.fill();
      c.strokeStyle = '#000000';
      c.lineWidth = 4;
      roundRect(c, sx + 5, PLATE_TOP + 5, sw - 10, PLATE_H - 10, 7);
      c.stroke();
      c.fillStyle = '#000000';
      c.font = `700 54px ${LATIN}`;
      c.fillText(spec.route, sx + sw / 2, PLATE_TOP + PLATE_H / 2 + 2);
    }
    w += sw + 14;
  }
  return Math.max(0, w - 14);
}

export function drawPanel(spec: PanelSpec): HTMLCanvasElement {
  const W = Math.round(panelWidth(spec.lanes) * PX);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;

  c.fillStyle = EXPRESSWAY_GREEN;
  roundRect(c, 0, 0, W, H, 20);
  c.fill();
  c.strokeStyle = '#ffffff';
  c.lineWidth = 9;
  roundRect(c, 12, 12, W - 24, H - 24, 14);
  c.stroke();

  // The text block: plates, then each destination. Left-aligned over one lane, centred over several.
  const maxWidth = W - 2 * INSET;
  const lines = textLines(c, spec.destinations, maxWidth);
  const lineH = (l: Line) => l.size * 1.18;
  let blockW = plates(c, spec, 0, false);
  for (const l of lines) {
    c.font = l.font;
    blockW = Math.max(blockW, c.measureText(l.text).width);
  }
  const x = spec.lanes > 1 ? Math.round((W - blockW) / 2) : INSET;
  plates(c, spec, x, true);

  const total = lines.reduce((sum, l) => sum + lineH(l), 0);
  let y = TEXT_TOP + Math.max(0, (TEXT_BOTTOM - TEXT_TOP - total) / 2);
  c.fillStyle = '#ffffff';
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  for (const l of lines) {
    y += lineH(l);
    c.font = l.font;
    c.fillText(l.text, x, y - l.size * 0.22);
  }

  // A down arrow over the centre of each lane.
  for (let i = 0; i < spec.lanes; i++) {
    downArrow(c, ((i + 0.5) * LANE - PANEL.gap / 2) * PX, ARROW_TOP, ARROW_BOTTOM);
  }
  // The distance, in the arrow band left of the (first) arrow.
  if (spec.distance) {
    const arrowLeft = (0.5 * LANE - PANEL.gap / 2) * PX - 48;
    const size = fitSize(c, spec.distance, latin, 84, 50, arrowLeft - INSET - 12);
    c.font = latin(size);
    c.textAlign = 'right';
    c.textBaseline = 'alphabetic';
    c.fillText(spec.distance, arrowLeft - 12, ARROW_BOTTOM - 6);
  }
  return canvas;
}

export function panelTexture(spec: PanelSpec): CanvasTexture {
  const t = new CanvasTexture(drawPanel(spec));
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
