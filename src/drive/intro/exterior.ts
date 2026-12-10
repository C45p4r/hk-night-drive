/**
 * The car from outside: the white CT200h F Sport body modelled in Blender
 * (scripts/blender/exterior.py → public/models/exterior.glb), in car space (origin on
 * the ground between the axles, +Y up, −Z forward).
 *
 * Its material slots name the paint, glass, trim, lamps and so on; each gets a node
 * material lit by the car park (light.ts) and, for the paint and glass, a painted
 * reflection of a car park ceiling. The lamps (daytime running lights, headlamps, tail
 * lamps, the unlock flash and the welcome lights) are levels the intro sets. Under the
 * car, a soft shadow on the floor; under each door mirror, a puddle of welcome light.
 */
import { float, frontFacing, select, texture, uniform, uv, vec3 } from 'three/tsl';
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DoubleSide,
  EquirectangularReflectionMapping,
  Group,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  type Node,
  type Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three/webgpu';
import { REFLECT } from '../look/wet';
import { publicUrl } from '../../lib/paths';
import { parkLight } from './light';

export const EXTERIOR_URL = publicUrl('models/exterior.glb');

/** The driver's door hinge in car space, and how far it opens (radians, outward). */
const HINGE = new Vector3(0.86, 0.75, -0.88);
export const DOOR_OPEN = (62 * Math.PI) / 180;

/** Lamp levels, 0 … 1, set by the intro. */
export const lamps = {
  drl: uniform(0),
  head: uniform(0),
  tail: uniform(0),
  /** The unlock flash (amber in the headlamps, red in the tails). */
  flash: uniform(0),
  /** Welcome lights: the puddle lamps under the mirrors. */
  welcome: uniform(0),
};

/** A painted car park ceiling for the paint and glass to reflect: rows of tubes in the dark. */
function ceilingEnvironment(): CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2a2c2c');
  g.addColorStop(0.42, '#1a1b1b');
  g.addColorStop(0.5, '#0c0d0d');
  g.addColorStop(1, '#050505');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Tubes: bright dashes in rows across the ceiling, closer together toward the horizon.
  ctx.fillStyle = '#c3ccd6';
  for (const [y, len, gap] of [
    [30, 40, 70],
    [62, 26, 50],
    [88, 16, 34],
    [106, 10, 24],
  ]) {
    for (let x = (y * 7) % gap; x < W; x += gap) ctx.fillRect(x, y, len, Math.max(2, 7 - y / 18));
  }
  const t = new CanvasTexture(canvas);
  t.mapping = EquirectangularReflectionMapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}

/**
 * A painted night on the Corridor for the paint and glass to reflect on the road: the
 * violet-black sky with the sodium lamps overhead, the city's windows and neon along the
 * horizon, and the wet road below catching their streaks.
 */
