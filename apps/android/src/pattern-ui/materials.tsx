import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { colors as c } from './palette';
import { radius, typography } from '../ui/theme';

/** `#RRGGBB` to `rgba()`. Gradients fade to the same hue at zero alpha, never to black. */
export function rgba(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

/** Eased Gaussian-like alpha ramp, so light tails off to zero without a visible knee. */
export const FALLOFF = [[1, 0], [0.7, 20], [0.4, 40], [0.18, 60], [0.06, 80], [0, 100]] as const;

/** Colour stops for `FALLOFF`, scaled to a peak alpha. */
export function falloff(hex: string, alpha: number): string {
  return FALLOFF.map(([level, at]) => `${rgba(hex, alpha * level)} ${at}%`).join(', ');
}

/** Soft radial light. Layers stay translucent so their stacking order never matters. */
export function glow(hex: string, alpha: number, at = '50% 50%', reach = 'closest-side'): string {
  return `radial-gradient(circle ${reach} at ${at}, ${falloff(hex, alpha)})`;
}

/**
 * Two-layer soft drop shadow: a tight contact shadow plus a wide ambient one.
 * No negative spread, so the tail stays gradual; parents leave a gutter of about
 * `offset + blur` below and `blur - offset` above before anything clips it.
 * Warm ambient shadows keep the pale cards from looking cut out.
 */
export function softShadow(rgb = '143, 105, 80', tight = 0.04, wide = 0.04, blur = 30, offset = 8): string {
  return `0 ${Math.round(offset * 0.4)}px 12px rgba(${rgb}, ${tight}), 0 ${offset}px ${blur}px rgba(${rgb}, ${wide})`;
}

export type JellyTone = 'ruby' | 'magenta' | 'copper' | 'night';

const faces: Record<JellyTone, { light: string; bloom: string }> = {
  ruby: { light: '#F9E0D0', bloom: '#EEB28E' },
  magenta: { light: '#F5DFE9', bloom: '#EDBCD7' },
  copper: { light: '#FBE6C9', bloom: '#F0C195' },
  night: { light: '#F3EEFA', bloom: '#D9C9ED' },
};

/** Softly coloured cards with one diffuse bloom and a quiet edge. */
export function jelly(tone: JellyTone = 'ruby', strength = 1): ViewStyle {
  const face = faces[tone];
  return {
    backgroundColor: face.light,
    backgroundImage: `radial-gradient(ellipse 90% 85% at 58% 48%, ${face.bloom} 0%, ${face.light} 100%)`,
    boxShadow: `inset 0 1px 0 rgba(255,255,255,${0.45 * strength}), 0 8px 26px rgba(143,105,80,0.045)`,
  };
}

export function rimShadow(strength = 1, _rim?: string): string {
  return `inset 0 1px 0 rgba(255,255,255,${0.42 * strength})`;
}

/** Luminous edge painted above full-bleed content such as scene art. */
export function Rim({ radius, strength = 1, rim }: { radius: number; strength?: number; rim?: string }) {
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, boxShadow: rimShadow(strength, rim) }]} />;
}

// One translucent surface; no bright rim or stacked specular effects.
export const glass: ViewStyle = {
  backgroundColor: 'rgba(255,253,249,0.66)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.7), 0 5px 18px rgba(143,105,80,0.045)',
};

// Kept under its original export name so action ownership and call sites stay unchanged.
export const obsidian: ViewStyle = {
  backgroundColor: '#F2C3A5',
  backgroundImage: 'linear-gradient(160deg, #F6CFB5 0%, #EDB48F 100%)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.5), 0 6px 20px rgba(176,114,74,0.08)',
};

/** A warm, simple capsule for primary actions. */
export function ObsidianButton({ label, glyph, disabled = false, hint, accessibilityLabel, onPress }: {
  label: string; glyph?: ReactNode; disabled?: boolean; hint?: string; accessibilityLabel?: string; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityHint={hint}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.obsidian, obsidian, disabled && s.disabled, pressed && s.pressed]}>
    {glyph}
    <Text style={s.obsidianLabel}>{label}</Text>
  </Pressable>;
}

export function GlassCircle({ label, hint, selected, size = 44, onPress, children }: {
  label: string; hint?: string; selected?: boolean; size?: number; onPress: () => void; children: ReactNode;
}) {
  // The pressable is always at least 48 dp; a smaller glass disc sits centred inside it.
  const target = Math.max(48, size);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}
    accessibilityState={selected === undefined ? undefined : { expanded: selected }} onPress={onPress}
    style={({ pressed }) => [{ width: target, height: target, borderRadius: target / 2 }, s.center, pressed && s.pressed]}>
    <View style={[glass, { width: size, height: size, borderRadius: size / 2 }, s.center]}>{children}</View>
  </Pressable>;
}

export function GlassChip({ label, dot, children }: { label?: string; dot?: string; children?: ReactNode }) {
  return <View style={[s.chip, glass]}>
    {dot && <View style={[s.dot, { backgroundColor: dot, boxShadow: `0 0 7px ${rgba(dot, 0.5)}` }]} />}
    {children}
    {label && <Text numberOfLines={1} style={s.chipLabel}>{label}</Text>}
  </View>;
}

/** Two linked rings: a run that lasts until it is stopped. */
export function LoopGlyph({ color = c.white }: { color?: string }) {
  return <View style={s.loop}>
    <View style={[s.loopRing, { borderColor: color }]} />
    <View style={[s.loopRing, s.loopRight, { borderColor: color }]} />
  </View>;
}

