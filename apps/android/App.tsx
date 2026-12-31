import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import {
  AppState, BackHandler, Linking, Platform, Pressable, ScrollView,
  StyleSheet, Text, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useLight } from './src/useLight';
import { PatternPanel } from './src/PatternPanel';
import { Button } from './src/ui/Button';
import { G60Artwork } from './src/ui/G60Artwork';
import { ShowcaseBoundary } from './src/showcase/ShowcaseBoundary';
import { IndicativeSlider } from './src/ui/IndicativeSlider';
import type { ActionFeedbackState } from './src/ui/ActionFeedback';
import { RecoveryCard } from './src/ui/RecoveryCard';
import { CircleAction } from './src/ui/CircleAction';
import type { RecoveryIssue } from './src/connectionFeedback';
import { canvas, color, font, temperatureSurface } from './src/ui/theme';
import { deviceLabel, SetupFlow, TextAction } from './src/setup/SetupFlow';
import type { SetupRoute } from './src/setup/SetupFlow';

const G60Showcase = lazy(() => import('./src/showcase/G60Showcase'));

// Exact family aliases: Keep each alias tied to the original static face.
const fonts = {
  'GeneralSans-Regular': require('./assets/fonts/GeneralSans-Regular.ttf'),
  'GeneralSans-Medium': require('./assets/fonts/GeneralSans-Medium.ttf'),
  'GeneralSans-Light': require('./assets/fonts/GeneralSans-Light.ttf'),
};

/** Canvas base `color.background` (#F8F5F0); the header scrim fades to it, so header and system bars stay one surface. */
const base = '248, 245, 240';

