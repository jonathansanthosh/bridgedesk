export interface FixDocDraft {
  background: string;
  context: string;
  stepsToTest: string;
  acceptanceCriteria: string;
}

export const EMPTY_FIX_DOC: FixDocDraft = {
  background: '',
  context: '',
  stepsToTest: '',
  acceptanceCriteria: '',
};

export function fixDocReady(doc: FixDocDraft): boolean {
  return [doc.background, doc.context, doc.stepsToTest, doc.acceptanceCriteria].every((value) => value.trim().length >= 15);
}

export function FixDocFields({
  value,
  onChange,
}: {
  value: FixDocDraft;
  onChange: (next: FixDocDraft) => void;
}) {
  return (
    <>
      <label className="field">Background
        <textarea value={value.background} onChange={(event) => onChange({ ...value, background: event.target.value })} placeholder="What failed after investigation, and why" />
        <span className="hint">The technical failure, now that it has been investigated. {value.background.trim().length}/15</span>
      </label>
      <label className="field">Context
        <textarea value={value.context} onChange={(event) => onChange({ ...value, context: event.target.value })} placeholder="What this fix is meant to do" />
        <span className="hint">What the change is trying to achieve. {value.context.trim().length}/15</span>
      </label>
      <label className="field">Steps to test
        <textarea value={value.stepsToTest} onChange={(event) => onChange({ ...value, stepsToTest: event.target.value })} placeholder="Prerequisites, then the steps" />
        <span className="hint">Include any prerequisite, then the steps QA should follow. {value.stepsToTest.trim().length}/15</span>
      </label>
      <label className="field">Suggested acceptance criteria
        <textarea value={value.acceptanceCriteria} onChange={(event) => onChange({ ...value, acceptanceCriteria: event.target.value })} placeholder="What should pass, and what should fail" />
        <span className="hint">What makes this pass or fail after those steps. {value.acceptanceCriteria.trim().length}/15</span>
      </label>
    </>
  );
}
