import { TestBed } from '@angular/core/testing';
import type { AssignmentRequest, FieldEvent } from '@field-service/shared/api-models';
import {
  AssignmentRequestsService,
  EventsService,
  MessagesService,
  RealtimeService,
  TechniciansService,
} from '@field-service/shared/data-access-api';
import { NEVER, of, throwError } from 'rxjs';
import { DispatchStore } from './dispatch.store';

const activeEvent = { id: '7', status: 'new', priority: false, receivedAt: '2026-12-04T08:00:00Z' } as unknown as FieldEvent;
const request = { id: '3', status: 'pending' } as unknown as AssignmentRequest;

describe('DispatchStore', () => {
  const eventsApi = { listEvents: vi.fn() };
  const techniciansApi = { listTechnicians: vi.fn() };
  const requestsApi = { listAssignmentRequests: vi.fn() };

  beforeEach(() => {
    vi.resetAllMocks();
    eventsApi.listEvents.mockImplementation(({ state }: { state: string }) => of(state === 'active' ? [activeEvent] : []));
    requestsApi.listAssignmentRequests.mockReturnValue(of([request]));

    TestBed.configureTestingModule({
      providers: [
        { provide: EventsService, useValue: eventsApi },
        { provide: TechniciansService, useValue: techniciansApi },
        { provide: AssignmentRequestsService, useValue: requestsApi },
        { provide: MessagesService, useValue: {} },
        { provide: RealtimeService, useValue: { on: () => NEVER, connected: NEVER } },
      ],
    });
  });

  // The case of the review: on the first load, a failed read of the technicians hid the queue too.
  // עברית: המקרה מהסקירה: בטעינה הראשונה, קריאה שנכשלה של הטכנאים הסתירה גם את התור.
  it('shows the queue and the requests when the technicians fail to load', () => {
    techniciansApi.listTechnicians.mockReturnValue(throwError(() => new Error('no answer')));
    const store = TestBed.inject(DispatchStore);

    store.load();

    expect(store.activeEvents()).toEqual([activeEvent]);
    expect(store.loaded()).toBe(true);
    expect(store.pendingRequests()).toEqual([request]);
    expect(store.technicians()).toEqual([]);
  });
});
