export type SuiteResult = 'PASS' | 'FAIL' | 'UNCERTAIN';
export type CaseEvaluation = SuiteResult;

export function selectableFixDocs<T extends { id: string; version: number }>(
  docs: T[],
  results: Array<{ fixDocumentId: string }>,
  currentId?: string,
): T[] {
  const taken = new Set(results.map((result) => result.fixDocumentId));
  return [...docs]
    .filter((doc) => doc.id === currentId || !taken.has(doc.id))
    .sort((a, b) => b.version - a.version);
}

export function suiteNeedsFollowUp(result: '' | SuiteResult): boolean {
  return result === 'FAIL' || result === 'UNCERTAIN';
}

export interface QaCaseDraft {
  majorNumber: string;
  minorNumber: string;
  title: string;
  testingSteps: string;
  acceptanceCriteria: string;
  actualResult: string;
  evaluation: '' | CaseEvaluation;
  note: string;
}

export function emptyQaCase(major = 1, minor = 1): QaCaseDraft {
  return {
    majorNumber: String(major),
    minorNumber: String(minor),
    title: '',
    testingSteps: '',
    acceptanceCriteria: '',
    actualResult: '',
    evaluation: '',
    note: '',
  };
}

export function qaResultReady(
  summary: string,
  nextSteps: string,
  cases: QaCaseDraft[],
  overall: '' | SuiteResult,
  fixDocumentId: string,
): boolean {
  if (!fixDocumentId) return false;
  if (overall !== 'PASS' && overall !== 'FAIL' && overall !== 'UNCERTAIN') return false;
  if (summary.trim().length < 10) return false;
  if (suiteNeedsFollowUp(overall) && nextSteps.trim().length < 10) return false;
  if (cases.length === 0) return false;
  const seen = new Set<string>();
  for (const item of cases) {
    const major = Number(item.majorNumber);
    const minor = Number(item.minorNumber);
    if (!Number.isInteger(major) || major < 1 || !Number.isInteger(minor) || minor < 1) return false;
    const key = `${major}.${minor}`;
    if (seen.has(key)) return false;
    seen.add(key);
    if (item.title.trim().length < 3) return false;
    if (item.testingSteps.trim().length < 10) return false;
    if (item.acceptanceCriteria.trim().length < 10) return false;
    if (item.actualResult.trim().length < 5) return false;
    if (!item.evaluation) return false;
  }
  return true;
}

export function casesPayload(cases: QaCaseDraft[]) {
  return cases.map((item) => ({
    majorNumber: Number(item.majorNumber),
    minorNumber: Number(item.minorNumber),
    title: item.title.trim(),
    testingSteps: item.testingSteps.trim(),
    acceptanceCriteria: item.acceptanceCriteria.trim(),
    actualResult: item.actualResult.trim(),
    evaluation: item.evaluation,
    note: item.note.trim(),
  }));
}

export function QaResultFields({
  summary,
  nextSteps,
  cases,
  overall,
  fixDocumentId,
  fixDocuments,
  onSummary,
  onNextSteps,
  onCases,
  onOverall,
  onFixDocument,
}: {
  summary: string;
  nextSteps: string;
  cases: QaCaseDraft[];
  overall: '' | SuiteResult;
  fixDocumentId: string;
  fixDocuments: Array<{ id: string; version: number }>;
  onSummary: (value: string) => void;
  onNextSteps: (value: string) => void;
  onCases: (next: QaCaseDraft[]) => void;
  onOverall: (value: '' | SuiteResult) => void;
  onFixDocument: (id: string) => void;
}) {
  function update(index: number, patch: Partial<QaCaseDraft>) {
    onCases(cases.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
  }

  return (
    <>
      <label className="field">Fix document
        <select value={fixDocumentId} onChange={(event) => onFixDocument(event.target.value)}>
          <option value="">Choose a fix document</option>
          {fixDocuments.map((doc) => <option key={doc.id} value={doc.id}>Fix document v{doc.version}</option>)}
        </select>
      </label>
      {fixDocuments.length === 0 && <p className="hint">Every fix document on this ticket already has a QA result.</p>}
      <label className="field">Overall result
        <select value={overall} onChange={(event) => onOverall(event.target.value as '' | SuiteResult)}>
          <option value="">Choose</option>
          <option value="PASS">PASS</option>
          <option value="FAIL">FAIL</option>
          <option value="UNCERTAIN">UNCERTAIN</option>
        </select>
        <span className="hint">A single case can fail or stay uncertain while the suite still passes.</span>
      </label>
      <label className="field">Overall summary
        <textarea value={summary} onChange={(event) => onSummary(event.target.value)} placeholder="What QA concluded about this version" />
        <span className="hint">{summary.trim().length}/10</span>
      </label>
      {suiteNeedsFollowUp(overall) && (
        <label className="field">Next steps
          <textarea value={nextSteps} onChange={(event) => onNextSteps(event.target.value)} placeholder="What the developer must change before the next test" />
          <span className="hint">Required when the suite is FAIL or UNCERTAIN. {nextSteps.trim().length}/10</span>
        </label>
      )}
      {cases.map((item, index) => (
        <fieldset key={index} className="case-fields">
          <legend>Test case {item.majorNumber || '?'}.{item.minorNumber || '?'}</legend>
          <div className="row align-start">
            <label className="field">Major
              <input inputMode="numeric" value={item.majorNumber} onChange={(event) => update(index, { majorNumber: event.target.value })} />
            </label>
            <label className="field">Minor
              <input inputMode="numeric" value={item.minorNumber} onChange={(event) => update(index, { minorNumber: event.target.value })} />
            </label>
            <label className="field" style={{ flex: 2 }}>Title
              <input value={item.title} onChange={(event) => update(index, { title: event.target.value })} />
            </label>
          </div>
          <label className="field">Steps to test
            <textarea value={item.testingSteps} onChange={(event) => update(index, { testingSteps: event.target.value })} />
          </label>
          <label className="field">Acceptance criteria
            <textarea value={item.acceptanceCriteria} onChange={(event) => update(index, { acceptanceCriteria: event.target.value })} />
          </label>
          <label className="field">Actual result
            <textarea value={item.actualResult} onChange={(event) => update(index, { actualResult: event.target.value })} />
          </label>
          <label className="field">Evaluation
            <select value={item.evaluation} onChange={(event) => update(index, { evaluation: event.target.value as QaCaseDraft['evaluation'] })}>
              <option value="">Choose</option>
              <option value="PASS">PASS</option>
              <option value="FAIL">FAIL</option>
              <option value="UNCERTAIN">UNCERTAIN</option>
            </select>
          </label>
          <label className="field">Note
            <input value={item.note} onChange={(event) => update(index, { note: event.target.value })} placeholder="Optional. Use this when the result needs a clarification." />
          </label>
          {cases.length > 1 && (
            <button className="btn ghost" type="button" onClick={() => onCases(cases.filter((_, itemIndex) => itemIndex !== index))}>Remove case</button>
          )}
        </fieldset>
      ))}
      <button
        className="btn ghost"
        type="button"
        onClick={() => {
          const last = cases[cases.length - 1];
          const major = Number(last?.majorNumber) || 1;
          const minor = (Number(last?.minorNumber) || 0) + 1;
          onCases([...cases, emptyQaCase(major, minor)]);
        }}
      >
        Add test case
      </button>
    </>
  );
}
