import { useState } from 'react';
import { ApiError, api } from '../api';
import { formatWhen, ownerDisplay } from '../format';
import type { QaResult, TicketDetail } from '../types';
import { QaResultFields, casesPayload, emptyQaCase, qaResultReady, selectableFixDocs, suiteNeedsFollowUp, type QaCaseDraft, type SuiteResult } from './QaResultFields';

function overallClass(result: SuiteResult): string {
  if (result === 'PASS') return 'flag ok';
  if (result === 'UNCERTAIN') return 'flag risk';
  return 'flag';
}

function draftsFrom(result: QaResult): QaCaseDraft[] {
  return result.cases.map((item) => ({
    majorNumber: String(item.majorNumber),
    minorNumber: String(item.minorNumber),
    title: item.title,
    testingSteps: item.testingSteps,
    acceptanceCriteria: item.acceptanceCriteria,
    actualResult: item.actualResult,
    evaluation: item.evaluation,
    note: item.note ?? '',
  }));
}

export function QaResultList({
  ticket,
  userId,
  canEditRole,
  onSaved,
}: {
  ticket: TicketDetail;
  userId: string;
  canEditRole: boolean;
  onSaved: (ticket: TicketDetail) => void;
}) {
  const results = [...(ticket.qaResults ?? [])].sort((a, b) => b.version - a.version);
  const failed = results.filter((result) => result.overallResult === 'FAIL').length;
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [summary, setSummary] = useState('');
  const [nextSteps, setNextSteps] = useState('');
  const [overall, setOverall] = useState<'' | SuiteResult>('');
  const [fixDocumentId, setFixDocumentId] = useState('');
  const [cases, setCases] = useState<QaCaseDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const open = results.find((result) => result.id === openId) ?? null;
  const canEdit = Boolean(open && canEditRole && open.tester?.id === userId && ticket.stage !== 'Done');

  function show(result: QaResult) {
    setOpenId(result.id);
    setEditing(false);
    setError(null);
    setSummary(result.overallSummary);
    setNextSteps(result.nextSteps ?? '');
    setOverall(result.overallResult);
    setFixDocumentId(result.fixDocumentId);
    setCases(draftsFrom(result));
  }

  function close() {
    if (busy) return;
    setOpenId(null);
    setEditing(false);
    setError(null);
  }

  async function save() {
    if (!open) return;
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ ticket: TicketDetail }>(`/tickets/${ticket.id}/actions`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'update_qa_result',
          resultId: open.id,
          fixDocumentId,
          overallResult: overall,
          overallSummary: summary.trim(),
          nextSteps: suiteNeedsFollowUp(overall) ? nextSteps.trim() : undefined,
          cases: casesPayload(cases),
        }),
      });
      onSaved(data.ticket);
      setEditing(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the QA result.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h3>QA testing history</h3>
      <p className="hint">
        Failed test suite iterations: {failed}
        {ticket.sla?.flags?.includes('Failed test suites') && (
          <> · <strong className="flag">SLA breached ({ticket.sla.failedSuiteLimit} or more)</strong></>
        )}
      </p>
      {results.length === 0 && <p className="hint">No QA results yet.</p>}
      <div className="fix-doc-list">
        {results.map((result) => (
          <button key={result.id} className="btn ghost" type="button" onClick={() => show(result)}>QA Result v{result.version}</button>
        ))}
      </div>
      {open && (
        <div className="modal-backdrop" onClick={close}>
          <div className="modal doc qa" role="dialog" aria-modal="true" aria-labelledby="qa-result-title" onClick={(event) => event.stopPropagation()}>
            <h2 id="qa-result-title">QA Result v{editing ? (ticket.fixDocuments ?? []).find((doc) => doc.id === fixDocumentId)?.version ?? open.version : open.version}</h2>
            {!editing && <p>Fix document v{open.version}</p>}
            {!editing && <p>Overall: <strong className={overallClass(open.overallResult)}>{open.overallResult}</strong></p>}
            <p>Tested by {open.tester ? ownerDisplay(open.tester) : 'Unknown (supp/qa)'}</p>
            <p className="hint">Created {formatWhen(open.createdAt)}{open.updatedAt !== open.createdAt ? ` · Edited ${formatWhen(open.updatedAt)}` : ''}</p>
            {editing ? (
              <>
                <QaResultFields
                  summary={summary}
                  nextSteps={nextSteps}
                  cases={cases.length ? cases : [emptyQaCase()]}
                  overall={overall}
                  fixDocumentId={fixDocumentId}
                  fixDocuments={selectableFixDocs(ticket.fixDocuments ?? [], ticket.qaResults ?? [], open.fixDocumentId)}
                  onSummary={setSummary}
                  onNextSteps={setNextSteps}
                  onCases={setCases}
                  onOverall={setOverall}
                  onFixDocument={setFixDocumentId}
                />
                {error && <div className="banner error" role="alert">{error}</div>}
                <div className="row">
                  <button className="btn ghost" type="button" disabled={busy} onClick={() => { setEditing(false); setSummary(open.overallSummary); setNextSteps(open.nextSteps ?? ''); setOverall(open.overallResult); setFixDocumentId(open.fixDocumentId); setCases(draftsFrom(open)); setError(null); }}>Cancel</button>
                  <button className="btn primary" type="button" disabled={busy || !qaResultReady(summary, nextSteps, cases, overall, fixDocumentId)} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
                </div>
              </>
            ) : (
              <>
                <section className="doc-section"><h3>Overall summary</h3><p>{open.overallSummary}</p></section>
                {open.overallResult !== 'PASS' && (
                  <section className="doc-section"><h3>Next steps</h3><p>{open.nextSteps}</p></section>
                )}
                <div className="table-scroll">
                  <table className="qa-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Title</th>
                        <th>Steps</th>
                        <th>Acceptance</th>
                        <th>Actual result</th>
                        <th>Evaluation</th>
                        <th>Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {open.cases.map((item) => (
                        <tr key={item.id}>
                          <td>{item.majorNumber}.{item.minorNumber}</td>
                          <td>{item.title}</td>
                          <td>{item.testingSteps}</td>
                          <td>{item.acceptanceCriteria}</td>
                          <td>{item.actualResult}</td>
                          <td>{item.evaluation}</td>
                          <td>{item.note || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="row">
                  {canEdit && <button className="btn ghost" type="button" onClick={() => setEditing(true)}>Edit</button>}
                  <button className="btn primary" type="button" onClick={close}>Close</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
