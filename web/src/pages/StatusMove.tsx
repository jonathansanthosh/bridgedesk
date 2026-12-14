import { useEffect, useState } from 'react';
import { ApiError, api } from '../api';
import { ConfirmDialog } from '../components/Bits';
import { BriefFields, briefReady } from '../components/BriefFields';
import { EMPTY_FIX_DOC, FixDocFields, fixDocReady, type FixDocDraft } from '../components/FixDocFields';
import { QaResultFields, casesPayload, emptyQaCase, qaResultReady, selectableFixDocs, suiteNeedsFollowUp, type QaCaseDraft, type SuiteResult } from '../components/QaResultFields';
import type { ActionType, FixDocument, Priority, Stage, TicketDetail } from '../types';

type NoteKind = 'none' | 'blocked' | 'deployed' | 'resolution' | 'fix' | 'qa' | 'rejection' | 'escalate';

interface StatusMoveOption {
  key: string;
  stage: Stage;
  label: string;
  action: ActionType;
  verdict?: 'PASS' | 'FAIL';
  note: NoteKind;
  min: number;
}

const NOTE_LABEL: Record<Exclude<NoteKind, 'none' | 'escalate'>, string> = {
  blocked: 'Blocked note',
  deployed: 'Deployment note',
  resolution: 'Resolution note',
  fix: 'Fix documentation',
  qa: 'QA note',
  rejection: 'Rejection note',
};

export function ownerStatusMoves(actions: ActionType[]): StatusMoveOption[] {
  const has = (action: ActionType) => actions.includes(action);
  const moves: StatusMoveOption[] = [];
  if (has('escalate_to_backlog')) moves.push({ key: 'escalate_to_backlog:Backlog', stage: 'Backlog', label: 'Escalate to developers', action: 'escalate_to_backlog', note: 'escalate', min: 0 });
  if (has('mark_blocked')) moves.push({ key: 'mark_blocked:Blocked', stage: 'Blocked', label: 'Blocked', action: 'mark_blocked', note: 'blocked', min: 10 });
  if (has('resume')) moves.push({ key: 'resume:In Progress', stage: 'In Progress', label: 'In Progress', action: 'resume', note: 'none', min: 0 });
  if (has('submit_to_testing')) moves.push({ key: 'submit_to_testing:Testing', stage: 'Testing', label: 'Testing', action: 'submit_to_testing', note: 'fix', min: 15 });
  if (has('qa_review')) {
    moves.push({ key: 'qa_review:In Progress', stage: 'In Progress', label: 'In Progress', action: 'qa_review', verdict: 'FAIL', note: 'qa', min: 5 });
    moves.push({ key: 'qa_review:Ready to Deploy', stage: 'Ready to Deploy', label: 'Ready to Deploy', action: 'qa_review', verdict: 'PASS', note: 'qa', min: 5 });
  }
  if (has('mark_deployed')) moves.push({ key: 'mark_deployed:Deployed', stage: 'Deployed', label: 'Deployed', action: 'mark_deployed', note: 'deployed', min: 5 });
  if (has('reject_fix')) moves.push({ key: 'reject_fix:In Progress', stage: 'In Progress', label: 'In Progress', action: 'reject_fix', note: 'rejection', min: 10 });
  if (has('mark_resolved')) moves.push({ key: 'mark_resolved:Resolved', stage: 'Done', label: 'Resolved', action: 'mark_resolved', note: 'resolution', min: 10 });
  return moves;
}

function prefillCase(current: QaCaseDraft[], doc: FixDocument): QaCaseDraft[] {
  const seeded = {
    ...emptyQaCase(),
    title: `Checks for v${doc.version}`,
    testingSteps: doc.stepsToTest,
    acceptanceCriteria: doc.acceptanceCriteria,
  };
  if (current.length === 0) return [seeded];
  const first = current[0];
  const untouched = first.title.trim() === '' || first.title.startsWith('Checks for v');
  if (!untouched || current.length > 1) return current;
  return [{ ...seeded, actualResult: first.actualResult, evaluation: first.evaluation, note: first.note }];
}

function hintFor(move: StatusMoveOption): string {
  if (move.note === 'blocked' || move.note === 'deployed') return 'This note is saved on the timeline.';
  if (move.note === 'fix') return 'Each handoff into Testing saves a new version. QA reads that version.';
  if (move.verdict === 'FAIL') return 'Moving to In Progress records a failed check and returns the ticket to the developer who wrote the fix.';
  if (move.verdict === 'PASS') return 'Moving to Ready to Deploy records a pass for the developer who wrote the fix.';
  if (move.note === 'rejection') return 'This note is saved on the timeline and on the thread.';
  if (move.action === 'mark_resolved') return 'The customer will see this note, and it is saved on the timeline.';
  if (move.note === 'resolution') return 'This note is saved on the timeline.';
  return '';
}

