/**
 * The driver's eye. The cabin is built in eye space (origin at the eye at
 * eyeLift 0, +X right, +Y up, −Z forward, unpitched), so the camera sits at the
 * origin, raised by eyeLift, and pitched down to match T_12831.
 *
 * Road-following motion (pitch over crests, yaw through bends, bumps) is applied
 * by the world and by `cameraMotion`, which the drive simulation writes into.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo } from 'react';
import { MathUtils, Quaternion, Vector3 } from 'three/webgpu';
import { tune } from '../tunables';
import { DriverPerspectiveCamera, portraitLens } from './projection';

/** Small offsets of the eye relative to the cabin (bumps, vibration, lane-change look). */
export const cameraMotion = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 };

/**
 * The camera somewhere other than the driver's eye: walking up to the car in the car park
 * intro, or an exterior shot. In eye space, like everything else; its lens is a plain
 * one (no lens shift) unless the shot asks for one.
 */
export const cameraOverride = {
  active: false,
  position: new Vector3(),
  quaternion: new Quaternion(),
  hfov: 70,
  lensShiftY: 0,
};

/** Shared with DOM layers (HUD, visor, reference overlay) through CSS custom properties. */
function publishLens(camera: DriverPerspectiveCamera) {
  const style = document.documentElement.style;
  const { x, y } = camera.opticalCentre;
  style.setProperty('--cx', `${x.toFixed(2)}px`);
  style.setProperty('--cy', `${y.toFixed(2)}px`);
  style.setProperty('--f', `${camera.focalPx.toFixed(2)}px`);
}

export function DriverCamera() {
  const set = useThree((s) => s.set);
  const get = useThree((s) => s.get);
  const camera = useMemo(() => new DriverPerspectiveCamera(), []);

  useLayoutEffect(() => {
    const previous = get().camera;
    set({ camera });
    return () => set({ camera: previous });
  }, [camera, get, set]);

  useFrame((state) => {
    const { width, height } = state.size;
    const c = tune.camera;
    const o = cameraOverride;
    const portrait = width < height * tune.camera.portraitBelowAspect;
    if (o.active) {
      // Shots are framed for landscape. On a portrait screen their angle goes to the tall side.
      const hfov = portrait
        ? MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(o.hfov) / 2) * (width / height)))
        : o.hfov;
      if (camera.configure(hfov, o.lensShiftY, width, height)) publishLens(camera);
      camera.position.copy(o.position);
      camera.quaternion.copy(o.quaternion);
      return;
    }
    if (portrait) {
      const p = tune.portrait;
      const lens = portraitLens(p, c.pitch, width, height);
      if (camera.configure(lens.hfov, lens.shiftY, width, height, lens.shiftX)) publishLens(camera);
    } else {
      // Wider than 16:10 (a phone on its side, an ultrawide monitor): keep the 16:10 frame's
      // vertical view and widen the sides, rather than cropping the gantry off the top.
      const wide = width / height / c.wideAbove;
      const hfov =
        wide > 1 ? MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(c.hfov) / 2) * wide)) : c.hfov;
      if (camera.configure(hfov, c.lensShiftY, width, height)) publishLens(camera);
    }
    camera.position.set(cameraMotion.x, c.eyeLift + cameraMotion.y, cameraMotion.z);
    camera.rotation.set(MathUtils.degToRad(c.pitch) + cameraMotion.pitch, cameraMotion.yaw, cameraMotion.roll, 'YXZ');
  }, -100);

  return <primitive object={camera} />;
}
