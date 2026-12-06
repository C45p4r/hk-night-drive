/**
 * Overhead: the headliner along the windscreen header, the rear-view mirror on its
 * stalk (traced, left of centre), the passenger visor stowed, and the driver's visor
 * half down with its pouch. One card sticks out of the pouch (it opens About this
 * drive), with an Octopus card and a car park ticket under the strap as decoration.
 *
 * Neither visor is in the press photo, so they're drawn in metres on their own planes.
 * `visorPapers()` gives the card's visible corner in eye space, for the HTML button
 * that sits on it (see VisorLinks).
 */
import { BoxGeometry, CylinderGeometry, MathUtils, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { faces } from './faces';
import { mat } from './materials';
import { Meshes, type MeshSpec } from './parts';
import { Face, outline } from './trace';

/** How far the driver's visor is turned down from the headliner. */
export const VISOR_DEG = 30;
const VISOR_DEPTH = 0.17;
const VISOR_HALF_WIDTH = 0.2;

const visor = (() => {
  const a = MathUtils.degToRad(VISOR_DEG);
  // Hinge rod just under the headliner at the windscreen header, centred a little
  // right of the eye so the visor runs from beside the mirror to the A-pillar.
  const hinge = new Vector3(0.08, 0.226, -0.73);
  return new Face(hinge, new Vector3(0, Math.cos(a), Math.sin(a)));
})();

type Pt = readonly [number, number];

function roundBox(x0: number, y0: number, x1: number, y1: number, rTop: number, rBottom: number, steps = 5): Pt[] {
  const pts: Pt[] = [];
  const arc = (cx: number, cy: number, r: number, a0: number) => {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (i / steps) * (Math.PI / 2);
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  arc(x1 - rTop, y1 - rTop, rTop, 0);
  arc(x0 + rTop, y1 - rTop, rTop, Math.PI / 2);
  arc(x0 + rBottom, y0 + rBottom, rBottom, Math.PI);
  arc(x1 - rBottom, y0 + rBottom, rBottom, -Math.PI / 2);
  return pts;
}

/** A w × h rectangle hanging from (cx, top), turned `deg` about that point (face-local metres). */
function hanging(cx: number, top: number, w: number, h: number, deg: number): Pt[] {
  const a = MathUtils.degToRad(deg);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return (
    [
      [-w / 2, 0],
      [w / 2, 0],
      [w / 2, -h],
      [-w / 2, -h],
    ] as const
  ).map(([x, y]) => [cx + x * c - y * s, top + x * s + y * c] as Pt);
}

type Paper = { id: string; label: string; cx: number; w: number; out: number; deg: number };

/** What sticks out of the pouch; `out` is how far past the visor's edge. A name-card-sized card, a little askew. */
const PAPERS: Paper[] = [{ id: 'about', label: 'About this drive', cx: 0.09, w: 0.07, out: 0.064, deg: -3 }];
const PAPER_TOP = -0.1;
/** Each paper sits a little in front of the one to its left, like papers stacked in a pouch. */
const paperLift = (i: number) => 0.0022 + i * 0.0004;

function paperOutline(p: Paper): Pt[] {
  return hanging(p.cx, PAPER_TOP, p.w, VISOR_DEPTH + p.out + PAPER_TOP, p.deg);
}

/** Down the visor's face, the way a paper slides out of the pouch (eye space, unit length). */
export const PAPER_SLIDE = visor.v.clone().negate();

/** Each paper's visible part (below the visor's edge) as four eye-space corners, top-left first. */
export function visorPapers(): { id: string; label: string; corners: Vector3[] }[] {
  return PAPERS.map((p, i) => {
    const [tl, tr, br, bl] = paperOutline(p);
    const edge = -VISOR_DEPTH;
    const along = (a: Pt, b: Pt): Pt => {
      const t = (edge - a[1]) / (b[1] - a[1]);
      return [a[0] + (b[0] - a[0]) * t, edge];
    };
    const corners = [along(tl, bl), along(tr, br), br, bl].map(([x, y]) => visor.local3(x, y, paperLift(i) + 0.0003));
    return { id: p.id, label: p.label, corners };
  });
}

/** A cylinder of radius r between two eye-space points. */
function rod(a: Vector3, b: Vector3, r: number) {
  const axis = b.clone().sub(a);
  const g = new CylinderGeometry(r, r, axis.length(), 12);
  g.applyMatrix4(
    new Matrix4().compose(
      a.clone().add(b).multiplyScalar(0.5),
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize()),
      new Vector3(1, 1, 1),
    ),
  );
  return g;
}

function box(w: number, h: number, d: number, at: Vector3) {
  return new BoxGeometry(w, h, d).translate(at.x, at.y, at.z);
}

function build(): MeshSpec[] {
  const { headliner, rearMirror } = faces;
  const out: MeshSpec[] = [];
  const add = (name: string, geometry: MeshSpec['geometry'], material: MeshSpec['material']) => out.push({ name, geometry, material });

  // Headliner from the windscreen header back over the seats, car centre to the
  // driver's roof rail, and the passenger visor stowed flat against it.
  add('headliner', headliner.slab(headliner.metric(roundBox(-0.7, -0.05, 0.7, 1.1, 0, 0)), -0.02), mat.headliner);
  add('passenger-visor', headliner.slab(headliner.metric(roundBox(-0.64, -0.03, -0.24, 0.15, 0.03, 0.01)), 0.022), mat.headliner);

  // Rear-view mirror (traced), with its stalk up to the mount on the glass.
  const housing = outline('M76 -11 L422 -11 Q432 -11 432 -1 L432 52 Q432 80 404 80 L94 80 Q66 80 66 52 L66 -1 Q66 -11 76 -11 Z');
  const glass = outline('M80 -4 L418 -4 Q425 -4 425 3 L425 52 Q425 73 404 73 L94 73 Q73 73 73 52 L73 3 Q73 -4 80 -4 Z');
  add('rear-mirror-housing', rearMirror.slab(housing, -0.045), mat.panel);
  add('rear-mirror-glass', rearMirror.slab(glass, 0.002), mat.glass);
  const back = rearMirror.pointAt(249, 22, -0.045);
  const mount = new Vector3(back.x + 0.01, 0.222, -0.745);
  add('rear-mirror-stalk', rod(back, mount, 0.009), mat.recess);
  add('rear-mirror-mount', box(0.07, 0.03, 0.05, mount.clone().add(new Vector3(0, 0.008, -0.01))), mat.recess);

  // Driver's visor: body, hinge rod and its pivot, the inner clip, the pouch and strap.
  const H = VISOR_HALF_WIDTH;
  add('visor', visor.slab(visor.metric(roundBox(-H, -VISOR_DEPTH, H, -0.004, 0.012, 0.035)), -0.024), mat.headliner);
  const rodY = -0.006;
  add('visor-rod', rod(visor.local3(-H + 0.01, rodY, -0.012), visor.local3(H + 0.02, rodY, -0.012), 0.006), mat.headliner);
  add('visor-pivot', box(0.03, 0.014, 0.04, new Vector3(0.08 + H + 0.03, 0.226, -0.73)), mat.headliner);
  add('visor-clip', box(0.026, 0.012, 0.03, new Vector3(0.08 - H - 0.012, 0.226, -0.73)), mat.headliner);

  add('visor-pouch', visor.slab(visor.metric(roundBox(-0.04, -0.165, 0.205, -0.085, 0.006, 0.006)), 0.006, 0.004), mat.panel);
  add('visor-strap', visor.slab(visor.metric(roundBox(-0.19, -0.152, -0.04, -0.132, 0.002, 0.002)), 0.004, 0.004), mat.panel);

  // Octopus card (85.6 × 54 mm) and a car park ticket under the strap.
  add('octopus-card', visor.slab(visor.metric(hanging(-0.08, -0.118, 0.0856, 0.054, 7)), 0.0008, 0.0022), mat.button);
  add('parking-ticket', visor.slab(visor.metric(hanging(-0.155, -0.1, 0.055, 0.092, -9)), 0.0004, 0.0018), mat.paper);

  return out;
}

/** The card between the visor and the pouch, sticking out past its edge (the visor's button). */
function buildPapers(): MeshSpec[] {
  return PAPERS.map((p, i) => ({
    name: `paper-${p.id}`,
    geometry: visor.slab(visor.metric(paperOutline(p)), 0.0008, paperLift(i)),
    material: mat.paper,
  }));
}

/** The blockout's headliner, visors, rear-view mirror and visor pouch. */
export function Overhead() {
  return <Meshes build={build} />;
}

/** The visor card stays code-built: VisorLinks slides it and maps the button onto it. */
export function VisorPapers() {
  return <Meshes build={buildPapers} />;
}
