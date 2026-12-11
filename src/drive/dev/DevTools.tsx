/**
 * Developer tools, in their own lazily loaded chunk (see gate.ts for where they run):
 * - the Leva tune panel, writing straight into `tune`, with "Copy values" to export
 *   JSON for tunables.ts;
 * - a quality-tier switch;
 * - the stats-gl overlay;
 * - ` (backquote) shows and hides the panel and the stats (TunePanel.tsx);
 * - `G` toggles a 40% overlay of public/_ref/T_12831.jpg (kept out of git and builds),
 *   placed where the default camera expects the photo, for alignment.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { button, useControls } from 'leva';
import { useEffect, useMemo } from 'react';
import Stats from 'stats-gl';
import { publicUrl } from '../../lib/paths';
import { $panelOpen } from './panel';
import { $renderInfo, type Tier } from '../state';
import { DEFAULTS, RANGES, tune, tunablesJson, type Tunables } from '../tunables';

type Group = keyof Tunables;

/** One Leva folder per tunables group, writing into `tune` without re-rendering. */
function useTuneFolder<G extends Group>(group: G) {
  const schema = useMemo(() => {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(DEFAULTS[group]) as (keyof Tunables[G])[]) {
      const [min, max, step] = RANGES[group][key] as [number, number, number];
      out[key as string] = {
        value: tune[group][key] as number,
        min,
        max,
        step,
        transient: true,
        onChange: (v: number) => {
          (tune[group] as Record<string, number>)[key as string] = v;
        },
      };
    }
    return out;
  }, [group]);
  useControls(group, schema as never, { collapsed: group !== 'camera' });
}

function copyValues() {
  const json = tunablesJson();
  navigator.clipboard.writeText(json).then(
    () => console.info('[tune] Copied values for tunables.ts'),
    () => console.info(`[tune] Clipboard unavailable. Values:\n${json}`),
  );
}

function useStats() {
  const gl = useThree((s) => s.gl);
  const stats = useMemo(() => new Stats({ trackGPU: false, horizontal: true, logsPerSecond: 4 }), []);
  useEffect(() => {
    void stats.init(gl);
    // The container is 0×0 with its graphs (two 90×48 panels) hanging off its top-left corner.
    Object.assign(stats.dom.style, { position: 'fixed', inset: 'auto', left: 'calc(100vw - 192px)', top: 'calc(100vh - 60px)', zIndex: '60' });
    document.body.appendChild(stats.dom);
    const off = $panelOpen.subscribe((open) => {
      stats.dom.style.display = open ? '' : 'none';
    });
    return () => {
      off();
      stats.dom.remove();
    };
  }, [gl, stats]);
  useFrame(() => stats.update());
}

const REF_SRC = publicUrl('_ref/T_12831.jpg');
const REF = { width: 1344, height: 896, cx: 672, cy: 448 };

/**
 * The press photo where the default camera sees it: scaled to the frame width (the
 * camera's horizontal FOV equals the photo's), optical centre lens-shifted below
 * the middle. It stays put while the camera is tuned, so drift shows.
 */
function placeOverlay(img: HTMLImageElement) {
  const w = innerWidth;
  const h = innerHeight;
  const scale = w / REF.width;
  const cy = h / 2 + DEFAULTS.camera.lensShiftY * h;
  Object.assign(img.style, { width: `${w}px`, height: `${REF.height * scale}px`, top: `${cy - REF.cy * scale}px` });
}

function notice(text: string) {
  const el = document.createElement('div');
  el.textContent = text;
  el.setAttribute('role', 'status');
  Object.assign(el.style, {
    position: 'fixed',
    left: '50%',
    top: '16px',
    transform: 'translateX(-50%)',
    padding: '6px 12px',
    borderRadius: '6px',
    background: 'rgba(7,10,28,0.9)',
    color: '#9fd6ff',
    font: '13px/1.4 ui-sans-serif, system-ui, sans-serif',
    zIndex: '70',
  });
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function useReferenceOverlay() {
  useEffect(() => {
    let img: HTMLImageElement | null = null;
    const onResize = () => img && placeOverlay(img);
    const toggle = () => {
      if (img) {
        img.remove();
        img = null;
        return;
      }
      const el = new Image();
      el.alt = '';
      el.setAttribute('aria-hidden', 'true');
      Object.assign(el.style, { position: 'fixed', left: '0', opacity: '0.4', pointerEvents: 'none', zIndex: '55' });
      el.onerror = () => {
        el.remove();
        if (img === el) img = null;
        notice('No reference photo: put T_12831.jpg in public/_ref/ (it stays out of git and builds).');
      };
      placeOverlay(el);
      el.src = REF_SRC;
      document.body.appendChild(el);
      img = el;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'g' && e.key !== 'G') return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      toggle();
    };
    addEventListener('keydown', onKey);
    addEventListener('resize', onResize);
    return () => {
      removeEventListener('keydown', onKey);
      removeEventListener('resize', onResize);
      img?.remove();
    };
  }, []);
}

export default function DevTools() {
  useTuneFolder('camera');
  useTuneFolder('portrait');
  useTuneFolder('motion');
  useTuneFolder('drive');
  useTuneFolder('light');
  useTuneFolder('wet');
  useTuneFolder('rain');
  useTuneFolder('city');
  useTuneFolder('traffic');
  useTuneFolder('look');
  useControls(
    'render',
    {
      tier: {
        value: $renderInfo.get().tier,
        options: ['medium', 'high', 'ultra'] satisfies Tier[],
        onChange: (t: Tier) => $renderInfo.setKey('tier', t),
        transient: true,
      },
      'Copy values': button(copyValues),
    },
    { order: -1 },
  );
  useStats();
  useReferenceOverlay();
  return null;
}
