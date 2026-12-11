/**
 * The 3D drive: one canvas, one WebGPURenderer (WebGL 2 fallback), loaded after
 * first paint by Drive.tsx. Everything under here is in the lazy scene chunk.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useStore } from '@nanostores/react';
import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { type Group, PCFShadowMap, WebGPURenderer } from 'three/webgpu';
import { DriverCamera } from './camera/DriverCamera';
import { Cabin } from './cabin/Cabin';
import { cityLive } from './city/live';
import { traffic } from './traffic/state';
import { at } from './cabin/trace';
import { Driving } from './Driving';
import { Drizzle } from './look/Drizzle';
import { NightLighting } from './look/NightLighting';
import { Post } from './look/Post';
import { Spill } from './look/Spill';
import { WetRoad } from './look/WetRoad';
import { Treadmill } from './road/Treadmill';
import { RouteStreets } from './routes/RouteStreets';
import { VisorLinks } from './cabin/VisorLinks';
import { visorShapes } from './dev/visorShapes';
import { devToolsAllowed, isProductionHost } from './dev/gate';
import { installProbe, recordFrame } from './dev/probe';
import { applyGoldenPreset, GOLDEN_SETTLE_FRAMES, GOLDEN_SHOTS, goldenFrame } from './golden';
import { $shot } from './shots/state';
import { $intro, $introReady, introHidesRoad } from './intro/state';
import { $cabinReady, $cockpitReady, $driveLive, $reduceMotion, $renderInfo, $sound } from './state';
import { pixelRatioFor, TierGovernor } from './tier';

// R3F hands us its canvas; the DOM typings it was built against differ from ours, so stay loose.
type RendererProps = { canvas: unknown };

async function createRenderer({ canvas }: RendererProps) {
  const forceWebGL = new URLSearchParams(location.search).get('renderer') === 'webgl';
  const renderer = new WebGPURenderer({
    canvas: canvas as HTMLCanvasElement,
    antialias: true,
    powerPreference: 'high-performance',
    // The eye is centimetres from the wheel and kilometres from the skyline.
    reversedDepthBuffer: true,
    forceWebGL,
  });
  await renderer.init();
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl';
  $renderInfo.setKey('backend', backend);
  return renderer;
}

/** Flags the first frame drawn with the cabin in place, so the poster underneath can fade out. */
function FirstFrame() {
  const done = useRef(false);
  useFrame(() => {
    if (done.current || !$cabinReady.get()) return;
    done.current = true;
    requestAnimationFrame(() => $driveLive.set(true));
  });
  useEffect(() => () => $driveLive.set(false), []);
  return null;
}

/** Applies the quality tier's render resolution and steps down when over budget. */
function Quality() {
  const { tier, scale } = useStore($renderInfo, { keys: ['tier', 'scale'] });
  const setDpr = useThree((s) => s.setDpr);
  const governor = useRef<TierGovernor>(null);
  useEffect(() => {
    governor.current = new TierGovernor();
    governor.current.start();
  }, []);
  useEffect(() => setDpr(pixelRatioFor(tier, scale)), [tier, scale, setDpr]);
  useFrame((_, dt) => {
    governor.current?.sample(dt);
  });
  return null;
}

// The sound loads the first time the visitor turns it on, and then stays.
const Sound = lazy(() => import('./audio/Sound'));

function SoundLoader() {
  const on = useStore($sound);
  const wanted = useRef(false);
  if (on) wanted.current = true;
  if (!wanted.current) return null;
  return (
    <Suspense fallback={null}>
      <Sound />
    </Suspense>
  );
}

// The car park intro: its own chunk, fetched only when it plays (first visit).
const Intro = lazy(() => import('./intro/Intro'));

function IntroLoader() {
  const playing = useStore($intro) !== 'off';
  if (!playing) return null;
  return (
    <Suspense fallback={null}>
      <Intro />
    </Suspense>
  );
}

// The exterior shots: their own chunk, fetched once the drive is on screen, unless Reduce
// motion is on (then when it's turned off), and kept after that.
const Shots = lazy(() => import('./shots/Shots'));

