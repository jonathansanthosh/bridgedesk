import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ApiError, api } from '../api';
import { useAuth } from '../auth';
import { Flags, LiveAge, OwnerAvatar, Thread, Timeline } from '../components/Bits';
import { BriefFields, briefReady } from '../components/BriefFields';
import { FixDocFields, fixDocReady, type FixDocDraft } from '../components/FixDocFields';
import { QaResultList } from '../components/QaResultList';
import { Shell } from '../components/Shell';
import { formatWhen, ownerDisplay, ownerLabel, personName, priorityLabel } from '../format';
import type { FixDocument, TicketDetail } from '../types';
import { ActionPanel } from './ActionPanel';
import { StatusMove } from './StatusMove';

export function TicketPage({ surface }: { surface: 'crm' | 'workspace' }) {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [spawned, setSpawned] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [internal, setInternal] = useState(user?.role === 'developer');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [workflowTab, setWorkflowTab] = useState<'main' | 'docs' | 'history'>('main');
  const [openDocId, setOpenDocId] = useState<string | null>(null);
  const [editingDoc, setEditingDoc] = useState(false);
  const [docDraft, setDocDraft] = useState<FixDocDraft>({ background: '', context: '', stepsToTest: '', acceptanceCriteria: '' });
  const [docError, setDocError] = useState<string | null>(null);
  const [docBusy, setDocBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<{ ticket: TicketDetail }>(`/tickets/${id}`);
      setTicket(data.ticket);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the ticket.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setWorkflowTab('main');
    setOpenDocId(null);
    setEditingDoc(false);
  }, [id]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 12000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (!user) return null;
  if (user.role === 'customer' && surface === 'workspace') return <Navigate to={`/crm/${id}`} replace />;

  const back = user.role === 'customer' || surface === 'crm' ? '/crm' : '/board';
  const backLabel = user.role === 'customer' ? 'My requests' : back === '/crm' ? 'Inbox' : 'Board';
  const staff = user.role !== 'customer';
  const developer = user.role === 'developer';
  const closed = ticket?.stage === 'Done' || ticket?.customerStatus === 'Resolved';

  async function sendReply() {
    setSending(true);
    setError(null);
    try {
      const data = await api<{ ticket: TicketDetail }>(`/tickets/${id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: reply, isInternalNote: developer ? true : staff ? internal : false }),
      });
      setTicket(data.ticket);
      setReply('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the reply.');
    } finally {
      setSending(false);
    }
  }

  return (
    <Shell title={ticket ? ticket.id : 'Ticket'}>
      <p><Link to={back}>← {backLabel}</Link></p>
      {loading && <p className="hint">Loading ticket…</p>}
      {error && <div className="banner error" role="alert">{error}</div>}
      {notice && <div className="banner ok">{notice}</div>}
      {spawned && (
        <div className="banner ok">
          Opened linked ticket <Link to={`/tickets/${spawned}`}>{spawned}</Link>.
        </div>
      )}
      {ticket && !staff && (
        <>
          <section className="status-banner pane">
            <h2 className="ticket-title">{ticket.title}</h2>
            <p>{ticket.publicStatus}</p>
            <div className="meta">
              <span className="mono">{ticket.id}</span>
              <span className="stage" data-stage={ticket.customerStatus}>{ticket.customerStatus}</span>
              <span>Product: {ticket.productType || 'Not set'}</span>
              <span>Section: {ticket.productArea}</span>
            </div>
            {ticket.resolutionSummary && <p><strong>Resolution. </strong>{ticket.resolutionSummary}</p>}
            <Related ticket={ticket} staff={false} />
          </section>
          <section className="pane">
            <h2>Conversation</h2>
            <Thread description={ticket.description} messages={ticket.messages} openedAt={ticket.createdAt} customerView />
            {closed ? <p className="hint">This ticket is closed.</p> : (
              <form className="composer" onSubmit={(event) => { event.preventDefault(); void sendReply(); }}>
                <label className="field">Reply
                  <textarea value={reply} onChange={(event) => setReply(event.target.value)} />
                </label>
                <button className="btn primary" type="submit" disabled={sending || !reply.trim()}>Send reply</button>
              </form>
            )}
          </section>
        </>
      )}
      {ticket && staff && (
        <>
          <div className="meta">
            <span className="mono">{ticket.id}</span>
            {ticket.priority && <span className={`prio ${ticket.priority}`}>{priorityLabel(ticket.priority)}</span>}
            <span className="stage" data-stage={ticket.stage}>{ticket.stage}</span>
            <span>Product: {ticket.productType || 'Not set'}</span>
            <span>Section: {ticket.productArea}</span>
            <Flags status={ticket.sla?.status} flags={ticket.sla?.flags} />
          </div>
          <h2 className="ticket-title">{ticket.title}</h2>
          <div className="timers">
            <span>Customer sees: {ticket.publicStatus}</span>
            {ticket.stageEnteredAt && <LiveAge from={ticket.stageEnteredAt} prefix="In this stage for " />}
            {ticket.ownershipStartedAt && <span>{ownerLabel(ticket)} · <LiveAge from={ticket.ownershipStartedAt} prefix="held " /></span>}
          </div>
          {ticket.stage !== 'New' && (
            <DeveloperBrief
              ticket={ticket}
              canEdit={user.role === 'support_qa' && (ticket.availableActions ?? []).includes('set_developer_brief')}
              onSaved={(next) => {
                setTicket(next);
                setNotice('Developer brief saved.');
              }}
            />
          )}
          <div className="workspace" style={{ marginTop: 14 }}>
            <section className="pane">
              <h2>Conversation</h2>
              <dl className="contact-card">
                <div><dt>Name</dt><dd>{ticket.customer ? personName(ticket.customer.fullName) : 'Unknown'}</dd></div>
                <div><dt>Company</dt><dd>{ticket.customer?.companyName || 'Not set'}</dd></div>
                <div><dt>Role</dt><dd>{ticket.customer?.companyRole || 'Not set'}</dd></div>
                <div><dt>Email</dt><dd>{ticket.customer?.email || 'Not set'}</dd></div>
                <div><dt>Product name</dt><dd>{ticket.productType || 'Not set'}</dd></div>
                <div><dt>Product section</dt><dd>{ticket.productArea}</dd></div>
              </dl>
              <Related ticket={ticket} staff />
              {ticket.stage === 'Blocked' && ticket.blockedReason && (
                <div className="callout" style={{ marginTop: 12 }}>
                  <strong>Blocked</strong>
                  <p>{ticket.blockedReason}</p>
                </div>
              )}
              <Thread description={ticket.description} messages={ticket.messages} openedAt={ticket.createdAt} />
              {closed ? <p className="hint">This ticket is closed and read-only.</p> : user.role === 'admin' ? (
                <p className="hint">Replies to the customer stay with support.</p>
              ) : developer ? (
                <form className="composer" onSubmit={(event) => { event.preventDefault(); void sendReply(); }}>
                  <label className="field">Internal note
                    <textarea value={reply} onChange={(event) => setReply(event.target.value)} />
                  </label>
                  <p className="hint">Only support can see this. The customer cannot.</p>
                  <button className="btn primary" type="submit" disabled={sending || !reply.trim()}>Add internal note</button>
                </form>
              ) : (
                <form className="composer" onSubmit={(event) => { event.preventDefault(); void sendReply(); }}>
                  <label className="field">Reply
                    <textarea value={reply} onChange={(event) => setReply(event.target.value)} />
                  </label>
                  <label className="check">
                    <input type="checkbox" checked={internal} onChange={(event) => setInternal(event.target.checked)} />
                    Internal note
                  </label>
                  <button className="btn primary" type="submit" disabled={sending || !reply.trim()}>Send</button>
                </form>
              )}
            </section>
            <aside className="pane stack">
              <div className="workflow-head">
                <h2>Workflow</h2>
                <StatusMove
                  ticket={ticket}
                  onDone={(result) => {
                    setTicket(result.ticket);
                    setNotice('Ticket updated.');
                    if (result.spawnedTicketId) setSpawned(result.spawnedTicketId);
                  }}
                />
              </div>
              <div className="subtabs" role="tablist" aria-label="Workflow">
                <button type="button" role="tab" aria-selected={workflowTab === 'main'} onClick={() => setWorkflowTab('main')}>Main</button>
                <button type="button" role="tab" aria-selected={workflowTab === 'docs'} onClick={() => setWorkflowTab('docs')}>Fix Docs</button>
                <button type="button" role="tab" aria-selected={workflowTab === 'history'} onClick={() => setWorkflowTab('history')}>History</button>
              </div>
              {workflowTab === 'main' && (
                <>
                  <div className="owner-head">
                    <OwnerAvatar name={ticket.assignee?.fullName} role={ticket.assignee?.role} />
                    <p>Owner: {ownerLabel(ticket)}</p>
                    {ticket.pickedUpAt && <p className="hint">Picked up on {formatWhen(ticket.pickedUpAt)}</p>}
                  </div>
                  {ticket.deploymentNotes && <p><strong>Deployment. </strong>{ticket.deploymentNotes}</p>}
                  {ticket.resolutionSummary && <p><strong>Resolution. </strong>{ticket.resolutionSummary}</p>}
                  <ActionPanel
                    key={`${ticket.id}:${ticket.stage}:main`}
                    ticket={ticket}
                    onDone={(result) => {
                      setTicket(result.ticket);
                      setNotice('Ticket updated.');
                      if (result.spawnedTicketId) setSpawned(result.spawnedTicketId);
                    }}
                  />
                </>
              )}
              {workflowTab === 'docs' && (
                <FixDocList
                  ticket={ticket}
                  userId={user.id}
                  canEditRole={user.role === 'developer'}
                  openDocId={openDocId}
                  editing={editingDoc}
                  draft={docDraft}
                  error={docError}
                  busy={docBusy}
                  onOpen={(doc) => {
                    setOpenDocId(doc.id);
                    setEditingDoc(false);
                    setDocError(null);
                    setDocDraft({
                      background: doc.background,
                      context: doc.context,
                      stepsToTest: doc.stepsToTest,
                      acceptanceCriteria: doc.acceptanceCriteria,
                    });
                  }}
                  onClose={() => {
                    if (docBusy) return;
                    setOpenDocId(null);
                    setEditingDoc(false);
                    setDocError(null);
                  }}
                  onEdit={() => setEditingDoc(true)}
                  onCancelEdit={() => {
                    const current = ticket.fixDocuments?.find((doc) => doc.id === openDocId);
                    if (current) {
                      setDocDraft({
                        background: current.background,
                        context: current.context,
                        stepsToTest: current.stepsToTest,
                        acceptanceCriteria: current.acceptanceCriteria,
                      });
                    }
                    setEditingDoc(false);
                    setDocError(null);
                  }}
                  onDraft={setDocDraft}
                  onSave={async () => {
                    if (!openDocId) return;
                    setDocBusy(true);
                    setDocError(null);
                    try {
                      const data = await api<{ ticket: TicketDetail }>(`/tickets/${ticket.id}/actions`, {
                        method: 'POST',
                        body: JSON.stringify({
                          type: 'update_fix_document',
                          documentId: openDocId,
                          background: docDraft.background.trim(),
                          context: docDraft.context.trim(),
                          stepsToTest: docDraft.stepsToTest.trim(),
                          acceptanceCriteria: docDraft.acceptanceCriteria.trim(),
                        }),
                      });
                      setTicket(data.ticket);
                      setEditingDoc(false);
                      setNotice('Fix document saved.');
                    } catch (err) {
                      setDocError(err instanceof ApiError ? err.message : 'Could not save the fix document.');
                    } finally {
                      setDocBusy(false);
                    }
                  }}
                />
              )}
              {workflowTab === 'history' && user && (
                <QaResultList
                  ticket={ticket}
                  userId={user.id}
                  canEditRole={user.role === 'support_qa'}
                  onSaved={(next) => { setTicket(next); setNotice('QA result saved.'); }}
                />
              )}
            </aside>
          </div>
          <section className="pane" style={{ marginTop: 14 }}>
            <h2>Ownership & stage timeline</h2>
            <Timeline events={ticket.history ?? []} />
          </section>
        </>
      )}
    </Shell>
  );
}

function DeveloperBrief({
  ticket,
  canEdit,
  onSaved,
}: {
  ticket: TicketDetail;
  canEdit: boolean;
  onSaved: (ticket: TicketDetail) => void;
}) {
  const filled = Boolean(ticket.productType && ticket.whatWentWrong && ticket.stepsToReproduce);
  const [productType, setProductType] = useState(ticket.productType ?? '');
  const [whatWentWrong, setWhatWentWrong] = useState(ticket.whatWentWrong ?? '');
  const [steps, setSteps] = useState(ticket.stepsToReproduce ?? '');
  const [editing, setEditing] = useState(!filled && canEdit);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setProductType(ticket.productType ?? '');
    setWhatWentWrong(ticket.whatWentWrong ?? '');
    setSteps(ticket.stepsToReproduce ?? '');
    setEditing(!(ticket.productType && ticket.whatWentWrong && ticket.stepsToReproduce) && canEdit);
    setSaveError(null);
  }, [ticket.id, ticket.productType, ticket.whatWentWrong, ticket.stepsToReproduce, canEdit]);

  async function save() {
    setBusy(true);
    setSaveError(null);
    try {
      const result = await api<{ ticket: TicketDetail }>(`/tickets/${ticket.id}/actions`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'set_developer_brief',
          productType: productType.trim(),
          whatWentWrong: whatWentWrong.trim(),
          stepsToReproduce: steps.trim(),
        }),
      });
      onSaved(result.ticket);
      setEditing(false);
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Could not save the developer brief.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="pane dev-brief">
      <h2>For the developer team</h2>
      <p className="hint">Support writes this when escalating the ticket. The customer does not see what went wrong or the steps.</p>
      {editing && canEdit ? (
        <form className="stack" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <BriefFields
            productType={productType}
            whatWentWrong={whatWentWrong}
            stepsToReproduce={steps}
            productSection={ticket.productArea}
            onProductType={setProductType}
            onWhatWentWrong={setWhatWentWrong}
            onSteps={setSteps}
          />
          {saveError && <div className="banner error" role="alert">{saveError}</div>}
          <div className="row">
            <button className="btn primary" type="submit" disabled={busy || !briefReady(productType, whatWentWrong, steps)}>Save brief</button>
            {filled && (
              <button className="btn ghost" type="button" disabled={busy} onClick={() => {
                setEditing(false);
                setProductType(ticket.productType ?? '');
                setWhatWentWrong(ticket.whatWentWrong ?? '');
                setSteps(ticket.stepsToReproduce ?? '');
                setSaveError(null);
              }}>
                Cancel
              </button>
            )}
          </div>
        </form>
      ) : (
        <>
          <p><strong>Product name: </strong>{ticket.productType || 'Not set'}</p>
          <p><strong>Product section: </strong>{ticket.productArea}</p>
          <p><strong>What went wrong:</strong></p>
          <p className="brief-body">{ticket.whatWentWrong || 'Not written yet.'}</p>
          <p><strong>Steps to reproduce:</strong></p>
          <p className="brief-body">{ticket.stepsToReproduce || 'Not written yet.'}</p>
          {canEdit && <button className="btn ghost" type="button" onClick={() => setEditing(true)}>Edit brief</button>}
        </>
      )}
    </section>
  );
}

function FixDocList({
  ticket,
  userId,
  canEditRole,
  openDocId,
  editing,
  draft,
  error,
  busy,
  onOpen,
  onClose,
  onEdit,
  onCancelEdit,
  onDraft,
  onSave,
}: {
  ticket: TicketDetail;
  userId: string;
  canEditRole: boolean;
  openDocId: string | null;
  editing: boolean;
  draft: FixDocDraft;
  error: string | null;
  busy: boolean;
  onOpen: (doc: FixDocument) => void;
  onClose: () => void;
  onEdit: () => void;
  onCancelEdit: () => void;
  onDraft: (next: FixDocDraft) => void;
  onSave: () => void;
}) {
  const docs = [...(ticket.fixDocuments ?? [])].sort((a, b) => b.version - a.version);
  const open = docs.find((doc) => doc.id === openDocId) ?? null;
  const canEdit = Boolean(open && canEditRole && open.author?.id === userId && ticket.stage !== 'Done');
  const edited = open != null && open.updatedAt !== open.createdAt;
  return (
    <div>
      <h3>Fix documentation</h3>
      <p className="hint">Each handoff into Testing saves a new version. The newest is listed first.</p>
      {docs.length === 0 && <p className="hint">No fix documentation yet.</p>}
      <div className="fix-doc-list">
        {docs.map((doc) => (
          <button key={doc.id} className="btn ghost" type="button" onClick={() => onOpen(doc)}>Show Docs v{doc.version}</button>
        ))}
      </div>
      {open && (
        <div className="modal-backdrop" onClick={onClose}>
          <div className="modal doc" role="dialog" aria-modal="true" aria-labelledby="fix-doc-title" onClick={(event) => event.stopPropagation()}>
            <h2 id="fix-doc-title">Fix documentation v{open.version}</h2>
            <p>Written by {open.author ? ownerDisplay(open.author) : 'Unknown (dev)'}</p>
            <p className="hint">Created {formatWhen(open.createdAt)}{edited ? ` · Edited ${formatWhen(open.updatedAt)}` : ''}</p>
            {editing ? (
              <>
                <FixDocFields value={draft} onChange={onDraft} />
                {error && <div className="banner error" role="alert">{error}</div>}
                <div className="row">
                  <button className="btn ghost" type="button" disabled={busy} onClick={onCancelEdit}>Cancel</button>
                  <button className="btn primary" type="button" disabled={busy || !fixDocReady(draft)} onClick={onSave}>{busy ? 'Saving…' : 'Save'}</button>
                </div>
              </>
            ) : (
              <>
                <section className="doc-section"><h3>Background</h3><p>{open.background}</p></section>
                <section className="doc-section"><h3>Context</h3><p>{open.context}</p></section>
                <section className="doc-section"><h3>Steps to test</h3><p>{open.stepsToTest}</p></section>
                <section className="doc-section"><h3>Suggested acceptance criteria</h3><p>{open.acceptanceCriteria}</p></section>
                <div className="row">
                  {canEdit && <button className="btn ghost" type="button" onClick={onEdit}>Edit</button>}
                  <button className="btn primary" type="button" onClick={onClose}>Close</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Related({ ticket, staff }: { ticket: TicketDetail; staff: boolean }) {
  if (!ticket.parent && ticket.children.length === 0) return null;
  return (
    <div className="related">
      {ticket.parent && (
        <Link to={staff ? `/tickets/${ticket.parent.id}` : `/crm/${ticket.parent.id}`}>
          Linked follow-up of {ticket.parent.id}: {ticket.parent.title}
        </Link>
      )}
      {ticket.children.map((child) => (
        <Link key={child.id} to={staff ? `/tickets/${child.id}` : `/crm/${child.id}`}>
          Follow-up {child.id}: {child.title}
        </Link>
      ))}
    </div>
  );
}
