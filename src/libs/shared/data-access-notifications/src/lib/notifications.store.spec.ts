import { TestBed } from '@angular/core/testing';
import type { UserNotification } from '@field-service/shared/api-models';
import { NotificationsService, RealtimeService } from '@field-service/shared/data-access-api';
import { NEVER, of, Subject } from 'rxjs';
import { NotificationsStore } from './notifications.store';

const notification = { id: '41', title: 'אירוע חדש', read: false } as unknown as UserNotification;

describe('NotificationsStore', () => {
  const available = new Subject<{ notificationId: string }>();
  const api = {
    getNotification: vi.fn(),
    confirmNotificationReceived: vi.fn(),
    listNotifications: vi.fn(),
  };
  let visibility: DocumentVisibilityState;

  beforeEach(() => {
    vi.resetAllMocks();
    api.getNotification.mockReturnValue(of(notification));
    api.confirmNotificationReceived.mockReturnValue(of(undefined));
    api.listNotifications.mockReturnValue(of([]));

    // jsdom says every page is visible; the tests choose.
    // עברית: jsdom אומר שכל דף גלוי; הבדיקות בוחרות.
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);

    TestBed.configureTestingModule({
      providers: [
        { provide: NotificationsService, useValue: api },
        { provide: RealtimeService, useValue: { on: () => available, connected: NEVER } },
      ],
    });
    TestBed.inject(NotificationsStore);
  });

  afterEach(() => vi.restoreAllMocks());

  it('confirms a live notification that a visible page showed', () => {
    available.next({ notificationId: '41' });

    expect(TestBed.inject(NotificationsStore).notifications()).toEqual([notification]);
    expect(api.confirmNotificationReceived).toHaveBeenCalledWith('41');
  });

  it('does not confirm from a page in the background, so the push reaches every device', () => {
    visibility = 'hidden';

    available.next({ notificationId: '41' });

    expect(TestBed.inject(NotificationsStore).notifications()).toEqual([notification]);
    expect(api.confirmNotificationReceived).not.toHaveBeenCalled();
  });
});
