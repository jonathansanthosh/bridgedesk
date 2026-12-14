export interface FixDocFields {
  background: string;
  context: string;
  stepsToTest: string;
  acceptanceCriteria: string;
}

export function composeFixDocument(doc: FixDocFields): string {
  return [
    `Background: ${doc.background.trim()}`,
    `Context: ${doc.context.trim()}`,
    `Steps to test: ${doc.stepsToTest.trim()}`,
    `Acceptance criteria: ${doc.acceptanceCriteria.trim()}`,
  ].join('\n\n');
}
