import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, api } from '../api';
import { AssigneeFilter } from '../components/AssigneeFilter';
import { OwnerAvatar } from '../components/Bits';
import { Shell } from '../components/Shell';
import { useAuth } from '../auth';
import { formatWhen, personName, priorityLabel } from '../format';
import type { Person, Priority, Stage, TicketSummary } from '../types';
import { DEFAULT_PRIORITY, PRIORITIES, STAGES } from '../types';

const AREAS = ['General', 'Billing', 'Reporting', 'Webhooks', 'Authentication', 'Analytics'];
const CUSTOMER_STATUSES = ['Received', 'In Progress', 'Resolved'] as const;
type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];
const PRIORITY_RANK: Record<Priority, number> = { critical: 0, urgent: 1, medium: 2, low: 3 };

type DateSort = 'desc' | 'asc' | 'off';
type PrioritySort = 'off' | 'high' | 'low';

function customerGroups(customers: Person[]) {
  const groups = new Map<string, Person[]>();
  for (const customer of customers) {
    const company = customer.companyName?.trim() || 'No company';
    const list = groups.get(company) ?? [];
    list.push(customer);
    groups.set(company, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([company, people]) => ({
      company,
      people: [...people].sort((a, b) => personName(a.fullName).localeCompare(personName(b.fullName))),
    }));
}

function applyInbox(
  tickets: TicketSummary[],
  options: {
    staff: boolean;
    userId: string;
    statusMode: 'include' | 'exclude';
    statuses: Stage[];
    customerStatuses: CustomerStatus[];
    dateSort: DateSort;
    prioritySort: PrioritySort;
    assignee: string;
  },
): TicketSummary[] {
  let rows = tickets;
  if (!options.staff && options.customerStatuses.length > 0) {
    const chosen = new Set(options.customerStatuses);
    rows = rows.filter((ticket) => {
      const status = (ticket.customerStatus || 'Received') as CustomerStatus;
      return options.statusMode === 'include' ? chosen.has(status) : !chosen.has(status);
    });
  } else if (options.staff && options.statuses.length > 0) {
    const chosen = new Set(options.statuses);
    rows = rows.filter((ticket) => (options.statusMode === 'include' ? chosen.has(ticket.stage) : !chosen.has(ticket.stage)));
  }

  const dateSort: DateSort = options.dateSort === 'off' && options.prioritySort === 'off' ? 'desc' : options.dateSort;
  rows = [...rows].sort((a, b) => {
    // Priority is applied after date, so it becomes the order you see.
    // Date then orders tickets that share a priority. Opened time breaks
    // ties when a bulk write stamped every row with the same update time.
    if (options.staff && options.prioritySort !== 'off' && a.priority && b.priority) {
      const delta = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (delta !== 0) return options.prioritySort === 'high' ? delta : -delta;
    }
    if (dateSort !== 'off') {
      const direction = dateSort === 'asc' ? 1 : -1;
      const updated = (+new Date(a.updatedAt) - +new Date(b.updatedAt)) * direction;
      if (updated !== 0 && Number.isFinite(updated)) return updated;
      const opened = (+new Date(a.createdAt) - +new Date(b.createdAt)) * direction;
      if (opened !== 0 && Number.isFinite(opened)) return opened;
    }
    return a.id.localeCompare(b.id);
  });

  if (!options.staff || !options.assignee) return rows;
  const assigneeId = options.assignee === 'me' ? options.userId : options.assignee;
  return rows.filter((ticket) => ticket.assignee?.id === assigneeId);
}

export function CrmPage() {
  const { user } = useAuth();
  const [tickets, setTickets] = useState<TicketSummary[]>([]);
  const [customers, setCustomers] = useState<Person[]>([]);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMode, setStatusMode] = useState<'include' | 'exclude'>('include');
  const [statuses, setStatuses] = useState<Stage[]>([]);
  const [customerStatuses, setCustomerStatuses] = useState<CustomerStatus[]>([]);
  const [dateSort, setDateSort] = useState<DateSort>('desc');
  const [prioritySort, setPrioritySort] = useState<PrioritySort>('off');
  const [assignee, setAssignee] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    productArea: 'General',
    productType: '',
    priority: DEFAULT_PRIORITY,
    customerId: '',
  });

  const staff = user?.role === 'support_qa' || user?.role === 'developer' || user?.role === 'admin';
  const canCreate = user?.role === 'customer' || user?.role === 'support_qa';
  const title = user?.role === 'customer' ? 'My requests' : 'Inbox';

  async function load(search = query) {
    const data = await api<{ tickets: TicketSummary[] }>(`/tickets?sort=inbox&q=${encodeURIComponent(search)}`);
    setTickets(data.tickets);
  }

  useEffect(() => {
    void load('').catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Could not load requests.'));
    if (user?.role === 'support_qa') {
      void api<{ users: Person[] }>('/users?role=customer').then((data) => setCustomers(data.users)).catch(() => undefined);
    }
  }, [user?.role]);

  const visible = useMemo(
    () => applyInbox(tickets, {
      staff,
      userId: user?.id ?? '',
      statusMode,
      statuses,
      customerStatuses,
      dateSort,
      prioritySort: staff ? prioritySort : 'off',
      assignee: staff ? assignee : '',
    }),
    [tickets, staff, user?.id, statusMode, statuses, customerStatuses, dateSort, prioritySort, assignee],
  );

  function toggleStatus(stage: Stage) {
    setStatuses((current) => (current.includes(stage) ? current.filter((item) => item !== stage) : [...current, stage]));
  }

  function toggleCustomerStatus(status: CustomerStatus) {
    setCustomerStatuses((current) => (current.includes(status) ? current.filter((item) => item !== status) : [...current, status]));
  }

  function clearFilters() {
    setStatusMode('include');
    setStatuses([]);
    setCustomerStatuses([]);
    setDateSort('desc');
    setPrioritySort('off');
    setAssignee('');
  }

  return (
    <Shell
      title={title}
      actions={canCreate ? (
        <button className="btn primary" type="button" onClick={() => setOpen((value) => !value)}>
          {user?.role === 'customer' ? 'New request' : 'Log ticket for a customer'}
        </button>
      ) : undefined}
    >
      {error && <div className="banner error" role="alert">{error}</div>}
      {notice && <div className="banner ok">{notice}</div>}
      {open && canCreate && (
        <form
          className="create-card stack"
          onSubmit={(event) => {
            event.preventDefault();
            setBusy(true);
            setError(null);
            api<{ ticket: TicketSummary }>('/tickets', {
              method: 'POST',
              body: JSON.stringify({
                title: form.title,
                description: form.description,
                productArea: form.productArea,
                productType: form.productType,
                priority: user?.role === 'support_qa' ? form.priority : undefined,
                customerId: user?.role === 'support_qa' ? form.customerId : undefined,
              }),
            })
              .then(async (result) => {
                setNotice(`${result.ticket.id} is in New.`);
                setOpen(false);
                setForm({ title: '', description: '', productArea: 'General', productType: '', priority: DEFAULT_PRIORITY, customerId: '' });
                await load('');
              })
              .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Could not create the ticket.'))
              .finally(() => setBusy(false));
          }}
        >
          {user?.role === 'support_qa' && (
            <label className="field">Customer
              <select value={form.customerId} onChange={(event) => setForm({ ...form, customerId: event.target.value })} required>
                <option value="">Choose a customer</option>
                {customerGroups(customers).map((group) => (
                  <optgroup key={group.company} label={group.company}>
                    {group.people.map((customer) => (
                      <option key={customer.id} value={customer.id}>{personName(customer.fullName)} · {customer.email}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          )}
          <label className="field">Title
            <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required minLength={3} />
          </label>
          <label className="field">Description
            <textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} required minLength={10} />
          </label>
          <div className="row align-start">
            <label className="field" style={{ flex: 1 }}>Product name
              <input value={form.productType} onChange={(event) => setForm({ ...form, productType: event.target.value })} required minLength={2} placeholder="Name of the product" />
              <span className="hint">The product’s name, such as Monthly export. Not a category.</span>
            </label>
            <label className="field" style={{ flex: 1 }}>Product section
              <select value={form.productArea} onChange={(event) => setForm({ ...form, productArea: event.target.value })} required>
                {AREAS.map((area) => <option key={area} value={area}>{area}</option>)}
              </select>
              <span className="hint">The section of that product, such as Billing or Reporting.</span>
            </label>
            {user?.role === 'support_qa' && (
              <label className="field" style={{ flex: 1 }}>Priority
                <select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value as Priority })}>
                  {PRIORITIES.map((priority) => <option key={priority} value={priority}>{priorityLabel(priority)}</option>)}
                </select>
              </label>
            )}
          </div>
          <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Submit ticket'}</button>
        </form>
      )}
      <div className="search-row">
        <label className="field">
          <span>Search</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void load().catch(() => undefined); }} />
        </label>
        <button className="btn ghost" type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}>
          Sort
        </button>
      </div>
      {filtersOpen && <form className="filters" onSubmit={(event) => event.preventDefault()}>
        <div className="field" style={{ flexBasis: '100%' }}>
          <span>1. Status</span>
          <div className="row">
            <select aria-label="Status filter mode" value={statusMode} onChange={(event) => setStatusMode(event.target.value as 'include' | 'exclude')} style={{ maxWidth: 160 }}>
              <option value="include">Include</option>
              <option value="exclude">Exclude</option>
            </select>
            <div className="status-picks">
              {staff ? STAGES.map((stage) => (
                <label key={stage} className="check">
                  <input type="checkbox" checked={statuses.includes(stage)} onChange={() => toggleStatus(stage)} />
                  {stage}
                </label>
              )) : CUSTOMER_STATUSES.map((status) => (
                <label key={status} className="check">
                  <input type="checkbox" checked={customerStatuses.includes(status)} onChange={() => toggleCustomerStatus(status)} />
                  {status}
                </label>
              ))}
            </div>
          </div>
        </div>
        <label className="field">2. Date
          <select aria-label="Sort by date" value={dateSort} onChange={(event) => setDateSort(event.target.value as DateSort)}>
            <option value="desc">Newest first</option>
            <option value="asc">Oldest first</option>
            <option value="off">Off</option>
          </select>
        </label>
        {staff && (
          <label className="field">3. Priority
            <select aria-label="Sort by priority" value={prioritySort} onChange={(event) => setPrioritySort(event.target.value as PrioritySort)}>
              <option value="off">Off</option>
              <option value="high">Highest first</option>
              <option value="low">Lowest first</option>
            </select>
          </label>
        )}
        {staff && (
          <AssigneeFilter label="4. Assignee" value={assignee} onChange={setAssignee} tickets={tickets} excludeId={user?.id ?? ''} />
        )}
        <button className="btn ghost" type="button" onClick={clearFilters}>Clear filters</button>
      </form>}
      {filtersOpen && (
        <p className="hint" style={{ marginTop: -4, marginBottom: 12 }}>
          Applied in order: status, then date, then priority, then assignee. When priority is on, it groups the list, and date orders tickets that share a priority. When update times match, opened time breaks the tie. Leave every status unchecked to show all. With both sorts off, the list stays newest first.
        </p>
      )}
      <div className="inbox-list">
        {visible.length === 0 && <p className="hint">{tickets.length === 0 ? 'No requests yet.' : 'No requests match these filters.'}</p>}
        {visible.map((ticket) => (
          <Link key={ticket.id} className={(staff ? ticket.stage === 'Done' : ticket.customerStatus === 'Resolved') ? 'inbox-item resolved' : 'inbox-item'} to={staff ? `/tickets/${ticket.id}` : `/crm/${ticket.id}`}>
            <span className="mono">{ticket.id}</span>
            <div>
              <h3>{ticket.title}</h3>
              {!staff && <p>{ticket.publicStatus}</p>}
              <div className="pill-row">
                <span className="stage" data-stage={staff ? ticket.stage : ticket.customerStatus}>{staff ? ticket.stage : ticket.customerStatus}</span>
                {staff && ticket.priority && <span className={`prio ${ticket.priority}`}>{priorityLabel(ticket.priority)}</span>}
                {ticket.productType && <span className="hint">{ticket.productType}</span>}
                <span className="hint">{formatWhen(ticket.updatedAt)}</span>
              </div>
            </div>
            {staff && <OwnerAvatar name={ticket.assignee?.fullName} role={ticket.assignee?.role} />}
          </Link>
        ))}
      </div>
    </Shell>
  );
}
