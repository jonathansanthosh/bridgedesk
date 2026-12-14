import { useEffect, useState } from 'react';
import { ApiError, api } from '../api';
import { BarChart } from '../components/Bits';
import { Shell } from '../components/Shell';
import { formatResolution, formatWhen } from '../format';
import type { DashboardData } from '../types';

const STAGE_COLORS = ['#57534e', '#1d4e89', '#0f6e62', '#7c3aed', '#9a6700', '#1e3a8a', '#1f7a4d', '#44403c'];

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setData(await api<DashboardData>('/dashboard'));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the dashboard.');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <Shell title="Dashboard">
      {error && <div className="banner error" role="alert">{error}</div>}
      {data && (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <p className="hint">Counts use the current SLA thresholds. Updated {formatWhen(data.generatedAt)}.</p>
            <button className="btn ghost" type="button" onClick={() => void load()}>Refresh</button>
          </div>
          <section className="kpis">
            <article className="kpi"><span>Open tickets</span><strong>{data.kpis.openTickets}</strong></article>
            <article className="kpi"><span>Open past resolution SLA</span><strong>{data.kpis.overallSlaBreached}</strong></article>
            <article className="kpi"><span>Stage-delayed tickets</span><strong>{data.kpis.stageDelayed}</strong></article>
            <article className="kpi"><span>Avg resolution</span><strong>{formatResolution(data.kpis.avgResolutionDays)}</strong></article>
          </section>
          <div className="charts">
            <BarChart title="Tickets by stage" subtitle="Every workflow stage, including Done." rows={data.stages} colors={STAGE_COLORS} />
            <BarChart title="Overall resolution SLA" subtitle="On time versus late against the configured resolution window. At-risk tickets still count as on time." rows={data.resolution} colors={['#1f7a4d', '#9f3a32']} />
            <BarChart title="Stage-specific SLA delays" subtitle="Tickets over a stage time limit, and tickets at or over the failed-suite limit." rows={data.delays} colors={['#9a6700', '#0f6e62', '#7c3aed', '#9f3a32']} />
            <BarChart title="Workload by team member" subtitle="Open tickets assigned to each developer and support / QA member." rows={data.workload} colors={data.workload.map((row) => row.role === 'developer' ? '#0f6e62' : '#1d4e89')} />
          </div>
        </>
      )}
    </Shell>
  );
}
