/** Stable presentation causes. Raw SDK messages remain diagnostic detail only. */
export type RecoveryIssue = 'bluetooth-off' | 'permission' | 'unsupported' | 'identity' | 'cleanup' | 'connection' | 'readback' | 'forget';

export type ConnectionFeedback = {
  reconnect: {
    intent: 'automatic' | 'manual';
    attempt: 1 | 2;
    stage: 'connecting' | 'waiting';
  } | null;
  issue: RecoveryIssue | null;
};
