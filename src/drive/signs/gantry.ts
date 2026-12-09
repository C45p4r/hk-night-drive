/**
 * The overhead gantries: two posts on the parapets, a box truss across all four lanes,
 * and panels facing the traffic. Each loop has four (road/layout.ts GANTRIES, after
 * TPDM Vol. 3 Diagram 3.4.2.4 (i)):
 *
 * - AIS and ADS: only the exit's panel, over lane 1, with "1km" or "500m";
 * - FADS and DS: the exit's panel over lane 1 and Route 4 to Central over the
 *   mainline. The DS stands at the back of the nose, where the slip road has already
 *   moved left, so its exit panel and left post follow it.
 *
 * Built in its own frame (the road frame at the gantry: +X right, +Y up, −Z the
 * direction of travel), once per exit and kind, and cloned into whichever tile holds one.
 */
import { BoxGeometry, Group, Material, Mesh, MeshBasicMaterial, PlaneGeometry, type BufferGeometry } from 'three/webgpu';
import { plainSteel } from '../road/materials';
import { EXITS, MAINLINE } from '../road/exits';
import { edges, GANTRIES, LANE, laneCentre, LANES, MARGIN, SLIP_LANES, slipDrop, slipShift, type GantryKind } from '../road/layout';
import { PANEL, panelTexture, panelWidth, type PanelSpec } from './panels';

/** Underside of the panels above the road (m). HK headroom is at least 5.1 m; to confirm. */
const PANEL_BOTTOM = 5.5;

/** A panel over lanes `first`…`last` (shifted `dx` right, `dy` up): its steel back and its face. */
function panel(spec: PanelSpec, first: number, last: number, name: string, dx = 0, dy = 0): Mesh[] {
  const x = (laneCentre(first) + laneCentre(last)) / 2 + dx;
  const y = PANEL_BOTTOM + PANEL.height / 2 + dy;
  const w = panelWidth(spec.lanes);
  const back = new Mesh(new BoxGeometry(w, PANEL.height, 0.08), plainSteel);
  back.position.set(x, y, 0.45);
  const face = new Mesh(new PlaneGeometry(w, PANEL.height), new MeshBasicMaterial({ map: panelTexture(spec) }));
  face.name = name;
  // Faces +Z: toward the oncoming car.
  face.position.set(x, y, 0.5);
  return [back, face];
}

/** The structure, from the left post at `left` to the right post. */
function frame(left: number, kind: GantryKind): Group {
  const g = new Group();
  g.name = `gantry-${kind}`;
  const right = laneCentre(LANES) + LANE / 2 + MARGIN + 0.3;
  const postTop = PANEL_BOTTOM + PANEL.height + 0.2;

  for (const x of [left, right]) {
    const post = new Mesh(new BoxGeometry(0.45, postTop - 1.1, 0.45), plainSteel);
    post.position.set(x, 1.1 + (postTop - 1.1) / 2, 0);
    g.add(post);
  }
  const span = right - left + 0.45;
  const beam = new Mesh(new BoxGeometry(span, 0.9, 0.7), plainSteel);
  beam.position.set((left + right) / 2, PANEL_BOTTOM + PANEL.height / 2, 0);
  g.add(beam);
  const walkway = new Mesh(new BoxGeometry(span, 0.08, 0.9), plainSteel);
  walkway.position.set((left + right) / 2, PANEL_BOTTOM - 0.15, -0.2);
  g.add(walkway);
  return g;
}

export type Gantries = Map<string, Group>;

export const gantryKey = (exit: number, kind: GantryKind) => `${exit}:${kind}`;

/** One gantry per exit and kind, keyed by gantryKey. */
export function buildGantries(): Gantries {
  const out: Gantries = new Map();
  const mainline: PanelSpec = { ...MAINLINE, lanes: LANES - SLIP_LANES };
  for (const { s, kind, distance } of GANTRIES) {
    // Where the slip road is at this gantry (only the DS sees it moved).
    const dx = slipShift(s);
    const dy = slipDrop(s);
    const left = edges(s).left - MARGIN - 0.3;
    const base = frame(left, kind);
    if (kind === 'fads' || kind === 'ds') base.add(...panel(mainline, SLIP_LANES + 1, LANES, 'panel-mainline'));
    EXITS.forEach((exit, i) => {
      const g = base.clone();
      const spec: PanelSpec = { exit: exit.number, route: exit.route, destinations: exit.destinations, lanes: SLIP_LANES, distance };
      g.add(...panel(spec, 1, SLIP_LANES, 'panel-exit', dx, dy));
      g.userData.exit = exit.number;
      g.userData.kind = kind;
      g.traverse((o) => {
        o.matrixAutoUpdate = false;
        o.updateMatrix();
      });
      out.set(gantryKey(i, kind), g);
    });
  }
  return out;
}

/** Free the gantries' own GPU resources (geometries, panel textures and materials; they share some). */
export function disposeGantries(gantries: Gantries) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  for (const g of gantries.values()) {
    g.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      geometries.add(o.geometry);
      if (o.material instanceof MeshBasicMaterial) materials.add(o.material);
    });
  }
  for (const geo of geometries) geo.dispose();
  for (const m of materials) {
    (m as MeshBasicMaterial).map?.dispose();
    m.dispose();
  }
}
