import { personName } from '../format';
import type { TicketSummary } from '../types';

function ownersByRole(tickets: TicketSummary[], excludeId: string) {
  const people = new Map<string, NonNullable<TicketSummary['assignee']>>();
  for (const ticket of tickets) {
    const owner = ticket.assignee;
    if (!owner || owner.id === excludeId) continue;
    if (owner.role !== 'developer' && owner.role !== 'support_qa') continue;
    people.set(owner.id, owner);
  }
  const named = (role: 'developer' | 'support_qa') =>
    [...people.values()]
      .filter((person) => person.role === role)
      .sort((a, b) => personName(a.fullName).localeCompare(personName(b.fullName)));
  return { developers: named('developer'), support: named('support_qa') };
}

export function AssigneeFilter({
  value,
  onChange,
  tickets,
  excludeId,
  label = 'Assignee',
}: {
  value: string;
  onChange: (value: string) => void;
  tickets: TicketSummary[];
  excludeId: string;
  label?: string;
}) {
  const { developers, support } = ownersByRole(tickets, excludeId);
  return (
    <label className="field">{label}
      <select aria-label="Assignee filter" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Anyone</option>
        <option value="me">My tickets</option>
        {developers.length > 0 && (
          <optgroup label="Developer">
            {developers.map((person) => (
              <option key={person.id} value={person.id}>{personName(person.fullName)}</option>
            ))}
          </optgroup>
        )}
        {support.length > 0 && (
          <optgroup label="Support/QA">
            {support.map((person) => (
              <option key={person.id} value={person.id}>{personName(person.fullName)}</option>
            ))}
          </optgroup>
        )}
      </select>
    </label>
  );
}
