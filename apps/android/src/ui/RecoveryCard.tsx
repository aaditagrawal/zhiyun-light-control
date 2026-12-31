import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { RecoveryIssue } from '../connectionFeedback';
import type { ActionFeedbackState } from './ActionFeedback';
import { CircleAction, type CircleActionIcon } from './CircleAction';
import { Button } from './Button';
import { color, typography } from './theme';

const titles: Record<RecoveryIssue, string> = {
  'bluetooth-off': 'Bluetooth is off', permission: 'Allow Bluetooth access', unsupported: 'Bluetooth is unavailable here',
  identity: 'Choose your light again', cleanup: 'Finish disconnecting', connection: 'We couldn’t reach your G60',
  readback: 'We couldn’t confirm the output', forget: 'Your light is still saved',
};

/** A short explanation and one action. Diagnostic details stay outside the interface. */
export function RecoveryCard({ kind, actionLabel, onAction, feedback, title, body, actionIcon, showAction = true }: {
  kind: RecoveryIssue;
  details?: string | null;
  actionLabel: string;
  onAction: () => void;
  feedback?: ActionFeedbackState;
  secondaryAction?: { label: string; onPress: () => void; disabled?: boolean };
  title?: string;
  body?: string;
  actionIcon?: CircleActionIcon;
  showAction?: boolean;
}) {
  const instruction = body && ['permission', 'bluetooth-off', 'unsupported'].includes(kind) ? body : null;
  const icon: CircleActionIcon = kind === 'permission' || kind === 'bluetooth-off' ? 'settings'
    : kind === 'identity' ? 'search' : kind === 'readback' ? 'refresh' : kind === 'forget' ? 'change' : 'reconnect';
  if (kind === 'bluetooth-off') return <View testID="recovery-card" style={s.bluetoothCard}>
    <View style={s.bluetoothHeading}>
      <Svg accessible={false} width={24} height={24} viewBox="0 0 24 24" fill="none">
        <Path d="m7 7 10 10-5 4V3l5 4L7 17M3 3l18 18" stroke={color.text} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={s.bluetoothTitle}>{title ?? titles[kind]}</Text>
    </View>
    {instruction && <Text style={s.body}>{instruction}</Text>}
    {showAction && <Button label="Open Bluetooth" accessibilityLabel={actionLabel} onPress={onAction} feedback={feedback === 'pending' ? 'pending' : 'idle'}
      hint="Open Android Bluetooth settings, turn Bluetooth on, then return to Lighttime." />}
  </View>;
  return <View testID="recovery-card" style={s.card}>
    <View style={s.copy}>
      <Text accessibilityRole="header" style={s.title}>{title ?? instruction ?? titles[kind]}</Text>
      {title && instruction && <Text style={s.body}>{instruction}</Text>}
    </View>
    {showAction && <CircleAction label={actionLabel} onPress={onAction} icon={actionIcon ?? icon} feedback={feedback} />}
  </View>;
}

const s = StyleSheet.create({
  card: { paddingVertical: 12, gap: 12, flexDirection: 'row', alignItems: 'center' },
  copy: { flex: 1, gap: 4 },
  title: { ...typography.body, color: color.text },
  body: { ...typography.caption, color: color.muted },
  bluetoothCard: { borderRadius: 24, padding: 16, gap: 12, backgroundColor: color.raised },
  bluetoothHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bluetoothTitle: { ...typography.title, color: color.text, flex: 1 },
});
