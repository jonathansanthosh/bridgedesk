import type { Priority } from '../types';

/** Names shown in the product. The database still stores P0–P3. */
export const PRIORITY_LABELS = ['critical', 'urgent', 'medium', 'low'] as const;
export type PriorityLabel = (typeof PRIORITY_LABELS)[number];

const TO_STORED: Record<PriorityLabel, Priority> = {
  critical: 'P0',
  urgent: 'P1',
  medium: 'P2',
  low: 'P3',
};

const TO_PUBLIC: Record<Priority, PriorityLabel> = {
  P0: 'critical',
  P1: 'urgent',
  P2: 'medium',
  P3: 'low',
};

/** Second-lowest level. New customer requests always start here. */
export const DEFAULT_PRIORITY: Priority = 'P2';

export function toStoredPriority(label: PriorityLabel): Priority {
  return TO_STORED[label];
}

export function toPublicPriority(priority: Priority): PriorityLabel {
  return TO_PUBLIC[priority];
}
