import type { ComponentChildren } from 'preact';

/**
 * Spend against what was given: the spent part in the accent and, while an
 * agent runs, what it has handed to its reports as a lighter reserve. The
 * legend appears only when the reserve does, since one color needs no key.
 */
export function Meter({ label, value, spent, given, reserve = 0, legend }: {
  label: ComponentChildren;
  value: ComponentChildren;
  spent: number;
  given: number;
  reserve?: number;
  legend?: { spent: string; reserve: string };
}) {
  const total = given > 0 ? given : 1;
  const share = (n: number) => Math.max(0, Math.min(100, (n / total) * 100));
  const spentShare = share(spent);
  const reserveShare = Math.min(100 - spentShare, share(reserve));
  return (
    <div class="meter">
      <div class="meter__head">
        <span class="meter__label">{label}</span>
        <span class="meter__value">{value}</span>
      </div>
      <div class="meter__track" role="meter" aria-valuemin={0} aria-valuemax={total} aria-valuenow={spent} aria-label={typeof label === 'string' ? label : undefined}>
        <span class="meter__fill" style={{ '--share': spentShare }} />
        {reserveShare > 0 && <span class="meter__reserve" style={{ '--share': reserveShare }} />}
      </div>
      {legend && reserve > 0 && (
        <div class="meter__legend">
          <span class="meter__key">{legend.spent}</span>
          <span class="meter__key meter__key--reserve">{legend.reserve}</span>
        </div>
      )}
    </div>
  );
}