/** Simple round switch: a warm filled disc when the G60 reads back on, a pale disc when it reads back off. */
function PowerOrb({ on, disabled, onPress }: { on: boolean | null; disabled: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="switch" accessibilityLabel="Light output"
    accessibilityHint="Off sets brightness to zero. On restores the previous brightness."
    accessibilityState={{ checked: on === true, disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.orbTarget, pressed && s.pressed]}>
    <View style={[s.orb, on ? s.orbOn : s.orbOff]}>
      <View style={s.powerRing} />
      <View style={s.powerStem} />
    </View>
  </Pressable>;
}

function LightScreen() {
  const light = useLight();
  const current = light.state;
  const connected = current?.connected === true && !light.connecting;
  // Retain the last reading for this owner as display only. Teardown must still
  // clear the live session; it must not collapse the instruments under a touch.
  const lastReading = useRef<{ owner: string | null; state: NonNullable<typeof current> } | null>(null);
  const owner = light.selected?.id ?? light.remembered?.id ?? null;
  if (lastReading.current?.owner !== owner) lastReading.current = null;
  if (current?.brightness != null && current.cct != null) lastReading.current = { owner, state: current };
  const actual = current?.brightness != null && current.cct != null ? current : lastReading.current?.state ?? current;
  const ready = connected && light.verified && !light.working;
  const hasValues = actual?.brightness != null && actual.cct != null;
  const preview = connected && light.verified && hasValues
    ? { brightness: actual.brightness!, cct: actual.cct! } : undefined;
  const [route, setRoute] = useState<SetupRoute>('welcome');
  const [helpReturn, setHelpReturn] = useState<SetupRoute>('welcome');
  const [mainOpened, setMainOpened] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [action, setAction] = useState<{ key: 'reconnect' | 'read' | 'disconnect' | 'forget' | 'settings'; state: ActionFeedbackState; settled: boolean; accepted?: boolean } | null>(null);
  const actionGeneration = useRef(0);
  const actionPending = useRef(false);
  const [retainedIssue, setRetainedIssue] = useState<{ owner: string | null; kind: RecoveryIssue; details: string } | null>(null);
  const [showcaseOpen, setShowcaseOpen] = useState(false);
  const [modelTouching, setModelTouching] = useState(false);
  const [controlTouching, setControlTouching] = useState(false);
  // The model sits in Device, below the controls, so it starts offscreen and paused.
  const [modelOnscreen, setModelOnscreen] = useState(false);
  const [modelLoaded, setModelLoaded] = useState(false);
  const deviceLocated = useRef(false);
  const modelBounds = useRef({ y: 0, height: 0 });
  const deviceSectionY = useRef(0);
  const viewport = useRef({ y: 0, height: 0 });
  const checkModel = () => {
    const top = deviceSectionY.current + modelBounds.current.y, { y, height } = viewport.current;
    const visible = deviceLocated.current && modelBounds.current.height > 0 && y < top + modelBounds.current.height && y + height > top;
    setModelOnscreen(visible);
    if (visible) setModelLoaded(true);
  };
  const [headerHeight, setHeaderHeight] = useState(64);
  const wasConnected = useRef(false);
  const mainScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const readTime = actual?.updatedAt ? new Date(actual.updatedAt).toLocaleTimeString([], {
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }) : null;
  const live = route === 'main' && !showcaseOpen;

  const perform = (operation: () => Promise<unknown>): Promise<boolean> => {
    setActionError(null);
    return operation().then(result => result !== false, error => {
      setActionError(error instanceof Error ? error.message : 'That did not finish. Please try again.');
      return false;
    });
  };

  const runAction = (key: NonNullable<typeof action>['key'], operation: () => Promise<unknown>) => {
    if (actionPending.current) return;
    actionPending.current = true;
    const generation = ++actionGeneration.current;
    setAction({ key, state: 'pending', settled: false });
    void perform(operation).then(accepted => {
      if (actionGeneration.current === generation) setAction(current => current && { ...current, settled: true, accepted });
    });
  };

  useEffect(() => {
    if (!action || action.state !== 'pending' || !action.settled || light.working || light.restoring) return;
    // Runtime methods may handle a failure and still resolve. Only observed
    // readback or the actual removed/disconnected identity can earn success.
    const succeeded = action.accepted !== false && (action.key === 'forget' ? !light.remembered
      : action.key === 'disconnect' ? !connected && !light.feedback.issue
        : action.key !== 'settings' && connected && light.verified && !light.feedback.issue);
    actionPending.current = false;
    setAction(current => current && { ...current, state: succeeded ? 'success' : action.accepted === false || (action.key !== 'settings' && light.feedback.issue) || actionError ? 'error' : 'idle' });
  }, [action, connected, light.verified, light.working, light.restoring, light.feedback.issue, light.remembered, actionError]);

  useEffect(() => {
    if (action?.state !== 'success') return;
    const timer = setTimeout(() => setAction(null), 1400);
    return () => clearTimeout(timer);
  }, [action?.state]);

  useEffect(() => {
    if (!connected || !light.verified) return;
    // A new verified connection/read resolves earlier Settings-launch failures
    // too. Keep them visible until that observation, rather than retaining a
    // stale failure after returning from Android settings.
    setActionError(null);
    setAction(current => current?.state === 'error' ? null : current);
  }, [connected, light.verified, current?.updatedAt]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      if (next !== 'background') return;
      ++actionGeneration.current;
      actionPending.current = false;
      setAction(null);
    });
    return () => { ++actionGeneration.current; subscription.remove(); };
  }, []);

  useEffect(() => {
    if (light.feedback.issue && !light.working && !light.restoring) {
      setRetainedIssue({ owner, kind: light.feedback.issue, details: light.message });
    } else if (connected && light.verified && !light.working) setRetainedIssue(null);
    else if (!light.remembered && !connected && !light.feedback.issue) setRetainedIssue(null);
  }, [owner, light.feedback.issue, light.message, light.working, light.restoring, connected, light.verified, light.remembered]);


  const navigate = (next: SetupRoute) => {
    setActionError(null);
    if (next === 'help') setHelpReturn(route);
    // Leaving discovery cancels real work, including a pending permission request.
    perform(async () => {
      if (route === 'discovery' && next !== 'discovery' && next !== 'ready') {
        if (light.connecting) await light.disconnect();
        else if (light.scanning || light.working) await light.stopScan();
      }
      setRoute(next);
    });
  };

  const goBack = () => {
    if (route === 'help') { navigate(connected ? 'main' : helpReturn); return; }
    if (route === 'ready') { navigate('main'); return; }
    if (route === 'discovery') { navigate(light.remembered ? 'main' : 'access'); return; }
    if (route === 'access') { navigate('prepare'); return; }
    if (route === 'prepare') { navigate('welcome'); return; }
  };

  useEffect(() => {
    if (connected && !wasConnected.current) {
      if (light.connectionOrigin === 'automatic') setRoute(current => current === 'help' ? current : 'main');
      else {
        setRoute(light.verified ? 'ready' : 'main');
        mainScroll.current?.scrollTo({ y: 0, animated: false });
      }
    } else if (!connected && wasConnected.current) {
      // Forget temporarily removes local identity before cleanup/storage can
      // report failure. Its explicit result owns navigation, not this drop.
      if (action?.key !== 'forget') setRoute(current => current === 'help' || current === 'discovery' ? current : light.remembered ? 'main' : 'discovery');
    }
    wasConnected.current = connected;
  }, [connected]);

  useEffect(() => {
    if (light.startupReady && light.remembered && route === 'welcome') setRoute('main');
  }, [light.startupReady, light.remembered, route]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (route === 'welcome' || route === 'main') return false;
      goBack(); return true;
    });
    return () => handler.remove();
  });

  useEffect(() => { setModelTouching(false); setControlTouching(false); }, [route, showcaseOpen]);
  useEffect(() => { if (route === 'main') setMainOpened(true); }, [route]);

  const search = () => {
    setRoute('discovery');
    return perform(light.scan);
  };
  const openAppSettings = () => perform(async () => {
    try { await Linking.openSettings(); }
    catch { throw new Error(`Open Android Settings → Apps → Lighttime → Permissions and allow ${Number(Platform.Version) >= 31 ? 'Nearby devices' : 'Location'}.${Number(Platform.Version) >= 31 ? '' : ' Turn Android Location on for discovery.'}`); }
  });
  const openBluetoothSettings = () => perform(async () => {
    try {
      if (Platform.OS === 'android') await Linking.sendIntent('android.settings.BLUETOOTH_SETTINGS');
      else await Linking.openSettings();
    } catch { throw new Error('Swipe down from the top of your phone and turn Bluetooth on in Android quick settings.'); }
  });
  const retainedForOwner = retainedIssue?.owner === owner ? retainedIssue : null;
  const issue = actionError ? { kind: retainedForOwner?.kind ?? (connected ? 'readback' : 'connection') as RecoveryIssue, details: actionError }
    : light.feedback.issue && !light.working && !light.restoring ? { kind: light.feedback.issue, details: light.message } : retainedForOwner;
  const reconnectFeedback = action?.key === 'reconnect' ? action.state : 'idle';
  const forget = () => runAction('forget', async () => { const removed = await light.forgetDevice(); if (removed) setRoute('welcome'); return removed; });
  const recover = () => {
    if (issue?.kind === 'bluetooth-off') { runAction('settings', openBluetoothSettings); return; }
    if (issue?.kind === 'permission') { runAction('settings', openAppSettings); return; }
    if (issue?.kind === 'unsupported') { navigate('prepare'); return; }
    if (issue?.kind === 'identity') { void search(); return; }
    if (issue?.kind === 'forget') { forget(); return; }
    if (issue?.kind === 'cleanup' && !light.remembered) {
      runAction('disconnect', async () => { await light.disconnect(); setRoute('welcome'); }); return;
    }
    runAction(connected ? 'read' : 'reconnect', connected ? light.refresh : light.reconnect);
  };
  const recoveryLabel = issue?.kind === 'bluetooth-off' ? 'Open Bluetooth settings'
    : issue?.kind === 'permission' ? 'Open app settings'
      : issue?.kind === 'identity' ? 'Choose another light'
        : issue?.kind === 'unsupported' ? 'Back to setup'
          : issue?.kind === 'forget' ? 'Forget this light'
            : issue?.kind === 'cleanup' && !light.remembered ? 'Finish disconnecting' : connected ? 'Read light again' : 'Reconnect';
  const recoveryFeedback = action ? action.state : 'idle';
  const settingsDidNotOpen = action?.key === 'settings' && action.state === 'error' && !!actionError;
  const bluetoothOff = issue?.kind === 'bluetooth-off';
  const recoveryInHeader = !!light.remembered && !connected && !!issue && ['connection', 'permission', 'identity', 'cleanup'].includes(issue.kind);
  const headerHasSettings = recoveryInHeader && issue?.kind === 'permission';
  const recoveryNotice = issue && <RecoveryCard kind={issue.kind} actionLabel={recoveryLabel} onAction={recover} showAction={!recoveryInHeader}
    actionIcon={issue.kind === 'unsupported' ? 'back' : issue.kind === 'identity' ? 'change' : undefined}
    title={settingsDidNotOpen ? 'Android settings didn’t open' : undefined}
    body={settingsDidNotOpen ? issue.kind === 'permission' ? `Android Settings → Apps → Lighttime → Permissions → ${Number(Platform.Version) >= 31 ? 'Nearby devices.' : 'Location. Turn Android Location on.'}` : 'Open Android Settings and turn on Bluetooth, then return here.'
      : issue.kind === 'permission' ? Number(Platform.Version) >= 31 ? 'Allow Nearby devices in Lighttime’s app permissions.' : 'Allow Location in app permissions and turn Android Location on.' : undefined}
    feedback={recoveryFeedback} />;

  if (!light.startupReady) return <SafeAreaView style={[s.safe, canvas]}><StatusBar style="dark" /></SafeAreaView>;

  return <SafeAreaView style={[s.safe, canvas]}>
    <StatusBar style="dark" />
    {route !== 'main' && <SetupFlow key={route} route={route} light={light} actionError={actionError}
      onNavigate={navigate} onBack={goBack} onSearch={search}
      onCancel={() => perform(light.connecting ? light.disconnect : light.stopScan)}
      onConnect={device => perform(() => light.connect(device))}
      onAppSettings={openAppSettings} onBluetoothSettings={openBluetoothSettings}
      modelActive={!showcaseOpen} onExploreModel={() => setShowcaseOpen(true)} />}

    {/* Open the workspace on first use, then retain it across setup and help routes. */}
    {(route === 'main' || mainOpened) && <View style={[s.main, route !== 'main' && s.hidden]} accessibilityElementsHidden={route !== 'main'}
      importantForAccessibility={route === 'main' ? 'auto' : 'no-hide-descendants'}>
      <View style={s.headerOverlay} onLayout={event => setHeaderHeight(event.nativeEvent.layout.height)}>
      <View pointerEvents="none" style={s.headerBacking} />
      <View pointerEvents="none" style={s.headerFade} />
      <View style={s.topbar}>
        <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={1.4} style={s.title}>lighttime</Text>
        {light.remembered && !bluetoothOff && (!connected || action?.key === 'reconnect') && <CircleAction
          label={recoveryInHeader && issue?.kind !== 'connection' && issue?.kind !== 'cleanup' ? recoveryLabel : 'Reconnect to your light'}
          icon={headerHasSettings ? 'settings' : recoveryInHeader && issue?.kind === 'identity' ? 'change' : 'reconnect'}
          hint={headerHasSettings ? 'Open Android settings to reconnect your G60.' : recoveryInHeader && issue?.kind === 'identity' ? 'Choose the correct G60.' : 'Connect to your saved G60 without changing its output.'}
          feedback={headerHasSettings && action?.key === 'settings' ? action.state : reconnectFeedback}
          onPress={() => recoveryInHeader ? recover() : runAction('reconnect', light.reconnect)} />}
        <PowerOrb on={actual?.power ?? null} disabled={!ready || actual?.power == null}
          onPress={() => perform(() => light.update({ power: actual?.power !== true }))} />
      </View>
      {bluetoothOff && <View style={s.bluetoothNotice}>{recoveryNotice}</View>}
      </View>
      <ScrollView ref={mainScroll} style={s.scroller} removeClippedSubviews={false}
        scrollEnabled={!modelTouching && !controlTouching} scrollEventThrottle={64}
        onLayout={event => { viewport.current.height = event.nativeEvent.layout.height; checkModel(); }}
        onScroll={event => { viewport.current.y = event.nativeEvent.contentOffset.y; checkModel(); }}
        contentContainerStyle={[s.page, { paddingTop: headerHeight + 16 }]}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {/* Light: an unboxed brightness gauge on the canvas, then one wide, low white-balance card. */}
        {(hasValues || !bluetoothOff) && <View style={s.section}>
          <View style={s.gauge}>
            {hasValues ? <IndicativeSlider kind="brightness" value={actual.brightness!} verified={light.verified}
              recoveryVisible={!!issue}
              active={live} onInteractionChange={setControlTouching} onReadAgain={light.refresh}
              working={light.working} offline={!connected} disabled={!ready} onCommit={brightness => light.update({ brightness })} />
              : <View style={s.waiting}><Text style={s.waitingTitle}>{light.remembered ? deviceLabel(light.remembered.name) : 'Your light'}</Text>
                {!issue && !light.remembered && <Button label="Read light" pending={light.working} disabled={!connected || light.working}
                  onPress={() => runAction('read', light.refresh)} />}
                {!connected && !light.remembered && <TextAction label="Find a light" onPress={search} />}
              </View>}
          </View>
          {hasValues && <View style={[s.panel, temperatureSurface(actual.cct!)]}>
            <IndicativeSlider kind="temperature" value={actual.cct!} verified={light.verified}
              recoveryVisible={!!issue}
              active={live} onInteractionChange={setControlTouching} onReadAgain={light.refresh}
              working={light.working} offline={!connected} disabled={!ready} onCommit={cct => light.update({ cct })} />
          </View>}
        </View>}

        {!bluetoothOff && recoveryNotice}

        <View style={s.section}>
          <PatternPanel status={light.effect} ready={ready} working={light.working || light.restoring} connected={connected}
            showConnectionHint={!light.remembered} recoveryVisible={!!issue}
            onStart={light.startEffect} onStop={light.stopEffect} />
        </View>

        <View style={s.section} onLayout={event => { deviceSectionY.current = event.nativeEvent.layout.y; deviceLocated.current = true; checkModel(); }}>
          <View style={s.product} onLayout={event => { modelBounds.current = event.nativeEvent.layout; checkModel(); }}>
            <G60Artwork preview={preview} interactive={route === 'main' && modelLoaded} active={live && modelOnscreen}
              onInteractionChange={setModelTouching} onExplore={() => setShowcaseOpen(true)} />
          </View>
          <View style={s.deviceRow}>
          <View accessible accessibilityLabel={`${deviceLabel(light.selected?.name ?? light.remembered?.name)}. ${connected ? 'Connected' : 'Offline'}${readTime ? `. Last read at ${readTime}` : ''}`} style={s.identity}>
            <Text style={s.deviceTitle}>{deviceLabel(light.selected?.name ?? light.remembered?.name)}</Text>
            <View style={s.state}>
              <Svg width={20} height={24} viewBox="0 0 24 24" accessible={false}>
                <Path d="M7 7l10 10-5 4V3l5 4L7 17" fill="none" stroke={connected ? color.success : color.muted}
                  strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
                {!connected && <Path d="M3 3l18 18" stroke={color.muted} strokeWidth={1.7} strokeLinecap="round" />}
              </Svg>
              <Text style={[s.stateLabel, connected && s.connectedLabel]}>{connected ? 'Bluetooth connected' : 'Bluetooth disconnected'}</Text>
            </View>
          </View>
          {connected && <CircleAction label="Refresh light" icon="refresh" feedback={action?.key === 'read' ? action.state : 'idle'}
            disabled={light.working && action?.key !== 'read'} pending={light.working}
            onPress={() => runAction('read', light.refresh)} />}
          </View>
          <TextAction label="Change light" pending={action?.key === 'disconnect' && action.state === 'pending'} onPress={() => runAction('disconnect', async () => {
            await light.disconnect(); setRoute('discovery'); await light.scan();
          })} />
        </View>
      </ScrollView>
    </View>}
    {showcaseOpen && <ShowcaseBoundary onClose={() => setShowcaseOpen(false)}>
      <Suspense fallback={null}><G60Showcase preview={preview} onClose={() => setShowcaseOpen(false)}
        running={light.effect.running} working={light.working} sceneError={light.effect.lastError}
        onStop={light.stopEffect} /></Suspense>
    </ShowcaseBoundary>}
  </SafeAreaView>;
}

