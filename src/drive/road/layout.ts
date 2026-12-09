/**
 * One loop of the Island Eastern Corridor westbound, repeated every LOOP metres. Each
 * loop is one exit, signed as TPDM Vol. 3 signs a single "lane drop" exit (Diagram
 * 3.4.2.4 (i), 3.4.2.10, Tables 3.2.4.1–2), all on gantries:
 *
 *    0 ──── 170 ──────── 670 ──────── 1170 ───── 1380 ─ 1420 ─ 1470 ── 1485 ── 1580 ── 1600
 *    four   AIS "1km"    ADS "500m"   FADS       lane 1   DS     apart   lay-by  rejoined
 *    lanes  (info sign)  (advance)    (final)    diverges (back of nose)
 *
 * - AIS, the advance information sign: 500 m before the ADS on a four-lane, 70 km/h
 *   road (Table 3.2.4.2), so 1 km before the FADS. Same format as the ADS (3.3.2.1).
 * - ADS, the advance direction sign: about 500 m ahead of the FADS, showing only the
 *   lane being dropped, with "500m" (3.3.3.5, Diagram 3.3.3.2 (i)).
 * - FADS, the final advance direction sign: 200–300 m upstream of the DS, the exit
 *   panel split from the mainline's (3.3.4.6, Diagram 3.3.4.2).
 * - DS, the direction sign, at the back of the nose (3.4.2.10).
 *
 * Countdown markers (TS 605–607) are left out on purpose: they "should not be used
 * for lane drop situations" (2.3.4.9).
 *
 * The real road has four lanes each way between Causeway Bay and Taikoo Shing
 * (docs/refs/README.md). Traffic keeps left, so exits leave from the left: lane 1 is
 * the exit lane, which peels off as the slip road after the FADS, and lanes 2–4 are
 * the mainline, Route 4 to Central. The slip road drops slightly, passes a lay-by and
 * comes back as the next loop's lane 1, so each loop stands for one exit and the
 * entry after it (road/exits.ts says which).
 *
 * Lateral `x` is metres right of the reference line, the boundary between lane 1
 * and lane 2.
 *
 * Markings follow TPDM Vol. 3 ch. 5 (Road Markings, August 2026 edition) for a
 * 70 km/h trunk road; the clauses are cited beside each value, all kept here.
 */

export const LOOP = 1600;
/** The final advance direction sign (FADS): the gantry the golden frames measure from. */
export const GANTRY_S = 1170;

export type GantryKind = 'ais' | 'ads' | 'fads' | 'ds';

/** Every gantry in a loop, in loop metres, with the distance legend the AIS and ADS carry. */
export const GANTRIES: readonly { s: number; kind: GantryKind; distance?: string }[] = [
  { s: GANTRY_S - 1000, kind: 'ais', distance: '1km' },
  { s: GANTRY_S - 500, kind: 'ads', distance: '500m' },
  { s: GANTRY_S, kind: 'fads' },
  { s: GANTRY_S + 250, kind: 'ds' },
];

/** Lanes across the road, numbered from the left. */
export const LANES = 4;
/** Lanes that follow the slip road, from the left: the exit lane. */
export const SLIP_LANES = 1;
/** Where autopilot drives: the mainline's left lane (traffic keeps left). */
export const HOME_LANE = SLIP_LANES + 1;

/** Expressway lane width (m). */
export const LANE = 3.65;
/** Marginal strip between the edge line and the parapet (m). */
export const MARGIN = 1.0;

