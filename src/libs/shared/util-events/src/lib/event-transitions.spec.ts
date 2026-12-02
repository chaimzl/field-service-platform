import type { EventStatus, FieldEvent, User } from '@field-service/shared/api-models';
import { canAssign, canTransfer, canTransition } from './event-transitions';

const dispatcher: User = { id: 'shira', name: 'שירה לוי', role: 'dispatcher' };
const assignee: User = { id: 'yossi', name: 'יוסי אברהם', role: 'technician' };
const otherTechnician: User = { id: 'dana', name: 'דנה כהן', role: 'technician' };

const eventIn = (status: EventStatus): Pick<FieldEvent, 'status' | 'assignee'> => ({
  status,
  assignee: status === 'new' ? null : { id: assignee.id, name: assignee.name },
});

describe('canTransition', () => {
  it('lets only the assigned technician start work', () => {
    expect(canTransition(eventIn('assigned'), 'inProgress', assignee)).toBe(true);
    expect(canTransition(eventIn('assigned'), 'inProgress', otherTechnician)).toBe(false);
    expect(canTransition(eventIn('assigned'), 'inProgress', dispatcher)).toBe(false);
  });

  it('lets the assigned technician pause and resume', () => {
    expect(canTransition(eventIn('inProgress'), 'waitingForInfo', assignee)).toBe(true);
    expect(canTransition(eventIn('waitingForInfo'), 'inProgress', assignee)).toBe(true);
  });

  it('lets the assigned technician or a dispatcher close an event in progress', () => {
    expect(canTransition(eventIn('inProgress'), 'done', assignee)).toBe(true);
    expect(canTransition(eventIn('inProgress'), 'done', dispatcher)).toBe(true);
    expect(canTransition(eventIn('inProgress'), 'done', otherTechnician)).toBe(false);
  });

  it('does not let anyone close an event that is not in progress', () => {
    for (const status of ['new', 'assigned', 'waitingForInfo'] as const) {
      expect(canTransition(eventIn(status), 'done', dispatcher)).toBe(false);
      expect(canTransition(eventIn(status), 'done', assignee)).toBe(false);
    }
  });

  it('lets only a dispatcher cancel, from any active status', () => {
    for (const status of ['new', 'assigned', 'inProgress', 'waitingForInfo'] as const) {
      expect(canTransition(eventIn(status), 'cancelled', dispatcher)).toBe(true);
      expect(canTransition(eventIn(status), 'cancelled', assignee)).toBe(false);
    }
  });

  it('allows nothing from a final status', () => {
    for (const status of ['done', 'cancelled'] as const) {
      for (const to of ['new', 'assigned', 'inProgress', 'waitingForInfo', 'done', 'cancelled'] as const) {
        expect(canTransition(eventIn(status), to, dispatcher)).toBe(false);
      }
    }
  });
});

describe('canAssign and canTransfer', () => {
  it('assigns only a new event, by a dispatcher', () => {
    expect(canAssign(eventIn('new'), dispatcher)).toBe(true);
    expect(canAssign(eventIn('assigned'), dispatcher)).toBe(false);
    expect(canAssign(eventIn('new'), assignee)).toBe(false);
  });

  it('transfers only an assigned, active event, by a dispatcher', () => {
    expect(canTransfer(eventIn('assigned'), dispatcher)).toBe(true);
    expect(canTransfer(eventIn('waitingForInfo'), dispatcher)).toBe(true);
    expect(canTransfer(eventIn('new'), dispatcher)).toBe(false);
    expect(canTransfer(eventIn('done'), dispatcher)).toBe(false);
    expect(canTransfer(eventIn('inProgress'), assignee)).toBe(false);
  });
});
