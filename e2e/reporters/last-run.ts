import fs from 'node:fs';
import path from 'node:path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';

interface Row {
  title: string;
  file: string;
  status: string;
  durationMs: number;
  error: string;
}

const resultsPath = path.resolve(process.cwd(), 'docs/LAST_TEST_RESULTS.md');

function cell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

class LastRunReporter implements Reporter {
  private rows: Row[] = [];
  private started = Date.now();

  onTestEnd(test: TestCase, result: TestResult): void {
    const annotation = result.annotations
      .map((item) => item.description || '')
      .filter((item) => item && item !== 'serial')
      .join(' ');
    const error = result.error?.message?.split('\n')[0] || annotation;
    this.rows.push({
      title: test.title,
      file: path.basename(test.location.file),
      status: result.status,
      durationMs: result.duration,
      error,
    });
  }

  onEnd(result: FullResult): void {
    const counts = { passed: 0, failed: 0, skipped: 0, timedOut: 0, interrupted: 0 };
    for (const row of this.rows) {
      if (row.status === 'passed') counts.passed += 1;
      else if (row.status === 'failed') counts.failed += 1;
      else if (row.status === 'skipped') counts.skipped += 1;
      else if (row.status === 'timedOut') counts.timedOut += 1;
      else if (row.status === 'interrupted') counts.interrupted += 1;
    }
    const total = this.rows.length;
    const finished = counts.passed + counts.failed + counts.timedOut;
    const passRate = finished === 0 ? 0 : Math.round((counts.passed / finished) * 1000) / 10;
    const elapsed = Date.now() - this.started;
    const lines = [
      '# Last end-to-end run',
      '',
      `Recorded ${new Date().toISOString()} from the repo root. Status of the Playwright process: **${result.status}**.`,
      '',
      '| Metric | Value |',
      '| --- | --- |',
      `| Cases recorded | ${total} |`,
      `| Passed | ${counts.passed} |`,
      `| Failed | ${counts.failed} |`,
      `| Skipped | ${counts.skipped} |`,
      `| Timed out | ${counts.timedOut} |`,
      `| Interrupted | ${counts.interrupted} |`,
      `| Pass rate of finished cases | ${passRate}% |`,
      `| Wall time | ${(elapsed / 1000).toFixed(1)}s |`,
      '',
      'A skipped case did not run. A failed or timed-out case includes the first line of the error. Screenshots and traces for failures are under `test-results/`.',
      '',
      '| Case | File | Result | Duration | Detail |',
      '| --- | --- | --- | --- | --- |',
      ...this.rows.map((row) => `| ${cell(row.title)} | ${cell(row.file)} | ${row.status} | ${(row.durationMs / 1000).toFixed(1)}s | ${cell(row.error) || '—'} |`),
      '',
    ];
    fs.mkdirSync(path.dirname(resultsPath), { recursive: true });
    fs.writeFileSync(resultsPath, lines.join('\n'));
  }
}

export default LastRunReporter;
