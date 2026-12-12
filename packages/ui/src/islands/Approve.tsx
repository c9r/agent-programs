import { useState } from 'preact/hooks';
import { Button, Callout } from '../design/index.ts';
import { money } from '../lib/program.ts';
import { actions, outcome } from '../lib/act.ts';

/**
 * The owner's approval of a proposed project: one button. The card around it
 * is the server's; once approved, the live refresh takes the card away.
 */
export function Approve({ name, budget }: { name: string; budget: number }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div class="approval__act">
      {err && <Callout tone="danger" title="The approval didn't go through">{err}</Callout>}
      <Button variant="primary" disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await outcome(actions.approve({ project: name }));
        setErr(r.ok ? null : r.error ?? 'The daemon refused it.');
        setBusy(false);
      }}>{busy ? 'Approving…' : `Approve ${money(budget)}`}</Button>
    </div>
  );
}
