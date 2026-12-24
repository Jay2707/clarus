import type { Wait } from '../rag/figures';

// Everything the home page says about the sample policies. A test keeps it true to them.

export const WAITS: (Pick<Wait, 'amount' | 'unit'> & { id: string; name: string })[] = [
  { id: '6.1', name: 'A new illness', amount: 30, unit: 'day' },
  { id: '6.3(a)', name: 'Cataract surgery', amount: 24, unit: 'month' },
  { id: '6.5', name: 'Having a baby', amount: 24, unit: 'month' },
  { id: '6.4', name: 'Joint replacement', amount: 36, unit: 'month' },
  { id: '6.2', name: 'An illness you already had', amount: 36, unit: 'month' },
];
