export interface Sample {
  id: 'health' | 'travel';
  label: string;
  name: string;
  suggestions: string[];
  letter: string;
}

export const SAMPLES: Sample[] = [
  {
    id: 'health',
    label: 'Health policy',
    name: 'Shield Gold Health Policy',
    suggestions: [
      'Can my father get his cataract operated in the first year?',
      'I took a private room that costs 12,000 a night. What happens to my bill?',
      'We are expecting a baby. What will the policy pay?',
      'I have had diabetes for ten years. When will it be covered?',
    ],
    letter:
      'Dear Policyholder,\nWe refer to your claim for bypass surgery in March 2026 under your policy, first issued in January 2019 and renewed every year since.\nOur investigation found that you did not disclose hypertension in your proposal form. Your claim is therefore rejected under clause 9.1 for non-disclosure of a material fact, and no amount is payable.\nRegards,\nClaims Department',
  },
  {
    id: 'travel',
    label: 'Travel policy',
    name: 'Wayfarer Plus Travel Policy',
    suggestions: [
      'I packed my laptop in my suitcase and the airline lost it',
      'I crashed a rented scooter in Bali',
      'I caught covid on holiday and ended up in hospital',
      'My aunt died and I had to cancel',
    ],
    letter:
      'Dear Customer,\nThank you for your claim for hospital treatment in Lisbon. You were admitted with influenza during a declared epidemic.\nUnder clause 9.4 we do not pay for any claim caused by an epidemic. Your claim is declined in full.\nYours sincerely,\nTravel Claims',
  },
];

/** For uploads, where nothing is known about the policy yet. */
export const GENERAL = [
  'What is never covered?',
  'How long do I have to wait before I can claim?',
  'What do I have to pay myself?',
  'How quickly do I have to report a claim?',
];
