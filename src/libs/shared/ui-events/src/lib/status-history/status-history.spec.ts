import type { StatusChange } from '@field-service/shared/api-models';
import { describeStatusChange } from './status-history';

const yossi = { id: 'yossi', name: 'יוסי אברהם' };
const dana = { id: 'dana', name: 'דנה כהן' };

const change = (partial: Partial<StatusChange>): StatusChange => ({
  id: 'h1',
  at: '2026-12-01T12:00:00Z',
  from: 'new',
  to: 'assigned',
  actor: null,
  assignee: null,
  previousAssignee: null,
  note: null,
  ...partial,
});

describe('describeStatusChange', () => {
  it('describes the creation with the source name', () => {
    expect(describeStatusChange(change({ from: null, to: 'new' }), 'מוקד 106')).toBe('חדש · נקלט ממוקד 106');
  });

  it('adds a hyphen before a source name that does not start with a Hebrew letter', () => {
    expect(describeStatusChange(change({ from: null, to: 'new' }), 'SCADA תחנות שאיבה')).toBe('חדש · נקלט מ-SCADA תחנות שאיבה');
  });

  it('names the technician on assignment', () => {
    expect(describeStatusChange(change({ assignee: yossi }), 'מוקד 106')).toBe('חדש ← מוקצה · ליוסי אברהם');
  });

  it('describes a transfer and the status it reset', () => {
    const transfer = change({ from: 'inProgress', to: 'assigned', assignee: dana, previousAssignee: yossi, note: 'קרובה יותר' });

    expect(describeStatusChange(transfer, 'מוקד 106')).toBe('העברה מיוסי אברהם לדנה כהן · בטיפול ← מוקצה · קרובה יותר');
  });

  it('adds the note to a plain status change', () => {
    const waiting = change({ from: 'inProgress', to: 'waitingForInfo', note: 'השער נעול' });

    expect(describeStatusChange(waiting, 'מוקד 106')).toBe('בטיפול ← ממתין למידע · השער נעול');
  });
});
