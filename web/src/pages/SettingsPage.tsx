import { useEffect, useState } from 'react';
import { ApiError, api } from '../api';
import { Shell } from '../components/Shell';
import { formatWhen, personName } from '../format';
import type { SlaSettings } from '../types';

type SettingField = 'maxTotalResolutionDays' | 'resolutionAtRiskDays' | 'maxTestingDays' | 'maxInProgressDays' | 'maxBlockedDays' | 'deployedAcceptanceWindowDays' | 'maxFailedTestSuites';

const FIELDS: Array<{ key: SettingField; label: string; help: string; max: number }> = [
  { key: 'maxTotalResolutionDays', label: 'Overall time to resolve (days)', help: 'Open tickets older than this are Overall SLA Breached.', max: 3650 },
  { key: 'resolutionAtRiskDays', label: 'At risk before resolution limit (days)', help: 'An open ticket is SLA at risk when this many days, or fewer, remain before the resolution limit.', max: 3650 },
  { key: 'maxTestingDays', label: 'Max time in Testing (days)', help: 'Testing tickets older than this show Delayed Testing.', max: 3650 },
  { key: 'maxInProgressDays', label: 'Max time in In Progress (days)', help: 'In Progress tickets older than this show Delayed Development.', max: 3650 },
  { key: 'maxBlockedDays', label: 'Max time in Blocked (days)', help: 'Blocked tickets older than this show Stuck in Blocked.', max: 3650 },
  { key: 'deployedAcceptanceWindowDays', label: 'Deployed customer acceptance window (days)', help: 'After this, support can close a Deployed ticket on customer silence.', max: 3650 },
  { key: 'maxFailedTestSuites', label: 'Failed test suite iterations', help: 'This many failed suites, or more, shows Failed test suites on the ticket, the board, and the dashboard.', max: 99 },
];

export function SettingsPage() {
  const [settings, setSettings] = useState<SlaSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api<{ sla: SlaSettings }>('/settings/sla')
      .then((data) => setSettings(data.sla))
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Could not load settings.'));
  }, []);

  if (!settings) {
    return <Shell title="SLA settings">{error ? <div className="banner error">{error}</div> : <p className="hint">Loading settings…</p>}</Shell>;
  }

  return (
    <Shell title="SLA settings">
      {error && <div className="banner error" role="alert">{error}</div>}
      {notice && <div className="banner ok">{notice}</div>}
      <form
        className="pane stack"
        onSubmit={(event) => {
          event.preventDefault();
          setBusy(true);
          setError(null);
          api<{ sla: SlaSettings }>('/settings/sla', {
            method: 'PUT',
            body: JSON.stringify({
              maxTotalResolutionDays: Number(settings.maxTotalResolutionDays),
              maxTestingDays: Number(settings.maxTestingDays),
              maxInProgressDays: Number(settings.maxInProgressDays),
              maxBlockedDays: Number(settings.maxBlockedDays),
              deployedAcceptanceWindowDays: Number(settings.deployedAcceptanceWindowDays),
              maxFailedTestSuites: Number(settings.maxFailedTestSuites),
              resolutionAtRiskDays: Number(settings.resolutionAtRiskDays),
            }),
          })
            .then((data) => {
              setSettings(data.sla);
              setNotice('SLA thresholds saved. Board badges use these values on the next load.');
            })
            .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Could not save settings.'))
            .finally(() => setBusy(false));
        }}
      >
        <p className="hint">
          These clocks are calculated when a page loads. Changing them does not rewrite ticket history.
          {settings.updatedBy ? ` Last saved by ${personName(settings.updatedBy.fullName)} on ${formatWhen(settings.updatedAt)}.` : ''}
        </p>
        <div className="settings-grid">
          {FIELDS.map((field) => (
            <label className="field" key={field.key}>
              {field.label}
              <input
                type="number"
                min={1}
                max={field.max}
                step={1}
                value={Number(settings[field.key] ?? 1)}
                onChange={(event) => setSettings({ ...settings, [field.key]: Number(event.target.value) })}
                required
              />
              <span className="hint">{field.help}</span>
            </label>
          ))}
        </div>
        <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save thresholds'}</button>
      </form>
    </Shell>
  );
}
