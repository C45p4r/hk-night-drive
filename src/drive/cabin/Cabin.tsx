/**
 * The whole cabin, in eye space: the Blender model (CabinModel) for everything
 * static, plus the live parts that stay code-built, the cluster screen and the
 * visor card. `?cabin=blockout` shows the code blockout instead, for comparing
 * against the trace; the blockout also stands in if the model fails to load.
 */
import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import { $cabinReady, $cockpitReady } from '../state';
import { CabinModel } from './CabinModel';
import { Cluster } from './Cluster';
import { VisorPapers } from './Overhead';

/** Shows `fallback` if the model throws (a failed fetch or decode). */
class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.warn('cabin model failed to load; showing the blockout', error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

// Only loaded when it's wanted, so its trace-built parts stay out of the scene chunk.
const LazyBlockout = lazy(() => import('./Blockout').then((m) => ({ default: m.Blockout })));

/** The blockout has no cockpit: say so, so nothing waits for one. */
function NoCockpit() {
  useEffect(() => $cockpitReady.set(true), []);
  return null;
}

const blockout = (
  <Suspense fallback={null}>
    <LazyBlockout />
    <NoCockpit />
  </Suspense>
);

const wantsBlockout = () => new URLSearchParams(location.search).get('cabin') === 'blockout';

export function Cabin() {
  useEffect(
    () => () => {
      $cabinReady.set(false);
      $cockpitReady.set(false);
    },
    [],
  );
  return (
    <group name="cabin">
      {wantsBlockout() ? (
        blockout
      ) : (
        <ModelBoundary fallback={blockout}>
          <Suspense fallback={null}>
            <CabinModel />
          </Suspense>
        </ModelBoundary>
      )}
      <Cluster />
      <VisorPapers />
    </group>
  );
}
