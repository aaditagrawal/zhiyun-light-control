import { memo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { type as t } from './palette';
import { formatSeconds } from './preview';
import type { PatternPreview } from './preview';

/** A bounded line plot of the 64 real SDK samples. It is never live output. */
export const Waveform = memo(function Waveform({ preview, variant = 'light', height }: {
  preview: PatternPreview; variant?: 'light' | 'silhouette'; height: number;
}) {
  const [width, setWidth] = useState(0);
  const compact = variant === 'silhouette';
  const left = compact ? 0 : 44;
  const top = compact ? 2 : 10;
  const bottom = compact ? 2 : 28;
  const plotWidth = Math.max(0, width - left - (compact ? 0 : 4));
  const plotHeight = Math.max(0, height - top - bottom);
  const points = preview.samples.map(sample => ({
    x: preview.seconds > 0 ? sample.at / preview.seconds * plotWidth : 0,
    y: (1 - sample.brightness / preview.ceiling) * plotHeight,
  }));
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    onLayout={event => setWidth(previous => previous === event.nativeEvent.layout.width ? previous : event.nativeEvent.layout.width)}
    style={{ height }}>
    {!compact && <>
      <Text maxFontSizeMultiplier={1.3} style={[s.axisLabel, s.maximum]}>{preview.ceiling}%</Text>
      <Text maxFontSizeMultiplier={1.3} style={[s.axisLabel, { left: 0, bottom: bottom - 10 }]}>0%</Text>
      <Text maxFontSizeMultiplier={1.3} style={[s.axisLabel, { left, bottom: 0 }]}>0 s</Text>
      <Text maxFontSizeMultiplier={1.3} style={[s.axisLabel, { right: 0, bottom: 0 }]}>{formatSeconds(preview.seconds)}</Text>
    </>}
    <View style={{ position: 'absolute', left, top, width: plotWidth, height: plotHeight }}>
      {!compact && [0, 0.5, 1].map(fraction => <View key={fraction} style={[s.grid, { top: fraction * plotHeight }]} />)}
      {!compact && <View style={s.verticalAxis} />}
      {width > 0 && points.slice(1).map((point, index) => {
        const previous = points[index]!;
        const dx = point.x - previous.x, dy = point.y - previous.y;
        const length = Math.hypot(dx, dy);
        const stroke = compact ? 1.5 : 2;
        return <View key={index} style={{ position: 'absolute',
          left: (previous.x + point.x - length - 1) / 2, top: (previous.y + point.y - stroke) / 2,
          width: length + 1, height: stroke, borderRadius: stroke / 2,
          backgroundColor: compact ? 'rgba(113, 81, 62, 0.45)' : '#A9704E',
          transform: [{ rotate: `${Math.atan2(dy, dx) * 180 / Math.PI}deg` }],
        }} />;
      })}
    </View>
  </View>;
});

const s = StyleSheet.create({
  axisLabel: { position: 'absolute', color: '#74645B', fontFamily: t.mono, fontSize: 14, lineHeight: 20,
    includeFontPadding: false },
  maximum: { left: 0, top: 0 },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: 'rgba(116, 100, 91, 0.12)' },
  verticalAxis: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 1, backgroundColor: 'rgba(116, 100, 91, 0.12)' },
});
