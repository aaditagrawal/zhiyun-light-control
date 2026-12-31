import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { useLight } from '../useLight';
import type { DiscoveredLight } from '../ble/constants';
import { G60Artwork } from '../ui/G60Artwork';
import { Button } from '../ui/Button';
import { ActionFeedback } from '../ui/ActionFeedback';
import { RecoveryCard } from '../ui/RecoveryCard';
import { CircleAction } from '../ui/CircleAction';
import type { RecoveryIssue } from '../connectionFeedback';
import { color, font as face } from '../ui/theme';

export type SetupRoute = 'welcome' | 'prepare' | 'access' | 'discovery' | 'help' | 'ready' | 'main';
type Light = ReturnType<typeof useLight>;
type SettingsTarget = 'app' | 'bluetooth';
type SetupCallback = () => void | boolean | Promise<void | boolean>;
type Recovery = {
  kind: RecoveryIssue; title?: string; body?: string;
  action: 'search' | 'app' | 'bluetooth' | 'prepare'; label: string;
};

const accent = '#EE8958';

/** Diffuse pastel card: a light saturated centre blooming to a pale edge, with no rim or shadow. */
function wash(core: string, mid: string, edge: string): ViewStyle {
  return {
    backgroundColor: edge,
    backgroundImage: `radial-gradient(ellipse 78% 74% at 50% 42%, ${core} 0%, ${mid} 46%, ${edge} 100%)`,
  };
}
const peach = wash('#F6AC86', '#F9C7AC', '#FCE6D9');
const sky = wash('#A6D6F5', '#C6E5F8', '#E6F3FC');

export function deviceLabel(name?: string): string {
  const suffix = name?.replace(/^PL103[\s_-]*/i, '').trim();
  return suffix ? 'MOLUS G60 · ' + suffix : 'MOLUS G60';
}
function signalLabel(rssi: number | null): string {
  return rssi === null ? 'Signal unavailable' : rssi >= -60 ? 'Strong signal' : rssi >= -75 ? 'Good signal' : 'Weak signal · move closer';
}
export function TextAction({ label, onPress, pending = false }: { label: string; onPress: () => void; pending?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ busy: pending, disabled: pending }} disabled={pending} onPress={onPress}
    style={({ pressed }) => [s.textAction, pressed && s.pressed]}>
    <ActionFeedback state={pending ? 'pending' : 'idle'} /><Text style={s.textActionLabel}>{label}</Text><View accessible={false} style={s.actionBalance} />
  </Pressable>;
}
function Step({ number, title, children }: { number: string; title: string; children?: string }) {
  return <View style={s.step}>
    <View accessible={false} style={s.stepDisc}><Text allowFontScaling={false} style={s.stepNumber}>{number}</Text></View>
    <View style={s.stepCopy}><Text style={s.stepTitle}>{title}</Text>{children && <Text style={s.body}>{children}</Text>}</View>
  </View>;
}
function BluetoothMark() {
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={s.bluetoothMark}>
    <View style={[s.bluetoothLine, s.bluetoothStem]} /><View style={[s.bluetoothLine, s.bluetoothTop]} />
    <View style={[s.bluetoothLine, s.bluetoothBottom]} /><View style={[s.bluetoothLine, s.bluetoothCrossUp]} />
    <View style={[s.bluetoothLine, s.bluetoothCrossDown]} />
  </View>;
}
/** The still G60 in an unboxed warm halo; the halo brightens while searching or connecting. */
function ProductHalo({ scanning = false }: { scanning?: boolean }) {
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={s.haloStage}>
    <View style={[s.halo, scanning && s.haloLit]} />
    <View style={s.haloProduct}><G60Artwork compact /></View>
  </View>;
}