export const MARKING = {
  /** Lane line RM 1102, for speed limits of 70 km/h or more: mark, gap, width (m). Table 5.4.2.1. */
  laneMark: 2,
  laneGap: 7,
  laneWidth: 0.1,
  /** Edge line RM 1109: continuous, 100 mm, on the marginal strip against the carriageway edge. Table 5.4.2.7, 5.4.2.30. */
  edgeWidth: 0.1,
  /**
   * Lane-drop line RM 1143, used on expressways where lanes leave as a slip road:
   * 300 mm wide, 1 m mark, 1 m gap, from ahead of the signs up to the nose of the
   * chevrons. 5.4.2.23, Diagrams 5.4.2.4(A) and (B).
   */
  dropMark: 1,
  dropGap: 1,
  dropWidth: 0.3,
  /**
   * Double white lines RM 1001 (TC 501): two continuous 150 mm lines, 100 mm apart,
   * which no one may cross or drive on. Used as a lane divider to stop weaving on the
   * approach to a junction (5.3.2.1–2, 3.4.2.26). Here it runs from the gantry to the
   * split, where the exit lane is committed to the slip road.
   */
  doubleWidth: 0.15,
  doubleGap: 0.1,
  /** Edge line RM 1107 across the mouth of a lay-by: 1 m mark, 1 m gap, 100 mm even on expressways. Table 5.4.2.6, 5.4.2.23. */
  bayMark: 1,
  bayGap: 1,
  bayWidth: 0.1,
  /** Warning line RM 1105 where carriageways merge (70 km/h or more): 6 m mark, 3 m gap, at least 7 marks. Table 5.4.2.3, 5.6.4.10. */
  warnMark: 6,
  warnGap: 3,
  warnWidth: 0.1,
  warnMarks: 7,
  /**
   * Prohibitory chevrons RM 1035 / 1036 (trunk roads, 5.3.2.42): a 90° chevron with
   * its point toward oncoming traffic, inside a continuous outline. Studs go every
   * 6–9 m between each three chevrons (5.5.3.10, Diagram 5.5.3.7), so the pitch is
   * 2–3 m; the stripe width isn't stated, and is 0.46 of the pitch as drawn. Both
   * measured along the road.
   */
  chevronWidth: 1.4,
  chevronSpacing: 3,
  /** The chevron outline, as the 200 mm junction edge line expressways use (5.6.4.5, Diagram 5.6.4.3). */
  goreWidth: 0.2,
} as const;

/** The slip road's split and rejoin, in loop metres. */
export const SPLIT = {
  /**
   * The lane 1 / 2 line becomes the lane-drop line RM 1143 here, at the ADS: TPDM lets
   * it run from the FADS "up to advance direction sign" (Diagram 3.4.2.4, note 2).
   */
  dropFrom: GANTRY_S - 500,
  /**
   * No lane changes across the lane 1 / 2 line from here: it's double white lines up
   * to the split, and the exit lane is committed to the slip road. (TPDM wants them
   * to start at least 100 m after an advance direction sign, 3.4.2.27: the ADS is 500 m
   * back.)
   */
  solidFrom: GANTRY_S,
  /** The exit lane starts to diverge. */
  divergeFrom: GANTRY_S + 210,
  /** …and are fully apart. */
  divergeTo: GANTRY_S + 300,
  /** The slip road starts to come back. */
  mergeFrom: GANTRY_S + 330,
  /** …and has rejoined. */
  mergeTo: GANTRY_S + 410,
  /** Lane changes across it are allowed again from here (it's a warning line after the merge). */
  solidTo: GANTRY_S + 425,
  /** Lateral separation when fully apart (m), and how far the slip road drops. */
  separation: 7,
  drop: 1.1,
  /** Below this separation the gap between the decks is a painted gore on one deck. */
  goreDeck: 2.5,
} as const;

/**
 * The lay-by on the slip road, where P or Space pulls over: a bay off the left side,
 * past the split where the decks are fully apart. `s` is where the car stops (loop
 * metres); the bay is full width for `length` around it, with a taper at each end.
 * Its mouth is marked with the broken edge line RM 1107 (100 mm, 1 m mark, 1 m gap:
 * TPDM Vol. 3 5.4.2.20–23, Table 5.4.2.6), its outer side with the edge line RM 1109.
 * The size is a judgement (no expressway lay-by is drawn in the TPDM).
 */
export const LAYBY = { s: GANTRY_S + 315, length: 30, taper: 15, width: 3 } as const;
export const LAYBY_S = LAYBY.s;
/** How far left of lane 1's centre a car parked in the lay-by sits (m): the bay's centre. */
export const LAYBY_PULL = (LANE + LAYBY.width) / 2;

export function loopS(s: number): number {
  return ((s % LOOP) + LOOP) % LOOP;
}

