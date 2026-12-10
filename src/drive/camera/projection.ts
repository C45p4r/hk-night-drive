/**
 * The driver's-eye lens, matched to Lexus press photo T_12831.
 *
 * - Horizontal FOV stays constant at any aspect ratio; the vertical FOV follows.
 * - The trace maps the photo to a 1440×900 frame with `Y = 26 + 1.0714·y`, so the
 *   photo's optical centre (its middle) sits below screen centre. `shiftY` moves the
 *   optical centre down by that fraction of the frame height, as a lens shift: the
 *   frustum is made asymmetric through the camera's view offset, so verticals stay
 *   true instead of converging as they would if the camera were tilted.
 * - `shiftX` does the same sideways. Only the portrait lens uses it (`portraitLens`), to
 *   centre the view on the wheel, cluster and phone mount rather than straight ahead.
 */
import { MathUtils, PerspectiveCamera } from 'three/webgpu';

export class DriverPerspectiveCamera extends PerspectiveCamera {
  hfovDeg = 79;
  shiftX = 0;
  shiftY = 0.0622;
  frameW = 0;
  frameH = 0;
  /** Tells @react-three/fiber not to manage aspect on resize: we do. */
  readonly manual = true;

  constructor() {
    // Far enough for the hills behind Central (about 8 km) and the sky dome around them.
    super(55, 1.6, 0.02, 12000);
  }

  /** Update the lens; recomputes the projection only when something changed. */
  configure(hfovDeg: number, shiftY: number, width: number, height: number, shiftX = 0): boolean {
    if (
      hfovDeg === this.hfovDeg &&
      shiftX === this.shiftX &&
      shiftY === this.shiftY &&
      width === this.frameW &&
      height === this.frameH
    ) {
      return false;
    }
    this.hfovDeg = hfovDeg;
    this.shiftX = shiftX;
    this.shiftY = shiftY;
    this.frameW = width;
    this.frameH = height;
    this.updateProjectionMatrix();
    return true;
  }

  /** Focal length in CSS pixels. */
  get focalPx(): number {
    return this.frameW / 2 / Math.tan(MathUtils.degToRad(this.hfovDeg) / 2);
  }

  /** Optical centre in CSS pixels from the top-left of the canvas. */
  get opticalCentre(): { x: number; y: number } {
    return { x: this.frameW / 2 + this.shiftX * this.frameW, y: this.frameH / 2 + this.shiftY * this.frameH };
  }

  override updateProjectionMatrix(): void {
    // PerspectiveCamera's constructor calls this before our fields exist.
    if (!this.frameW || !this.frameH) {
      super.updateProjectionMatrix();
      return;
    }
    const W = this.frameW;
    const H = this.frameH;
    const f = this.focalPx;
    const { x: cx, y: cy } = this.opticalCentre;
    // A virtual frame centred on the optical axis, big enough to contain the view.
    const fullW = 2 * Math.max(cx, W - cx);
    const fullH = 2 * Math.max(cy, H - cy);
    this.fov = MathUtils.radToDeg(2 * Math.atan(fullH / 2 / f));
    this.aspect = fullW / fullH;
    this.view = {
      enabled: true,
      fullWidth: fullW,
      fullHeight: fullH,
      offsetX: fullW / 2 - cx,
      offsetY: fullH / 2 - cy,
      width: W,
      height: H,
    };
    super.updateProjectionMatrix();
  }
}

/** A box of view directions in degrees, relative to the unpitched eye: azimuth + right, elevation + up. */
export interface ViewBox {
  left: number;
  right: number;
  bottom: number;
  top: number;
  /** Where spare height goes when the box is wider than the screen allows: 0 all below, 1 all above. */
  slackAbove: number;
}

/**
 * The lens for a portrait screen (a phone held upright, a tablet). Keeping the press
 * photo's horizontal FOV there would leave a thin strip of cabin in a tall black frame,
 * so instead the lens is fitted to a box of directions that must be in view (the gantry
 * ahead, the wheel, the cluster and the phone mount): the longest focal length that holds
 * the box, with the optical centre shifted so the box sits in the middle of the frame.
 * The camera keeps its pitch, so verticals stay as true as in the landscape view.
 */
export function portraitLens(box: ViewBox, pitchDeg: number, width: number, height: number) {
  const t = (deg: number) => Math.tan(MathUtils.degToRad(deg));
  const xL = t(box.left);
  const xR = t(box.right);
  const yB = t(box.bottom - pitchDeg);
  const yT = t(box.top - pitchDeg);
  const f = Math.min(width / (xR - xL), height / (yT - yB));
  const hfov = MathUtils.radToDeg(2 * Math.atan(width / 2 / f));
  // Screen x of a direction is cx + f·tan(az); put the box's middle at the frame's middle.
  const shiftX = -(f * (xL + xR)) / 2 / width;
  // Screen y is cy − f·tan(el − pitch). Spare height splits above and below the box.
  const spare = height - f * (yT - yB);
  const topY = spare * box.slackAbove; // screen y of the box's top edge
  const cy = topY + f * yT;
  const shiftY = cy / height - 0.5;
  return { hfov, shiftX, shiftY };
}