function cityEnvironment(): CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0a0b1c');
  g.addColorStop(0.44, '#1c1530');
  g.addColorStop(0.5, '#120e1c');
  g.addColorStop(0.56, '#07080d');
  g.addColorStop(1, '#030305');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // A fixed pattern (no RNG: it's a painted backdrop, the same every visit).
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // The city along the horizon: towers of lit windows, a few neon panels.
  for (let x = 0; x < W; ) {
    const w = 6 + rand() * 18;
    const h = 8 + rand() * 46;
    ctx.fillStyle = '#0b0a14';
    ctx.fillRect(x, 128 - h, w, h);
    for (let y = 128 - h + 2; y < 126; y += 3) {
      for (let wx = x + 1; wx < x + w - 1; wx += 2.5) {
        if (rand() < 0.35) {
          ctx.fillStyle = rand() < 0.7 ? '#e8c27a' : '#cfe0ff';
          ctx.fillRect(wx, y, 1.2, 1.4);
        }
      }
    }
    if (rand() < 0.3) {
      ctx.fillStyle = ['#ff2a6d', '#25e6ff', '#ff9a1f', '#2bff88'][Math.floor(rand() * 4)]!;
      ctx.fillRect(x + 1, 128 - h * (0.3 + rand() * 0.5), Math.max(2, w * 0.5), 3 + rand() * 5);
    }
    x += w + rand() * 4;
  }
  // Sodium lamps overhead, in two rows along the road ahead and behind.
  for (const y of [70, 92]) {
    for (let x = 18; x < W; x += 64) {
      ctx.fillStyle = '#ffb35a';
      ctx.beginPath();
      ctx.ellipse(x + (y === 92 ? 32 : 0), y, 4, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Their streaks in the wet road.
  ctx.globalAlpha = 0.35;
  for (let x = 18; x < W; x += 32) {
    const s = ctx.createLinearGradient(0, 140, 0, 230);
    s.addColorStop(0, '#ff9a40');
    s.addColorStop(1, 'rgba(255,154,64,0)');
    ctx.fillStyle = s;
    ctx.fillRect(x - 1.5, 140, 3, 90);
  }
  ctx.globalAlpha = 1;
  const t = new CanvasTexture(canvas);
  t.mapping = EquirectangularReflectionMapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}

function radial(inner: string, outer: string): CanvasTexture {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
}

type Finish = { hex: string; roughness: number; metalness?: number; env?: number };

/**
 * Panels are single skins drawn from both sides; from inside (through the open door,
 * or the far side seen through the glass) they're the dark back of a panel, not more paint.
 */
function darkInside<M extends MeshStandardNodeMaterial>(m: M): M {
  m.aoNode = select(frontFacing, float(1), float(0));
  m.emissiveNode = select(frontFacing, m.emissiveNode as Node<'vec3'>, vec3(0));
  return m;
}

function makeMaterials(env: CanvasTexture) {
  const lin = (hex: string) => {
    const c = new Color(hex);
    return vec3(c.r, c.g, c.b);
  };
  const standard = ({ hex, roughness, metalness = 0, env: e = 0.4 }: Finish) => {
    const m = new MeshStandardNodeMaterial({ color: new Color(hex), roughness, metalness, side: DoubleSide });
    m.envMap = env;
    m.envMapIntensity = e;
    m.emissiveNode = parkLight(lin(hex), roughness, metalness);
    return darkInside(m);
  };
  const lamp = (hex: string, onHex: string, level: Node<'float'>, k: number, extra?: { hex: string; level: Node<'float'> }) => {
    const m = standard({ hex, roughness: 0.15, env: 0.8 });
    let glow = lin(onHex).mul(level).mul(k);
    if (extra) glow = glow.add(lin(extra.hex).mul(extra.level).mul(k));
    m.emissiveNode = parkLight(lin(hex), 0.15).add(glow);
    return darkInside(m);
  };

  // The white paint under clear coat.
  const paint = new MeshPhysicalNodeMaterial({
    color: new Color('#e9ebee'),
    roughness: 0.42,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    side: DoubleSide,
  });
  paint.envMap = env;
  paint.envMapIntensity = 0.4;
  paint.emissiveNode = parkLight(lin('#e9ebee'), 0.42);
  darkInside(paint);

  // Tinted glass: dark, glossy, letting a little of the cabin through.
  const glass = new MeshStandardNodeMaterial({
    color: new Color('#05070a'),
    roughness: 0.03,
    metalness: 0,
    transparent: true,
    opacity: 0.62,
    side: DoubleSide,
  });
  glass.envMap = env;
  glass.envMapIntensity = 0.6;
  glass.depthWrite = false;
  glass.emissiveNode = parkLight(lin('#05070a'), 0.03);

  return {
    carPaint: paint,
    carGlass: glass,
    carTrim: standard({ hex: '#0b0b0c', roughness: 0.55 }),
    carGrille: standard({ hex: '#070708', roughness: 0.35, env: 0.6 }),
    carChrome: standard({ hex: '#c4c8cc', roughness: 0.12, metalness: 1, env: 1.2 }),
    carLamp: lamp('#6d7076', '#eaf2ff', lamps.head, 6, { hex: '#ff8a12', level: lamps.flash }),
    carDrl: lamp('#8d9095', '#f2f6ff', lamps.drl, 9),
    carTail: lamp('#3a0306', '#ff1a1e', lamps.flash, 4),
    carTailLit: lamp('#5a0408', '#ff2024', lamps.tail, 5, { hex: '#ff2024', level: lamps.flash }),
    carAmber: lamp('#6a3a08', '#ff8a12', lamps.flash, 6),
    tyre: standard({ hex: '#0c0c0c', roughness: 0.9, env: 0.05 }),
    // The F Sport wheels' grey metallic, and the dark chrome round the grille.
    rim: standard({ hex: '#a3a8ae', roughness: 0.32, metalness: 0.45, env: 1.0 }),
    brake: standard({ hex: '#2a2a2b', roughness: 0.6, metalness: 0.6 }),
    plateWhite: standard({ hex: '#e6e6e0', roughness: 0.5 }),
    plateYellow: standard({ hex: '#f0be12', roughness: 0.5 }),
    interior: standard({ hex: '#0a0a0b', roughness: 0.85, env: 0.05 }),
    leather: standard({ hex: '#6e1117', roughness: 0.55, env: 0.2 }),
  } satisfies Record<string, Material>;
}

export type Exterior = {
  root: Group;
  /** Everything but the driver's door (and the shadow and welcome light on the floor): hidden once the eye is in the car. */
  body: Group;
  /** Rotate about y (positive opens it outward). */
  door: Object3D;
  /** Front and rear wheels: spin about x; the fronts also steer (about y, on their own pivot). */
  wheels: { spin: Object3D[]; steer: Object3D[] };
  dispose(): void;
};

/** Puts `child` under a new pivot at `at` (in its parent's space), keeping where it is. */
function pivot(child: Object3D, at: Vector3, name: string): Group {
  const parent = child.parent!;
  const p = new Group();
  p.name = name;
  p.position.copy(at);
  parent.add(p);
  child.position.sub(at);
  p.add(child);
  return p;
}

/** Where the car is seen: the car park (the intro) or the night road (the exterior shots). */
export type Setting = 'park' | 'road';

export async function loadExterior(setting: Setting = 'park'): Promise<Exterior> {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ]);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(EXTERIOR_URL);
  const env = setting === 'road' ? cityEnvironment() : ceilingEnvironment();
  const mats = makeMaterials(env);
  const textures: CanvasTexture[] = [env];
  const unknown = new Set<string>();
  gltf.scene.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const own = mesh.material as Material;
    const m = mats[own.name as keyof typeof mats];
    if (!m) unknown.add(own.name);
    mesh.material = m ?? mats.carTrim;
    own.dispose();
    mesh.layers.enable(REFLECT);
  });
  if (unknown.size) console.warn(`exterior.glb: no material named ${[...unknown].join(', ')}`);

  const root = gltf.scene;
  root.name = 'exterior';
  const doorNode = root.getObjectByName('door-driver')!;
  const door = pivot(doorNode, HINGE, 'door-hinge');
  const spin: Object3D[] = [];
  const steer: Object3D[] = [];
  for (const name of ['wheel-fl', 'wheel-fr', 'wheel-rl', 'wheel-rr']) {
    const node = root.getObjectByName(name);
    if (!node) continue;
    const hub = node.position.clone();
    const turn = pivot(node, hub, `${name}-steer`);
    const roll = pivot(node, new Vector3(), `${name}-spin`);
    spin.push(roll);
    if (name.includes('-f')) steer.push(turn);
  }
  const body = new Group();
  body.name = 'exterior-body';
  for (const o of [...root.children]) if (o !== door) body.add(o);
  root.add(body);

  // A soft shadow under the car, and the welcome lights' pools under the mirrors.
  const shadowTex = radial('rgba(0,0,0,0.85)', 'rgba(0,0,0,0)');
  textures.push(shadowTex);
  const shadowMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  shadowMat.colorNode = vec3(0, 0, 0);
  shadowMat.opacityNode = texture(shadowTex, uv()).a.mul(0.9);
  const shadow = new Mesh(new PlaneGeometry(2.3, 5.0), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.006;
  shadow.renderOrder = 1;
  root.add(shadow);

  const poolTex = radial('rgba(255,236,200,1)', 'rgba(255,236,200,0)');
  textures.push(poolTex);
  const poolMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
  poolMat.colorNode = texture(poolTex, uv()).rgb.mul(texture(poolTex, uv()).a).mul(lamps.welcome).mul(float(0.55));
  for (const x of [-1.05, 1.05]) {
    const pool = new Mesh(new PlaneGeometry(1.0, 1.3), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, 0.008, -0.72);
    pool.renderOrder = 1;
    root.add(pool);
  }

  return {
    root,
    body,
    door,
    wheels: { spin, steer },
    dispose() {
      root.traverse((o) => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      for (const m of [...Object.values(mats), shadowMat, poolMat]) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
