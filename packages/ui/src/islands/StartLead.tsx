import { useState } from "preact/hooks";
import {
  Button,
  Callout,
  Cluster,
  Field,
  Select,
  Stack,
  TextArea,
} from "../design/index.ts";
import { actions, outcome } from "../lib/act.ts";

/** The owner's first act: brief the program lead and give it a goal. */
export function StartLead() {
  const [brief, setBrief] = useState("");
  const [goal, setGoal] = useState("");
  const [model, setModel] = useState("opus");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Stack
      as="section"
      gap="4"
      class="measure measure--form"
      aria-labelledby="start-lead"
    >
      <div>
        <h2 id="start-lead">Start the program lead</h2>
        <p class="t-lede">
          It works for you from here: it proposes projects for you to approve,
          and brings you only what the charter reserves to you.
        </p>
      </div>
      <Field label="Brief" hint="what you want the program to do">
        <TextArea
          rows={5}
          value={brief}
          onInput={(e) => setBrief((e.target as HTMLTextAreaElement).value)}
        />
      </Field>
      <Field label="Goal" hint="the condition it works toward until it holds">
        <TextArea
          rows={2}
          value={goal}
          onInput={(e) => setGoal((e.target as HTMLTextAreaElement).value)}
        />
      </Field>
      {err && (
        <Callout tone="danger" title="The program lead didn't start">
          {err}
        </Callout>
      )}
      <Cluster gap="4" align="end" justify="between">
        <Field label="Model">
          <Select
            value={model}
            onChange={(e) => setModel((e.target as HTMLSelectElement).value)}
          >
            <option value="opus">Opus</option>
            <option value="fable">Fable</option>
            <option value="sonnet">Sonnet</option>
            <option value="haiku">Haiku</option>
          </Select>
        </Field>
        <Button
          variant="primary"
          disabled={busy || !brief.trim() || !goal.trim()}
          onClick={async () => {
            setBusy(true);
            const r = await outcome(
              actions.startLead({ name: "lead", brief, goal, model }),
            );
            setErr(r.ok ? null : (r.error ?? "The daemon refused it."));
            setBusy(false);
          }}
        >
          {busy ? "Starting…" : "Start"}
        </Button>
      </Cluster>
    </Stack>
  );
}