export function SetupFlow({ route, light, actionError, onNavigate, onBack, onSearch, onCancel, onConnect, onAppSettings, onBluetoothSettings, onExploreModel, modelActive = true }: {
  route: SetupRoute; light: Light; actionError: string | null;
  onNavigate: (route: SetupRoute) => void; onBack: () => void; onSearch: SetupCallback; onCancel: () => void;
  onConnect: (device: DiscoveredLight) => ReturnType<SetupCallback>; onAppSettings: SetupCallback; onBluetoothSettings: SetupCallback;
  onExploreModel?: () => void;
  modelActive?: boolean;
}) {
  const [modelTouching, setModelTouching] = useState(false);
  const [modelOnscreen, setModelOnscreen] = useState(true);
  const [settingsPending, setSettingsPending] = useState<SettingsTarget | null>(null);
  const [settingsFailure, setSettingsFailure] = useState<{ target: SettingsTarget } | null>(null);
  const [discoveryPending, setDiscoveryPending] = useState<'search' | 'connect' | null>(null);
  const [discoveryFailed, setDiscoveryFailed] = useState(false);
  const settingsAttempt = useRef(0);
  const settingsActive = useRef(false);
  const discoveryAttempt = useRef(0);
  const discoveryActive = useRef(false);
  const previousRecovery = useRef<Recovery | null>(null);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const heroBounds = useRef({ y: 56, height: 350 });
  useEffect(() => { if (!modelActive) setModelTouching(false); }, [modelActive]);
  useEffect(() => () => { ++settingsAttempt.current; ++discoveryAttempt.current; }, []);
  const welcome = route === 'welcome', discovery = route === 'discovery', connecting = light.connecting || discoveryPending === 'connect';
  const off = light.feedback.issue === 'bluetooth-off' || (!light.feedback.issue && light.status === 'Bluetooth is off');
  const denied = !light.working && light.status === 'Bluetooth permission needed';
  const blocked = light.permissionBlocked;
  const modern = Number(Platform.Version) >= 31;
  const permission = modern ? 'Nearby devices' : 'Location';
  const busy = light.scanning || connecting || light.working || discoveryPending !== null;
  const automatic = light.restoring || light.feedback.reconnect?.intent === 'automatic';
  const error = !!actionError || discoveryFailed || (!busy && light.error && !denied && !off);
  const hasResults = light.devices.length > 0 && !off && !blocked && !denied && !light.unsupported && !connecting;
  const step = route === 'prepare' ? 1 : route === 'access' ? 2 : discovery ? 3 : null;
  const scanLabel = connecting ? 'Connecting' : light.scanning ? 'Searching nearby'
    : light.phase === 'permission' ? 'Allow Bluetooth access' : 'Searching nearby';
  const issue = light.feedback.issue ?? (!busy && (off ? 'bluetooth-off' : blocked || denied ? 'permission'
    : light.unsupported ? 'unsupported' : error ? 'connection' : null));
  let settledRecovery: Recovery | null = issue ? {
    kind: issue, action: 'search', label: 'Search again',
  } : null;
  if (settledRecovery?.kind === 'permission') settledRecovery = {
    ...settledRecovery, title: 'Allow ' + permission,
    body: modern ? undefined : 'Keep Android Location on for discovery.',
    action: blocked ? 'app' : 'search', label: blocked ? 'Open app settings' : 'Allow access & discover',
  };
  if (settledRecovery?.kind === 'bluetooth-off') settledRecovery = {
    ...settledRecovery, action: 'bluetooth', label: 'Open Bluetooth settings',
  };
  if (settledRecovery?.kind === 'unsupported') settledRecovery = { ...settledRecovery, body: 'Use the installed Android app on a Bluetooth-capable phone.', action: 'prepare', label: 'Back to setup' };
  if (settledRecovery?.kind === 'identity') settledRecovery = { ...settledRecovery, label: 'Choose another light' };
  if (settledRecovery?.kind === 'cleanup') settledRecovery = { ...settledRecovery, label: 'Try again' };
  if (settingsFailure) settledRecovery = {
    kind: settingsFailure.target === 'app' ? 'permission' : 'bluetooth-off',
    title: 'Android settings didn’t open',
    body: settingsFailure.target === 'app'
      ? 'Android Settings → Apps → Lighttime → Permissions → ' + permission + '.' + (modern ? '' : ' Turn Android Location on.')
      : 'Turn on Bluetooth in Android Settings.',
    action: settingsFailure.target, label: settingsFailure.target === 'app' ? 'Open app settings' : 'Open Bluetooth settings',
  };
  const emptySearch = discovery && light.hasScanned && !busy && !hasResults && !settledRecovery;
  if (emptySearch) settledRecovery = {
    kind: 'connection', title: modern ? 'No lights nearby' : 'No lights nearby. Keep Android Location on.', action: 'search', label: 'Search again',
  };
  // Keep the explanation and retry in place while its explicit action runs. A
  // resolved callback alone never clears a failure or implies verified output.
  if (hasResults && !settledRecovery) previousRecovery.current = null;
  else if (settledRecovery && !busy) previousRecovery.current = settledRecovery;
  else if (!busy && !settingsPending) previousRecovery.current = null;
  const recovery = busy || settingsPending ? previousRecovery.current ?? settledRecovery : settledRecovery;
  const recoveryPending = !!recovery && ((busy && !automatic) || settingsPending === recovery.action);
  const openSettings = async (target: SettingsTarget) => {
    if (settingsActive.current) return;
    settingsActive.current = true;
    const attempt = ++settingsAttempt.current;
    setSettingsPending(target); setSettingsFailure(null);
    try {
      const result = await (target === 'app' ? onAppSettings() : onBluetoothSettings());
      if (settingsAttempt.current === attempt && result === false) setSettingsFailure({ target });
    } catch {
      if (settingsAttempt.current === attempt) setSettingsFailure({ target });
    } finally {
      if (settingsAttempt.current === attempt) { settingsActive.current = false; setSettingsPending(null); }
    }
  };
  const startDiscovery = async (intent: 'search' | 'connect', operation: SetupCallback) => {
    if (discoveryActive.current || light.working || light.connecting || (intent === 'search' && light.scanning)) return;
    discoveryActive.current = true;
    const attempt = ++discoveryAttempt.current;
    setDiscoveryPending(intent); setDiscoveryFailed(false); setSettingsFailure(null);
    try {
      const result = await operation();
      if (discoveryAttempt.current === attempt && result === false) setDiscoveryFailed(true);
    } catch {
      if (discoveryAttempt.current === attempt) setDiscoveryFailed(true);
    } finally {
      if (discoveryAttempt.current === attempt) { discoveryActive.current = false; setDiscoveryPending(null); }
    }
  };
  const recover = (action: Recovery['action']) => {
    if (action === 'search') void startDiscovery('search', onSearch);
    else if (action === 'prepare') onNavigate('prepare');
    else void openSettings(action);
  };
  const cancelDiscovery = () => {
    ++discoveryAttempt.current; discoveryActive.current = false; setDiscoveryPending(null); onCancel();
  };
  const recoveryCard = recovery && <RecoveryCard kind={recovery.kind} title={recovery.title} body={recovery.body}
    actionLabel={recovery.label} actionIcon={recovery.action === 'app' || recovery.action === 'bluetooth' ? 'settings'
      : recovery.action === 'prepare' ? 'back' : recovery.kind === 'identity' ? 'change' : 'search'}
    onAction={() => recover(recovery.action)} feedback={recoveryPending ? 'pending' : 'idle'} />;
  const title = welcome ? 'lighttime' : route === 'help' ? 'Connect your G60' : route === 'ready' ? 'Connected'
    : discovery ? hasResults ? 'Choose your G60' : 'Find your G60' : route === 'access' ? 'Bluetooth' : 'Set up your G60';

  return <View style={[s.shell, welcome && { marginBottom: -insets.bottom }]}>
    <ScrollView removeClippedSubviews={false} scrollEnabled={!modelTouching} scrollEventThrottle={64}
      onScroll={event => {
        const { contentOffset, layoutMeasurement } = event.nativeEvent;
        setModelOnscreen(contentOffset.y < heroBounds.current.y + heroBounds.current.height
          && contentOffset.y + layoutMeasurement.height > heroBounds.current.y);
      }}
      contentContainerStyle={[s.page, welcome && s.welcomePage, route === 'ready' && s.readyPage]} keyboardShouldPersistTaps="handled">
      <View style={[s.topbar, welcome && s.welcomeTopbar]}>
        {welcome ? <View accessible={false} style={s.brandOrb}><View style={s.brandCore} /></View>
          : <CircleAction icon="back" label={connecting ? 'Cancel connection and go back' : 'Go back'} onPress={onBack} />}
        <Text accessibilityRole="header" style={s.barTitle}>{title}</Text>
        <View style={s.barSpacer} />
      </View>
      {step !== null && <View accessible accessibilityLabel={'Setup step ' + step + ' of 3'} style={s.progress}>
        {[1, 2, 3].map(index => <View key={index} style={[s.progressPart, index <= step && s.progressActive]} />)}
      </View>}

      {welcome && <>
        <View style={[s.welcomeHero, { height: Math.min(350, height * 0.44) }]} onLayout={event => { heroBounds.current = event.nativeEvent.layout; }}>
          <View pointerEvents="none" style={s.heroGlow} />
          <View style={s.welcomeProduct}><G60Artwork interactive active={modelActive && modelOnscreen}
            onInteractionChange={setModelTouching} onExplore={onExploreModel} /></View>
          <Text style={s.productName}>MOLUS G60</Text>
        </View>
        <View style={[s.welcomeSheet, { paddingBottom: 16 + insets.bottom }]}>
          <Button label="Set up my G60" hint="Start guided Bluetooth setup" onPress={() => onNavigate('prepare')} />
          <TextAction label="Find my light" pending={discoveryPending === 'search'} onPress={() => void startDiscovery('search', onSearch)} />
        </View>
      </>}

      {route === 'prepare' && <>
        <ProductHalo />
        <View style={s.steps}>
          <Step number="01" title="Plug in and switch on your G60." />
          <Step number="02" title="Disconnect ZY Vega or other controllers." />
        </View>
        <Button label="My light is on" onPress={() => onNavigate('access')} />
        <Text style={s.caption}>No pairing code needed.</Text>
      </>}

      {route === 'access' && <>
        <View style={s.accessStage}>
          <View style={[s.accessCircle, sky]}><View style={s.accessDisc}><BluetoothMark /></View></View>
        </View>
        {!recovery && <View style={s.steps}>
          <Step number="01" title="Turn on Bluetooth." />
          <Step number="02" title={modern ? 'Allow Nearby devices when Android asks.' : 'Allow Location and turn Android Location on.'}>
            {modern ? undefined : 'Lighttime doesn’t collect your location.'}
          </Step>
        </View>}
        {recoveryCard ?? <Button label="Allow access & discover" disabled={busy} feedback={busy ? 'pending' : 'idle'} onPress={() => void startDiscovery('search', onSearch)} />}
      </>}

      {discovery && <>
        {!hasResults && !recovery && <ProductHalo scanning={light.scanning || connecting} />}
        {!recovery && busy && <View style={s.scanStatus} accessibilityLiveRegion="polite" accessibilityState={{ busy }}>
          {busy && !automatic && <ActionFeedback state="pending" />}
          <View style={s.statusCopy}><Text style={s.scanLabel}>{scanLabel}</Text>
            {connecting && <Text style={s.small}>{light.selected?.name ?? deviceLabel()}</Text>}
          </View>
        </View>}
        {hasResults && <View style={s.results}>
          {light.devices.map(device => <Pressable key={device.id} accessibilityRole="button"
            accessibilityLabel={'Connect to ' + deviceLabel(device.name) + ', Bluetooth name ' + device.name + ', ' + signalLabel(device.rssi)}
            accessibilityState={{ disabled: light.working || discoveryPending !== null || connecting }}
            disabled={light.working || discoveryPending !== null || connecting} onPress={() => void startDiscovery('connect', () => onConnect(device))}
            style={({ pressed }) => [s.device, peach, pressed && s.pressed]}>
            <View style={s.deviceTop}><View style={s.deviceCopy}><Text style={s.deviceTitle}>MOLUS G60</Text><Text selectable style={s.deviceIdentifier}>{device.name}</Text></View>
              <View style={s.connectCircle}><View accessible={false} style={s.forwardChevron} /></View></View>
            <View style={s.deviceAction}>
              {device.rssi !== null && device.rssi < -75 && <Text style={s.small}>Move closer</Text>}
              <Text style={s.choose}>Connect</Text>
            </View>
          </Pressable>)}
        </View>}
        {recoveryCard}
        {busy ? <Button secondary label={connecting ? 'Cancel connection' : 'Cancel search'} onPress={cancelDiscovery} />
          : !recovery && <Button secondary={hasResults} label={light.hasScanned ? 'Search again' : 'Find my G60'} onPress={() => void startDiscovery('search', onSearch)} />}
      </>}

      {route === 'ready' && <>
        <ProductHalo scanning />
        <View style={[s.readyReadback, peach]} accessible accessibilityLabel={'Verified output: ' + (light.state?.brightness ?? 'unknown') + ' percent, ' + (light.state?.cct ?? 'unknown') + ' kelvin'}>
          <View style={s.readyName}><Text style={s.stepTitle}>{deviceLabel(light.selected?.name)}</Text></View>
          <View style={s.readbackValues}>
            <View style={s.readbackStat}><Text allowFontScaling={false} style={s.value}>{light.state?.brightness ?? '—'}<Text style={s.unit}>%</Text></Text><Text style={s.small}>Brightness</Text></View>
            <View style={s.readbackStat}><Text allowFontScaling={false} style={s.value}>{light.state?.cct ?? '—'}<Text style={s.unit}> K</Text></Text><Text style={s.small}>White balance</Text></View>
          </View>
        </View>
        <View style={s.readyAction}><Button label="Make it yours" onPress={() => onNavigate('main')} /></View>
      </>}

      {route === 'help' && <>
        {recoveryCard ?? <Text style={s.body}>Power on your G60 and keep it nearby.</Text>}
      </>}
      {recoveryCard && !discovery && route !== 'access' && route !== 'help' && recoveryCard}
    </ScrollView>
  </View>;
}

