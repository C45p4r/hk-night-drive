/**
 * Road materials: matte greybox values lit by the street lamps baked into each
 * tile (the `lamp` vertex attribute, see lamps.ts) on top of the faint night
 * ambient, plus glowing lamp heads bright enough to bloom. The deck and its paint
 * are wet (look/wet.ts). Double-sided so swept surfaces never vanish from behind.
 */
import { Color, DoubleSide, MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, materialColor, mix, mx_noise_float, positionLocal, smoothstep, uniform, vec3 } from 'three/tsl';
import { wetSurface } from '../look/wet';

/** Lamp colours and strengths, refreshed from the `light` tunables every frame. */
export const lamps = {
  strength: uniform(1),
  headGlow: uniform(4),
  sodium: uniform(new Color('#ffa040')),
  led: uniform(new Color('#dce6ff')),
};

const baked = attribute('lamp', 'vec2');
/** The light the lamps throw on a surface. */
export const lampLight = lamps.sodium.mul(baked.x).add(lamps.led.mul(baked.y)).mul(lamps.strength);

const lit = (hex: string, roughness = 0.95) => {
  const m = new MeshStandardNodeMaterial({ color: new Color(hex), roughness, metalness: 0, side: DoubleSide });
  m.emissiveNode = materialColor.mul(lampLight);
  return m;
};

/** A road surface just after rain: see look/wet.ts. */
const wetLit = (hex: string, gloss: number) => {
  const m = new MeshStandardNodeMaterial({ color: new Color(hex), roughness: 0.95, metalness: 0, side: DoubleSide });
  const w = wetSurface(lampLight, gloss);
  m.colorNode = w.color;
  m.emissiveNode = w.emissive;
  return m;
};

const glow = (hex: string) => {
  const m = new MeshBasicNodeMaterial();
  m.colorNode = uniform(new Color(hex)).mul(lamps.headGlow);
  return m;
};

/**
 * Foliage: leaf clusters from noise on the tile-local position (stable as the tile
 * moves), dark in the clump's depths, lighter at the tips; `flowers` speckles it with
 * bougainvillea's magenta bracts. Lit by the lamps like everything else.
 */
const foliage = (dark: string, light: string, flowers = 0) => {
  const m = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0, side: DoubleSide });
  const p = positionLocal;
  const clusters = mx_noise_float(p.mul(3.1)).mul(0.6).add(mx_noise_float(p.mul(9.7)).mul(0.4));
  let colour = mix(uniform(new Color(dark)), uniform(new Color(light)), smoothstep(-0.35, 0.55, clusters));
  if (flowers > 0) {
    const bracts = smoothstep(0.05, 0.25, mx_noise_float(p.mul(6.3).add(vec3(4.1, 0, 2.7))).add(flowers - 0.5));
    const magenta = mix(uniform(new Color('#7a0f4a')), uniform(new Color('#c42a7e')), smoothstep(-0.2, 0.6, mx_noise_float(p.mul(17))));
    colour = mix(colour, magenta, bracts);
  }
  m.colorNode = colour;
  m.emissiveNode = colour.mul(lampLight);
  return m;
};

/** Clear acrylic noise-barrier panels: mostly see-through, catching the lamps. */
const acrylic = () => {
  const m = new MeshStandardNodeMaterial({ color: new Color('#9fb4b8'), roughness: 0.25, metalness: 0, side: DoubleSide, transparent: true, opacity: 0.16, depthWrite: false });
  m.emissiveNode = materialColor.mul(lampLight).mul(0.6);
  return m;
};

export const roadMat = {
  asphalt: wetLit('#2e2f35', 1),
  marking: wetLit('#c9c9c2', 0.5),
  concrete: lit('#77767a'),
  fascia: lit('#77767a'),
  deckUnder: lit('#34353a'),
  steel: lit('#5d6067', 0.7),
  dark: lit('#141418'),
  cushion: lit('#c99a12', 0.8),
  barrier: lit('#55585d', 0.85),
  acrylic: acrylic(),
  planter: lit('#4a4a4c'),
  leaf: foliage('#0f2414', '#3f5f2a'),
  bougainvillea: foliage('#12260f', '#3a5a26', 0.55),
  sodium: glow('#ffb05a'),
  led: glow('#e4ecff'),
};

export type RoadMaterial = keyof typeof roadMat;

/** Steel for objects built outside the tiles (the gantry), which have no baked lamp light. */
export const plainSteel = new MeshStandardNodeMaterial({ color: new Color('#5d6067'), roughness: 0.7, metalness: 0, side: DoubleSide });
