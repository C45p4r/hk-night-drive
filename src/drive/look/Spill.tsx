/**
 * Picks, every frame, the outside lights that spill into the cabin (look/cabinSpill.ts):
 * the two street lamps and the two signs that throw the most light in through the
 * glass right now, and the next gantry's green panels while they face the car. Each is
 * scored by how bright it is, how far away, and whether the glass lets it in at all
 * (seen from the dash and from the wheel). The hazard lights' amber pulse takes the
 * first slot while they're lit.
 */
import { useFrame } from '@react-three/fiber';
import { Color, Matrix4, Vector3 } from 'three/webgpu';
import { car, flasherOn } from '../car';
import { liveSigns } from '../city/live';
import { pointAt } from '../road/centreline';
import { gantriesBetween, laneCentre, LANES, type GantryKind } from '../road/layout';
import { lampFalloff } from '../road/lamps';
import { lamps } from '../road/materials';
import { lampHeads } from '../road/tile';
import { drive } from '../sim';
import { introHidesRoad } from '../intro/state';
import { tune } from '../tunables';
import { cabinGlow, spill, SPILL_COUNT, throughGlassCpu } from './cabinSpill';
import { hazardGlow } from './wet';

/**
 * Strengths. A lamp throws the same light as on the road (road/lamps.ts: its cut-off
 * cone, reach and falloff, judged from the eye), so it only reaches the dash once it's
 * high enough overhead; a sign is a flat emitter (brightness × area / distance²),
 * boosted so its colour reads on the leather; the gantry likewise. The `light.spill`
 * tunable scales them all.
 */
const K = { sign: 4, gantry: 20 * 30 };
/** Where a lamp or sign is judged from: the dash top, the top of the wheel rim, the door beside the driver. */
const SAMPLES = [new Vector3(-0.25, -0.03, -0.95), new Vector3(0, -0.08, -0.55), new Vector3(0.45, -0.2, -0.3)];
const GANTRY_GREEN = new Color('#1f9a55');
/** The city's glow in the cabin: a cool, slightly violet grey. */
const GLOW = new Color('#9ca2c4');
/** The middle of the gantry panels above the road (signs/gantry.ts). */
const GANTRY_HEIGHT = 7.4;
/**
 * How much panel each gantry carries, and where (road/layout.ts GANTRIES): the 1 km and
 * 500 m advance signs have only the exit panel over lane 1; the final advance sign and
 * the sign at the split also span the mainline.
 */
const GANTRY_PANELS: Record<GantryKind, { lanes: [number, number]; area: number }> = {
  ais: { lanes: [1, 1], area: 0.3 },
  ads: { lanes: [1, 1], area: 0.3 },
  fads: { lanes: [1, LANES], area: 1 },
  ds: { lanes: [1, LANES], area: 1 },
};
/**
 * The panels are a broad, flat emitter, not a bulb: within about this distance (m) their
 * light stops growing as 1/d², and it leaves their face forwards, so it fades as the
 * gantry passes overhead instead of flooding the cabin from above.
 */
const GANTRY_NEAR = 8;
/**
 * The hazard lights: an amber pulse bounced off the wet road and in through the
 * windscreen (a light ahead, at eye height), a little in the city glow, and a
 * glow on the road around the nose (eye space; the eye is about 1.1 m up).
 */
const HAZARD = new Color('#ff7a12');
const HAZARD_LIGHT = new Vector3(0.0, -0.05, -3.2);
const HAZARD_NOSE = new Vector3(-0.35, -1.05, -2.6);
const K_HAZARD = { cabin: 3.5, glow: 0.2, road: 1.4 };
const eyeToWorld = new Matrix4();

type Candidate = { p: Vector3; color: Color; score: number };

const eye = new Vector3();

function visibility(p: Vector3): number {
  return Math.max(...SAMPLES.map((s) => throughGlassCpu(s, p)));
}

/** The best `count` candidates by score. */
function best(list: Candidate[], count: number): Candidate[] {
  return list
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, count);
}

