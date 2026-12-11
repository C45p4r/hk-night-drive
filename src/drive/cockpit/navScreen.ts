/**
 * The 10.3-inch centre screen (brief: Centre panel): a heading-up nav map of the
 * road the car is on, and a boot splash at start-up.
 *
 * - The map is drawn from the road layout itself (road/layout.ts): the lanes, the
 *   slip road splitting off past the lay-by and back, the gantry, the harbour on the
 *   right and North Point's streets on the left. Distances across the road are drawn
 *   nine times larger than along it, as lane guidance widens a road.
 * - A pin at the lay-by, and a panel beside the map: the next lay-by and About this
 *   drive, then the next exit. The Remote Touch moves a cursor over the first two;
 *   pressing it (or clicking the screen) pulls over at the lay-by or opens the
 *   dialog. MENU opens a menu of them.
 * - Boot: the c45p4r splash fades in and out, then the map comes up.
 */
import { car, clockText, START_UP, startPhase, STATIONS } from '../car';
import { SIGN_LATIN } from '../fonts';
import { exitAt } from '../road/exits';
import { edges, gantriesBetween, gantryAhead, LANE, LANES, LAYBY_PULL, LAYBY_S, laneCentre, lanePosition, LOOP, loopS, SLIP_LANES, slipShift } from '../road/layout';
import { bayAt, drive, laneAt, legLine } from '../sim';
import { destinationInfo, trip } from '../routes/trip';
import type { Display } from './screens';

/** What the cursor can pick: pull over at the next lay-by, About this drive, or back to the map. */
export type Target = { kind: 'layby' } | { kind: 'about' } | { kind: 'map' } | { kind: 'destination' };

/** The panel's rows (and the menu's tiles, with Map). */
const ITEMS: { target: Target; label: string; pin: string }[] = [
  { target: { kind: 'layby' }, label: 'Lay-by', pin: 'P' },
  { target: { kind: 'destination' }, label: 'Destination', pin: 'N' },
  { target: { kind: 'about' }, label: 'About this drive', pin: 'i' },
];

/** The Remote Touch cursor (canvas px), the menu, and what the cursor is over. */
export const nav = {
  cursor: { x: -1, y: -1 },
  menu: false,
  hover: null as Target | null,
  /** Where the targets were drawn last frame, for hit tests. */
  hits: [] as { target: Target; x: number; y: number; w: number; h: number; round?: boolean }[],
};

const C = {
  land: '#0b1324',
  street: '#18223a',
  water: '#0a2346',
  waterInk: 'rgba(120, 170, 230, 0.55)',
  road: '#c28a3e',
  roadEdge: '#7a5523',
  lane: 'rgba(40, 24, 6, 0.55)',
  ink: '#e8eefb',
  muted: 'rgba(200, 214, 240, 0.6)',
  panel: '#0a1228',
  rule: 'rgba(160, 190, 240, 0.16)',
  accent: '#3aa0ff',
  gantry: '#1f9a55',
  pin: '#3aa0ff',
};

function font(c: CanvasRenderingContext2D, size: number, weight = 500) {
  c.font = `${weight} ${Math.round(size)}px ${SIGN_LATIN}`;
}

/** Metres to the next lay-by (0 when parked at it). */
function toLayby(): number {
  const l = loopS(drive.s);
  if (drive.phase === 'parked') return 0;
  return l <= LAYBY_S ? LAYBY_S - l : LOOP - l + LAYBY_S;
}

function distanceText(m: number): string {
  if (m < 1) return 'Here';
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}

