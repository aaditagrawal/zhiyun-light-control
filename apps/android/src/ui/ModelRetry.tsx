import { StyleSheet, View } from 'react-native';
import { CircleAction } from './CircleAction';

/** Failure-only utility; the artwork and its layout stay in place during retry. */
export function ModelRetry({ active, pending, onPress }: { active: boolean; pending: boolean; onPress: () => void }) {
  return <View style={s.position}>
    <CircleAction label="Retry 3D model" hint="Reload the interactive model." icon="refresh"
      disabled={!active || pending} pending={pending} feedback={active && pending ? 'pending' : 'idle'} onPress={onPress} />
  </View>;
}

const s = StyleSheet.create({ position: { position: 'absolute', right: 16, bottom: 8 } });
