import type { Clause, Policy } from './types';

const FIGURE =
  /(?:₹|Rs\.?|INR|USD|\$|€|£)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:lakh|crore|million))?|\d+(?:\.\d+)?\s?(?:%|per cent\b)|\b\d+\s(?:\([a-z -]+\)\s)?(?:(?:consecutive|completed|continuous|full)\s)?(?:hours?|days?|weeks?|months?|years?)\b/gi;

export const figures = (text: string): string[] => [...new Set(text.match(FIGURE) ?? [])];

/** Splits text so the UI can mark each amount, percentage and time limit. Odd entries are the figures. */
export function splitFigures(text: string): string[] {
  const parts: string[] = [];
  let at = 0;
  for (const m of text.matchAll(FIGURE)) {
    parts.push(text.slice(at, m.index), m[0]);
    at = m.index + m[0].length;
  }
  return [...parts, text.slice(at)];
}

export interface Wait {
  clause: Clause;
  amount: number;
  unit: 'day' | 'month' | 'year';
}

/** Waiting periods that count from the start of the policy. */
export function waits(policy: Policy): Wait[] {
  return policy.clauses.flatMap((clause) => {
    if (clause.kind !== 'wait') return [];
    const m = `${clause.lead} ${clause.text}`.match(/\b(\d+)\s(?:\([^)]*\)\s)?(?:\w+\s)?(day|month|year)s?\b/i);
    return m ? [{ clause, amount: Number(m[1]), unit: m[2].toLowerCase() as Wait['unit'] }] : [];
  });
}

/** The day cover opens. Month ends clamp: 31 January plus 1 month is the last day of February. */
export function opensOn(start: Date, { amount, unit }: Pick<Wait, 'amount' | 'unit'>): Date {
  if (unit === 'day') return new Date(start.getFullYear(), start.getMonth(), start.getDate() + amount);
  const months = unit === 'year' ? amount * 12 : amount;
  const lastDay = new Date(start.getFullYear(), start.getMonth() + months + 1, 0).getDate();
  return new Date(start.getFullYear(), start.getMonth() + months, Math.min(start.getDate(), lastDay));
}