function drawMap(c: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number) {
  const ky = h / 420; // px per metre along the road: ~360 m ahead, ~60 m behind
  const kx = ky * 9; // px per metre across it, so each lane has room for its pin
  const carY = y0 + h * 0.84;
  const midX = x0 + w * 0.5;
  const centreM = laneCentre(2);
  const sx = (x: number) => midX + (x - centreM) * kx;
  const sy = (s: number) => carY - (s - drive.s) * ky;

  c.save();
  c.beginPath();
  c.rect(x0, y0, w, h);
  c.clip();
  c.fillStyle = C.land;
  c.fillRect(x0, y0, w, h);

  const sFrom = drive.s - 70;
  const sTo = drive.s + (carY - y0) / ky + 10;
  const samples: number[] = [];
  for (let s = Math.floor(sFrom / 6) * 6; s <= sTo; s += 6) samples.push(s);

  // North Point's streets on the left: a parallel road and cross streets every 70 m.
  const leftEdge = sx(laneCentre(1) - LANE / 2 - 7) - 10;
  c.strokeStyle = C.street;
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(x0 + w * 0.12, y0);
  c.lineTo(x0 + w * 0.12, y0 + h);
  for (let s = Math.ceil(sFrom / 70) * 70; s <= sTo; s += 70) {
    c.moveTo(x0, sy(s));
    c.lineTo(leftEdge, sy(s));
  }
  c.stroke();

  // The harbour on the right, its shore wandering a little.
  const shore = (s: number) => sx(laneCentre(LANES) + LANE / 2) + 14 + 6 * Math.sin(s / 90);
  c.fillStyle = C.water;
  c.beginPath();
  c.moveTo(x0 + w, sy(samples[0]));
  samples.forEach((s) => c.lineTo(shore(s), sy(s)));
  c.lineTo(x0 + w, sy(samples[samples.length - 1]));
  c.closePath();
  c.fill();

  // The road: the exit lane (it splits off past the lay-by and back) and the mainline.
  const band = (left: (s: number) => number, right: (s: number) => number) => {
    c.beginPath();
    samples.forEach((s, i) => (i ? c.lineTo(sx(left(s)), sy(s)) : c.moveTo(sx(left(s)), sy(s))));
    [...samples].reverse().forEach((s) => c.lineTo(sx(right(s)), sy(s)));
    c.closePath();
    c.fillStyle = C.road;
    c.fill();
    c.strokeStyle = C.roadEdge;
    c.lineWidth = 1.5;
    c.stroke();
  };
  band(
    (s) => edges(s).left,
    (s) => edges(s).slipRight,
  );
  band(
    () => 0,
    (s) => edges(s).right,
  );
  // Lane lines between the slip road's lanes (if more than one) and the mainline's.
  c.strokeStyle = C.lane;
  c.lineWidth = 1;
  c.setLineDash([4, 5]);
  for (let lane = 1; lane < LANES; lane++) {
    if (lane === SLIP_LANES) continue;
    const shift = lane < SLIP_LANES;
    c.beginPath();
    samples.forEach((s, i) => {
      const x = sx(laneCentre(lane) + LANE / 2 + (shift ? slipShift(s) : 0));
      if (i) c.lineTo(x, sy(s));
      else c.moveTo(x, sy(s));
    });
    c.stroke();
  }
  c.setLineDash([]);

  // The gantries and the lay-by pin, in each loop in view.
  const loopBase = Math.floor(drive.s / LOOP) * LOOP;
  for (const { s: gs } of gantriesBetween(loopBase - LOOP, loopBase + 2 * LOOP)) {
    const g = sy(gs);
    if (g > y0 - 10 && g < y0 + h + 10) {
      c.fillStyle = '#d9dde6';
      c.fillRect(sx(laneCentre(1) - LANE / 2) - 4, g - 1.5, sx(laneCentre(LANES) + LANE / 2) - sx(laneCentre(1) - LANE / 2) + 8, 3);
      c.fillStyle = C.gantry;
      for (let lane = 1; lane <= LANES; lane++) c.fillRect(sx(laneCentre(lane)) - kx * 1.4, g - 6, kx * 2.8, 5);
    }
  }
  for (const base of [loopBase - LOOP, loopBase, loopBase + LOOP]) {
    const ly = sy(base + LAYBY_S);
    if (ly < y0 - 20 || ly > y0 + h + 20) continue;
    const x = sx(laneCentre(1) + slipShift(base + LAYBY_S) - LAYBY_PULL);
    pin(c, x, ly, 'P', nav.hover?.kind === 'layby');
    nav.hits.push({ target: { kind: 'layby' }, x: x - 12, y: ly - 30, w: 24, h: 30, round: true });
  }

  // Labels.
  c.textBaseline = 'middle';
  c.fillStyle = C.waterInk;
  font(c, h * 0.045, 600);
  c.textAlign = 'center';
  const waterX = (shore(drive.s + 200) + x0 + w) / 2;
  c.fillText('Victoria', waterX, y0 + h * 0.3);
  c.fillText('Harbour', waterX, y0 + h * 0.3 + h * 0.055);
  c.fillStyle = 'rgba(200, 214, 240, 0.32)';
  c.fillText('NORTH', x0 + w * 0.12, y0 + h * 0.46);
  c.fillText('POINT', x0 + w * 0.12, y0 + h * 0.46 + h * 0.055);
  c.fillStyle = C.ink;
  font(c, h * 0.045, 600);
  c.textAlign = 'left';
  c.fillText('↑ Central', shore(drive.s + 300) + 12, y0 + h * 0.06);
  c.textAlign = 'center';

  // The car.
  const x = sx(lanePosition(laneAt(), drive.s, bayAt(drive.s)).x);
  c.shadowColor = C.accent;
  c.shadowBlur = 10;
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.moveTo(x, carY - 13);
  c.lineTo(x + 9, carY + 9);
  c.lineTo(x, carY + 4);
  c.lineTo(x - 9, carY + 9);
  c.closePath();
  c.fill();
  c.shadowBlur = 0;

  // The road's name, and the scale.
  font(c, h * 0.042, 600);
  const name = 'Island Eastern Corridor';
  const tw = c.measureText(name).width + 24;
  c.fillStyle = 'rgba(6, 11, 24, 0.85)';
  roundRect(c, midX - tw / 2, y0 + h - h * 0.085, tw, h * 0.065, h * 0.03);
  c.fill();
  c.fillStyle = C.ink;
  c.fillText(name, midX, y0 + h - h * 0.052);
  c.strokeStyle = C.muted;
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(x0 + 14, y0 + h - 16);
  c.lineTo(x0 + 14, y0 + h - 12);
  c.lineTo(x0 + 14 + 100 * ky, y0 + h - 12);
  c.lineTo(x0 + 14 + 100 * ky, y0 + h - 16);
  c.stroke();
  c.fillStyle = C.muted;
  font(c, h * 0.034);
  c.textAlign = 'left';
  c.fillText('100 m', x0 + 18 + 100 * ky, y0 + h - 14);
  c.restore();
}

