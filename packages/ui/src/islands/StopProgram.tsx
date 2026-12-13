import { useState } from "preact/hooks";
import { Button, Callout, Dialog, Setting } from "../design/index.ts";
import { actions, outcome } from "../lib/act.ts";
import { nonEmpty } from "../design/filled.ts";

/** Stopping every agent: the owner's last resort, behind a confirmation. */
export function StopProgram({ live }: { live: number }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const stop = async () => {
    setBusy(true);
    const r = await outcome(actions.stopAll());
    setBusy(false);
    setOpen(false);
    setErr(r.ok ? null : (r.error ?? "The daemon refused it."));
  };
  return (
    <Setting
      name="Stop the program"
      hint="Stops every live session, workers first and the program lead last. Their work so far stays in the repositories and the log."
    >
      <Button
        variant="danger-quiet"
        icon="stop"
        disabled={!live}
        onClick={() => setOpen(true)}
      >
        {live
          ? `Stop ${live === 1 ? "the 1 live agent" : `all ${live} live agents`}…`
          : "Nothing is running"}
      </Button>
      {nonEmpty(err) && (
        <Callout tone="danger" title="The program didn't stop">
          {err}
        </Callout>
      )}
      <Dialog
        open={open}
        title="Stop every agent?"
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button autoFocus onClick={() => setOpen(false)}>
              Keep running
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => void stop()}
            >
              {busy ? "Stopping…" : "Stop every agent"}
            </Button>
          </>
        }
      >
        <p class="t-secondary">
          The daemon ends all {live} live sessions now. Nothing in this UI
          starts them again.
        </p>
      </Dialog>
    </Setting>
  );
}
