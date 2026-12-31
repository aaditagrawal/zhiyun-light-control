import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, font, minimumTouchTarget, radius, typography } from './theme';
import { ActionFeedback, type ActionFeedbackState } from './ActionFeedback';

/** Plain round flat actions: a warm peach fill for primary, a pale fill for secondary. No rims, gradients or shadows. */
export function Button({ label, accessibilityLabel, onPress, disabled = false, secondary = false, pending = false, hint, feedback }: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  pending?: boolean;
  hint?: string;
  feedback?: ActionFeedbackState;
}) {
  const responding = feedback === 'pending';
  const blocked = disabled || responding;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityHint={hint}
      accessibilityState={{ disabled: blocked, busy: pending || responding }}
      accessibilityValue={feedback && feedback !== 'idle' ? { text: responding ? 'In progress' : feedback === 'success' ? 'Complete' : 'Try again' } : undefined}
      disabled={blocked} onPress={onPress} android_ripple={{ color: 'rgba(75,58,53,0.08)' }}
      style={({ pressed }) => [s.button, feedback !== undefined && s.feedbackButton, secondary ? s.secondary : s.primary,
        disabled && !pending && !responding && s.disabled, pressed && s.pressed]}>
      {feedback !== undefined && <ActionFeedback state={feedback} />}
      <Text style={[s.label, feedback !== undefined && s.feedbackLabel, secondary && s.secondaryLabel]}>{label}</Text>
      {feedback !== undefined && <View accessible={false} style={s.balance} />}
    </Pressable>
  );
}

const s = StyleSheet.create({
  button: {
    minHeight: Math.max(radius.action * 2, minimumTouchTarget), minWidth: minimumTouchTarget, borderRadius: radius.action,
    paddingVertical: 12, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center', flexShrink: 1, overflow: 'hidden',
  },
  primary: { backgroundColor: '#F5BE9B' },
  secondary: { backgroundColor: 'rgba(255, 253, 249, 0.7)' },
  feedbackButton: { flexDirection: 'row', gap: 10 },
  feedbackLabel: { flexShrink: 1 },
  balance: { width: 22, height: 22, flexShrink: 0 },
  label: { ...typography.action, color: color.text, textAlign: 'center' },
  secondaryLabel: { fontFamily: font.medium, fontSize: 15 },
  disabled: { opacity: 0.42 },
  pressed: { opacity: 0.8 },
});
