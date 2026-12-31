import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { GestureResponderEvent } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { color, font, typography } from './theme';
import { CircleAction } from './CircleAction';

type Kind = 'brightness' | 'temperature';
type Request = { value: number; pending: boolean; rejected: boolean };
type Gesture = {
  startX: number; startY: number; lastX: number; lastY: number; value: number;
  pageX: number | null; pageY: number | null; width: number; height: number;
  intent: 'pending' | 'horizontal' | 'vertical' | 'arc'; moved: boolean;
};
const arcStart = -110, arcSpan = 220;
function format(value: number, kind: Kind): string { return kind === 'brightness' ? `${value}%` : `${value} K`; }
function angle(x: number, y: number): number { return Math.atan2(x, -y) * 180 / Math.PI; }
function turn(from: number, to: number): number { return ((to - from + 540) % 360) - 180; }
function straightIntent(dx: number, dy: number): 'horizontal' | 'vertical' { return Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'vertical'; }
/** Distance of a movement segment from the centre, including a crossing between sparse events. */
function nearestRadius(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}
function startsTurning(g: Gesture, x: number, y: number): boolean {
  const ax = g.startX - g.width / 2, ay = g.startY - g.height * 0.6;
  const bx = x - g.width / 2, by = y - g.height * 0.6, radius = g.width * 0.43;
  const distance = Math.hypot(ax, ay);
  if (distance < radius * 0.7 || distance > radius * 1.35 || Math.abs(angle(ax, ay)) > arcSpan / 2 + 8
    || nearestRadius(ax, ay, bx, by) < radius * 0.6) return false;
  // Project onto the segment's midpoint radius, so a genuine curved movement
  // still reads as tangential when native events arrive farther apart.
  const mx = (ax + bx) / 2, my = (ay + by) / 2, dx = bx - ax, dy = by - ay;
  return Math.abs(mx * dy - my * dx) >= Math.abs(mx * dx + my * dy) * 1.3;
}
function dragsOutward(ax: number, ay: number, bx: number, by: number, radius: number): boolean {
  if (Math.hypot(bx, by) <= radius * 1.35) return false;
  const mx = (ax + bx) / 2, my = (ay + by) / 2, dx = bx - ax, dy = by - ay;
  // A larger circular path is still a turn. Only a clearly outward movement
  // leaves angular mode, before its changing angle becomes too small to use.
  return mx * dx + my * dy > Math.abs(mx * dy - my * dx) * 1.3;
}

