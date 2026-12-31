import { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ArtLayer, SceneLook } from './catalog';
import { falloff, rgba } from './materials';

const INSET = 22;
type ArtPalette = { base: string; bloom: string; shape: string };
const peach: ArtPalette = { base: '#FCE7D8', bloom: '#F3AB78', shape: '#BE794E' };
const pink: ArtPalette = { base: '#F9E2EB', bloom: '#EAAAC9', shape: '#B57594' };
const lavender: ArtPalette = { base: '#EDE5F7', bloom: '#C8ACE8', shape: '#9480AE' };
const blue: ArtPalette = { base: '#E0F0F7', bloom: '#A8D4E8', shape: '#6F9CAE' };

function palette(look: SceneLook): ArtPalette {
  if (['Electric skies', 'After hours', 'A soft goodbye', 'Make your own'].includes(look.mood)) return lavender;
  if (['Warm into cool', 'White flashes', 'In the spotlight'].includes(look.mood)) return blue;
  if (['Room to pause', 'A double beat', 'On the beat'].includes(look.mood)) return pink;
  return peach;
}

/** Soft geometric illustrations set the mood; only the waveform represents sampled output. */
export const SceneArtwork = memo(function SceneArtwork({ look, vignette = true }: { look: SceneLook; vignette?: boolean }) {
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const side = box ? Math.max(0, Math.min(box.width, box.height) - INSET * 2) : 0;
  const colors = palette(look);
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    onLayout={event => {
      const { width, height } = event.nativeEvent.layout;
      setBox(previous => previous?.width === width && previous.height === height ? previous : { width, height });
    }}
    style={[s.fill, { backgroundColor: colors.base,
      backgroundImage: `radial-gradient(ellipse 80% 75% at 50% 42%, ${rgba(colors.bloom, 0.62)} 0%, ${rgba(colors.bloom, 0.2)} 50%, ${rgba(colors.bloom, 0)} 100%)` }]}>
    {box && look.art.map((layer, index) => <Layer key={index} layer={layer} colors={colors}
      frame={{ ...box, unit: side / 100, left: (box.width - side) / 2, top: (box.height - side) / 2 - 10 }} />)}
    {vignette && <View style={[s.vignette, {
      backgroundImage: `linear-gradient(180deg, ${rgba(colors.base, 0)} 0%, ${rgba(colors.base, 0.85)} 100%)`,
    }]} />}
  </View>;
});

interface Frame { width: number; height: number; unit: number; left: number; top: number }

function Layer({ layer, frame, colors }: { layer: ArtLayer; frame: Frame; colors: ArtPalette }) {
  const { unit } = frame;
  const x = frame.left + layer.x * unit, y = frame.top + layer.y * unit;
  switch (layer.kind) {
    case 'glow': {
      const width = layer.r * 2 * unit, height = width * (layer.squash ?? 1);
      return <View style={{ position: 'absolute', left: x - width / 2, top: y - height / 2, width, height,
        backgroundImage: `radial-gradient(ellipse closest-side, ${falloff(colors.bloom, (layer.alpha ?? 1) * 0.3)})` }} />;
    }
    case 'orb': {
      const d = layer.r * 2 * unit;
      return <View style={{ position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d, borderRadius: d / 2,
        backgroundColor: colors.bloom,
        backgroundImage: `radial-gradient(circle at 34% 28%, #FFFAF4 0%, ${colors.base} 26%, ${colors.bloom} 100%)`,
        boxShadow: `0 8px 20px ${rgba(colors.shape, 0.12)}` }} />;
    }
    case 'disc': {
      const d = layer.r * 2 * unit;
      return <View style={{ position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d, borderRadius: d / 2,
        alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bloom,
        backgroundImage: `linear-gradient(145deg, #FFF7F0 0%, ${colors.bloom} 100%)` }}>
        <View style={{ width: d * 0.4, height: d * 0.4, borderRadius: d * 0.2, backgroundColor: colors.base,
          borderWidth: d * 0.035, borderColor: rgba(colors.shape, 0.25) }} />
      </View>;
    }
    case 'pill': {
      const width = layer.w * unit, height = layer.h * unit;
      return <View style={{ position: 'absolute', left: x - width / 2, top: y - height / 2, width, height,
        borderRadius: Math.min(width, height) / 2, backgroundColor: rgba(colors.shape, (layer.alpha ?? 1) * 0.55),
        transform: [{ rotate: `${layer.rotate ?? 0}deg` }] }} />;
    }
    case 'ring': {
      const d = layer.r * 2 * unit;
      return <View style={{ position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d, borderRadius: d / 2,
        borderWidth: 1.5, borderColor: rgba(colors.shape, layer.alpha * 0.65) }} />;
    }
    case 'sun': {
      const d = layer.r * 2 * unit, horizon = frame.top + layer.horizon * unit;
      return <>
        <View style={{ position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d, borderRadius: d / 2,
          backgroundColor: '#F4B37F', backgroundImage: 'linear-gradient(180deg, #FFF4DC 0%, #F4B37F 100%)' }} />
        <View style={{ position: 'absolute', left: 0, right: 0, top: horizon, height: frame.height - horizon,
          backgroundColor: colors.base,
          backgroundImage: `linear-gradient(180deg, ${rgba(colors.bloom, 0.7)} 0%, ${colors.base} 100%)` }} />
      </>;
    }
    case 'split': {
      const d = layer.r * 2 * unit;
      return <View style={{ position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d, borderRadius: d / 2,
        backgroundImage: 'linear-gradient(115deg, #F9CBA0 0%, #FFF5E8 48%, #B9DCEE 100%)',
        boxShadow: '0 8px 20px rgba(120, 135, 145, 0.12)' }} />;
    }
    case 'slab': {
      const width = layer.w * unit, height = layer.h * unit;
      return <View style={{ position: 'absolute', left: x - width / 2, top: y - height / 2, width, height,
        borderRadius: Math.min(width, height) * 0.24, backgroundColor: colors.bloom,
        backgroundImage: `linear-gradient(145deg, ${colors.base} 0%, ${colors.bloom} 100%)`,
        boxShadow: `0 6px 18px ${rgba(colors.shape, 0.14)}`,
        transform: [{ rotate: `${layer.rotate ?? 0}deg` }] }} />;
    }
  }
}

const s = StyleSheet.create({
  fill: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, overflow: 'hidden' },
  vignette: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%' },
});
