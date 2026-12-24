import type { Wait } from '../rag/figures';

// Everything the home page says about the sample policies. A test keeps it true to them.

/** Every clause of the sample health policy in order: g gives, t takes back, n does neither. */
export const CLAUSES = 'nntnnnnnnnnnnngggggggggggggggggtttttttttttttttttttttgtttttttttttttttttggtggtggtn';

/** Its chapters, with how many clauses each has. */
export const CHAPTERS: [string, number][] = [
  ['Intro', 3], ['Definitions', 10], ['What it pays for', 13], ['Extras', 4], ['Limits', 9],
  ['Waiting periods', 13], ['Never paid', 13], ['How to claim', 6], ['Conditions', 9],
];

export const WAITS: (Pick<Wait, 'amount' | 'unit'> & { id: string; name: string })[] = [
  { id: '6.1', name: 'A new illness', amount: 30, unit: 'day' },
  { id: '6.3(a)', name: 'Cataract surgery', amount: 24, unit: 'month' },
  { id: '6.5', name: 'Having a baby', amount: 24, unit: 'month' },
  { id: '6.4', name: 'Joint replacement', amount: 36, unit: 'month' },
  { id: '6.2', name: 'An illness you already had', amount: 36, unit: 'month' },
];

export interface Term { main: string; more?: string; ids: string[] }
/** Topic, the health policy's term, the budget health policy's term. */
export const TERMS: [string, Term, Term][] = [
  ['Room rent', { main: '1% of the sum insured a day', ids: ['5.1'] }, { main: '₹3,000 a day', ids: ['4.1'] }],
  ['Cataract surgery', { main: '₹40,000 per eye', more: 'after 24 months', ids: ['5.2', '6.3(a)'] }, { main: '₹25,000 per eye', more: 'after 12 months', ids: ['4.2', '5.3'] }],
  ['Knee replacement', { main: '₹1,50,000 per joint', more: 'after 36 months', ids: ['5.3', '6.4'] }, { main: '₹1,00,000 per joint', more: 'after 48 months', ids: ['4.6', '5.4'] }],
  ['Having a baby', { main: '₹35,000 to ₹50,000', more: 'after 24 months', ids: ['5.5', '6.5'] }, { main: 'Never paid', ids: ['6.1'] }],
  ['Existing illness', { main: 'After 36 months', ids: ['6.2'] }, { main: 'After 48 months', ids: ['5.2'] }],
  ['Ambulance', { main: '₹2,000 a stay', ids: ['5.4'] }, { main: '₹1,000 a stay', ids: ['4.4'] }],
];
