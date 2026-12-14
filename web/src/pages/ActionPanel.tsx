import { useEffect, useState } from 'react';
import { ApiError, api } from '../api';
import { ConfirmDialog } from '../components/Bits';
import { personName, priorityLabel } from '../format';
import type { ActionType, Person, Priority, TicketDetail } from '../types';
import { DEFAULT_PRIORITY, PRIORITIES } from '../types';

type ActionResult = { ticket: TicketDetail; spawnedTicketId: string | null };

export function ActionPanel({
  ticket,
  onDone,
}: {
  ticket: TicketDetail;
  onDone: (result: ActionResult) => void;
}) {
  const actions = new Set<ActionType>(ticket.availableActions ?? []);
  const [error, setError] = useState<string | null>(null);
  const [confirmTake, setConfirmTake] = useState(false);
  const [confirmPick, setConfirmPick] = useState(false);
  const [confirmSilence, setConfirmSilence] = useState(false);
  const [confirmSpawn, setConfirmSpawn] = useState(false);
  const [confirmReassign, setConfirmReassign] = useState(false);
  const [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  const [assigneeId, setAssigneeId] = useState('');
  const [priority, setPriority] = useState<Priority>(ticket.priority ?? DEFAULT_PRIORITY);
  const [resolution, setResolution] = useState('');
  const lastCustomer = [...ticket.messages].reverse().find((message) => !message.isInternalNote && message.author.role === 'customer');
  const [followTitle, setFollowTitle] = useState(`Edge case from ${ticket.id}: ${ticket.title}`.slice(0, 200));
  const [followBody, setFollowBody] = useState(lastCustomer?.body || ticket.description);
  const [followPriority, setFollowPriority] = useState<Priority>(ticket.priority ?? DEFAULT_PRIORITY);

  useEffect(() => {
    if (!actions.has('reassign') || !ticket.reassignRole) return;
    void api<{ users: Person[] }>(`/users?role=${ticket.reassignRole}`)
      .then((data) => setPeople(data.users))
      .catch(() => setPeople([]));
  }, [ticket.id, ticket.reassignRole, ticket.stage]);

  async function run(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const result = await api<ActionResult>(`/tickets/${ticket.id}/actions`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onDone(result);
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update the ticket.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  const handledByMove: ActionType[] = [
    'escalate_to_backlog',
    'resolve_directly',
    'mark_blocked',
    'resume',
    'submit_to_testing',
    'qa_review',
    'mark_deployed',
    'confirm_acceptance',
    'reject_fix',
    'mark_resolved',
    'set_developer_brief',
  ];
  const stageMoves = handledByMove.some((action) => actions.has(action) && action !== 'set_developer_brief');
  const panelActions = new Set([...actions].filter((action) => !handledByMove.includes(action)));
  if (panelActions.size === 0) {
    if (stageMoves) return null;
    return <p className="hint">No workflow actions for your role on this stage. The thread is still available.</p>;
  }

  return (
    <div className="stack">
      {error && <div className="banner error" role="alert">{error}</div>}
      {actions.has('claim') && (
        <button className="btn primary" type="button" disabled={busy} onClick={() => setConfirmTake(true)}>Take Ownership</button>
      )}
      {confirmTake && (
        <ConfirmDialog
          title="Take ownership?"
          message={`You will become the owner of ${ticket.id}.`}
          confirmLabel="Take Ownership"
          busy={busy}
          onCancel={() => setConfirmTake(false)}
          onConfirm={() => {
            void run({ type: 'claim' }).then((ok) => { if (ok) setConfirmTake(false); });
          }}
        />
      )}
      {actions.has('pick_up') && (
        <button className="btn primary" type="button" disabled={busy} onClick={() => setConfirmPick(true)}>Pick Up Ticket</button>
      )}
      {confirmPick && (
        <ConfirmDialog
          title="Pick up this ticket?"
          message={`You will own ${ticket.id}, and it will move to In Progress.`}
          confirmLabel="Pick Up Ticket"
          busy={busy}
          onCancel={() => { if (!busy) setConfirmPick(false); }}
          onConfirm={() => {
            void run({ type: 'pick_up' }).then((ok) => { if (ok) setConfirmPick(false); });
          }}
        />
      )}
      {actions.has('set_priority') && (
        <form className="action-block" onSubmit={(event) => { event.preventDefault(); void run({ type: 'set_priority', priority }); }}>
          <label className="field">Priority
            <select value={priority} onChange={(event) => setPriority(event.target.value as Priority)}>
              {PRIORITIES.map((item) => <option key={item} value={item}>{priorityLabel(item)}</option>)}
            </select>
          </label>
          <button className="btn ghost" type="submit" disabled={busy}>Update Priority</button>
        </form>
      )}
      {actions.has('confirm_silence') && (
        <form className="action-block" onSubmit={(event) => { event.preventDefault(); setConfirmSilence(true); }}>
          <p className="hint">The customer acceptance window has elapsed with no rejection. Closing records that silence as acceptance.</p>
          <label className="field">Resolution note
            <textarea value={resolution} onChange={(event) => setResolution(event.target.value)} />
          </label>
          <button className="btn ghost" type="submit" disabled={busy || resolution.trim().length < 10}>Confirm Silence-Window Acceptance</button>
        </form>
      )}
      {confirmSilence && (
        <ConfirmDialog
          title="Move to Done?"
          message={`This closes ${ticket.id} because the customer acceptance window elapsed with no rejection.`}
          confirmLabel="Move to Done"
          busy={busy}
          onCancel={() => { if (!busy) setConfirmSilence(false); }}
          onConfirm={() => {
            void run({ type: 'confirm_silence', resolutionSummary: resolution }).then((ok) => { if (ok) setConfirmSilence(false); });
          }}
        />
      )}
      {actions.has('spawn_followup') && (
        <form
          className="action-block"
          onSubmit={(event) => {
            event.preventDefault();
            setConfirmSpawn(true);
          }}
        >
          <p className="hint">Closes this ticket as Done and opens an In Progress follow-up assigned to the developer who shipped the fix.</p>
          <label className="field">Follow-up title
            <input value={followTitle} onChange={(event) => setFollowTitle(event.target.value)} />
          </label>
          <label className="field">Edge-case summary
            <textarea value={followBody} onChange={(event) => setFollowBody(event.target.value)} />
          </label>
          <label className="field">Priority
            <select value={followPriority} onChange={(event) => setFollowPriority(event.target.value as Priority)}>
              {PRIORITIES.map((item) => <option key={item} value={item}>{priorityLabel(item)}</option>)}
            </select>
          </label>
          <button className="btn primary" type="submit" disabled={busy || followTitle.trim().length < 5 || followBody.trim().length < 15}>
            Close & Spawn Linked Edge-Case Ticket
          </button>
        </form>
      )}
      {confirmSpawn && (
        <ConfirmDialog
          title="Close and open a follow-up?"
          message={`This moves ${ticket.id} to Done and opens a linked ticket for the remaining edge case.`}
          confirmLabel="Close & Spawn"
          busy={busy}
          onCancel={() => { if (!busy) setConfirmSpawn(false); }}
          onConfirm={() => {
            void run({ type: 'spawn_followup', title: followTitle, description: followBody, priority: followPriority }).then((ok) => { if (ok) setConfirmSpawn(false); });
          }}
        />
      )}
      {actions.has('reassign') && (
        <form className="action-block" onSubmit={(event) => { event.preventDefault(); setConfirmReassign(true); }}>
          <label className="field">Reassign within team
            <select aria-label="Reassign" value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)} required>
              <option value="">Choose a teammate</option>
              {people.filter((person) => person.id !== ticket.assignee?.id).map((person) => (
                <option key={person.id} value={person.id}>{personName(person.fullName)}</option>
              ))}
            </select>
          </label>
          <p className="hint">Someone already owns this ticket. Choose another person on the same team.</p>
          <button className="btn ghost" type="submit" disabled={busy || !assigneeId}>Reassign</button>
        </form>
      )}
      {confirmReassign && (
        <ConfirmDialog
          title="Reassign this ticket?"
          message={`${personName(people.find((person) => person.id === assigneeId)?.fullName || 'That teammate')} will become the owner of ${ticket.id}.`}
          confirmLabel="Reassign"
          busy={busy}
          onCancel={() => { if (!busy) setConfirmReassign(false); }}
          onConfirm={() => {
            void run({ type: 'reassign', assigneeId }).then((ok) => { if (ok) setConfirmReassign(false); });
          }}
        />
      )}
    </div>
  );
}
