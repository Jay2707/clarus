import type { Kind } from './types';

/** "Accident means...", with or without quotation marks. Group 1 is the term. */
export const DEFINES = /^["“‘']?([A-Z][^"”’'.;:]{2,60}?)["”’']?\s+(?:means?|shall mean|is defined as|refers? to)\b/;

const INSURER = '(?:we|the company|the insurer|insurer|company)';
const REFUSES = new RegExp(
  [
    String.raw`\b(?:will|shall|does|do|is|are|was|be)\s+(?:not|never)\s+(?:be\s+)?(?:pay|payable|cover|covered|liable|included|indemnify|reimburse|reimbursed|available|admissible|entitled)\b`,
    String.raw`\b(?:not|never)\s+(?:covered|payable|admissible)\b`,
    String.raw`\b(?:is|are|be|stands?) excluded\b`,
    String.raw`\bno (?:claim|cover|benefit|payment|liability)\b`,
  ].join('|'),
  'i',
);
const WAITS =
  /\b(?:until|unless|till)\b[^.]{0,60}\b\d+\s+(?:\([a-z ]+\)\s+)?(?:\w+\s+)?(?:days|months|years)|\b(?:within|during|in) the first \d+\s+(?:days|months|years)|\bwithin \d+ days from (?:the )?first policy|\bwaiting periods?\b.*\bstart again\b|\bexpiry of \d+/i;
const CAPS = new RegExp(
  String.raw`\blimited to\b|\bsubject to (?:a |the )?(?:limit|maximum|sub-?limit)|\bnot exceed(?:ing)?\b|\bthe most we will pay\b|\bco-?pay(?:ment)?\b|\bdeductible\b|\b(?:an?|the) excess\b|\b(?:you|the insured(?: person)?) (?:must|shall|will) bear\b|\b${INSURER} (?:will|shall|may) (?:deduct|reduce|limit)\b|\bonly (?:if|up to|while|our share)\b|\bmaximum liability\b`,
  'i',
);
const OBLIGES =
  /\b(?:you|the (?:policy\s?holder|insured(?: person)?|claimant)) (?:must|shall|should|is required to|are required to)\b|\bmust be (?:sent|given|notified|submitted|intimated)\b|\b(?:void|forfeited)\b|\b(?:shall|must|should) (?:notify|intimate|submit|give notice)\b|\bpolicy (?:ends|will end|shall terminate)\b/i;
const GIVES = new RegExp(
  String.raw`\b${INSURER} (?:will|shall|undertakes to) (?:also )?(?:pay|cover|refund|restore|increase|extend|arrange|settle|reimburse|indemnify|provide|compensate)\b|\b(?:is|are|will be|shall be) (?:also )?(?:covered|payable|reimbursed)\b|\byou may (?:cancel|return|choose|abandon|claim)\b`,
  'i',
);
/** A clause that opens with the promise itself: "We will pay up to $400 for..." */
const PROMISES = new RegExp(String.raw`^${INSURER} (?:will|shall) (?:pay|cover|refund|restore|settle|reimburse|indemnify)\b`, 'i');

const SECTIONS: [RegExp, Kind][] = [
  [/definition|meaning|interpretation/i, 'definition'],
  [/waiting period/i, 'wait'],
  [/exclusion|exception|excluded|never pay|not (?:pay|cover)/i, 'exclusion'],
  [/\blimits?\b|sub-?limit|co-?pay|deductible/i, 'limit'],
];

/** The first sentence sets what a clause does. Later sentences usually qualify it. */
export function classify(section: string, lead: string, text: string, title = ''): Kind {
  const opening = `${lead} ${text.match(/^.*?[.;:](?=\s|$)/s)?.[0] ?? text}`.trim();
  const first = lead || opening;

  if (WAITS.test(opening) && (REFUSES.test(opening) || /waiting|pre-?existing/i.test(`${opening} ${section} ${title}`))) return 'wait';
  if (DEFINES.test(text) || /^definition/i.test(section.replace(/^[\d.]+ /, ''))) return 'definition';
  if (/excl(?:usion)?[\s-]?\d+/i.test(`${title} ${text.slice(0, 80)}`)) return 'exclusion';
  if (/\bwe will (?:not (?:refuse|contest)|reduce the waiting)\b/i.test(opening)) return 'grant';
  if (REFUSES.test(first) || REFUSES.test(title)) return 'exclusion';
  if (PROMISES.test(first) && !/\bonly\b/i.test(first)) return CAPS.test(text) && /limit|co-?pay/i.test(`${title} ${section}`) ? 'limit' : 'grant';
  const named = SECTIONS.find(([pattern]) => pattern.test(title)) ?? SECTIONS.find(([pattern]) => pattern.test(section));
  if (named?.[1] === 'exclusion') return 'exclusion';
  if (REFUSES.test(opening)) return 'exclusion';
  if (CAPS.test(opening)) return 'limit';
  if (OBLIGES.test(opening)) return 'duty';
  if (GIVES.test(opening)) return 'grant';
  return named?.[1] ?? (REFUSES.test(text) ? 'exclusion' : 'info');
}
