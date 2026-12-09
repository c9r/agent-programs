import type { AgentState } from '@ap/shared';

const WORD: Record<AgentState | 'owner', string> = {
  starting: 'Starting', working: 'Working', waiting: 'Waiting', idle: 'Idle', stopped: 'Stopped', retired: 'Retired', failed: 'Failed', owner: 'Owner',
};

/**
 * An agent's state as one mark. It carries its word for assistive technology
 * and as a tooltip; where the word matters to the eye, the view prints it too.
 */
export function StatusDot({ state }: { state: AgentState | 'owner' }) {
  return <span class={`dot dot--${state}`} role="img" aria-label={WORD[state]} title={WORD[state]} />;
}