export function loopIndex(s: number): number {
  return Math.floor(s / LOOP);
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** 0 → 1 as the exit lane diverges, back to 0 as it rejoins. */
export function splitAmount(s: number): number {
  const l = loopS(s);
  return smooth(SPLIT.divergeFrom, SPLIT.divergeTo, l) * (1 - smooth(SPLIT.mergeFrom, SPLIT.mergeTo, l));
}

/** Lateral shift of the slip road (negative = left). */
export function slipShift(s: number): number {
  return -SPLIT.separation * splitAmount(s);
}

/** Height of the slip road relative to the main deck (m). The drop lags the split slightly. */
export function slipDrop(s: number): number {
  const a = splitAmount(s);
  return -SPLIT.drop * a * a;
}

/** Width of the lay-by at s (0 away from it). */
export function laybyWidth(s: number): number {
  const l = loopS(s);
  const half = LAYBY.length / 2;
  const a = LAYBY.s - half;
  const b = LAYBY.s + half;
  return LAYBY.width * smooth(a - LAYBY.taper, a, l) * (1 - smooth(b, b + LAYBY.taper, l));
}

/** Centre of lane n (1–LANES, fractional during a lane change) before any split. */
export function laneCentre(lane: number): number {
  return (lane - SLIP_LANES - 0.5) * LANE;
}

/** How much a lane position follows the slip road: the exit lane fully, the mainline not at all. */
export function slipWeight(lane: number): number {
  return Math.min(1, Math.max(0, SLIP_LANES + 1 - lane));
}

/**
 * Where a car in (possibly fractional) lane `lane` is, at distance s: lateral x and
 * height. `bay` (0–1) is how far it has pulled into the lay-by.
 */
export function lanePosition(lane: number, s: number, bay = 0): { x: number; y: number } {
  const w = slipWeight(lane);
  return { x: laneCentre(lane) + w * slipShift(s) - bay * LAYBY_PULL, y: w * slipDrop(s) };
}

/**
 * What the line between the exit lane and the mainline is at s while the decks are
 * together: the ordinary lane line, the lane-drop line on the approach to the gantry,
 * double white lines from the gantry to the split, or warning lines after the rejoin.
 * (Where the decks are apart it's the chevron outline.)
 */
export function slipLine(s: number): 'lane' | 'drop' | 'double' | 'warning' {
  const l = loopS(s);
  if (l >= SPLIT.dropFrom && l < SPLIT.solidFrom) return 'drop';
  if (l >= SPLIT.solidFrom && l < SPLIT.divergeFrom) return 'double';
  if (loopS(l - SPLIT.mergeTo) < MARKING.warnMarks * (MARKING.warnMark + MARKING.warnGap)) return 'warning';
  return 'lane';
}

/**
 * Can a lane change between the exit lane and the mainline start here and finish
 * before the line turns continuous? `metresNeeded` is how far the car travels during
 * the change.
 */
export function canCrossSlipLine(s: number, metresNeeded: number): boolean {
  const l = loopS(s);
  if (l >= SPLIT.solidTo) return l + metresNeeded - LOOP < SPLIT.solidFrom;
  return l + metresNeeded < SPLIT.solidFrom;
}

/** Edges of the decks at s (x of each side's carriageway edge line). */
export function edges(s: number) {
  const shift = slipShift(s);
  return {
    /** Left edge line of lane 1, or of the lay-by beside it (moves with the slip road). */
    left: laneCentre(1) - LANE / 2 + shift - laybyWidth(s),
    /** Left edge of lane 1 itself: the lay-by's mouth. */
    laneLeft: laneCentre(1) - LANE / 2 + shift,
    /** Right edge line of the right-hand lane. */
    right: laneCentre(LANES) + LANE / 2,
    /** Right edge of the slip road's lanes (moves with the slip road). */
    slipRight: shift,
    /** Gap between the slip road's right edge and the mainline's left edge. */
    separation: -shift,
  };
}

/** Absolute positions of the gantries within [from, to), with their kinds. */
export function gantriesBetween(from: number, to: number): { s: number; kind: GantryKind; distance?: string }[] {
  const out: { s: number; kind: GantryKind; distance?: string }[] = [];
  for (let k = Math.floor(from / LOOP) - 1; k * LOOP < to; k++) {
    for (const g of GANTRIES) {
      const s = k * LOOP + g.s;
      if (s >= from && s < to) out.push({ ...g, s });
    }
  }
  return out;
}

/** Distance to the next FADS ahead (m), wrapping into the next loop. */
export function gantryAhead(s: number): number {
  const l = loopS(s);
  return l <= GANTRY_S ? GANTRY_S - l : LOOP - l + GANTRY_S;
}
