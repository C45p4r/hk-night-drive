/**
 * Cabin materials: the CT200h F Sport in Black/Red, at night. The blacks are real
 * blacks (2–5% reflectance, like black plastic and leather), not pure black.
 *
 * - Black soft-touch dash, door and console; a satin-black bezel plastic; the black
 *   headliner and visor of the F Sport.
 * - Red leather (#6E1117) on the knee pads, armrests and door insert, catching the
 *   neon; black perforated leather on the wheel rim.
 * - Naguri aluminium on the dash trim (Caspar's car): the chisel-carved ripple of
 *   the Japanese craft, drawn procedurally in the trim's own plane; satin aluminium
 *   on the shift lever, dial, lower spoke and switch surrounds; chrome rings.
 *
 * Every lit part reflects a small painted night (environment.ts) and adds the light
 * spilling in through the glass (look/cabinSpill.ts). The emissive parts (cluster,
 * screens, POWER ring, hazard) are unlit. No textures.
 */
import { exp, float, fract, fwidth, materialColor, mix, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl';
import { Color, DoubleSide, MeshBasicMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { spillLight } from '../look/cabinSpill';
import { cabinEnvironment } from './environment';

const environment = cabinEnvironment();

type Surface = { roughness: number; metalness?: number; env?: number };

// Double-sided: traced slabs come from several projections and some are seen from behind.
function surface(hex: string, { roughness, metalness = 0, env = 0.35 }: Surface, colorNode?: Node<'vec3'>): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ color: new Color(hex), roughness, metalness, side: DoubleSide });
  m.envMap = environment;
  m.envMapIntensity = env;
  const albedo = colorNode ?? materialColor.rgb;
  if (colorNode) m.colorNode = colorNode;
  m.emissiveNode = spillLight(albedo, roughness, metalness);
  return m;
}

/**
 * Naguri: the chisel-cut scallops of the Japanese craft, in rows offset half a cut
 * so their rims interlock like scales. Each cut is a shallow dish about 9 mm wide
 * and 6 mm tall: its upper rim catches the light, and it darkens down into the
 * dish. Drawn in eye space (the trim runs across the car, facing back), and faded
 * to its average where a cut is smaller than a few pixels.
 */
function naguri(): Node<'vec3'> {
  const p = positionWorld;
  const gy = p.y.mul(170);
  const row = gy.floor();
  const gx = p.x
    .mul(110)
    .add(fract(row.mul(0.5)))
    .add(fract(row.mul(0.618)).mul(0.25));
  const fx = fract(gx).sub(0.5).mul(2);
  // Distance below this cut's arched rim (negative: the bottom of the cut above).
  const rim = float(1).sub(fx.mul(fx).mul(0.35));
  const d = rim.sub(fract(gy));
  const w = fwidth(gy).max(1e-4).toVar();
  const lit = smoothstep(w.negate(), w.add(0.04), d).mul(smoothstep(0.85, 0.1, d));
  const shade = mix(float(0.5), float(1.2), lit);
  const ripple = mix(shade, float(0.78), smoothstep(0.15, 0.45, w));
  return vec3(0.66, 0.67, 0.69).mul(ripple);
}

export const mat = {
  /** Dash body, door, console sides: black soft-touch. */
  shell: surface('#38383c', { roughness: 0.72, env: 0.3 }),
  /** Upper dash, cluster hood, pillar trim: the same black, a touch more matte. */
  shellLight: surface('#3c3c40', { roughness: 0.8, env: 0.25 }),
  /** Bezels and panels that sit on the shell: satin black. */
  panel: surface('#29292d', { roughness: 0.38, env: 0.6 }),
  /** Openings: vent throats, slots, recesses. */
  recess: surface('#101012', { roughness: 0.95, env: 0.05 }),
  /** Physical buttons and stalks. */
  button: surface('#3e3e43', { roughness: 0.5, env: 0.4 }),
  /** Red leather: knee pads, armrests, door insert. */
  leather: surface('#6E1117', { roughness: 0.52, env: 0.35 }),
  /** The wheel rim's black perforated leather. */
  wheelLeather: surface('#353538', { roughness: 0.56, env: 0.45 }),
  /** Satin aluminium: the shift lever, drive-mode dial, lower spoke, switch surrounds. */
  silver: surface('#a6aab0', { roughness: 0.34, metalness: 1, env: 0.8 }),
  /** Naguri aluminium trim. */
  naguri: surface('#a8abb0', { roughness: 0.3, metalness: 1, env: 1.1 }, naguri()),
  /** Chrome rings and the door handle. */
  chrome: surface('#e2e4e8', { roughness: 0.12, metalness: 1, env: 1 }),
  /** The white body paint (door mirror housing), under clear coat. */
  paint: surface('#eef0f2', { roughness: 0.3, env: 0.6 }),
  /** Mirror glass. */
  glass: surface('#2a2e38', { roughness: 0.04, metalness: 1, env: 0.9 }),
  /** Headliner and visor: the F Sport's black. */
  headliner: surface('#333336', { roughness: 1, env: 0 }),
  /** Paper in the visor pouch. */
  paper: surface('#e2dfd6', { roughness: 1, env: 0 }),

  // Emissive parts (unlit).
  screen: new MeshBasicMaterial({ color: new Color('#0f1c38'), side: DoubleSide }),
  powerRing: new MeshBasicMaterial({ color: new Color('#3aa0ff') }),
  hazard: new MeshBasicMaterial({ color: new Color('#c9282f') }),
  readout: new MeshBasicMaterial({ color: new Color('#0c2a3c') }),
  phoneScreen: new MeshBasicMaterial({ color: new Color('#24163a') }),
  /** Indicator LEDs, off (the cockpit lights them per control). */
  led: new MeshBasicMaterial({ color: new Color('#1c140c') }),
};

/**
 * The visor card's glint as the car joins the Corridor after the intro (brief: the card
 * glints once to show where the controls and credits are): a band of light sweeping
 * across the paper in the visor, at this x in eye space (far off to the side when idle).
 */
export const paperGlint = uniform(9);
{
  const band = positionWorld.x.sub(paperGlint).mul(14);
  mat.paper.emissiveNode = (mat.paper.emissiveNode as Node<'vec3'>).add(vec3(1.0, 0.92, 0.78).mul(exp(band.mul(band).negate()).mul(1.4)));
}

// Each material is named by its key, so the cabin model's material slots (Blender,
// glTF) can name the material they want.
for (const [key, m] of Object.entries(mat)) m.name = key;
