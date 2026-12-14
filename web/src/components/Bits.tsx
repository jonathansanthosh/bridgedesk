import type { ReactNode } from 'react';
import { useNow, formatDuration, formatSeconds, formatWhen, initials, ownerDisplay, partyLabel, personName, roleLabel } from '../format';
import type { HistoryEvent, Message } from '../types';

export function OwnerAvatar({ name, role }: { name?: string | null; role?: string | null }) {
  const label = name ? ownerDisplay({ fullName: name, role }) : 'Unassigned';
  if (!name) {
    return (
      <span className="avatar anon" aria-label="Unassigned" data-tip="Unassigned">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="8" r="3.2" fill="#6f695f" />
          <path d="M5 19.2c1.4-3 3.8-4.4 7-4.4s5.6 1.4 7 4.4" fill="none" stroke="#6f695f" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  return (
    <span className="avatar" aria-label={label} data-tip={label}>{initials(name)}</span>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  busy,
  confirmDisabled,
  children,
  wide,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  busy?: boolean;
  confirmDisabled?: boolean;
  wide?: boolean;
  children?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className={wide ? 'modal wide' : 'modal'} role="dialog" aria-modal="true" aria-labelledby="confirm-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="confirm-title">{title}</h2>
        <p>{message}</p>
        {children}
        <div className="row">
          <button className="btn ghost" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="btn primary" type="button" onClick={onConfirm} disabled={busy || confirmDisabled}>{busy ? 'Saving…' : confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

export function LoadingScreen() {
  return <div className="loading">Loading Bridgedesk…</div>;
}

export function LiveAge({ from, prefix = '' }: { from: string; prefix?: string }) {
  const now = useNow();
  return (
    <span>
      {prefix}
      {formatDuration(now - new Date(from).getTime())}
    </span>
  );
}

export function Flags({ status, flags }: { status?: string; flags?: string[] }) {
  const list = flags ?? [];
  return (
    <>
      {list.length === 0 && status === 'on_time' && <span className="flag ok">On time</span>}
      {status === 'at_risk' && <span className="flag risk">SLA at risk</span>}
      {list.map((flag) => (
        <span key={flag} className="flag">{flag}</span>
      ))}
    </>
  );
}

export function Thread({ description, messages, openedAt, customerView = false }: { description: string; messages: Message[]; openedAt?: string | null; customerView?: boolean }) {
  return (
    <div className="thread">
      <article className="bubble request">
        <header>
          <strong>Original request</strong>
          {openedAt && <time dateTime={openedAt}>{formatWhen(openedAt)}</time>}
        </header>
        <p>{description}</p>
      </article>
      {messages.map((message) => (
        <article
          key={message.id}
          className={message.isInternalNote ? 'bubble internal' : message.author.role === 'customer' ? 'bubble customer' : 'bubble staff'}
        >
          <header>
            <strong>
              {customerView && message.author.role !== 'customer'
                ? 'Support'
                : `${personName(message.author.fullName)} · ${roleLabel(message.author.role)}`}
              {message.isInternalNote ? ' · Internal' : ''}
            </strong>
            <time dateTime={message.createdAt}>{formatWhen(message.createdAt)}</time>
          </header>
          <p>{message.body}</p>
          {message.isInternalNote && <p className="hint">Not visible to the customer.</p>}
        </article>
      ))}
    </div>
  );
}

export function Timeline({ events }: { events: HistoryEvent[] }) {
  if (!events.length) return <p className="hint">No ownership history yet.</p>;
  return (
    <div className="timeline">
      {events.map((event, index) => {
        const stageLine = event.fromStage && event.fromStage !== event.toStage
          ? `${event.fromStage} → ${event.toStage}`
          : event.fromStage
            ? `${event.toStage} · ownership change`
            : `Opened in ${event.toStage}`;
        return (
          <div className="t-row" key={event.id}>
            <div className="t-rail">
              <span className="t-dot" />
              {index < events.length - 1 && <span className="t-line" />}
            </div>
            <div className="t-body">
              <strong>{stageLine}</strong>
              <div>
                {partyLabel(event.fromAssigneeName, event.fromTeam)} → {partyLabel(event.toAssigneeName, event.toTeam)}
              </div>
              <div className="hint">
                <time dateTime={event.startedAt}>{formatWhen(event.startedAt)}</time>
                {' → '}
                {event.endedAt ? <time dateTime={event.endedAt}>{formatWhen(event.endedAt)}</time> : 'ongoing'}
                {' · '}
                {event.endedAt && event.durationSeconds != null ? (
                  <span>{formatSeconds(event.durationSeconds)} ({event.durationSeconds}s)</span>
                ) : (
                  <LiveAge from={event.startedAt} prefix="elapsed " />
                )}
                {' · by '}
                {personName(event.changedByName)}
              </div>
              {event.note && <p>{event.note}</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function BarChart({
  title,
  subtitle,
  rows,
  colors,
}: {
  title: string;
  subtitle: string;
  rows: Array<{ key: string; label: string; count: number }>;
  colors: string[];
}) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <section className="chart">
      <h2>{title}</h2>
      <p className="hint">{subtitle}</p>
      {rows.map((row, index) => (
        <div className="chart-row" key={row.key}>
          <span>{row.label}</span>
          <span className="chart-track" aria-hidden="true">
            <span className="chart-bar" style={{ width: `${(row.count / max) * 100}%`, background: colors[index % colors.length] }} />
          </span>
          <span className="chart-value">{row.count}</span>
        </div>
      ))}
    </section>
  );
}