function pin(c: CanvasRenderingContext2D, x: number, y: number, label: string, hover: boolean) {
  const r = hover ? 11 : 9;
  c.fillStyle = hover ? '#ffffff' : C.pin;
  c.beginPath();
  c.arc(x, y - r - 8, r, Math.PI * 0.8, Math.PI * 2.2);
  c.lineTo(x, y);
  c.closePath();
  c.fill();
  c.fillStyle = hover ? C.pin : '#ffffff';
  font(c, label.length > 1 ? r * 0.95 : r * 1.25, 700);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(label, x, y - r - 8 + 0.5);
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

function drawPanel(c: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number) {
  c.fillStyle = C.panel;
  c.fillRect(x0, y0, w, h);
  const pad = w * 0.07;
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.fillStyle = C.muted;
  font(c, h * 0.065, 600);
  c.fillText('Route', x0 + pad, y0 + h * 0.08);
  const rowH = h * 0.135;
  const top = y0 + h * 0.15;
  const metres = toLayby();
  ITEMS.forEach((d, i) => {
    const y = top + i * rowH;
    const hover = sameTarget(nav.hover, d.target);
    if (hover) {
      c.fillStyle = 'rgba(58, 160, 255, 0.28)';
      roundRect(c, x0 + pad * 0.5, y + 2, w - pad, rowH - 4, 6);
      c.fill();
    }
    nav.hits.push({ target: d.target, x: x0, y, w, h: rowH });
    c.fillStyle = C.pin;
    c.beginPath();
    c.arc(x0 + pad + rowH * 0.18, y + rowH / 2, rowH * 0.18, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffffff';
    font(c, rowH * (d.pin.length > 1 ? 0.18 : 0.24), 700);
    c.textAlign = 'center';
    c.fillText(d.pin, x0 + pad + rowH * 0.18, y + rowH / 2 + 0.5);
    c.textAlign = 'left';
    c.fillStyle = C.ink;
    font(c, rowH * 0.4, 600);
    if (d.target.kind === 'destination') {
      // The destination's name in place of the label, or "Destination" when there is none.
      const dest = destinationInfo();
      let text = dest ? dest.en : d.label;
      while (c.measureText(text).width > w - pad * 2 - rowH * 0.5 && text.length > 4) text = `${text.slice(0, -2)}…`;
      c.fillStyle = dest ? C.ink : C.muted;
      c.fillText(text, x0 + pad + rowH * 0.5, y + rowH / 2);
      return;
    }
    c.fillText(d.label, x0 + pad + rowH * 0.5, y + rowH / 2);
    if (d.target.kind !== 'layby') return;
    c.textAlign = 'right';
    c.fillStyle = C.muted;
    font(c, rowH * 0.32);
    c.fillText(trip.leg ? '—' : distanceText(metres), x0 + w - pad, y + rowH / 2);
  });
  if (trip.leg) drawStreet(c, x0 + pad, top + ITEMS.length * rowH + h * 0.05, w - 2 * pad, h);
  else drawNextExit(c, x0 + pad, top + ITEMS.length * rowH + h * 0.05, w - 2 * pad, h);
  // Now playing.
  const a = car.audio;
  c.strokeStyle = C.rule;
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(x0 + pad, y0 + h * 0.86);
  c.lineTo(x0 + w - pad, y0 + h * 0.86);
  c.stroke();
  c.textAlign = 'left';
  c.fillStyle = C.muted;
  font(c, h * 0.055);
  const playing = a.source === 'radio' ? `FM ${STATIONS[a.station].toFixed(1)}` : `Bluetooth · Track ${a.track}${a.playing ? '' : ' · paused'}`;
  c.fillText(a.muted ? 'Audio muted' : playing, x0 + pad, y0 + h * 0.93);
}

/** On a route: the street the car is on, and how far to the car park (or back to the Corridor). */
function drawStreet(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const line = legLine();
  if (!line) return;
  const st = line.streetAt(trip.ls);
  const left = Math.max(0, line.length - trip.ls);
  const dest = destinationInfo();
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.fillStyle = C.muted;
  font(c, h * 0.05, 600);
  c.fillText(trip.leg === 'there' ? `To ${dest?.en ?? 'car park'}` : 'Back to Route 4', x, y + h * 0.03);
  c.textAlign = 'right';
  c.fillText(distanceText(left), x + w, y + h * 0.03);
  c.textAlign = 'left';
  c.fillStyle = C.ink;
  font(c, h * 0.06, 600);
  let text = st.en || (st.kind.includes('link') ? 'Slip road' : '');
  while (c.measureText(text).width > w && text.length > 4) text = `${text.slice(0, -2)}…`;
  c.fillText(text, x, y + h * 0.11);
  if (st.zh) {
    c.fillStyle = C.muted;
    font(c, h * 0.05, 500);
    c.fillText(st.zh, x, y + h * 0.18);
  }
}

/** On a route, the map is the route itself, heading up around the car. */
function drawRouteMap(c: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number) {
  const line = legLine();
  if (!line) return;
  const k = h / 420;
  const carY = y0 + h * 0.8;
  const midX = x0 + w * 0.5;
  const f = line.frameAt(trip.ls);
  const cx = f.p.x;
  const cz = f.p.z;
  const hx = f.t.x;
  const hz = f.t.z;
  const hl = Math.hypot(hx, hz) || 1;
  const fx = hx / hl;
  const fz = hz / hl;
  // Into the car's frame: forward up the screen, right to the right.
  const at = (s: number) => {
    const p = line.frameAt(s).p;
    const dx = p.x - cx;
    const dz = p.z - cz;
    const ahead = dx * fx + dz * fz;
    const right = dx * -fz + dz * fx;
    return [midX + right * k, carY - ahead * k] as const;
  };
  c.save();
  c.beginPath();
  c.rect(x0, y0, w, h);
  c.clip();
  c.fillStyle = C.land;
  c.fillRect(x0, y0, w, h);
  const from = Math.max(0, trip.ls - 120);
  const to = Math.min(line.length, trip.ls + 600);
  for (const [width, colour] of [
    [k * 14, C.roadEdge],
    [k * 11, C.road],
  ] as const) {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.beginPath();
    for (let s = from; s <= to; s += 4) {
      const [x, y] = at(s);
      if (s === from) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
  }
  // The car park at the end of the there leg.
  if (trip.leg === 'there' && line.length - trip.ls < 600) {
    const [x, y] = at(line.length);
    c.fillStyle = C.pin;
    c.beginPath();
    c.arc(x, y, h * 0.035, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffffff';
    font(c, h * 0.04, 700);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('P', x, y + 0.5);
  }
  // The car.
  c.fillStyle = C.accent;
  c.beginPath();
  c.moveTo(midX, carY - h * 0.035);
  c.lineTo(midX + h * 0.022, carY + h * 0.02);
  c.lineTo(midX - h * 0.022, carY + h * 0.02);
  c.closePath();
  c.fill();
  c.restore();
}

/** The next exit: its number on a black plate, its destinations, and the distance to its gantry. */
function drawNextExit(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const ahead = gantryAhead(drive.s);
  const exit = exitAt(drive.s + ahead);
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.fillStyle = C.muted;
  font(c, h * 0.05, 600);
  c.fillText('Next exit', x, y + h * 0.03);
  c.textAlign = 'right';
  c.fillText(distanceText(ahead), x + w, y + h * 0.03);
  const top = y + h * 0.075;
  const plate = h * 0.085;
  font(c, plate * 0.62, 700);
  const pw = Math.max(plate, c.measureText(exit.number).width + plate * 0.4);
  c.fillStyle = '#000000';
  c.fillRect(x, top, pw, plate);
  c.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  c.lineWidth = 1;
  c.strokeRect(x + 0.5, top + 0.5, pw - 1, plate - 1);
  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  c.fillText(exit.number, x + pw / 2, top + plate / 2 + 0.5);
  c.textAlign = 'left';
  c.fillStyle = C.ink;
  font(c, h * 0.052, 600);
  exit.destinations.forEach((d, i) => {
    const ty = top + plate / 2 + i * h * 0.068;
    let text = d.english;
    while (c.measureText(text).width > w - pw - 10 && text.length > 4) text = `${text.slice(0, -2)}…`;
    c.fillText(text, x + pw + 10, ty);
  });
}

function drawMenu(c: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number) {
  c.fillStyle = 'rgba(4, 8, 18, 0.94)';
  c.fillRect(x0, y0, w, h);
  const items: { target: Target; label: string }[] = [
    { target: { kind: 'layby' }, label: 'Pull over' },
    { target: { kind: 'destination' }, label: 'Destination' },
    { target: { kind: 'about' }, label: 'About this drive' },
    { target: { kind: 'map' }, label: 'Map' },
  ];
  const cols = 4;
  const gap = w * 0.02;
  const tw = (w - gap * (cols + 1)) / cols;
  const th = (h - gap * 2) * 0.6;
  items.forEach((item, i) => {
    const x = x0 + gap + (i % cols) * (tw + gap);
    const y = y0 + (h - th) / 2 + Math.floor(i / cols) * (th + gap);
    const hover = sameTarget(nav.hover, item.target);
    c.fillStyle = hover ? 'rgba(58, 160, 255, 0.4)' : 'rgba(30, 44, 78, 0.8)';
    roundRect(c, x, y, tw, th, 10);
    c.fill();
    if (hover) {
      c.strokeStyle = C.accent;
      c.lineWidth = 2;
      c.stroke();
    }
    c.fillStyle = C.ink;
    font(c, Math.min(th * 0.16, tw * 0.09), 600);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(item.label, x + tw / 2, y + th / 2);
    nav.hits.push({ target: item.target, x, y, w: tw, h: th });
  });
}

function drawStatus(c: CanvasRenderingContext2D, w: number, h: number) {
  c.fillStyle = '#03060e';
  c.fillRect(0, 0, w, h);
  c.textBaseline = 'middle';
  c.fillStyle = C.ink;
  font(c, h * 0.55, 600);
  c.textAlign = 'left';
  c.fillText(nav.menu ? 'Menu' : 'Navigation', h * 0.6, h / 2);
  c.textAlign = 'right';
  c.fillText(`24°C    ${clockText()}`, w - h * 0.6, h / 2);
}

function drawCursor(c: CanvasRenderingContext2D) {
  const { x, y } = nav.cursor;
  c.strokeStyle = '#ffffff';
  c.shadowColor = 'rgba(0, 0, 0, 0.8)';
  c.shadowBlur = 4;
  c.lineWidth = 2;
  c.beginPath();
  c.arc(x, y, 9, 0, Math.PI * 2);
  c.moveTo(x - 15, y);
  c.lineTo(x - 5, y);
  c.moveTo(x + 5, y);
  c.lineTo(x + 15, y);
  c.moveTo(x, y - 15);
  c.lineTo(x, y - 5);
  c.moveTo(x, y + 5);
  c.lineTo(x, y + 15);
  c.stroke();
  c.shadowBlur = 0;
}

function drawSplash(c: CanvasRenderingContext2D, w: number, h: number, t: number) {
  c.fillStyle = '#000';
  c.fillRect(0, 0, w, h);
  // In over the first 0.6 s of the splash, out over its last 0.3 s.
  const [from, to] = START_UP.splash;
  const p = (t - from) / (to - from);
  const fade = Math.min(1, Math.max(0, (t - from) / 0.6)) * Math.min(1, Math.max(0, (to - t) / 0.3));
  if (fade <= 0) return;
  c.globalAlpha = fade;
  c.fillStyle = '#ffffff';
  font(c, h * 0.26, 600);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('c45p4r', w / 2, h * 0.45);
  const line = w * 0.26 * Math.min(1, Math.max(0, p * 1.6));
  c.fillStyle = C.accent;
  c.fillRect(w / 2 - line / 2, h * 0.64, line, Math.max(2, h * 0.008));
  c.globalAlpha = 1;
}

export function sameTarget(a: Target | null, b: Target | null): boolean {
  return !!a && !!b && a.kind === b.kind;
}

/** What's under a point on the screen (canvas px), from the last frame drawn. */
export function targetAt(x: number, y: number): Target | null {
  for (let i = nav.hits.length - 1; i >= 0; i--) {
    const t = nav.hits[i];
    if (nav.menu && t.round) continue;
    if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) return t.target;
  }
  return null;
}

/** Draws the screen for the car's state right now. */
export function drawNav(display: Display) {
  const c = display.ctx;
  const w = display.width;
  const h = display.height;
  if (nav.cursor.x < 0) nav.cursor = { x: w * 0.32, y: h * 0.55 };
  c.save();
  if (car.power === 'off') {
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
  } else if (car.power === 'starting' && car.startT < START_UP.map[0]) {
    drawSplash(c, w, h, car.startT);
  } else {
    nav.hits = [];
    const bar = Math.round(h * 0.1);
    drawStatus(c, w, bar);
    const split = Math.round(w * 0.64);
    if (trip.leg) drawRouteMap(c, 0, bar, split, h - bar);
    else drawMap(c, 0, bar, split, h - bar);
    drawPanel(c, split, bar, w - split, h - bar);
    if (nav.menu) drawMenu(c, 0, bar, w, h - bar);
    drawCursor(c);
    // The map fades up after the splash.
    const fade = startPhase(START_UP.map);
    if (fade < 1) {
      c.fillStyle = `rgba(0, 0, 0, ${1 - fade})`;
      c.fillRect(0, 0, w, h);
    }
  }
  c.restore();
  display.texture.needsUpdate = true;
}

/** Moves the cursor (canvas px) and updates what it's over. */
export function moveCursor(display: Display, x: number, y: number) {
  nav.cursor.x = Math.min(display.width - 4, Math.max(4, x));
  nav.cursor.y = Math.min(display.height - 4, Math.max(display.height * 0.1 + 4, y));
  nav.hover = targetAt(nav.cursor.x, nav.cursor.y);
}
