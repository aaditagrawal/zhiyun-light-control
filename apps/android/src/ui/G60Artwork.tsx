import type { LampPreview } from '../showcase/bridge';
import { Component, lazy, memo, Suspense, useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState, Image, StyleSheet, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { ModelRetry } from './ModelRetry';

// Neutral studio renders, so the pale canvas never takes on a red cast.
const hero = require('../../assets/g60/hero.png');
const compactSource = require('../../assets/g60/compact.png');
// Loaded only for interactive artwork, so a missing WebView module stays inside InlineBoundary.
const G60Inline = lazy(() => import('../showcase/G60Inline'));

/**
 * Illustrative product artwork floating unboxed in a quiet warm glow. Live connection and output are shown separately.
 * `interactive` replaces the still with a slowly turning model. With `onExplore`, the whole artwork
 * opens the full-screen viewer on a double-tap. Drag and pinch interact directly; no controls cover the model.
 * `active` pauses it while offscreen or covered, and `onInteractionChange` reports when a parent scroll
 * view should yield to a gesture. Without `interactive` the artwork is purely static.
 */
export const G60Artwork = memo(function G60Artwork({ compact = false, control = false, source, onExplore,
  interactive = false, active = true, preview, onInteractionChange }: {
  preview?: LampPreview;
  compact?: boolean;
  control?: boolean;
  source?: ImageSourcePropType;
  onExplore?: () => void;
  interactive?: boolean;
  active?: boolean;
  onInteractionChange?: (active: boolean) => void;
}) {
  const report = useRef(onInteractionChange);
  report.current = onInteractionChange;
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retrying, setRetrying] = useState(false);
  const retryPending = useRef(false);
  const release = useCallback(() => report.current?.(false), []);
  const touching = useCallback((next: boolean) => report.current?.(next), []);
  const statusChanged = useCallback((next: 'loading' | 'ready' | 'error') => {
    setStatus(next);
    if (next !== 'loading') { retryPending.current = false; setRetrying(false); }
  }, []);
  const unavailable = useCallback(() => { release(); statusChanged('error'); }, [release, statusChanged]);
  const retry = () => {
    if (!active || AppState.currentState !== 'active' || status !== 'error' || retryPending.current) return;
    retryPending.current = true;
    release(); setRetrying(true); setStatus('loading'); setAttempt(previous => previous + 1);
  };
  const still = <View pointerEvents="none" style={s.fill}>
    <View style={s.floor} />
    <Image source={source ?? (compact || control ? compactSource : hero)} resizeMode="contain"
      style={[s.product, control && s.controlProduct]} fadeDuration={0} />
  </View>;
  const model = interactive ? <InlineBoundary key={attempt} fallback={still} onFail={unavailable}>
    <Suspense fallback={still}><G60Inline preview={preview} active={active} still={still} onInteractionChange={touching}
      onExplore={onExplore} onStatusChange={statusChanged} onRetry={retry} /></Suspense>
  </InlineBoundary> : still;
  return <View style={[s.stage, compact && s.compact, control && s.control]}>
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={s.fill}>
      <View style={s.glow} />
    </View>
    {model}
    {interactive && (status === 'error' || retrying) && <ModelRetry active={active} pending={retrying} onPress={retry} />}
  </View>;
});

/** Any inline renderer or native-module failure leaves the still artwork and releases the parent scroll. */
class InlineBoundary extends Component<{ fallback: ReactNode; onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) {
    console.warn('G60 inline', 'unavailable', error instanceof Error ? error.message : String(error));
    this.props.onFail();
  }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

const s = StyleSheet.create({
  stage: { width: '100%', aspectRatio: 1.42, position: 'relative' },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  compact: { aspectRatio: 2.15 },
  control: { height: '100%', aspectRatio: undefined },
  controlProduct: { height: '128%' },
  // A quiet peach glow that tails off over many stops, so its edge never shows against the pale canvas.
  glow: { position: 'absolute', width: '100%', height: '118%',
    backgroundImage: 'radial-gradient(circle closest-side, rgba(247, 172, 134, 0.3) 0%, rgba(247, 176, 140, 0.26) 16%, rgba(248, 184, 150, 0.19) 32%, rgba(249, 192, 162, 0.12) 48%, rgba(250, 200, 172, 0.06) 64%, rgba(250, 206, 180, 0.02) 80%, rgba(250, 206, 180, 0.005) 92%, rgba(250, 206, 180, 0) 100%)' },
  // A soft warm-brown contact shadow, light enough to read as a floor rather than a dark pool.
  floor: { position: 'absolute', bottom: '4%', width: '58%', height: '14%', borderRadius: 999,
    backgroundImage: 'radial-gradient(ellipse closest-side, rgba(120, 80, 62, 0.2) 0%, rgba(120, 80, 62, 0.15) 25%, rgba(120, 80, 62, 0.07) 50%, rgba(120, 80, 62, 0.02) 75%, rgba(120, 80, 62, 0) 100%)' },
  product: { width: '100%', height: '100%' },
});