/** The entire instrument previews locally; only a completed release writes to the light. */
export function IndicativeSlider({ kind, value, verified, working, disabled, offline = false, active = true, recoveryVisible = false, onCommit, onInteractionChange, onReadAgain }: {
  kind: Kind; value: number; verified: boolean; working: boolean; disabled: boolean;
  offline?: boolean;
  recoveryVisible?: boolean;
  onCommit: (value: number) => Promise<void>;
  onInteractionChange?: (active: boolean) => void;
  onReadAgain?: () => Promise<void>;
  active?: boolean;
}) {
  const temperature = kind === 'temperature';
  const title = temperature ? 'White balance' : 'Brightness';
  const min = temperature ? 2700 : 0, max = temperature ? 6500 : 100, step = temperature ? 100 : 1;
  const [draft, setDraft] = useState(value);
  const [dragging, setDragging] = useState(false);
  const [request, setRequest] = useState<Request | null>(null);
  const [reading, setReading] = useState(false);
  const [readResult, setReadResult] = useState<'success' | 'failure' | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const draggingNow = useRef(false);
  const committing = useRef(false);
  const mounted = useRef(true);
  const gesture = useRef<Gesture | null>(null);
  const draftNow = useRef(value);
  const size = useRef({ width: 340, height: 279 });
  const reported = useRef<Request | null>(null);
  const notify = useRef(onInteractionChange); notify.current = onInteractionChange;
  const { width, fontScale } = useWindowDimensions();
  const dial = Math.round(Math.max(216, Math.min(width - 40, 340)));
  // Leave an 8 dp gap between scaled readout text and the precise-step targets.
  const readingHeight = 60 * Math.min(fontScale, 1.3) + 2 + 20 * fontScale;
  const dialHeight = Math.ceil(Math.max(dial * 0.82, (readingHeight + 23) / 0.4));
  const cx = dial / 2, cy = dialHeight * 0.6, radius = dial * 0.43;
  const arcPoint = (degrees: number) => ({ x: cx + Math.sin(degrees * Math.PI / 180) * radius,
    y: cy - Math.cos(degrees * Math.PI / 180) * radius });
  const arcPath = (progress: number) => {
    const from = arcPoint(arcStart), to = arcPoint(arcStart + arcSpan * progress);
    return `M ${from.x} ${from.y} A ${radius} ${radius} 0 ${arcSpan * progress > 180 ? 1 : 0} 1 ${to.x} ${to.y}`;
  };
  const busy = working || reading || request?.pending === true;
  const locked = disabled || busy || offline || !active || !foreground || !verified;
  // Native writes temporarily clear verification. Keep the instrument visually
  // steady while the operation gate is held; only a settled unavailable state dims.
  const lastUnavailable = useRef(false);
  if (!busy && !offline) lastUnavailable.current = disabled || !verified;
  const unavailable = lastUnavailable.current;
  const matches = request !== null && request.value === value;
  const failed = request !== null && !request.pending && !working && (request.rejected || !verified || !matches);
  const settled = request !== null && !request.pending && !working && !failed && matches;
  const fraction = (n: number) => Math.max(0, Math.min(1, (n - min) / (max - min)));
  const normalize = (n: number) => Math.max(min, Math.min(max, Math.round(n / step) * step));
  const ghost = dragging ? draft : request?.pending ? request.value : null;
  const requested = ghost ?? value;
  const actualLabel = `Actual ${title.toLowerCase()}: ${format(value, kind)}. ${verified ? 'Readback verified' : 'Unverified'}`;
  const stopTouch = () => {
    draggingNow.current = false; gesture.current = null;
    setDragging(false); notify.current?.(false);
  };
  useEffect(() => {
    mounted.current = true;
    const subscription = AppState.addEventListener('change', state => {
      setForeground(state === 'active');
      if (state !== 'active') stopTouch();
    });
    return () => { mounted.current = false; draggingNow.current = false; gesture.current = null; notify.current?.(false); subscription.remove(); };
  }, []);
  useEffect(() => { if (disabled || working || offline || !active || !verified || !foreground) stopTouch(); }, [disabled, working, offline, active, verified, foreground]);
  useEffect(() => {
    if (!request || request.pending || working || reported.current === request) return;
    reported.current = request;
    if (settled) {
      AccessibilityInfo.announceForAccessibility(`${title} ${format(value, kind)} confirmed by your light.`);
      setRequest(null);
    }
  }, [request, working, settled, failed, title, value, kind]);
  useEffect(() => {
    if (!readResult || reading || working) return;
    if (readResult === 'success' && verified) {
      setReadFailed(false);
      AccessibilityInfo.announceForAccessibility(`${title} ${format(value, kind)} read from your light.`);
    } else setReadFailed(true);
    setReadResult(null);
  }, [readResult, reading, working, verified, title, value, kind]);

  const commit = async (next: number) => {
    if (locked || committing.current) return;
    const target = normalize(next);
    stopTouch();
    if (target === value && verified) { setRequest(null); return; }
    committing.current = true;
    setReadFailed(false); setReadResult(null); setRequest({ value: target, pending: true, rejected: false });
    let rejected = false;
    try { await onCommit(target); } catch { rejected = true; }
    finally {
      committing.current = false;
      if (mounted.current) setRequest({ value: target, pending: false, rejected });
    }
  };
  const preview = (next: number) => { const n = normalize(next); draftNow.current = n; setDraft(n); };
  const fractionOfPad = (x: number) => Math.max(0, Math.min(1, (x - 4) / Math.max(1, size.current.width - 8)));
  const begin = (event: GestureResponderEvent) => {
    if (locked || committing.current || (event.nativeEvent.touches?.length ?? 0) > 1) return;
    const { locationX: x, locationY: y, pageX, pageY } = event.nativeEvent;
    draggingNow.current = true; setDragging(true); setRequest(null); notify.current?.(true);
    gesture.current = { startX: x, startY: y, lastX: x, lastY: y, value,
      pageX: Number.isFinite(pageX) ? pageX : null, pageY: Number.isFinite(pageY) ? pageY : null,
      width: size.current.width, height: size.current.height, intent: 'pending', moved: false };
    preview(temperature ? min + fractionOfPad(x) * (max - min) : value);
  };
  const move = (event: GestureResponderEvent) => {
    const g = gesture.current;
    if (!draggingNow.current || !g || locked) return;
    if ((event.nativeEvent.touches?.length ?? 0) > 1) { stopTouch(); return; }
    const native = event.nativeEvent;
    // Anchor screen coordinates at capture. The responder keeps tracking even
    // beyond its bounds, without depending on a later event target's local origin.
    const x = g.pageX !== null && Number.isFinite(native.pageX) ? g.startX + native.pageX - g.pageX : native.locationX;
    const y = g.pageY !== null && Number.isFinite(native.pageY) ? g.startY + native.pageY - g.pageY : native.locationY;
    if (Math.hypot(x - g.startX, y - g.startY) < 4 && !g.moved) return;
    g.moved = true;
    if (temperature) preview(min + fractionOfPad(x) * (max - min));
    else {
      const dx = x - g.lastX, dy = y - g.lastY;
      if (g.intent === 'pending') g.intent = startsTurning(g, x, y) ? 'arc' : straightIntent(dx, dy);
      const ax = g.lastX - g.width / 2, ay = g.lastY - g.height * 0.6;
      const bx = x - g.width / 2, by = y - g.height * 0.6;
      // A centre crossing or an outward escape continues from this preview and
      // the previous point. Once linear, latch that axis for the whole gesture.
      const turningRadius = g.width * 0.43;
      if (g.intent === 'arc' && (nearestRadius(ax, ay, bx, by) < turningRadius * 0.6
        || dragsOutward(ax, ay, bx, by, turningRadius))) g.intent = straightIntent(dx, dy);
      const delta = g.intent === 'arc' ? turn(angle(ax, ay), angle(bx, by)) * 100 / arcSpan
        : (g.intent === 'horizontal' ? dx : -dy) * 100 / (g.width * 1.25);
      g.value = Math.max(min, Math.min(max, g.value + delta));
      preview(g.value);
    }
    g.lastX = x; g.lastY = y;
  };
  const end = () => {
    if (!draggingNow.current || !gesture.current || locked) { stopTouch(); return; }
    const target = draftNow.current, changed = temperature || gesture.current.moved;
    stopTouch(); if (changed) void commit(target);
  };
  const input = {
    accessible: true, focusable: true, accessibilityRole: 'adjustable' as const,
    accessibilityLabel: actualLabel,
    accessibilityHint: temperature ? 'Drag across the whole card. Release to apply. Swipe up or down for 100 kelvin steps.'
      : 'Turn around the arc, or drag anywhere right or up to increase, left or down to decrease. Release to apply. Swipe up or down for one percent steps.',
    accessibilityState: { disabled: locked, busy },
    accessibilityValue: { min, max, now: requested, text: `${format(requested, kind)} requested. Actual ${format(value, kind)}${verified ? ', verified' : ', unverified'}` },
    accessibilityActions: [{ name: 'increment', label: `Increase ${title.toLowerCase()}` }, { name: 'decrement', label: `Decrease ${title.toLowerCase()}` }],
    onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => {
      if (draggingNow.current) return;
      if (event.nativeEvent.actionName === 'increment') void commit(value + step);
      if (event.nativeEvent.actionName === 'decrement') void commit(value - step);
    },
    onStartShouldSetResponder: () => !locked && !committing.current,
    onMoveShouldSetResponder: () => !locked && !committing.current,
    onResponderStart: (event: GestureResponderEvent) => { if ((event.nativeEvent.touches?.length ?? 0) > 1) stopTouch(); },
    onResponderGrant: begin, onResponderMove: move, onResponderRelease: end,
    onTouchCancel: stopTouch, onResponderTerminate: stopTouch, onResponderTerminationRequest: () => !draggingNow.current,
    onLayout: (event: { nativeEvent: { layout: { width: number; height: number } } }) => { size.current = event.nativeEvent.layout; },
  };
  const readAgain = async () => {
    if (!onReadAgain || committing.current || working) return;
    stopTouch(); committing.current = true; setReadResult(null); setReading(true);
    try { await onReadAgain(); if (mounted.current) { setRequest(null); setReadResult('success'); } }
    catch { if (mounted.current) setReadResult('failure'); }
    finally { committing.current = false; if (mounted.current) setReading(false); }
  };
  const nudge = (increase: boolean) => <Pressable accessibilityRole="button" accessibilityLabel={`${increase ? 'Increase' : 'Decrease'} ${title.toLowerCase()}`}
    disabled={locked || dragging || (increase ? value >= max : value <= min)}
    accessibilityState={{ disabled: locked || dragging || (increase ? value >= max : value <= min), busy }}
    onPress={() => { void commit(value + (increase ? step : -step)); }}
    style={[s.nudge, temperature ? s.temperatureNudge : s.brightnessNudge,
      (unavailable || (increase ? value >= max : value <= min)) && s.nudgeDisabled]}>
    <View style={s.minus} />{increase && <View style={[s.minus, s.plus]} />}
  </Pressable>;

  return <View style={s.control}>
    {temperature ? <View style={s.temperatureControl}>
      <View {...input} testID="white-balance-pad" style={[s.temperaturePad, unavailable && s.dimmed]}>
        <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={s.padArt}>
          <View style={s.temperatureHeading}><Text style={s.controlLabel}>White balance</Text>
            <Text style={s.rulerValue} maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit>{format(value, kind)}</Text></View>
          <View style={s.rail}>
            <View style={[s.actualPin, { left: `${fraction(value) * 98 + 1}%` }]} />
            {ghost !== null && <View testID="white-balance-preview-tick" style={[s.ghostPin, { left: `${fraction(ghost) * 98 + 1}%` }]} />}
          </View>
          <View style={s.padFoot}><Text style={s.padLabel}>Warm</Text><Text style={s.padLabel}>Cool</Text></View>
        </View>
      </View>
      <View style={s.temperatureSteps}>{nudge(false)}{nudge(true)}</View>
    </View> : <View style={[s.gauge, { width: dial, height: dialHeight }]}>
      <View {...input} testID="brightness-dial" style={[s.arcInput, unavailable && s.dimmed]}>
        <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={s.dialArt}>
          <Svg width={dial} height={dialHeight} style={StyleSheet.absoluteFill}>
            <Defs><LinearGradient id="brightnessBloom" gradientUnits="userSpaceOnUse" x1={0} y1={dialHeight} x2={dial} y2={0}>
              <Stop offset="0%" stopColor="#F8B98B" /><Stop offset="48%" stopColor="#F89C60" />
              <Stop offset="100%" stopColor="#F18142" />
            </LinearGradient></Defs>
            <Path d={arcPath(1)} stroke="#FFF8F0" strokeOpacity={0.4} strokeWidth={26} strokeLinecap="round" fill="none" />
            {value > 0 && <Path d={arcPath(fraction(value))} stroke="url(#brightnessBloom)"
              strokeOpacity={unavailable ? 0.35 : 0.9} strokeWidth={26} strokeLinecap="round" fill="none" />}
          </Svg>
          {Array.from({ length: 12 }, (_, i) => {
            const at = i / 11, h = i % 3 === 0 ? 11 : 6;
            return <View key={`tick-${i}`} style={[s.tick, { left: cx - 1, top: cy - h / 2, height: h,
              transform: [{ rotate: `${arcStart + arcSpan * at}deg` }, { translateY: -(radius - 22) }] }]} />;
          })}
          {ghost !== null && <View testID="brightness-preview-tick" style={[s.ghostTick, { left: cx - 2, top: cy - 15,
            transform: [{ rotate: `${arcStart + arcSpan * fraction(ghost)}deg` }, { translateY: -radius }] }]} />}
          <View style={[s.gaugeReading, { top: cy - 41 }]}>
            <Text style={s.gaugeValue} maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit>{format(value, kind)}</Text>
            <Text style={s.controlLabel}>Brightness</Text>
          </View>
        </View>
      </View>
      <View style={s.brightnessDecrease}>{nudge(false)}</View><View style={s.brightnessIncrease}>{nudge(true)}</View>
    </View>}
    {!recoveryVisible && !offline && (!busy || reading) && (failed || !verified || readFailed || reading) && <View style={s.failure} accessibilityLiveRegion="polite">
      <Text style={s.failureTitle}>{failed ? `${format(request!.value, kind)} not confirmed` : readFailed ? 'Readback failed' : 'Last reading · unconfirmed'}</Text>
      {onReadAgain && <CircleAction label={`Read ${title.toLowerCase()} again`} icon="refresh" feedback={reading ? 'pending' : 'idle'} disabled={working || reading}
        onPress={() => { void readAgain(); }} />}
    </View>}
  </View>;
}

