export const PASSWORD = 'Password123!';

export const ACCOUNTS = {
  alex: { name: 'Alex Rivera', email: 'customer@demo.io', role: 'customer', home: '/crm' },
  sam: { name: 'Sam Patel', email: 'support@demo.io', role: 'support_qa', home: '/crm' },
  jordan: { name: 'Jordan Lee', email: 'qa@demo.io', role: 'support_qa', home: '/crm' },
  riley: { name: 'Riley Chen', email: 'dev@demo.io', role: 'developer', home: '/board' },
  casey: { name: 'Casey Brooks', email: 'dev2@demo.io', role: 'developer', home: '/board' },
  taylor: { name: 'Taylor Morgan', email: 'admin@demo.io', role: 'admin', home: '/dashboard' },
} as const;

export type AccountKey = keyof typeof ACCOUNTS;