export function InfoGlyph({ color = c.white }: { color?: string }) {
  return <View style={s.info}>
    <View style={[s.infoDot, { backgroundColor: color }]} />
    <View style={[s.infoStem, { backgroundColor: color }]} />
  </View>;
}

/** A quiet translucent well for setup and scene illustrations. */
export function NeonWell({ size, lit, children, halo }: { size: number; lit: boolean; children: ReactNode; halo?: ReactNode }) {
  const level = lit ? 1 : 0.42;
  return <View style={[s.well, { width: size, height: size, borderRadius: size / 2 }]}>
    {[0.92].map(scale => <View key={scale} pointerEvents="none" style={{
      position: 'absolute', width: size * scale, height: size * scale, borderRadius: size * scale / 2,
      borderWidth: 1, borderColor: rgba('#CE976E', level * 0.2),
    }} />)}
    {halo}
    {children}
  </View>;
}

export const whiteDisc: ViewStyle = {
  backgroundColor: 'rgba(255,253,249,0.85)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.9), 0 5px 20px rgba(143,105,80,0.06)',
};

// Linework glyphs, independent of icon fonts.
export function PlayGlyph({ size = 18, color = c.night }: { size?: number; color?: string }) {
  return <View style={{ width: 0, height: 0, marginLeft: size * 0.22, borderTopWidth: size * 0.58, borderBottomWidth: size * 0.58,
    borderLeftWidth: size, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: color }} />;
}

/** An open ring with a clockwise arrowhead: start the same scene again. */
export function RestartGlyph({ color = c.night }: { color?: string }) {
  return <View style={s.restart}>
    <View style={[s.restartRing, { borderColor: color, borderTopColor: 'transparent' }]} />
    <View style={[s.restartHead, { borderLeftColor: color }]} />
  </View>;
}

export function StopGlyph({ size = 14, color = c.white }: { size?: number; color?: string }) {
  return <View style={{ width: size, height: size, borderRadius: size * 0.22, backgroundColor: color }} />;
}

export function SkipGlyph({ direction, color = c.white }: { direction: 'previous' | 'next'; color?: string }) {
  const bar = <View style={{ width: 3, height: 16, borderRadius: 1.5, backgroundColor: color }} />;
  const arrow = <View style={{ width: 0, height: 0, borderTopWidth: 8, borderBottomWidth: 8, borderTopColor: 'transparent',
    borderBottomColor: 'transparent', ...(direction === 'next'
      ? { borderLeftWidth: 13, borderLeftColor: color } : { borderRightWidth: 13, borderRightColor: color }) }} />;
  return <View style={s.skip}>{direction === 'next' ? <>{arrow}{bar}</> : <>{bar}{arrow}</>}</View>;
}

export function CheckGlyph({ color = c.night }: { color?: string }) {
  return <View style={{ width: 7, height: 12, marginTop: -3, borderRightWidth: 2.5, borderBottomWidth: 2.5,
    borderColor: color, transform: [{ rotate: '45deg' }] }} />;
}

export function PlusGlyph({ open = false, color = c.white }: { open?: boolean; color?: string }) {
  return <View style={s.plus}>
    <View style={[s.plusBar, { backgroundColor: color }]} />
    {!open && <View style={[s.plusBar, s.plusVertical, { backgroundColor: color }]} />}
  </View>;
}

const s = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  obsidian: { minHeight: radius.action * 2, borderRadius: radius.action, paddingHorizontal: 24, paddingVertical: 12, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 12 },
  obsidianLabel: { ...typography.action, color: c.white, textAlign: 'center', flexShrink: 1 },
  chip: { minHeight: 30, borderRadius: 15, paddingHorizontal: 12, paddingVertical: 5, flexDirection: 'row', alignItems: 'center',
    gap: 7, alignSelf: 'flex-start', maxWidth: '100%' },
  chipLabel: { ...typography.caption, color: c.white, flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  well: { backgroundColor: 'rgba(255,250,244,0.35)', alignItems: 'center', justifyContent: 'center' },
  skip: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  restart: { width: 24, height: 24 },
  restartRing: { position: 'absolute', left: 1, top: 1, width: 22, height: 22, borderRadius: 11, borderWidth: 3,
    transform: [{ rotate: '45deg' }] },
  restartHead: { position: 'absolute', left: 11, top: -3.5, width: 0, height: 0, borderLeftWidth: 8, borderTopWidth: 5.5,
    borderBottomWidth: 5.5, borderTopColor: 'transparent', borderBottomColor: 'transparent' },
  loop: { width: 20, height: 12, flexDirection: 'row', alignItems: 'center' },
  loopRing: { width: 11, height: 11, borderRadius: 6, borderWidth: 2 },
  loopRight: { marginLeft: -2 },
  info: { width: 16, height: 18, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 1 },
  infoDot: { width: 4, height: 4, borderRadius: 2 },
  infoStem: { width: 3.5, height: 10, borderRadius: 1.75 },
  plus: { width: 16, height: 16, alignItems: 'center', justifyContent: 'center' },
  plusBar: { position: 'absolute', width: 16, height: 2.5, borderRadius: 1.25 },
  plusVertical: { transform: [{ rotate: '90deg' }] },
  pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] }, disabled: { opacity: 0.42 },
});
