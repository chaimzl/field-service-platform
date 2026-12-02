import type { FieldEvent } from '@field-service/shared/api-models';
import { byPriorityThenNewest, isActive } from './event-status';

const event = (id: string, priority: boolean, createdAt: string) => ({ id, priority, createdAt }) as FieldEvent;

describe('isActive', () => {
  it('is true until the event is done or cancelled', () => {
    expect(isActive({ status: 'new' })).toBe(true);
    expect(isActive({ status: 'waitingForInfo' })).toBe(true);
    expect(isActive({ status: 'done' })).toBe(false);
    expect(isActive({ status: 'cancelled' })).toBe(false);
  });
});

describe('byPriorityThenNewest', () => {
  it('puts priority events first, then the newest', () => {
    const older = event('older', false, '2026-12-01T08:00:00Z');
    const newer = event('newer', false, '2026-12-01T09:00:00Z');
    const oldPriority = event('oldPriority', true, '2026-12-01T07:00:00Z');

    const sorted = [older, newer, oldPriority].sort(byPriorityThenNewest);

    expect(sorted.map((e) => e.id)).toEqual(['oldPriority', 'newer', 'older']);
  });
});
