import type { AgentState } from '@ap/shared';

const LABEL: Record<AgentState | 'owner', string> = {
  starting: 'Starting', working: 'Working', waiting: 'Waiting', idle: 'Idle', stopped: 'Stopped', retired: 'Retired', failed: 'Failed', owner: 'Owner',
};

/**
 * An agent's state as one mark. It carries its name for assistive technology
 * and as a tooltip; where the name matters to the eye, the view prints it too.
 */
export function StatusDot({ state }: { state: AgentState | 'owner' }) {
  return <span class={`dot dot--${state}`} role="img" aria-label={LABEL[state]} title={LABEL[state]} />;
}
