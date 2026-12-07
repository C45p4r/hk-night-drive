/**
 * The overhead gantry: two posts on the parapets, a box truss across all four lanes,
 * and two panels facing the traffic: the exit's over lane 1, Route 4 to Central over
 * the mainline. Built in its own frame (the road frame at the gantry: +X right, +Y up,
 * −Z the direction of travel), once per exit in road/exits.ts (they share everything
 * but the exit panel), and cloned into whichever tile holds a gantry.
 */
import { BoxGeometry, Group, Material, Mesh, MeshBasicMaterial, PlaneGeometry, type BufferGeometry } from 'three/webgpu';
import { plainSteel } from '../road/materials';
import { EXITS, MAINLINE } from '../road/exits';
import { LANE, laneCentre, LANES, MARGIN, SLIP_LANES } from '../road/layout';
import { PANEL, panelTexture, panelWidth, type PanelSpec } from './panels';

/** Underside of the panels above the road (m). HK headroom is at least 5.1 m; to confirm. */
const PANEL_BOTTOM = 5.5;

/** A panel over lanes `first`…`last`: its steel back and its face. */
function panel(spec: PanelSpec, first: number, last: number, name: string): Mesh[] {
  const x = (laneCentre(first) + laneCentre(last)) / 2;
  const y = PANEL_BOTTOM + PANEL.height / 2;
  const w = panelWidth(spec.lanes);
  const back = new Mesh(new BoxGeometry(w, PANEL.height, 0.08), plainSteel);
  back.position.set(x, y, 0.45);
  const face = new Mesh(new PlaneGeometry(w, PANEL.height), new MeshBasicMaterial({ map: panelTexture(spec) }));
  face.name = name;
  // Faces +Z: toward the oncoming car.
  face.position.set(x, y, 0.5);
  return [back, face];
}

function frame(): Group {
  const g = new Group();
  g.name = 'gantry';
  const left = laneCentre(1) - LANE / 2 - MARGIN - 0.3;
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

  const mainline: PanelSpec = { ...MAINLINE, lanes: LANES - SLIP_LANES };
  g.add(...panel(mainline, SLIP_LANES + 1, LANES, 'panel-mainline'));
  return g;
}

/** One gantry per exit, in the order of EXITS. */
export function buildGantries(): Group[] {
  const base = frame();
  return EXITS.map((exit, i) => {
    const g = i === 0 ? base : base.clone();
    const spec: PanelSpec = { exit: exit.number, route: exit.route, destinations: exit.destinations, lanes: SLIP_LANES };
    g.add(...panel(spec, 1, SLIP_LANES, 'panel-exit'));
    g.userData.exit = exit.number;
    g.traverse((o) => {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });
    return g;
  });
}

/** Free the gantries' own GPU resources (geometries, panel textures and materials; they share some). */
export function disposeGantries(gantries: Group[]) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  for (const g of gantries) {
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
