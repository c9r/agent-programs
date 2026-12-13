import { useState } from "preact/hooks";
import { Callout, Composer, Segmented } from "../design/index.ts";
import { actions, outcome } from "../lib/act.ts";
import { nonEmpty } from "../design/filled.ts";

/**
 * What the owner writes to the program lead: a message, or a new goal. The
 * owner's messages reach the lead's session as typed; what was sent appears
 * in the conversation when the page next refreshes, a moment later.
 */
export function LeadComposer({ lead }: { lead: string }) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"message" | "goal">("message");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    const r = await outcome(
      mode === "goal"
        ? actions.steer({ condition: text })
        : actions.say({ text }),
    );
    setBusy(false);
    // Setting a goal is a deliberate act: after each send the mode returns to a
    // message, so the next thing typed is a message.
    if (r.ok) {
      setText("");
      setErr(null);
      setMode("message");
    } else setErr(r.error ?? "The daemon refused it.");
  };
  return (
    <>
      {nonEmpty(err) && (
        <Callout
          tone="danger"
          title={
            mode === "goal" ? "The goal wasn’t set" : "The message wasn’t sent"
          }
        >
          {err}
        </Callout>
      )}
      <Composer
        value={text}
        onInput={setText}
        onSend={() => void send()}
        busy={busy}
        label={
          mode === "goal"
            ? "A new goal for the program lead"
            : "Message the program lead"
        }
        placeholder={
          mode === "goal"
            ? `A new goal for ${lead}: the condition it works toward`
            : `Message ${lead}`
        }
        action={mode === "goal" ? "Set goal" : "Send"}
      >
        <Segmented
          size="sm"
          label="Send as"
          value={mode}
          onChange={setMode}
          items={[
            { key: "message", label: "Message" },
            { key: "goal", label: "New goal" },
          ]}
        />
      </Composer>
    </>
  );
}
