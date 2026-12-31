import { useMemo, useRef, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import type { EffectConfig, EffectStatus } from '@lighttime/sdk';
import { createEffectForm, EFFECT_CHOICES, effectConfigFromForm, effectFormError, supportsUntilStopped } from './effectForm';
import type { EffectChoiceId, EffectForm } from './effectForm';
import { groupIndexOf, SCENE_ORDER } from './pattern-ui/catalog';
import { KeyframeEditor } from './pattern-ui/KeyframeEditor';
import { jelly } from './pattern-ui/materials';
import { PatternBrowser } from './pattern-ui/PatternBrowser';
import { ScenePreview } from './pattern-ui/ScenePreview';
import { Chip, Field, Range } from './pattern-ui/TuningControls';
import { colors as c, type as t } from './pattern-ui/palette';
import { formatSeconds, previewEffect } from './pattern-ui/preview';
import { draftsFromFrames, keyframesFromDrafts } from './pattern-ui/keyframes';
import type { FrameDraft } from './pattern-ui/keyframes';
import { Button } from './ui/Button';

const titleOf = (id: EffectChoiceId) => EFFECT_CHOICES.find(item => item.id === id)!.title;

export function PatternPanel({ status, ready, working, connected, showConnectionHint = true, recoveryVisible = false, onStart, onStop }: {
  status: EffectStatus; ready: boolean; working: boolean; connected: boolean;
  showConnectionHint?: boolean; recoveryVisible?: boolean;
  onStart: (config: EffectConfig) => Promise<void>; onStop: () => Promise<void>;
}) {
  const [form, setForm] = useState(() => createEffectForm('candle'));
  const [frameDrafts, setFrameDrafts] = useState<FrameDraft[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [choosingScene, setChoosingScene] = useState(false);
  const [groupIndex, setGroupIndex] = useState(() => groupIndexOf('candle'));
  const startInFlight = useRef(false);
  const stopInFlight = useRef(false);
  const [startingId, setStartingId] = useState<EffectChoiceId | null>(null);
  const [stopping, setStopping] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [startAttempt, setStartAttempt] = useState<{
    previousId: string | null; title: string; choice: EffectChoiceId; pattern: EffectConfig['pattern']; settled: boolean;
  } | null>(null);
  const [startedScene, setStartedScene] = useState<{ id: string; title: string; choice: EffectChoiceId } | null>(null);
  const change = <K extends keyof EffectForm>(key: K, value: EffectForm[K]) => setForm(previous => ({ ...previous, [key]: value }));
  const choice = EFFECT_CHOICES.find(item => item.id === form.id)!;
  const pattern = form.base.pattern;
  const finiteOnly = !supportsUntilStopped(form);
  const keyframes = form.base.pattern === 'keyframes' ? form.base.keyframes : null;
  const hasPeriod = ['blink', 'breathe', 'cct-sweep'].includes(pattern);
  const hasEnd = ['flicker', 'sunrise', 'emergency', 'tv', 'cct-sweep'].includes(pattern);
  const hasSeed = ['flicker', 'lightning', 'paparazzi', 'tv'].includes(pattern);
  const hasCurve = ['breathe', 'fade-in', 'fade-out', 'sunrise'].includes(pattern);
  const hasBaselineCct = useMemo(() => createEffectForm(form.id).cct === '', [form.id]);
  const requested = useMemo(() => {
    try {
      const config = effectConfigFromForm(form);
      const result = previewEffect(config);
      return { config: result.preview ? config : null, ...result, error: result.error ? effectFormError(result.error) : null };
    } catch (error) {
      return { config: null, preview: null, error: effectFormError(error) };
    }
  }, [form]);
  const progress = status.progress === null ? null : Math.round(status.progress * 100);
  const startDisabled = !ready || working || startingId !== null || stopping || !requested.config;
  const stopDisabled = !connected || working || startingId !== null || stopping || !status.running;
  // A resolved callback can also mean failure. Bind a title only when the runner
  // publishes a new accepted run, independently of subsequent draft selection.
  const accepted = startAttempt && status.running && status.id && status.id !== startAttempt.previousId
    && status.pattern === startAttempt.pattern && !status.lastError;
  const runningTitle = accepted ? startAttempt.title : startedScene?.id === status.id ? startedScene.title : status.pattern;
  const runningChoice = !status.running ? null : accepted ? startAttempt.choice
    : startedScene?.id === status.id ? startedScene.choice : null;
  // Without a bound title the runner reports its SDK pattern; show it as a readable name.
  const runningName = runningTitle && runningTitle === status.pattern
    ? `${runningTitle.charAt(0).toUpperCase()}${runningTitle.slice(1).replace(/-/g, ' ')}` : runningTitle;
  if (accepted) {
    setStartedScene({ id: status.id!, title: startAttempt.title, choice: startAttempt.choice });
    setStartAttempt(null);
  }

  const startConfig = async (config: EffectConfig, id: EffectChoiceId) => {
    if (!ready || working || startInFlight.current || stopInFlight.current) return;
    startInFlight.current = true;
    setStartingId(id);
    setStartError(null);
    const attempt = { previousId: status.id, title: titleOf(id), choice: id, pattern: config.pattern, settled: false };
    setStartAttempt(attempt);
    try { await onStart(config); }
    catch (error) { setStartError(error instanceof Error ? error.message : 'The scene could not start. Read the light and try again.'); }
    finally {
      startInFlight.current = false;
      setStartingId(null);
      setStartAttempt(current => current === attempt ? { ...attempt, settled: true } : current);
    }
  };
  const start = async () => { if (requested.config) await startConfig(requested.config, form.id); };
  const stop = async () => {
    if (!connected || working || !status.running || startInFlight.current || stopInFlight.current) return;
    stopInFlight.current = true;
    setStopping(true);
    setStartError(null);
    try { await onStop(); }
    catch (error) { setStartError(error instanceof Error ? error.message : 'The scene could not be restored. Read the light to check its output.'); }
    finally { stopInFlight.current = false; setStopping(false); }
  };

  // Selecting a scene loads its preset as a draft; the light changes only on Start.
  const select = (id: EffectChoiceId, follow: boolean) => {
    if (follow) setGroupIndex(groupIndexOf(id));
    if (id !== form.id) {
      const next = createEffectForm(id);
      setForm(next);
      setFrameDrafts(next.base.pattern === 'keyframes' ? draftsFromFrames(next.base.keyframes) : []);
    }
  };
  const startPreset = async (id: EffectChoiceId) => {
    if (!ready || working || startInFlight.current || stopInFlight.current) return;
    // Build from this activation's ID, never a React state update from the same tap.
    const config = effectConfigFromForm(createEffectForm(id));
    select(id, false);
    await startConfig(config, id);
  };
  const position = SCENE_ORDER.indexOf(form.id);
  const previousId = SCENE_ORDER[(position + SCENE_ORDER.length - 1) % SCENE_ORDER.length]!;
  const nextId = SCENE_ORDER[(position + 1) % SCENE_ORDER.length]!;
  const live = runningChoice === form.id;
  const showRunner = status.running || stopping;
  const readyHint = recoveryVisible || ready || working ? null : !connected ? showConnectionHint ? 'Connect your light to start.' : null
    : 'Read your light to start.';
  const visibleError = recoveryVisible ? null : status.lastError;
  const visibleStartError = recoveryVisible ? null : startError;

  return <View style={s.panel}>
    <PatternBrowser groupIndex={groupIndex} onGroup={setGroupIndex} selected={form.id} running={runningChoice} startingId={startingId}
      disabled={!ready || working || startingId !== null || stopping} preview={requested.preview}
      onStart={id => { void startPreset(id); }} onSelect={id => select(id, false)}
      customizing={expanded} onCustomize={() => setExpanded(open => !open)} />

    {expanded && <ScenePreview id={form.id} title={choice.title} preview={requested.preview} live={live}
      startDisabled={startDisabled} onStart={() => { void start(); }}
      startLabel={live ? `Start ${choice.title} again, replacing the running pattern`
        : status.running ? `Start ${choice.title}, replacing the running pattern` : `Start ${choice.title}`}
      startHint={`Apply the ${choice.title} draft to your light. A new run replaces the current pattern. Keep Lighttime open; leaving the app stops the scene.`}
      previous={{ title: titleOf(previousId), onPress: () => select(previousId, true) }}
      next={{ title: titleOf(nextId), onPress: () => select(nextId, true) }}
      choosingScene={choosingScene} onChoose={() => setChoosingScene(open => !open)} />}

    {expanded && choosingScene && <View style={s.chips}>
      {EFFECT_CHOICES.map(item => <Chip key={item.id} label={item.title} selected={form.id === item.id}
        onPress={() => { select(item.id, false); setChoosingScene(false); }} />)}
    </View>}

    {(readyHint || showRunner || visibleError || visibleStartError || (expanded && requested.error)) && <View style={s.status}>
      {readyHint && <Text style={s.hintStrong}>{readyHint}</Text>}
      {/* Scene state stays beside its controls, independently of the app header. */}
      {showRunner && <View style={s.runner}>
        <Text accessibilityLiveRegion="polite" accessibilityLabel={`${runningName}. ${stopping ? 'Restoring the light' : 'Running'}.`}
          style={s.runnerTitle}>{runningName}</Text>
        {status.running && progress !== null && <View accessibilityRole="progressbar" accessibilityLabel="Pattern progress"
          accessibilityValue={{ min: 0, max: 100, now: progress }} style={s.progressTrack}>
          <View style={[s.progressFill, { width: `${progress}%` }]} />
          <View style={[s.progressKnob, { left: `${progress}%` }]} />
        </View>}
      </View>}
      {visibleError && <View style={s.line}><View style={s.alert}><Text style={s.alertMark}>!</Text></View>
        <Text selectable accessibilityLiveRegion="polite" style={s.error}>{visibleError}</Text></View>}
      {visibleStartError && visibleStartError !== visibleError && <Text selectable accessibilityLiveRegion="polite" style={s.error}>{visibleStartError}</Text>}
      {expanded && requested.error && <View style={s.line}><View style={s.alert}><Text style={s.alertMark}>!</Text></View>
        <Text accessibilityLiveRegion="polite" style={s.error}>{requested.error}</Text></View>}
    </View>}

    {(status.running || stopping) && <Button label="Stop & restore" disabled={stopDisabled} feedback={stopping ? 'pending' : 'idle'}
      hint="Stop the running pattern and restore the brightness and temperature read when it started." onPress={() => { void stop(); }} />}

    {expanded && <View style={[s.tuning, jelly('night', 0.8)]}>
      {keyframes ? <KeyframeEditor drafts={frameDrafts} onChange={drafts => {
        setFrameDrafts(drafts);
        setForm(previous => previous.base.pattern === 'keyframes'
          ? { ...previous, base: { ...previous.base, keyframes: keyframesFromDrafts(drafts) } } : previous);
      }} /> : <>
        <Range label="Minimum brightness" value={form.minBrightness} min={0} max={100} step={1} unit="%" onChange={value => change('minBrightness', value)} />
        <Range label="Maximum brightness" value={form.maxBrightness} min={0} max={100} step={1} unit="%" onChange={value => change('maxBrightness', value)} />
        <Range label={hasEnd ? 'Start temperature' : 'Color temperature'} value={form.cct} min={2700} max={6500} step={100} unit="K" onChange={value => change('cct', value)} />
        {hasBaselineCct && <Chip label="Use current white" hint="Use the verified temperature captured when Start is pressed."
          selected={form.cct === ''} onPress={() => change('cct', '')} />}
        {hasEnd && <Range label="End temperature" value={form.cctEnd} min={2700} max={6500} step={100} unit="K" onChange={value => change('cctEnd', value)} />}
      </>}

      <View style={s.rule} />
      <Text style={s.fieldLabel}>Run time</Text>
      <View style={s.chips}>
        {!finiteOnly && <Chip label="Until stopped" selected={form.untilStopped} onPress={() => change('untilStopped', true)} />}
        {[10, 60, 900].map(seconds => <Chip key={seconds} label={formatSeconds(seconds)}
          selected={!form.untilStopped && form.duration === String(seconds)}
          onPress={() => setForm(previous => ({ ...previous, duration: String(seconds), untilStopped: false }))} />)}
      </View>
      {!form.untilStopped && <Field label="Duration · s" value={form.duration} onChange={value => change('duration', value)} hint="1–3600 s" />}
      {hasPeriod && <Field label="Period · s" value={form.period} onChange={value => change('period', value)}
        hint={pattern === 'blink' ? '0.2–60 s per on/off cycle; each phase at least 0.1 s' : '1–60 s per cycle'} />}
      {form.base.pattern === 'blink' && <Range label="On time" value={String(Math.round((form.base.duty ?? 0.5) * 100))}
        min={0} max={100} step={1} unit="%" onChange={value => setForm(previous => previous.base.pattern === 'blink'
          ? { ...previous, base: { ...previous.base, duty: Number(value) / 100 } } : previous)} />}
      {hasCurve && <View style={s.optionGroup}>
        <Text style={s.fieldLabel}>Brightness curve</Text>
        <View style={s.chips}>{(['linear', 'perceptual'] as const).map(curve => <Chip key={curve}
          label={curve === 'linear' ? 'Linear' : 'Perceptual'} selected={(form.base.curve ?? (pattern === 'sunrise' ? 'perceptual' : 'linear')) === curve}
          hint={curve === 'perceptual' ? 'Spends longer at soft brightness levels.' : 'Changes brightness at a constant rate.'}
          onPress={() => setForm(previous => ({ ...previous, base: { ...previous.base, curve } }))} />)}</View>
      </View>}
      {pattern === 'pulse' && <Field label="Pulse · BPM" value={form.bpm} onChange={value => change('bpm', value)} hint="20–120 BPM" />}
      {pattern === 'morse' && <>
        <Field label="Morse message" text value={form.text} onChange={value => change('text', value)} hint="Up to 64 letters, digits, spaces or . , ? / = + - @" />
        <Field label="Morse dot · s" value={form.unit} onChange={value => change('unit', value)} hint="0.1–2 s per dot" />
      </>}
      {hasSeed && <Field label="Random seed" value={form.seed} onChange={value => change('seed', value)} hint="0–4294967295 · the same seed repeats the sequence" />}
      {!form.untilStopped && <View style={s.switchRow}>
        <View style={s.switchText}><Text style={s.fieldLabel}>Restore when finished</Text></View>
        <Switch accessibilityLabel="Restore baseline on completion" accessibilityHint="Return to the brightness and temperature captured at Start."
          value={form.restoreOnComplete} onValueChange={value => change('restoreOnComplete', value)}
          hitSlop={8} trackColor={{ false: '#DACCC2', true: '#D69C71' }} thumbColor="#FFFAF5" style={s.switch} />
      </View>}
    </View>}
  </View>;
}

const s = StyleSheet.create({
  panel: { paddingTop: 4, paddingBottom: 24, gap: 20 },
  hintStrong: { color: c.pink, fontFamily: t.regular, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  status: { gap: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  runner: { gap: 10 },
  runnerTitle: { color: c.white, fontFamily: t.medium, fontSize: 14, lineHeight: 20, flexShrink: 1, flexGrow: 1 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: '#E8DACE', justifyContent: 'center' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: '#D9A17B' },
  progressKnob: { position: 'absolute', width: 12, height: 12, marginLeft: -6, borderRadius: 6, backgroundColor: '#B57A54' },
  alert: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: c.error, alignItems: 'center', justifyContent: 'center' },
  alertMark: { color: c.error, fontFamily: t.medium, fontSize: 14, lineHeight: 20, includeFontPadding: false },
  error: { color: c.error, fontFamily: t.regular, fontSize: 14, lineHeight: 20, flexShrink: 1, flexBasis: 200, flexGrow: 1 },
  tuning: { borderRadius: 24, padding: 16, gap: 20 },
  fieldLabel: { color: c.white, fontFamily: t.medium, fontSize: 14, lineHeight: 20 },
  rule: { height: 1, backgroundColor: 'rgba(118, 89, 68, 0.12)' }, optionGroup: { gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 }, switchText: { flexGrow: 1, flexBasis: 180, gap: 4 },
  switch: { minHeight: 48, minWidth: 48 },
  pressed: { opacity: 0.8 },
});
