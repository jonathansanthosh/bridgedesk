import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError, api } from '../api';
import { useAuth } from '../auth';
import { AssigneeFilter } from '../components/AssigneeFilter';
import { ConfirmDialog, Flags, LiveAge } from '../components/Bits';
import { Shell } from '../components/Shell';
import { ownerLabel, personName, priorityLabel } from '../format';
import type { SlaSettings, TicketSummary } from '../types';
import { PRIORITIES, STAGES } from '../types';

export function BoardPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [tickets, setTickets] = useState<TicketSummary[]>([]);
  const [sla, setSla] = useState<SlaSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [confirmPickId, setConfirmPickId] = useState<string | null>(null);

  const request = new URLSearchParams(params);
  request.delete('team');
  request.delete('mine');
  request.delete('assignee');
  const query = request.toString();
  const load = useCallback(async () => {
    try {
      const data = await api<{ tickets: TicketSummary[]; sla: SlaSettings }>(`/tickets?${query}`);
      setTickets(data.tickets);
      setSla(data.sla);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the board.');
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    if (!params.has('team') && !params.has('mine')) return;
    const next = new URLSearchParams(params);
    if (next.get('mine') === '1' && !next.get('assignee')) next.set('assignee', 'me');
    next.delete('team');
    next.delete('mine');
    setParams(next, { replace: true });
  }, [params, setParams]);

  const assignee = params.get('assignee') || (params.get('mine') === '1' ? 'me' : '');
  const visible = useMemo(() => {
    if (!assignee) return tickets;
    const ownerId = assignee === 'me' ? user?.id : assignee;
    return tickets.filter((ticket) => ticket.assignee?.id === ownerId);
  }, [tickets, assignee, user?.id]);
  const boardOwners = useMemo(() => tickets.filter((ticket) => ticket.stage !== 'New'), [tickets]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 15000);
    return () => window.clearInterval(id);
  }, [load]);

  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }

  async function quick(ticketId: string, type: 'claim' | 'pick_up') {
    setBusyId(ticketId);
    setError(null);
    try {
      await api(`/tickets/${ticketId}/actions`, { method: 'POST', body: JSON.stringify({ type }) });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update the ticket.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Shell title="Board">
      {error && <div className="banner error" role="alert">{error}</div>}
      <form className="filters" onSubmit={(event) => event.preventDefault()}>
        <label className="field">Search
          <input value={params.get('q') || ''} onChange={(event) => setFilter('q', event.target.value)} placeholder="ID, title, area" />
        </label>
        <AssigneeFilter value={assignee} onChange={(value) => setFilter('assignee', value)} tickets={boardOwners} excludeId={user?.id ?? ''} />
        <label className="field">Priority
          <select value={params.get('priority') || ''} onChange={(event) => setFilter('priority', event.target.value)}>
            <option value="">All</option>
            {PRIORITIES.map((priority) => <option key={priority} value={priority}>{priorityLabel(priority)}</option>)}
          </select>
        </label>
        <label className="field">SLA status
          <select value={params.get('sla') || ''} onChange={(event) => setFilter('sla', event.target.value)}>
            <option value="">All</option>
            <option value="on_time">On Time</option>
            <option value="at_risk">At Risk</option>
            <option value="late">Late / Breached</option>
          </select>
        </label>
      </form>
      {sla && (
        <p className="legend">
          Resolution SLA {sla.maxTotalResolutionDays} days. Stage limits: testing {sla.maxTestingDays}d, in progress {sla.maxInProgressDays}d, blocked {sla.maxBlockedDays}d. Failed test suites breach at {sla.maxFailedTestSuites} or more.
          At risk starts {sla.resolutionAtRiskDays} days before the {sla.maxTotalResolutionDays}-day resolution limit. New requests stay in the inbox until someone takes ownership. Scroll sideways for the other stages.
        </p>
      )}
      {loading ? <p className="hint">Loading tickets…</p> : (
        <div className="board-scroll">
          {STAGES.filter((stage) => stage !== 'New').map((stage) => {
            const cards = visible.filter((ticket) => ticket.stage === stage);
            return (
              <section className="column" key={stage} aria-label={stage}>
                <header className="column-head">
                  <span className="stage" data-stage={stage}>{stage}</span>
                  <span className="column-count">{cards.length}</span>
                </header>
                <div className="column-body">
                  {cards.length === 0 && <p className="empty-col">No tickets</p>}
                  {cards.map((ticket) => (
                    <article key={ticket.id} className={`k-card ${ticket.priority ?? ''}`}>
                      <Link to={`/tickets/${ticket.id}`}>
                        <div className="k-top">
                          <span className="mono">{ticket.id}</span>
                          {ticket.priority && <span className={`prio ${ticket.priority}`}>{priorityLabel(ticket.priority)}</span>}
                        </div>
                        <h3>{ticket.title}</h3>
                        <div className="k-flags"><Flags status={ticket.sla?.status} flags={ticket.sla?.flags} /></div>
                        {stage === 'Blocked' && ticket.blockedReason && <p className="reason">{ticket.blockedReason}</p>}
                        <div className="k-foot">
                          <span>{ownerLabel(ticket)}</span>
                          {ticket.stageEnteredAt && <LiveAge from={ticket.stageEnteredAt} />}
                        </div>
                        <div className="k-sub">{ticket.customer ? personName(ticket.customer.fullName) : 'Unknown'} · {ticket.productType || 'No product name'} · {ticket.productArea}</div>
                      </Link>
                      {ticket.availableActions?.includes('pick_up') && (
                        <button className="btn primary small" type="button" disabled={busyId === ticket.id} onClick={() => setConfirmPickId(ticket.id)}>
                          Pick Up Ticket
                        </button>
                      )}
                      {ticket.availableActions?.includes('claim') && (
                        <button className="btn primary small" type="button" disabled={busyId === ticket.id} onClick={() => setConfirmId(ticket.id)}>
                          Take Ownership
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {confirmPickId && (
        <ConfirmDialog
          title="Pick up this ticket?"
          message={`You will own ${confirmPickId}, and it will move to In Progress.`}
          confirmLabel="Pick Up Ticket"
          busy={busyId === confirmPickId}
          onCancel={() => { if (busyId !== confirmPickId) setConfirmPickId(null); }}
          onConfirm={() => {
            void quick(confirmPickId, 'pick_up').finally(() => setConfirmPickId(null));
          }}
        />
      )}
      {confirmId && (
        <ConfirmDialog
          title="Take ownership?"
          message={`You will become the owner of ${confirmId}.`}
          confirmLabel="Take Ownership"
          busy={busyId === confirmId}
          onCancel={() => setConfirmId(null)}
          onConfirm={() => {
            void quick(confirmId, 'claim').finally(() => setConfirmId(null));
          }}
        />
      )}
    </Shell>
  );
}
