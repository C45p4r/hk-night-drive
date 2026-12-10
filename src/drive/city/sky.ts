/**
 * The night sky over the harbour, and the haze that ties the city into it.
 *
 * - The sky is deep navy (#070A1C) overhead, lifting to a mauve-amber glow near the
 *   horizon, brightest over Central (ahead) and the Kowloon shore (ahead right),
 *   where the city lights the low cloud left by the rain. Patches of that cloud
 *   drift slowly across it.
 * - The city doesn't use the road's fog (which ends at 480 m): every city surface
 *   fades with distance toward the sky's glow in its own direction, so the far
 *   skyline sinks softly into the horizon instead of into black.
 *
 * Directions are taken in the far frame (level, facing the low-passed road heading,
 * see far.ts), so the glow stays over the city however the road bends.
 */
import {
  cameraPosition,
  exp,
  float,
  Fn,
  max,
  mix,
  mx_fractal_noise_float,
  normalize,
  positionLocal,
  positionWorld,
  smoothstep,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import { BackSide, Color, Matrix3, MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { lookTime } from '../look/clock';

/** Refreshed from the `city` tunables every frame (City.tsx). */
export const city = {
  windows: uniform(1),
  litFraction: uniform(1),
  signs: uniform(1),
  haze: uniform(1),
  skyGlow: uniform(1),
  clouds: uniform(0.6),
};

/** Rotates eye-space directions into the far frame. Kept current by City.tsx. */
export const farFromEye = uniform(new Matrix3());

const linear = (hex: string) => {
  const c = new Color(hex);
  return vec3(c.r, c.g, c.b);
};
const SKY_TOP = linear('#070A1C');
/** The glow the city throws on the haze and low cloud. */
const HORIZON = linear('#6e4a42');
/** The night ground and water below the horizon. */
const BELOW = linear('#06060b');
/** Haze is 1/e clear at this distance (m), at `haze` 1. */
const HAZE_DISTANCE = 6000;
/** The haze between us and the city is dimmer than the lit cloud behind it, so ridges and rooftops stand out against the sky. */
const HAZE_LEVEL = 0.62;

const gauss = (x: Node<'float'>, width: number) => exp(x.div(width).mul(x.div(width)).negate());

/** The sky's glow, without cloud, in unit far-frame direction `d`. */
export const skyGlow = Fn(([d]: [Node<'vec3'>]) => {
  const elev = max(d.y, 0);
  // Azimuth: 0 straight ahead, positive to the right.
  const az = d.x.atan(d.z.negate());
  const central = gauss(az, 0.75);
  const kowloon = gauss(az.sub(0.8), 0.6).mul(0.85);
  const dome = float(0.28).add(max(central, kowloon).mul(0.72));
  const band = exp(elev.div(0.035).negate());
  const upper = exp(elev.div(0.2).negate()).mul(0.16);
  return SKY_TOP.add(HORIZON.mul(band.add(upper)).mul(dome).mul(city.skyGlow));
});

/** Fades a city surface's colour toward the sky's glow behind it, by distance. */
export const haze = Fn(([col]: [Node<'vec3'>]) => {
  const toFrag = positionWorld.sub(cameraPosition);
  const dist = toFrag.length();
  const d = farFromEye.mul(toFrag.div(dist));
  const clear = exp(dist.mul(city.haze).div(-HAZE_DISTANCE));
  return mix(skyGlow(d).mul(HAZE_LEVEL), col, clear);
});

/** The sky dome: glow plus slow patches of low cloud lit from below. */
export function skyMaterial(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
  m.colorNode = Fn(() => {
    const d = normalize(positionLocal);
    const glow = skyGlow(d);
    // Project onto a cloud deck overhead, so patches shrink toward the horizon.
    const el = max(d.y, 0.012);
    const p = d.xz
      .div(el)
      .mul(0.32)
      .add(vec2(lookTime.mul(0.006), lookTime.mul(0.002)));
    const n = mx_fractal_noise_float(vec3(p, 0.5), 4, 2, 0.5).mul(0.5).add(0.5);
    const cover = smoothstep(float(0.62).sub(city.clouds.mul(0.4)), float(0.85).sub(city.clouds.mul(0.3)), n);
    // Near the horizon the patches are too fine to draw: let the glow take over.
    const visible = smoothstep(0.02, 0.09, d.y);
    const gaps = glow.mul(0.6);
    const lit = glow.mul(1.7).add(vec3(0.003, 0.0015, 0.001));
    const sky = mix(glow, mix(gaps, lit, cover), visible);
    // Below the horizon there's no sky but the dark ground and water under the city's
    // glow: only seen from above the deck (the drone shot), where the dome would
    // otherwise show its horizon glow under the road.
    return mix(sky, BELOW, smoothstep(-0.004, -0.06, d.y));
  })();
  return m;
}