export function Spill() {
  useFrame(() => {
    // The car park intro lights the cabin itself.
    if (introHidesRoad()) return;
    const strength = tune.light.spill;
    cabinGlow.value.set(GLOW.r, GLOW.g, GLOW.b).multiplyScalar(tune.light.cabinGlow);
    const chosen: { p: Vector3; color: Color }[] = [];

    // Hazard lights, while lit: they take the first slot.
    const flash = car.hazard && flasherOn();
    if (flash) {
      chosen.push({ p: HAZARD_LIGHT, color: HAZARD.clone().multiplyScalar(K_HAZARD.cabin) });
      cabinGlow.value.add(new Vector3(HAZARD.r, HAZARD.g, HAZARD.b).multiplyScalar(K_HAZARD.glow));
      hazardGlow.position.value.copy(HAZARD_NOSE).applyMatrix4(eyeToWorld.copy(drive.worldToEye).invert());
      hazardGlow.color.value.set(HAZARD.r, HAZARD.g, HAZARD.b).multiplyScalar(K_HAZARD.road);
    } else hazardGlow.color.value.set(0, 0, 0);

    // Street lamps within reach.
    const lampList: Candidate[] = [];
    for (const head of lampHeads(drive.s + 15, drive.s + 75)) {
      eye.copy(head.p).applyMatrix4(drive.worldToEye);
      const d2 = eye.lengthSq();
      // The shader divides by its own distance², so carry the falloff without it.
      const fall = lampFalloff(eye.y / Math.sqrt(d2), d2) * d2;
      if (fall <= 0) continue;
      const vis = visibility(eye);
      if (vis <= 0) continue;
      const color = (head.sodium ? lamps.sodium.value : lamps.led.value).clone().multiplyScalar(fall * tune.light.lampStrength);
      lampList.push({ p: eye.clone(), color, score: (vis * (color.r + color.g)) / d2 });
    }
    for (const c of best(lampList, 2)) chosen.push(c);

    // Signs beside the road.
    const signList: Candidate[] = [];
    for (const s of liveSigns()) {
      eye.copy(s.p).applyMatrix4(drive.worldToEye);
      const d2 = eye.lengthSq();
      if (d2 > 160 * 160) continue;
      const vis = visibility(eye);
      if (vis <= 0) continue;
      const color = s.color.clone().multiplyScalar(s.power * K.sign * tune.city.signs);
      signList.push({ p: eye.clone(), color: color.multiplyScalar(vis), score: (s.power * vis) / d2 });
    }
    for (const c of best(signList, 2)) chosen.push(c);

    // The next gantry's panels, while ahead.
    for (const { s: gs, kind } of gantriesBetween(drive.s - 5, drive.s + 150)) {
      const panels = GANTRY_PANELS[kind];
      const x = (laneCentre(panels.lanes[0]) + laneCentre(panels.lanes[1])) / 2;
      pointAt(gs, x, GANTRY_HEIGHT, eye).applyMatrix4(drive.worldToEye);
      const vis = visibility(eye);
      if (vis > 0) {
        const d2 = eye.lengthSq();
        // Lambert: the faces look back down the road (−Z is ahead in eye space).
        const facing = Math.max(0, -eye.z) / Math.sqrt(d2);
        // The shader divides by d²; this turns that into d² + near², an area light's cap.
        const near = d2 / (d2 + GANTRY_NEAR * GANTRY_NEAR);
        const k = K.gantry * panels.area * vis * facing * near;
        if (k > 0) chosen.push({ p: eye.clone(), color: GANTRY_GREEN.clone().multiplyScalar(k) });
      }
      break;
    }

    for (let i = 0; i < SPILL_COUNT; i++) {
      const c = chosen[i];
      if (c) {
        spill.position[i].value.copy(c.p);
        spill.color[i].value.set(c.color.r, c.color.g, c.color.b).multiplyScalar(strength);
      } else {
        spill.color[i].value.set(0, 0, 0);
      }
    }
  }, -45);
  return null;
}
