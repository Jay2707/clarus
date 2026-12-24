export interface Sample {
  id: 'health' | 'essential' | 'travel';
  type: 'health' | 'travel';
  label: string;
  name: string;
  suggestions: string[];
  letter: string;
}

export const SAMPLES: Sample[] = [
  {
    id: 'health',
    type: 'health',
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
    id: 'essential',
    type: 'health',
    label: 'Budget health policy',
    name: 'Harbour Essential Health Policy',
    suggestions: [
      'Can my mother get her cataract operated in the first year?',
      'We are expecting a baby. What will the policy pay?',
      'What share of the bill do I pay myself?',
      'I have had diabetes for ten years. When will it be covered?',
    ],
    letter:
      'Dear Customer,\nWe refer to your claim for kidney stone surgery, fourteen months after your first policy began.\nStones in the kidney are subject to a waiting period under clause 5.3. Your claim is declined.\nClaims Team',
  },
  {
    id: 'travel',
    type: 'travel',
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

/** What people compare health policies on. Each is asked of both policies. */
export const TOPICS = [
  { name: 'Room rent', q: 'How much room rent will the policy pay per day?' },
  { name: 'Existing illness', q: 'I have had diabetes for ten years. When will it be covered?' },
  { name: 'Cataract surgery', q: 'Is cataract surgery covered, how much and when?' },
  { name: 'Knee replacement', q: 'Is knee replacement covered, how much and when?' },
  { name: 'Having a baby', q: 'Are pregnancy and childbirth covered?' },
  { name: 'Your share', q: 'What percentage of the claim must I bear as co-payment?' },
  { name: 'Ambulance', q: 'What is the limit for a road ambulance?' },
];