function payload(move: StatusMoveOption, note: string, priority?: Priority): Record<string, unknown> {
  switch (move.action) {
    case 'escalate_to_backlog':
      return { type: move.action, priority };
    case 'resolve_directly':
    case 'confirm_acceptance':
    case 'mark_resolved':
      return { type: move.action, resolutionSummary: note };
    case 'mark_blocked':
      return { type: move.action, blockedReason: note };
    case 'submit_to_testing':
      return { type: move.action };
    case 'qa_review':
      return { type: move.action, verdict: move.verdict };
    case 'mark_deployed':
      return { type: move.action, deploymentNotes: note };
    case 'reject_fix':
      return { type: move.action, rejectionReason: note };
    default:
      return { type: move.action };
  }
}

export function StatusMove({
  ticket,
  onDone,
}: {
  ticket: TicketDetail;
  onDone: (result: { ticket: TicketDetail; spawnedTicketId: string | null }) => void;
}) {
  const moves = ownerStatusMoves(ticket.availableActions ?? []);
  const [choice, setChoice] = useState('');
  const [note, setNote] = useState('');
  const [productType, setProductType] = useState('');
  const [whatWentWrong, setWhatWentWrong] = useState('');
  const [steps, setSteps] = useState('');
  const [fixDoc, setFixDoc] = useState<FixDocDraft>(EMPTY_FIX_DOC);
  const [fillFrom, setFillFrom] = useState('');
  const [qaSummary, setQaSummary] = useState('');
  const [qaNextSteps, setQaNextSteps] = useState('');
  const [qaOverall, setQaOverall] = useState<'' | SuiteResult>('');
  const [qaFixId, setQaFixId] = useState('');
  const [qaCases, setQaCases] = useState<QaCaseDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selected = moves.find((move) => move.key === choice) ?? null;
  const escalating = selected?.note === 'escalate';
  const writingFix = selected?.note === 'fix';
  const writingQa = selected?.note === 'qa';
  const qaFailing = selected?.verdict === 'FAIL';
  const openFixDocs = selectableFixDocs(ticket.fixDocuments ?? [], ticket.qaResults ?? []);
  const priorDocs = [...(ticket.fixDocuments ?? [])].sort((a, b) => a.version - b.version);

  useEffect(() => {
    setChoice('');
    setNote('');
    setProductType('');
    setWhatWentWrong('');
    setSteps('');
    setFixDoc(EMPTY_FIX_DOC);
    setFillFrom('');
    setQaSummary('');
    setQaNextSteps('');
    setQaOverall('');
    setQaFixId('');
    setQaCases([]);
    setError(null);
  }, [ticket.id, ticket.stage]);

  if (moves.length === 0) return null;

  async function run(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ ticket: TicketDetail; spawnedTicketId: string | null }>(`/tickets/${ticket.id}/actions`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setChoice('');
      setNote('');
      onDone(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not move the ticket.');
    } finally {
      setBusy(false);
    }
  }

  function onSelect(key: string) {
    const move = moves.find((item) => item.key === key);
    if (!move) {
      setChoice('');
      setNote('');
      setError(null);
      return;
    }
    setChoice(key);
    setNote('');
    setFixDoc(EMPTY_FIX_DOC);
    setFillFrom('');
    setQaSummary('');
    setQaNextSteps('');
    setQaOverall('');
    setQaFixId('');
    setQaCases(move.note === 'qa' ? [emptyQaCase()] : []);
    if (move.note === 'escalate') {
      setProductType(ticket.productType ?? '');
      setWhatWentWrong(ticket.whatWentWrong ?? '');
      setSteps(ticket.stepsToReproduce ?? '');
    }
    setError(null);
  }

  function chooseFixDocument(id: string) {
    setQaFixId(id);
    const doc = (ticket.fixDocuments ?? []).find((item) => item.id === id);
    if (!doc) return;
    setQaCases((current) => prefillCase(current, doc));
  }

  function closeDialog() {
    if (busy) return;
    setChoice('');
    setNote('');
    setError(null);
  }

  const needsNote = selected != null && !['none', 'escalate', 'fix', 'qa'].includes(selected.note);
  const ready = selected != null && (escalating
    ? briefReady(productType, whatWentWrong, steps)
    : writingFix
      ? fixDocReady(fixDoc)
      : writingQa
        ? qaResultReady(qaSummary, qaNextSteps, qaCases, qaOverall, qaFixId)
        : !needsNote || note.trim().length >= selected.min);

  return (
    <>
      <label className="field status-move">
        <select aria-label="Move to" value={choice} disabled={busy} onChange={(event) => onSelect(event.target.value)}>
          <option value="">{busy ? 'Moving…' : 'Move to'}</option>
          {moves.map((move) => (
            <option key={move.key} value={move.key}>{move.label}</option>
          ))}
        </select>
      </label>
      {selected && (
        <ConfirmDialog
          title={escalating ? 'Escalate to the developer team?' : `Move to ${selected.label}?`}
          message={escalating
            ? `Support is handing ${ticket.id} to the developer team. It moves to Backlog with no owner, until a developer picks it up.`
            : writingFix
              ? 'Write a new fix document for this handoff. QA tests from this version.'
              : writingQa
                ? (qaFailing
                  ? 'Choose the fix document and the suite result. In Progress sends the ticket back to the developer who wrote the fix.'
                  : 'Choose the fix document and the suite result. Ready to Deploy sends the ticket to the developer who wrote the fix.')
                : needsNote ? hintFor(selected) : `This will move ${ticket.id} to ${selected.label}.`}
          confirmLabel={escalating ? 'Escalate to developers' : `Move to ${selected.label}`}
          busy={busy}
          wide={escalating || writingFix || writingQa}
          confirmDisabled={!ready}
          onCancel={closeDialog}
          onConfirm={() => void run(escalating
            ? { type: 'escalate_to_backlog', priority: ticket.priority, productType: productType.trim(), whatWentWrong: whatWentWrong.trim(), stepsToReproduce: steps.trim() }
              : writingFix
              ? {
                  type: 'submit_to_testing',
                  background: fixDoc.background.trim(),
                  context: fixDoc.context.trim(),
                  stepsToTest: fixDoc.stepsToTest.trim(),
                  acceptanceCriteria: fixDoc.acceptanceCriteria.trim(),
                }
              : writingQa
                ? {
                    type: 'qa_review',
                    verdict: selected.verdict,
                    fixDocumentId: qaFixId,
                    overallResult: qaOverall,
                    overallSummary: qaSummary.trim(),
                    nextSteps: suiteNeedsFollowUp(qaOverall) ? qaNextSteps.trim() : undefined,
                    cases: casesPayload(qaCases),
                  }
                : payload(selected, note.trim(), ticket.priority))}
        >
          {escalating && (
            <BriefFields
              productType={productType}
              whatWentWrong={whatWentWrong}
              stepsToReproduce={steps}
              onProductType={setProductType}
              onWhatWentWrong={setWhatWentWrong}
              onSteps={setSteps}
            />
          )}
          {writingFix && (
            <>
              {priorDocs.length > 0 && (
                <label className="field">Fill fields from a previous version
                  <select
                    value={fillFrom}
                    onChange={(event) => {
                      const version = event.target.value;
                      setFillFrom(version);
                      const source = priorDocs.find((doc) => String(doc.version) === version);
                      if (!source) return;
                      setFixDoc({
                        background: source.background,
                        context: source.context,
                        stepsToTest: source.stepsToTest,
                        acceptanceCriteria: source.acceptanceCriteria,
                      });
                    }}
                  >
                    <option value="">Start blank</option>
                    {priorDocs.map((doc) => <option key={doc.id} value={doc.version}>Fill fields from v{doc.version}</option>)}
                  </select>
                </label>
              )}
              <FixDocFields value={fixDoc} onChange={setFixDoc} />
            </>
          )}
          {writingQa && (
            <QaResultFields
              summary={qaSummary}
              nextSteps={qaNextSteps}
              cases={qaCases}
              overall={qaOverall}
              fixDocumentId={qaFixId}
              fixDocuments={openFixDocs}
              onSummary={setQaSummary}
              onNextSteps={setQaNextSteps}
              onCases={setQaCases}
              onOverall={setQaOverall}
              onFixDocument={chooseFixDocument}
            />
          )}
          {needsNote && selected.note !== 'escalate' && (
            <label className="field">{NOTE_LABEL[selected.note as Exclude<NoteKind, 'none' | 'escalate'>]}
              <textarea value={note} onChange={(event) => setNote(event.target.value)} />
              <span className="hint">{note.trim().length}/{selected.min}</span>
            </label>
          )}
          {error && <div className="banner error" role="alert">{error}</div>}
        </ConfirmDialog>
      )}
    </>
  );
}