// Semantic scale: display 28/36, title 20/28, body 15/22, label 14/20, caption 13/18. General Sans Light sets values only.
const s = StyleSheet.create({
  shell: { flex: 1 },
  // Insets and top-bar centre line match the connected screens (20 dp sides, bar centred 32 dp down).
  page: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 40, gap: 24, width: '100%', maxWidth: 600, alignSelf: 'center' },
  readyPage: { flexGrow: 1 },
  readyAction: { marginTop: 'auto', paddingTop: 20 },
  welcomePage: { flexGrow: 1, paddingHorizontal: 0, paddingBottom: 0, gap: 0 },
  topbar: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  welcomeTopbar: { paddingHorizontal: 20 },
  barTitle: { fontFamily: face.medium, fontSize: 20, lineHeight: 28, includeFontPadding: false, flex: 1, color: color.text, textAlign: 'center' },
  barSpacer: { width: 48, height: 48 },
  forwardChevron: { width: 10, height: 10, borderTopWidth: 2, borderRightWidth: 2, borderColor: color.text, transform: [{ rotate: '45deg' }], marginRight: 3 },
  brandOrb: { width: 28, height: 28, margin: 10, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: accent },
  brandCore: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255, 255, 255, 0.85)' },
  progress: { flexDirection: 'row', alignSelf: 'center', gap: 6, paddingVertical: 2 },
  progressPart: { width: 24, height: 4, borderRadius: 2, backgroundColor: 'rgba(120, 104, 95, 0.18)' },
  progressActive: { backgroundColor: accent },
  body: { fontFamily: face.regular, fontSize: 15, lineHeight: 22, includeFontPadding: false, color: color.muted },
  small: { color: color.muted, fontFamily: face.regular, fontSize: 13, lineHeight: 18, includeFontPadding: false, flexShrink: 1 },
  caption: { color: color.muted, fontFamily: face.regular, fontSize: 13, lineHeight: 18, includeFontPadding: false, textAlign: 'center' },
  welcomeHero: { height: 350, flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  heroGlow: { position: 'absolute', width: '130%', height: '116%', top: -16, backgroundImage: 'radial-gradient(ellipse closest-side at 56% 52%, rgba(247, 168, 128, 0.34) 0%, rgba(247, 172, 134, 0.28) 16%, rgba(248, 180, 144, 0.2) 32%, rgba(249, 188, 156, 0.12) 48%, rgba(250, 196, 166, 0.06) 64%, rgba(250, 202, 174, 0.02) 80%, rgba(250, 202, 174, 0.005) 92%, rgba(250, 202, 174, 0) 100%)' },
  // The caption follows the model's floor shadow; the pair is centred in the hero, so space above and below matches.
  welcomeProduct: { width: '100%', maxWidth: 600 },
  productName: { fontFamily: face.regular, fontSize: 13, lineHeight: 18, includeFontPadding: false, marginTop: -6, color: color.muted },
  // A flat pale sheet that runs into the gesture bar, so the bottom safe area continues the same surface.
  welcomeSheet: { borderTopLeftRadius: 36, borderTopRightRadius: 36, paddingHorizontal: 24, paddingTop: 28, paddingBottom: 16, gap: 16, overflow: 'hidden',
    backgroundColor: 'rgba(255, 252, 249, 0.72)' },
  steps: { gap: 12 },
  // Steps are plain rows on the canvas; only the numbered disc carries colour.
  step: { paddingVertical: 6, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  stepDisc: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(246, 172, 134, 0.26)' },
  // Mono step numbers; the copy drops 6 dp so the title's centre line meets the disc's.
  stepNumber: { color: color.text, fontFamily: face.mono, fontSize: 15, lineHeight: 20, includeFontPadding: false },
  stepCopy: { flex: 1, gap: 4, paddingTop: 6 },
  stepTitle: { color: color.text, fontFamily: face.medium, fontSize: 15, lineHeight: 22, includeFontPadding: false, flexShrink: 1 },
  textAction: { minHeight: 48, paddingVertical: 12, paddingHorizontal: 6, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  textActionLabel: { color: color.text, fontFamily: face.medium, fontSize: 14, lineHeight: 20, includeFontPadding: false, textAlign: 'center', flexShrink: 1 },
  actionBalance: { width: 22, height: 22, flexShrink: 0 },
  haloStage: { height: 240, width: '100%', alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 260, height: 260, borderRadius: 130, opacity: 0.55,
    backgroundImage: 'radial-gradient(circle closest-side, rgba(247, 172, 134, 0.42) 0%, rgba(248, 184, 150, 0.3) 30%, rgba(249, 196, 166, 0.14) 60%, rgba(250, 206, 180, 0.04) 85%, rgba(250, 206, 180, 0) 100%)' },
  haloLit: { opacity: 1 },
  haloProduct: { position: 'absolute', width: '120%' },
  accessStage: { paddingVertical: 8, alignItems: 'center', gap: 14 },
  accessCircle: { width: 168, height: 168, borderRadius: 84, alignItems: 'center', justifyContent: 'center' },
  accessDisc: { width: 88, height: 88, borderRadius: 44, backgroundColor: 'rgba(255, 255, 255, 0.72)', alignItems: 'center', justifyContent: 'center' },
  bluetoothMark: { width: 34, height: 42 }, bluetoothLine: { position: 'absolute', height: 2.5, backgroundColor: color.text, borderRadius: 2 },
  bluetoothStem: { left: 15, top: 1, width: 2.5, height: 40 }, bluetoothTop: { left: 13, top: 7, width: 18, transform: [{ rotate: '45deg' }] },
  bluetoothBottom: { left: 13, top: 33, width: 18, transform: [{ rotate: '-45deg' }] },
  bluetoothCrossUp: { left: 2, top: 26, width: 31, transform: [{ rotate: '-42deg' }] }, bluetoothCrossDown: { left: 2, top: 14, width: 31, transform: [{ rotate: '42deg' }] },
  scanStatus: { alignSelf: 'center', minHeight: 36, paddingVertical: 7, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  scanLabel: { color: color.text, fontFamily: face.medium, fontSize: 14, lineHeight: 20, includeFontPadding: false, flexShrink: 1 },
  statusCopy: { flexShrink: 1, gap: 4, alignItems: 'center' },
  results: { gap: 16 },
  device: { borderRadius: 28, padding: 16, gap: 16, overflow: 'hidden' },
  deviceTop: { flexDirection: 'row', alignItems: 'center', gap: 12 }, deviceCopy: { flex: 1, gap: 4 },
  deviceTitle: { color: color.text, fontFamily: face.medium, fontSize: 20, lineHeight: 28, includeFontPadding: false },
  deviceIdentifier: { color: color.text, fontFamily: face.mono, fontSize: 15, lineHeight: 22, includeFontPadding: false },
  connectCircle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255, 255, 255, 0.55)' },
  deviceAction: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 12 },
  choose: { color: color.text, fontFamily: face.medium, fontSize: 14, lineHeight: 20, includeFontPadding: false, textAlign: 'right' },
  readyReadback: { borderRadius: 28, padding: 16, gap: 20, overflow: 'hidden' },
  readyName: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  readbackValues: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, justifyContent: 'space-around' }, readbackStat: { alignItems: 'center', gap: 4 },
  value: { color: color.text, fontFamily: face.mono, fontSize: 36, lineHeight: 44, includeFontPadding: false, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 15, fontFamily: face.regular },
  pressed: { opacity: 0.78 },
});
