import { useEffect, useState } from 'react';
import type { Priority, Role, Stage, Team } from './types';

export function useNow(intervalMs = 30000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0s';
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (totalMinutes > 0) return `${minutes}m`;
  return `${Math.max(0, Math.floor(ms / 1000))}s`;
}

export function formatSeconds(seconds: number): string {
  return formatDuration(seconds * 1000);
}

export function formatResolution(days: number | null | undefined): string {
  if (days == null || !Number.isFinite(days)) return '—';
  if (days <= 0) return '0s';
  if (days >= 0.1) return `${(Math.round(days * 10) / 10).toFixed(1)}d`;
  const hours = days * 24;
  if (hours >= 1) return `${(Math.round(hours * 10) / 10).toFixed(1)}h`;
  const minutes = hours * 60;
  if (minutes >= 1) return `${Math.round(minutes)}m`;
  return `${Math.max(1, Math.round(minutes * 60))}s`;
}

export function formatWhen(value: string | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
}

export function priorityLabel(priority: Priority | string): string {
  return priority.charAt(0).toUpperCase() + priority.slice(1);
}

const CUSTOMER_STATUS: Record<Stage, string> = {
  New: 'Received',
  Backlog: 'In Progress',
  'In Progress': 'In Progress',
  Blocked: 'In Progress',
  Testing: 'In Progress',
  'Ready to Deploy': 'In Progress',
  Deployed: 'In Progress',
  Done: 'Resolved',
};

export function statusLabel(stage: Stage, customer: boolean): string {
  return customer ? CUSTOMER_STATUS[stage] : stage;
}

export function roleLabel(role: Role | string): string {
  switch (role) {
    case 'customer':
      return 'Customer';
    case 'support_qa':
      return 'Support / QA';
    case 'developer':
      return 'Developer';
    case 'admin':
      return 'Admin';
    default:
      return role;
  }
}

/** Seeded accounts store a role in parentheses. The screen shows the person's name. */
export function personName(fullName: string): string {
  return fullName.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, ' ').trim();
}

/** Short team tag shown next to an owner's name. */
export function ownerTag(role?: string | null): string {
  if (role === 'support_qa') return 'supp/qa';
  if (role === 'developer') return 'dev';
  return '';
}

export function ownerDisplay(person?: { fullName: string; role?: string | null } | null): string {
  if (!person) return 'Unassigned';
  const name = personName(person.fullName);
  const tag = ownerTag(person.role);
  return tag ? `${name} (${tag})` : name;
}

export function ownerLabel(ticket: {
  stage: string;
  responsibleTeam?: string;
  assignee?: { fullName: string; role?: string | null } | null;
}): string {
  if (ticket.stage === 'Done') return 'Closed';
  if (ticket.assignee) return ownerDisplay(ticket.assignee);
  return 'Unassigned';
}

export function partyLabel(name: string | null, team: Team | null): string {
  if (name) return personName(name);
  if (team === 'none') return 'Closed';
  return 'Unassigned';
}

export function initials(fullName: string): string {
  const parts = personName(fullName).split(/\s+/).filter((part) => /^[A-Za-z]/.test(part));
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