const s = StyleSheet.create({
  control: { alignItems: 'center', width: '100%' },
  gauge: { position: 'relative', alignSelf: 'center' },
  arcInput: { width: '100%', height: '100%' },
  dialArt: { width: '100%', height: '100%' },
  tick: { position: 'absolute', width: 2, borderRadius: 1, backgroundColor: 'rgba(171,112,81,0.26)' },
  ghostTick: { position: 'absolute', width: 4, height: 30, borderRadius: 2, backgroundColor: '#705342' },
  gaugeReading: { position: 'absolute', left: 58, right: 58, alignItems: 'center', gap: 2 },
  gaugeValue: { fontFamily: font.mono, fontSize: 46, lineHeight: 60, color: color.text, includeFontPadding: false, fontVariant: ['tabular-nums'], textAlign: 'center' },
  controlLabel: { ...typography.label, color: color.text },
  brightnessDecrease: { position: 'absolute', left: 48, bottom: 0 }, brightnessIncrease: { position: 'absolute', right: 48, bottom: 0 },
  nudge: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,253,249,0.42)' },
  brightnessNudge: { width: 60, height: 56, borderRadius: 28 }, temperatureNudge: { width: 48, height: 48, borderRadius: 24 },
  minus: { width: 16, height: 2, borderRadius: 1, backgroundColor: color.text }, plus: { position: 'absolute', transform: [{ rotate: '90deg' }] },
  temperatureControl: { position: 'relative', width: '100%' },
  temperaturePad: { width: '100%', minHeight: 128 },
  padArt: { width: '100%', minHeight: 128, paddingHorizontal: 0, paddingTop: 2, paddingBottom: 2 },
  temperatureHeading: { paddingRight: 112, gap: 2, minHeight: 70 },
  rulerValue: { ...typography.value, fontSize: 28, lineHeight: 38, color: color.text },
  temperatureSteps: { position: 'absolute', right: 0, top: 5, flexDirection: 'row', gap: 8 },
  rail: { height: 6, marginTop: 9, marginHorizontal: 0, borderRadius: 3, backgroundColor: 'rgba(255,253,249,0.4)' },
  actualPin: { position: 'absolute', top: -4, width: 5, height: 14, marginLeft: -2.5, borderRadius: 2.5, backgroundColor: '#FFFDF9' },
  ghostPin: { position: 'absolute', top: -6, width: 3, height: 18, marginLeft: -1.5, borderRadius: 1.5, borderWidth: 1, borderColor: '#705342' },
  padFoot: { minHeight: 30, marginTop: 5, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  padLabel: { ...typography.caption, color: color.muted },
  failure: { width: '100%', minHeight: 52, marginTop: 8, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2 },
  failureTitle: { ...typography.label, color: color.error, flex: 1, minWidth: 120 },
  dimmed: { opacity: 0.72 }, nudgeDisabled: { opacity: 0.4 },
});
