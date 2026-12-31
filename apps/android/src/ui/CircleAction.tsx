import { Pressable, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { ActionFeedback, type ActionFeedbackState } from './ActionFeedback';
import { color, minimumTouchTarget } from './theme';

export type CircleActionIcon = 'reconnect' | 'refresh' | 'settings' | 'search' | 'change' | 'back';
const paths: Record<CircleActionIcon, string> = {
  reconnect: 'M19 9a7.2 7.2 0 1 0 .4 5M19 4v5h-5',
  refresh: 'M19 9a7.2 7.2 0 1 0 .4 5M19 4v5h-5',
  settings: 'M4 7h16M4 17h16M8 4v6M16 14v6',
  search: 'M16.5 16.5 21 21M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',
  change: 'M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4',
  back: 'm14 5-7 7 7 7',
};

/** One quiet circular action; feedback is earned by the caller's explicit intent. */
export function CircleAction({ label, onPress, icon = 'reconnect', feedback = 'idle', disabled = false, pending = false, hint }: {
  label: string;
  onPress: () => void;
  icon?: CircleActionIcon;
  feedback?: ActionFeedbackState;
  disabled?: boolean;
  pending?: boolean;
  hint?: string;
}) {
  const responding = feedback === 'pending', blocked = disabled || responding;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}
    accessibilityState={{ disabled: blocked, busy: pending || responding }}
    accessibilityValue={feedback !== 'idle' ? { text: responding ? 'In progress' : feedback === 'success' ? 'Complete' : 'Try again' } : undefined}
    disabled={blocked} onPress={onPress} android_ripple={{ color: 'rgba(75,58,53,0.1)', borderless: false }}
    style={({ pressed }) => [s.circle, pressed && s.pressed]}>
    {feedback !== 'pending' ? <Svg accessible={false} width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path d={paths[icon]} stroke={color.text} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </Svg> : <ActionFeedback state={feedback} size={20} />}
  </Pressable>;
}

const s = StyleSheet.create({
  circle: { width: minimumTouchTarget, height: minimumTouchTarget, borderRadius: minimumTouchTarget / 2, flexShrink: 0,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,253,249,0.76)', overflow: 'hidden' },
  pressed: { opacity: 0.7 },
});
