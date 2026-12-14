import type { ActionType, Role, Stage } from '../types';

export interface ActionUser {
  id: string;
  role: Role;
}

export interface ActionTicket {
  stage: Stage;
  assignee_id: string | null;
}

export function reassignPool(stage: Stage): 'support_qa' | 'developer' | null {
  if (stage === 'New' || stage === 'Testing' || stage === 'Deployed') return 'support_qa';
  if (stage === 'In Progress' || stage === 'Blocked' || stage === 'Ready to Deploy') return 'developer';
  return null;
}

export function withDevelopment(stage: Stage): boolean {
  return stage === 'Backlog' || stage === 'In Progress' || stage === 'Blocked' || stage === 'Ready to Deploy';
}

export function availableActions(
  user: ActionUser,
  ticket: ActionTicket,
  opts: { acceptanceWindowElapsed: boolean; hasFixDeveloper: boolean },
): ActionType[] {
  if (ticket.stage === 'Done' || user.role === 'customer' || user.role === 'admin') return [];

  const actions: ActionType[] = [];
  const mine = ticket.assignee_id === user.id;
  const unassigned = ticket.assignee_id == null;

  if (user.role === 'support_qa') {
    actions.push('mark_resolved', 'set_priority');
    if (ticket.stage === 'New' || ticket.stage === 'Testing' || ticket.stage === 'Deployed') {
      if (unassigned) actions.push('claim');
      else actions.push('reassign');
      if (mine && ticket.stage === 'New') actions.push('escalate_to_backlog', 'resolve_directly');
      if (mine && ticket.stage === 'Testing' && opts.hasFixDeveloper) actions.push('qa_review');
      if (mine && ticket.stage === 'Deployed') {
        actions.push('confirm_acceptance');
        if (opts.acceptanceWindowElapsed) actions.push('confirm_silence');
        if (opts.hasFixDeveloper) actions.push('reject_fix', 'spawn_followup');
      }
    }
    if (withDevelopment(ticket.stage)) actions.push('set_developer_brief');
  }

  if (user.role === 'developer') {
    if (ticket.stage === 'Backlog' && unassigned) actions.push('pick_up');
    const owned = ticket.stage === 'In Progress' || ticket.stage === 'Blocked' || ticket.stage === 'Ready to Deploy';
    if (owned && !unassigned) {
      actions.push('reassign');
      if (mine && ticket.stage === 'In Progress') actions.push('mark_blocked', 'submit_to_testing');
      if (mine && ticket.stage === 'Blocked') actions.push('resume');
      if (mine && ticket.stage === 'Ready to Deploy') actions.push('mark_deployed');
    }
  }

  return actions;
}
