import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color } from './theme';

export type ActionFeedbackState = 'idle' | 'pending' | 'success' | 'error';

/** Opt-in feedback for a deliberate action, never a proxy for general BLE activity. */
export function ActionFeedback({ state, size = 18 }: { state: ActionFeedbackState; size?: number }) {
  // Start still until the accessibility preference is known; a failed lookup stays still.
  const [reducedMotion, setReducedMotion] = useState(true);
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let active = true, changed = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      changed = true;
      if (active) setReducedMotion(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active && !changed) setReducedMotion(value);
    }).catch(() => {});
    return () => { active = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    turn.setValue(0);
    if (state !== 'pending' || reducedMotion) return;
    const animation = Animated.loop(Animated.timing(turn, {
      toValue: 1, duration: 1600, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    animation.start();
    return () => { animation.stop(); turn.setValue(0); };
  }, [state, reducedMotion, turn]);
  const ink = state === 'success' ? color.success : state === 'error' ? color.error : color.text;
  return <View testID="action-feedback" pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
    style={[s.slot, { width: size + 4, height: size + 4 }]}>
    {state !== 'idle' && <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        {state === 'success' ? <Path d="m5 12 4.5 4.5L19 7" stroke={ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
          : state === 'error' ? <Path d="M19 9a7.2 7.2 0 1 0 .4 5M19 4v5h-5" stroke={ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
            : <Path d="M19 9a7.2 7.2 0 0 0-12-3M5 15a7.2 7.2 0 0 0 12 3M19 4v5h-5M5 20v-5h5" stroke={ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />}
      </Svg>
    </Animated.View>}
  </View>;
}

const s = StyleSheet.create({ slot: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 } });
