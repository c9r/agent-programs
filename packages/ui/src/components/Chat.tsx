import { useEffect, useRef, useState } from 'preact/hooks';
import { programLead } from '@ap/shared';
import { Callout, Composer, ComposerNote, Icon, IconButton, LinkButton, RichText, Segmented, StatusDot, Time, ViewBar } from '../design/index.ts';
import { post, type View } from '../lib/program.ts';
import { ModelBadge } from './bits.tsx';

/** How far from the latest turn, in pixels, before the way back to it shows. */
const AWAY = 240;

type Turn = { ts: string; kind: 'brief' | 'owner' | 'lead' | 'goal'; text: string; via?: string };

/**
 * The conversation the owner has with the program lead: the brief that started
 * it, what the owner said, what the lead sent the owner, and the goals the
 * owner set. The owner's messages reach the lead's session as typed; Remote
 * Control is the other way in.
 */
export function Chat({ v }: { v: View }) {
  const s = v.state;
  const lead = programLead(s);
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'message' | 'goal'>('message');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // Scrolled up from the latest turn by more than a few lines.
  const [away, setAway] = useState(false);
  const onScroll = () => {
    const el = scroller.current;
    if (el) setAway(el.scrollHeight - el.scrollTop - el.clientHeight > AWAY);
  };

  const opening = v.events.find((e) => e.type === 'agent.spawned' && e.actor === 'owner' && lead && e.data.agent.id === lead.id);
  const turns: Turn[] = !lead ? [] : [
    ...(opening && opening.type === 'agent.spawned' ? [{ ts: opening.ts, kind: 'brief' as const, text: opening.data.agent.brief }] : []),
    ...s.messages.filter((m) => (m.from === 'owner' && m.to.includes(lead.name)) || (m.from === lead.name && m.to.includes('owner')))
      .map((m) => ({ ts: m.ts, kind: m.from === 'owner' ? 'owner' as const : 'lead' as const, text: m.text, ...(m.via ? { via: m.via } : {}) })),
    ...v.events.filter((e) => e.type === 'goal.set' && e.actor === 'owner' && e.data.id === lead.id)
      .map((e) => ({ ts: e.ts, kind: 'goal' as const, text: (e as Extract<typeof e, { type: 'goal.set' }>).data.condition })),
  ].sort((a, b) => a.ts.localeCompare(b.ts));

  // Open at the latest turn, once the turns have laid out.
  useEffect(() => {
    requestAnimationFrame(() => {
      const el = scroller.current;
      if (el) el.scrollTop = el.scrollHeight;
      onScroll();
    });
  }, [turns.length]);

  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    const r = mode === 'goal' ? await post('/lead/goal', { condition: text }) : await post('/lead/say', { text });
    setBusy(false);
    // Setting a goal is a deliberate act: after each send the mode returns to a
    // message, so the next thing typed is a message.
    if (r.ok) { setText(''); setErr(null); setMode('message'); } else setErr(r.error ?? 'The daemon refused it.');
  };

  return (
    <div class="chat">
      <ViewBar width="chat"
        title={lead ? <span class="chat__who"><StatusDot state={lead.state} />{lead.name}</span> : 'Program lead'}
        context={lead && <>{lead.state}<ModelBadge model={lead.model} /></>}>
        {lead?.url && <LinkButton href={lead.url} size="sm" variant="ghost" external>Open in Remote Control</LinkButton>}
      </ViewBar>

      <div class="chat__scroll" ref={scroller} onScroll={onScroll}>
        <ol class="chat__column chat__turns" role="list" aria-label="Conversation">
          {turns.map((t) => (
            <li class={`turn turn--${t.kind}`}>
              {t.kind === 'goal' ? (
                <>
                  <p class="turn__marker"><Icon name="goal" size="sm" />You set its goal · <Time ts={t.ts} format="clock" /></p>
                  <p class="turn__goal">{t.text}</p>
                </>
              ) : t.kind === 'lead' ? (
                <>
                  <RichText class="t-talk" text={t.text} />
                  <p class="t-meta"><Time ts={t.ts} format="clock" /></p>
                </>
              ) : (
                <>
                  <div class="turn__bubble">
                    {t.kind === 'brief' && <p class="t-label">Brief</p>}
                    <RichText text={t.text} />
                  </div>
                  <p class="t-meta">{t.via && <>Via {t.via} · </>}<Time ts={t.ts} format="clock" /></p>
                </>
              )}
            </li>
          ))}
          {lead?.state === 'working' && v.live && (
            <li class="turn turn--status"><StatusDot state="working" /><span class="t-small shimmer">{lead.name} is working</span></li>
          )}
          {lead && !turns.length && <li class="t-meta">Nothing said yet.</li>}
        </ol>

        <footer class="chat__foot">
        <div class="chat__column">
          {away && <IconButton class="chat__latest" variant="float" icon="down" label="Latest"
            onClick={() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })} />}
          {v.live && lead ? (
            <>
              {err && <Callout tone="danger" title={mode === 'goal' ? 'The goal wasn’t set' : 'The message wasn’t sent'}>{err}</Callout>}
              <Composer value={text} onInput={setText} onSend={send} busy={busy}
                label={mode === 'goal' ? 'A new goal for the program lead' : 'Message the program lead'}
                placeholder={mode === 'goal' ? `A new goal for ${lead.name}: the condition it works toward` : `Message ${lead.name}`}
                action={mode === 'goal' ? 'Set goal' : 'Send'}>
                <Segmented size="sm" label="Send as" value={mode} onChange={setMode}
                  items={[{ key: 'message', label: 'Message' }, { key: 'goal', label: 'New goal' }]} />
              </Composer>
            </>
          ) : (
            <ComposerNote icon="record" title={v.live ? 'No program lead yet' : 'A recorded run'}>
              {v.live ? 'Start it from Home; then you can talk to it here.' : 'You are reading what was said; nothing here reaches an agent.'}
            </ComposerNote>
          )}
        </div>
        </footer>
      </div>
    </div>
  );
}
