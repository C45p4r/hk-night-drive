/**
 * The steering wheel (brief: Instrument cluster; the wheel is a real 3D part of the
 * cabin model). It turns as the car steers: the wheel angle that would drive the
 * path's curvature with the CT200h's geometry (2.6 m wheelbase, about 14.4:1 overall
 * steering ratio), so a gentle bend is a few degrees and a lane change at 70 km/h
 * about ten. The visitor can also take hold of it: dragging turns it, and past
 * `GRAB_LANE_DEG` it asks for a lane change that way (indicator first, as always).
 * Let go and it self-centres back onto the car's own steering.
 */
import { MathUtils } from 'three/webgpu';
import { changeLane, drive, touch } from '../sim';

const WHEELBASE = 2.6;
const RATIO = 14.4;
/** Degrees of wheel per CSS pixel dragged, the most the visitor can turn it, and where a drag asks for a lane change. */
const DRAG_DEG_PER_PX = 0.45;
const MAX_DEG = 150;
export const GRAB_LANE_DEG = 35;

export const steering = {
  /** Shown angle in degrees, + clockwise as the driver sees it (turning right). */
  angle: 0,
  /** The visitor's hold: their angle while held, and whether this grab has already asked for a lane change. */
  held: false,
  grab: 0,
  asked: false,
};

/** The wheel angle (degrees) the car's own path asks for. */
export function pathAngle(): number {
  return MathUtils.radToDeg(Math.atan(WHEELBASE * drive.curvature)) * RATIO;
}

export function grabWheel() {
  steering.held = true;
  steering.grab = steering.angle;
  steering.asked = false;
}

export function dragWheel(dx: number) {
  if (!steering.held) return;
  steering.grab = Math.max(-MAX_DEG, Math.min(MAX_DEG, steering.grab + dx * DRAG_DEG_PER_PX));
  const turned = steering.grab - pathAngle();
  if (!steering.asked && Math.abs(turned) > GRAB_LANE_DEG && drive.phase !== 'parked') {
    touch();
    steering.asked = changeLane(turned > 0 ? 1 : -1);
  }
}

export function releaseWheel() {
  steering.held = false;
}

/** Advance the shown angle: following the hand while held, else easing onto the car's steering (self-centring). */
export function updateSteering(dt: number) {
  const target = steering.held ? steering.grab : pathAngle();
  const tau = steering.held ? 0.04 : drive.frozen ? 0 : 0.18;
  steering.angle = tau === 0 ? target : steering.angle + (target - steering.angle) * (1 - Math.exp(-dt / tau));
}
