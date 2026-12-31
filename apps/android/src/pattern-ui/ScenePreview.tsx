import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { EffectChoiceId } from '../effectForm';
import { PlayGlyph, RestartGlyph, SkipGlyph } from './materials';
import { colors as c, type as t } from './palette';
import type { PatternPreview } from './preview';
import { Waveform } from './Waveform';

interface Neighbour { title: string; onPress: () => void }

export function ScenePreview({ id, title, preview, live, startDisabled, startLabel, startHint, onStart,
  previous, next, choosingScene, onChoose }: {
  id: EffectChoiceId; title: string; preview: PatternPreview | null; live: boolean;
  startDisabled: boolean; startLabel: string; startHint: string; onStart: () => void;
  previous: Neighbour; next: Neighbour; choosingScene: boolean; onChoose: () => void;
}) {
  return <View testID={`scene-preview-${id}`} style={s.stage}>
    <View style={s.heading}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Choose scene, ${title}`}
        accessibilityHint="Choose a draft. Your light stays unchanged until Start." accessibilityState={{ expanded: choosingScene }}
        onPress={onChoose} style={({ pressed }) => [s.titleButton, pressed && s.pressed]}>
        <Text style={s.title}>{title}</Text>
        <View accessible={false} style={[s.chevron, choosingScene && s.chevronOpen]} />
      </Pressable>
      <Text style={s.plotLabel}>Preview</Text>
    </View>
    {preview ? <View accessible accessibilityRole="image"
      accessibilityLabel={`${title} preview. ${preview.windowLabel}. Line height is brightness on a zero to ${preview.ceiling} percent scale. The horizontal axis runs from zero to ${preview.seconds} seconds. Brightness range ${preview.brightnessLabel}. Temperature ${preview.temperatureLabel}. This is a preview, not actual light output. ${preview.baselineNote ?? ''}`}>
      <Waveform preview={preview} height={188} />
    </View> : <View accessible accessibilityLabel="Preview unavailable. Correct the tuning warning below." style={s.unavailable} />}
    <View style={s.controls}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Previous scene, ${previous.title}`}
        accessibilityHint="Selects the scene. The light stays unchanged." onPress={previous.onPress}
        style={({ pressed }) => [s.skip, pressed && s.pressed]}>
        <SkipGlyph direction="previous" />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={startLabel} accessibilityHint={startHint}
        accessibilityState={{ disabled: startDisabled }} disabled={startDisabled} onPress={onStart}
        style={({ pressed }) => [s.start, startDisabled && s.disabled, pressed && s.pressed]}>
        {live ? <RestartGlyph color="#503A2D" /> : <PlayGlyph size={17} color="#503A2D" />}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Next scene, ${next.title}`}
        accessibilityHint="Selects the scene. The light stays unchanged." onPress={next.onPress}
        style={({ pressed }) => [s.skip, pressed && s.pressed]}>
        <SkipGlyph direction="next" />
      </Pressable>
    </View>
  </View>;
}

const s = StyleSheet.create({
  stage: { gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titleButton: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { color: c.white, fontFamily: t.medium, fontSize: 20, lineHeight: 28, includeFontPadding: false, flexShrink: 1 },
  chevron: { width: 7, height: 7, marginRight: 4, marginTop: -4, borderRightWidth: 1.5, borderBottomWidth: 1.5,
    borderColor: c.pink, transform: [{ rotate: '45deg' }] },
  chevronOpen: { marginTop: 4, transform: [{ rotate: '225deg' }] },
  plotLabel: { color: c.pink, fontFamily: t.regular, fontSize: 13, lineHeight: 20 },
  unavailable: { minHeight: 188, justifyContent: 'center' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 22, paddingTop: 4 },
  skip: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  start: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3C7A8' },
  pressed: { opacity: 0.65 }, disabled: { opacity: 0.45 },
});