function ShotsLoader() {
  const live = useStore($driveLive);
  const reduced = useStore($reduceMotion);
  const wanted = useRef(false);
  if (live && !reduced) wanted.current = true;
  if (!wanted.current) return null;
  return (
    <Suspense fallback={null}>
      <Shots />
    </Suspense>
  );
}

// The city and the traffic: chunks of their own, fetched once the scene is up.
const City = lazy(() => import('./city/City'));
const Traffic = lazy(() => import('./traffic/Traffic'));

/** The road, the city and the rain: hidden while the intro's car park is showing. */
function World({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null);
  useFrame(() => {
    if (group.current) group.current.visible = !introHidesRoad();
  }, -300);
  return <group ref={group}>{children}</group>;
}

// Loaded only where dev tools may run, so the panel code never reaches c45p4r.dev.
const DevTools = devToolsAllowed() ? lazy(() => import('./dev/DevTools')) : null;
const TunePanel = devToolsAllowed() ? lazy(() => import('./dev/TunePanel')) : null;

/**
 * Frame-time probe for tests (not on c45p4r.dev). With `?golden=`, applies the preset
 * and flags `<html data-golden="ready">` once the cabin is in and the frame has settled.
 */
function Probe() {
  const frames = useRef(0);
  const golden = useRef(goldenFrame());
  const get = useThree((s) => s.get);
  useEffect(() => {
    installProbe();
    if (window.__drive) {
      window.__drive.three = get;
      window.__drive.visorShapes = () => {
        const { scene, camera, size } = get();
        return visorShapes(scene, camera, size.width, size.height);
      };
      window.__drive.projectPhoto = (px, py, depth) => {
        // Read the camera at call time: DriverCamera replaces R3F's default after mount.
        const { camera, gl } = get();
        const ndc = at(px, py, depth).project(camera);
        const r = gl.domElement.getBoundingClientRect();
        return [r.left + ((ndc.x + 1) / 2) * r.width, r.top + ((1 - ndc.y) / 2) * r.height];
      };
    }
    if (golden.current) applyGoldenPreset();
    return () => {
      delete document.documentElement.dataset.golden;
    };
  }, [get]);
  useFrame((_, dt) => {
    recordFrame(dt);
    if (golden.current && $cabinReady.get() && $cockpitReady.get() && $introReady.get() && cityLive.ready && traffic.ready && (!GOLDEN_SHOTS[golden.current ?? ''] || $shot.get()) && ++frames.current === GOLDEN_SETTLE_FRAMES) {
      document.documentElement.dataset.golden = 'ready';
    }
  });
  return null;
}

export default function DriveCanvas() {
  return (
    <>
      {TunePanel && (
        <Suspense fallback={null}>
          <TunePanel />
        </Suspense>
      )}
      <Canvas
        className="drive-canvas"
        gl={createRenderer}
        // Passed as an object so R3F doesn't pick PCFSoftShadowMap, which WebGPURenderer lacks.
        shadows={{ enabled: false, type: PCFShadowMap }}
        aria-hidden="true"
      >
        <color attach="background" args={['#070A1C']} />
        {/* The road fades into the night before the last tile ends. */}
        <fog attach="fog" args={['#070A1C', 140, 480]} />
        <Driving />
        <DriverCamera />
        <Quality />
        <NightLighting />
        <World>
          <Treadmill />
          <RouteStreets />
          <Suspense fallback={null}>
            <City />
          </Suspense>
          <Suspense fallback={null}>
            <Traffic />
          </Suspense>
          <WetRoad />
          <Drizzle />
        </World>
        <Cabin />
        <Spill />
        <IntroLoader />
        <ShotsLoader />
        <VisorLinks />
        <Post />
        <SoundLoader />
        <FirstFrame />
        {!isProductionHost() && <Probe />}
        {DevTools && (
          <Suspense fallback={null}>
            <DevTools />
          </Suspense>
        )}
      </Canvas>
    </>
  );
}
