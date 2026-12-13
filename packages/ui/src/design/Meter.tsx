import type { ComponentChildren } from "preact";
import { cx } from "./cx.ts";
import { Mark } from "./Mark.tsx";
import { filled } from "./filled.ts";

const shareOf = (n: number, total: number) =>
  Math.max(0, Math.min(100, (n / (total > 0 ? total : 1)) * 100));

/**
 * The bar alone: the spent part in ink and a lighter reserve after it, on a
 * thin track. `label` is its accessible name.
 */
export function MeterBar({
  spent,
  given,
  reserve = 0,
  label,
}: {
  spent: number;
  given: number;
  reserve?: number;
  label?: string | undefined;
}) {
  const total = given > 0 ? given : 1;
  const spentShare = shareOf(spent, total);
  const reserveShare = Math.min(100 - spentShare, shareOf(reserve, total));
  return (
    <div
      class="meter__track"
      role="meter"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={spent}
      aria-label={label}
    >
      <span class="meter__fill" style={{ "--share": spentShare }} />
      {reserveShare > 0 && (
        <span class="meter__reserve" style={{ "--share": reserveShare }} />
      )}
    </div>
  );
}

/**
 * Spend against what was given: the spent part in ink and, while an agent
 * runs, what it has handed to its reports as a lighter reserve. The key
 * appears only when the reserve does, since one color needs no key.
 */
export function Meter({
  label,
  value,
  spent,
  given,
  reserve = 0,
  legend,
}: {
  label: ComponentChildren;
  value: ComponentChildren;
  spent: number;
  given: number;
  reserve?: number;
  legend?: { spent: string; reserve: string };
}) {
  return (
    <div class="meter">
      <div class="meter__head">
        <span class="meter__label">{label}</span>
        <span class="meter__value">{value}</span>
      </div>
      <MeterBar
        spent={spent}
        given={given}
        reserve={reserve}
        label={typeof label === "string" ? label : undefined}
      />
      {legend && reserve > 0 && (
        <Key
          items={[
            { mark: <Mark shape="square" tone="meter" />, label: legend.spent },
            {
              mark: <Mark shape="square" tone="reserve" />,
              label: legend.reserve,
            },
          ]}
        />
      )}
    </div>
  );
}

/** What a drawing's marks mean: each mark beside its words. */
export function Key({
  items,
  class: c,
}: {
  items: Array<{ mark: ComponentChildren; label: ComponentChildren }>;
  class?: string;
}) {
  return (
    <p class={cx("key", c)}>
      {items.map((i) => (
        <span class="key__item">
          {i.mark}
          {i.label}
        </span>
      ))}
    </p>
  );
}

/** A strip of labeled values, each at its natural width, divided by hairlines. */
export function Figures({ children }: { children: ComponentChildren }) {
  return <dl class="figures">{children}</dl>;
}

/**
 * One figure: its label, its value (with what it is `of`, quieter), and a
 * quiet line or a meter under it. `wide` keeps room for a meter.
 */
export function Figure({
  label,
  value,
  of,
  sub,
  meter,
  wide,
}: {
  label: ComponentChildren;
  value: ComponentChildren;
  of?: ComponentChildren;
  sub?: ComponentChildren;
  meter?: { spent: number; given: number; label: string };
  wide?: boolean;
}) {
  return (
    <div class={wide === true ? "figure figure--wide" : "figure"}>
      <dt class="figure__label">{label}</dt>
      <dd class="figure__value">
        {value}
        {filled(of) && <span class="figure__of">{of}</span>}
      </dd>
      {meter && (
        <dd class="figure__meter">
          <MeterBar
            spent={meter.spent}
            given={meter.given}
            label={meter.label}
          />
        </dd>
      )}
      {filled(sub) && <dd class="figure__sub t-num">{sub}</dd>}
    </div>
  );
}
