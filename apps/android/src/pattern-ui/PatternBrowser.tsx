import { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { EFFECT_CHOICES } from '../effectForm';
import type { EffectChoiceId } from '../effectForm';
import { SCENE_ORDER } from './catalog';
import { colors as c, type as t } from './palette';
import type { PatternPreview } from './preview';
import { ActionFeedback } from '../ui/ActionFeedback';

const FEATURED: readonly EffectChoiceId[] = ['candle', 'breathe', 'sunrise15', 'heartbeat'];
const ALL_SCENES = [...FEATURED, ...SCENE_ORDER.filter(id => !FEATURED.includes(id))];

export function PatternBrowser({ selected, running, startingId = null, disabled = false, onStart, onSelect, customizing = false, onCustomize }: {
  groupIndex: number; onGroup: (index: number) => void; selected: EffectChoiceId; running: EffectChoiceId | null;
  preview: PatternPreview | null; disabled?: boolean; onStart?: (id: EffectChoiceId) => void; onSelect: (id: EffectChoiceId) => void;
  startingId?: EffectChoiceId | null; customizing?: boolean; onCustomize?: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const { fontScale } = useWindowDimensions();
  const compact = FEATURED.includes(selected) ? FEATURED : [...FEATURED.slice(0, 3), selected];
  const visible = showAll ? ALL_SCENES : compact;
  return <View style={s.browser}>
    <View style={s.grid}>
      {visible.map((id, index) => {
        const choice = EFFECT_CHOICES.find(item => item.id === id)!;
        const palette = TINTS[index % TINTS.length]!;
        const live = running === id;
        const starting = startingId === id;
        return <Pressable key={id} accessibilityRole="button" accessibilityState={{ disabled, selected: live, busy: starting }}
          accessibilityLabel={`Start ${choice.title}`}
          accessibilityHint={starting ? `Starting ${choice.title}.` : `${choice.note} Starts this preset on your light.${live ? ' This scene is currently running.' : ''}`}
          disabled={disabled} onPress={() => (onStart ?? onSelect)(id)}
          style={({ pressed }) => [s.card, {
            flexBasis: fontScale > 1.3 ? '100%' : '46%',
            backgroundColor: palette.edge,
            backgroundImage: diffuse(palette.rgb, index % 2 ? '53% 48%' : '48% 55%'),
          }, pressed && s.pressed]}>
          <View accessible={false} pointerEvents="none" style={s.symbolSlot}>
            {starting ? <ActionFeedback state="pending" size={18} />
              : live ? <View testID={`scene-running-${id}`} style={s.runningBars}>
                <View style={[s.runningBar, { backgroundColor: palette.ink }]} />
                <View style={[s.runningBar, { backgroundColor: palette.ink }]} />
              </View> : <SceneSymbol id={id} ink={palette.ink} />}
          </View>
          <View style={s.nameRow}>
            <Text style={[s.cardTitle, { color: palette.ink }]}>{choice.title}</Text>
          </View>
        </Pressable>;
      })}
    </View>
    <View style={s.footer}>
      {onCustomize && <Pressable accessibilityRole="button" accessibilityLabel="Customize scene"
        accessibilityState={{ expanded: customizing }} accessibilityHint="Edit a scene before starting it."
        onPress={onCustomize} style={({ pressed }) => [s.customize, pressed && s.pressed]}>
        <Text style={s.allScenesLabel}>{customizing ? 'Done' : 'Customize'}</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel={showAll ? 'Show fewer scenes' : 'All scenes'}
      accessibilityState={{ expanded: showAll }} onPress={() => setShowAll(open => !open)}
      style={({ pressed }) => [s.allScenes, pressed && s.pressed]}>
      <Text style={s.allScenesLabel}>{showAll ? 'Less' : 'All scenes'}</Text>
      </Pressable>
    </View>
  </View>;
}

// The same hue continues into the edge: eight eased stops avoid a bright disc or visible knee.
const TINTS = [
  { edge: '#FFC0DC', rgb: '243, 45, 145', ink: '#4B2036' },
  { edge: '#E3C4F4', rgb: '174, 87, 232', ink: '#432651' },
  { edge: '#FFD0A6', rgb: '255, 137, 39', ink: '#613721' },
  { edge: '#B5E7F8', rgb: '49, 181, 231', ink: '#20465A' },
] as const;
const diffuse = (rgb: string, at: string) => `radial-gradient(ellipse 72% 72% at ${at}, `
  + `rgba(${rgb},0.92) 0%, rgba(${rgb},0.84) 12%, rgba(${rgb},0.65) 29%, rgba(${rgb},0.42) 47%, `
  + `rgba(${rgb},0.21) 65%, rgba(${rgb},0.075) 82%, rgba(${rgb},0.015) 94%, rgba(${rgb},0) 100%)`;

function SceneSymbol({ id, ink }: { id: EffectChoiceId; ink: string }) {
  const path = id === 'candle' || id === 'fireplace'
    ? 'M12 3c1 5 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-6 0 3 1 4 2 4 2-2 2-5 1-9Z M12 14c-2 2-2 4 0 5'
    : id === 'breathe' || id === 'cct-sweep'
    ? 'M19 4C8 3 3 8 6 15s15 4 13-11Z M7 18l9-10'
    : id === 'sunrise15' || id === 'sunset' || id === 'fade-in' || id === 'fade-out'
    ? 'M3 18h18 M6 15a6 6 0 0 1 12 0 M12 3v2 M4 7l2 2 M20 7l-2 2'
    : id === 'heartbeat' || id === 'emergency'
    ? 'M2 12h5l3-7 4 14 3-7h5'
    : id === 'storm' || id === 'paparazzi'
    ? 'M14 2 5 13h7l-2 9 9-12h-7Z'
    : 'M10 7H7a5 5 0 0 0 0 10h3 M14 7h3a5 5 0 0 1 0 10h-3 M8 12h8';
  return <Svg width={22} height={22} viewBox="0 0 24 24"><Path d={path} fill="none" stroke={ink}
    strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" /></Svg>;
}

const s = StyleSheet.create({
  browser: { gap: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { flexGrow: 1, flexBasis: '46%', minWidth: 120, minHeight: 148, borderRadius: 28, padding: 16,
    overflow: 'hidden', justifyContent: 'space-between' },
  symbolSlot: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 30 },
  cardTitle: { flexShrink: 1, fontFamily: t.medium, fontSize: 15, lineHeight: 22, includeFontPadding: false },
  runningBars: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  runningBar: { width: 3, height: 14, borderRadius: 1.5 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  customize: { minHeight: 48, minWidth: 48, justifyContent: 'center' },
  allScenes: { alignSelf: 'flex-end', minHeight: 48, minWidth: 80, alignItems: 'flex-end', justifyContent: 'center' },
  allScenesLabel: { color: c.pink, fontFamily: t.regular, fontSize: 13, lineHeight: 20 },
  pressed: { opacity: 0.78 },
});
