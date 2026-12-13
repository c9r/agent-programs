import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { Settings as Limits } from "@ap/shared";
import {
  Actions,
  Button,
  Cluster,
  Select,
  Setting,
  SettingsGroup,
  TextInput,
} from "../design/index.ts";
import { money } from "../lib/program.ts";
import { actions, outcome } from "../lib/act.ts";

const MODELS = ["opus", "sonnet", "haiku", "fable"];
type Draft = {
  budget: string;
  maxDepth: string;
  maxLocal: string;
  maxCloud: string;
  defaultModel: string;
};
const draftOf = (l: Limits): Draft => ({
  budget: String(l.budget),
  maxDepth: String(l.maxDepth),
  maxLocal: String(l.maxLocal),
  maxCloud: String(l.maxCloud),
  defaultModel: l.defaultModel,
});

/**
 * The draft's problems, by field: what the daemon would accept but shouldn't be
 * sent.
 */
function problems(
  d: Draft,
  spent: number,
): Partial<Record<keyof Draft, string>> {
  const out: Partial<Record<keyof Draft, string>> = {};
  const whole = (s: string) => /^\d+$/.test(s.trim());
  const budget = Number(d.budget);
  if (!d.budget.trim() || !Number.isFinite(budget) || budget <= 0)
    out.budget = "A budget is a positive number of dollars.";
  else if (budget < spent)
    out.budget = `The program has already spent ${money(spent)}.`;
  if (!whole(d.maxDepth)) out.maxDepth = "A whole number, 0 or more.";
  if (!whole(d.maxLocal) || Number(d.maxLocal) < 1)
    out.maxLocal = "A whole number, at least 1: the program lead needs one.";
  if (!whole(d.maxCloud)) out.maxCloud = "A whole number, 0 or more.";
  return out;
}

/**
 * The limits the daemon enforces, as a form the owner edits and saves: checked
 * as typed, sent through the `changeSettings` action, revertible until then. When the
 * limits change, the page's next render brings this island the new ones.
 */
export function LimitsForm({
  limits,
  spent,
  deepest,
  liveLocal,
  liveCloud,
}: {
  limits: Limits;
  spent: number;
  deepest: number;
  liveLocal: number;
  liveCloud: number;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const d = draft ?? draftOf(limits);
  const bad = problems(d, spent);
  const dirty = JSON.stringify(d) !== JSON.stringify(draftOf(limits));
  const set = (k: keyof Draft) => (e: Event) => {
    setResult(null);
    setDraft({ ...d, [k]: (e.target as HTMLInputElement).value });
  };
  const field = (
    k: keyof Draft,
    label: string,
    hint: ComponentChildren,
    prefix?: string,
  ) => (
    <Setting name={label} hint={hint} id={`limit-${k}`}>
      <Cluster inline gap="1-5">
        {prefix && <span class="t-secondary">{prefix}</span>}
        <TextInput
          narrow
          id={`limit-${k}`}
          inputMode={k === "budget" ? "decimal" : "numeric"}
          value={d[k]}
          onInput={set(k)}
          aria-invalid={bad[k] ? true : undefined}
          aria-describedby={bad[k] ? `limit-${k}-err` : undefined}
        />
      </Cluster>
      {bad[k] && (
        <span class="t-small t-danger" id={`limit-${k}-err`}>
          {bad[k]}
        </span>
      )}
    </Setting>
  );
  return (
    <>
      {/* While a change is unsaved, the page's live refresh leaves this form be. */}
      <SettingsGroup dirty={dirty}>
        <Setting name="Name" hint="Set when the program was created.">
          <span class="setting__value">{limits.name}</span>
        </Setting>
        {field(
          "budget",
          "Budget",
          <>
            Notional dollars the whole program may spend, the program lead's
            budget. {money(spent)} spent so far.
          </>,
          "$",
        )}
        {field(
          "maxDepth",
          "Deepest level",
          <>
            How deep an agent may sit: the program lead is 0, a project lead 1,
            its workers 2.
            {deepest >= 0 ? ` The deepest live agent is at ${deepest}.` : ""}
          </>,
        )}
        {field(
          "maxLocal",
          "Live local sessions",
          <>
            Sessions on this machine at once, the program lead included.{" "}
            {liveLocal} live now.
          </>,
        )}
        {field(
          "maxCloud",
          "Live cloud sessions",
          <>Claude Code cloud sessions at once. {liveCloud} live now.</>,
        )}
        <Setting
          name="Default model"
          hint="What the program lead runs on when you name no model: Opus, since programs take on work that turns on judgment. Every other agent defaults to its supervisor's model."
          id="limit-defaultModel"
        >
          <Select
            id="limit-defaultModel"
            value={d.defaultModel}
            onChange={set("defaultModel")}
          >
            {[...new Set([...MODELS, d.defaultModel])].map((m) => (
              <option value={m}>{m[0]!.toUpperCase() + m.slice(1)}</option>
            ))}
          </Select>
        </Setting>
      </SettingsGroup>
      <Actions
        status={
          result && (
            <span
              class={result.ok ? "t-small t-secondary" : "t-small t-danger"}
              role="status"
            >
              {result.text}
            </span>
          )
        }
      >
        <Button
          variant="ghost"
          disabled={!dirty || busy}
          onClick={() => {
            setDraft(null);
            setResult(null);
          }}
        >
          Revert
        </Button>
        <Button
          variant="primary"
          disabled={!dirty || busy || Object.keys(bad).length > 0}
          onClick={async () => {
            setBusy(true);
            const patch: Partial<Limits> = {
              budget: Number(d.budget),
              maxDepth: Number(d.maxDepth),
              maxLocal: Number(d.maxLocal),
              maxCloud: Number(d.maxCloud),
              defaultModel: d.defaultModel,
            };
            const r = await outcome(actions.changeSettings(patch));
            setBusy(false);
            if (r.ok) {
              setDraft(null);
              setResult({
                ok: true,
                text: "Saved. The daemon holds every request to the new limits from now on.",
              });
            } else
              setResult({
                ok: false,
                text: r.error ?? "The daemon refused it.",
              });
          }}
        >
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </Actions>
    </>
  );
}