export default function App() {
  const [loaded, error] = useFonts(fonts);
  // Hold the pale canvas briefly so text never flashes in a fallback face; a font error still renders.
  if (!loaded && !error) return <View style={[s.safe, canvas]} />;
  return <SafeAreaProvider><LightScreen /></SafeAreaProvider>;
}

const s = StyleSheet.create({
  safe: { flex: 1 }, main: { flex: 1 }, hidden: { display: 'none' },
  scroller: { flex: 1 },
  headerOverlay: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 3 },
  // A fixed header, independent of refreshes or scene state.
  headerBacking: { position: 'absolute', top: -56, bottom: 0, left: 0, right: 0, backgroundColor: color.background },
  headerFade: { position: 'absolute', top: '100%', height: 48, left: 0, right: 0,
    backgroundImage: `linear-gradient(180deg, rgba(${base}, 1) 0%, rgba(${base}, 0.96) 16%, rgba(${base}, 0.82) 32%, rgba(${base}, 0.58) 48%, rgba(${base}, 0.3) 64%, rgba(${base}, 0.1) 80%, rgba(${base}, 0.02) 94%, rgba(${base}, 0) 100%)` },
  topbar: { minHeight: 64, paddingHorizontal: 20, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 12, maxWidth: 600, width: '100%', alignSelf: 'center' },
  bluetoothNotice: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 16, width: '100%', maxWidth: 600, alignSelf: 'center' },
  title: { fontFamily: font.medium, fontSize: 20, lineHeight: 28, includeFontPadding: false, flex: 1, color: color.text },
  page: { paddingHorizontal: 20, paddingBottom: 48, gap: 20, width: '100%', maxWidth: 600, alignSelf: 'center' },
  section: { gap: 16 },
  product: { width: '100%', aspectRatio: 1.42, overflow: 'visible' },
  // Refresh and writes preserve the exact same control surface.
  gauge: { backgroundColor: 'transparent' },
  // One wide, low card whose whole tint follows the actual white balance.
  panel: { borderRadius: 28, paddingHorizontal: 16, paddingVertical: 12 },
  state: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  stateLabel: { color: color.muted, fontFamily: font.regular, fontSize: 13, lineHeight: 18, includeFontPadding: false },
  connectedLabel: { color: color.success },
  // A small round switch beside the instrument, never a second focal circle.
  orbTarget: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  orb: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  orbOn: { backgroundColor: '#F5BE9B' },
  orbOff: { backgroundColor: 'rgba(255, 253, 249, 0.68)' },
  powerRing: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: color.text, borderTopColor: 'transparent' },
  powerStem: { position: 'absolute', top: 13, width: 2, height: 10, borderRadius: 1, backgroundColor: color.text },
  waiting: { minHeight: 220, alignItems: 'center', justifyContent: 'center', gap: 18, paddingTop: 24 },
  waitingTitle: { color: color.text, fontFamily: font.medium, fontSize: 20, lineHeight: 28, includeFontPadding: false, textAlign: 'center' },
  deviceRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  identity: { flex: 1, gap: 4 },
  deviceTitle: { color: color.text, fontFamily: font.medium, fontSize: 20, lineHeight: 28, includeFontPadding: false, fontVariant: ['lining-nums'] },
  pressed: { opacity: 0.78 },
});
