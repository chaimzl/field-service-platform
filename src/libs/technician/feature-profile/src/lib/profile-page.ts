import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PushRegistration } from '@field-service/shared/data-access-notifications';
import { Avatar, Button, Icon, PushCard } from '@field-service/shared/ui-design-system';
import { AuthStore } from '@field-service/shared/util-auth';
import { Connectivity, TechnicianEventsStore } from '@field-service/technician/data-access-offline';
import { SignOutFlow } from './sign-out-flow';

/**
 * The technician's own page: who is signed in, notification settings and the connection state.
 * עברית: העמוד האישי של הטכנאי: מי מחובר, הגדרות התראות ומצב החיבור.
 */
@Component({
  selector: 'fs-profile-page',
  imports: [Avatar, Button, Icon, PushCard],
  template: `
    <div class="mx-auto grid max-w-[720px] gap-4 p-4 md:p-6">
      @if (user(); as signedInUser) {
        <section class="panel flex items-center gap-4 p-5">
          <fs-avatar size="lg" [userId]="signedInUser.id" [name]="signedInUser.name" />
          <div class="flex-1">
            <h1 class="text-[17px] font-semibold">{{ signedInUser.name }}</h1>
            <div class="caption">טכנאי</div>
          </div>
          <button fsButton type="button" [disabled]="signOut.checking()" (click)="signOut.start()"><fs-icon name="logout" />יציאה</button>
        </section>
      }

      <section class="panel overflow-hidden">
        <h2 class="px-5 pt-4 pb-2 text-[15px] font-semibold">התראות</h2>
        <fs-push-card
          [status]="push.status()"
          (enable)="push.enable()"
          heading="שלא תפספסו הקצאה"
          explanation="הטלפון יתריע על הקצאה חדשה גם כשהאפליקציה סגורה."
        />
        <p class="caption px-5 pb-4 leading-relaxed">כל מכשיר נשמר בשרת כמנוי נפרד. התראה נשלחת לכל המכשירים הרשומים.</p>
      </section>

      <section class="panel grid gap-2 p-5">
        <h2 class="text-[15px] font-semibold">חיבור</h2>
        <div class="flex items-center gap-2 text-[13.5px]">
          @if (online()) {
            <span class="size-2 rounded-full bg-ok"></span>מחובר לשרת
          } @else {
            <fs-icon name="wifi-off" class="text-crit" />אין קליטה · הפעולות נשמרות בטלפון
          }
        </div>
        @if (pendingCount(); as count) {
          <div class="caption">{{ count === 1 ? 'שינוי אחד ממתין' : count + ' שינויים ממתינים' }} לשליחה</div>
        }
      </section>
    </div>
  `,
  host: { class: 'block h-full overflow-y-auto' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePage {
  protected readonly user = inject(AuthStore).user;
  protected readonly online = inject(Connectivity).online;
  private readonly store = inject(TechnicianEventsStore);

  protected readonly signOut = inject(SignOutFlow);
  protected readonly push = inject(PushRegistration);

  protected pendingCount(): number {
    return this.store.outbox().length;
  }
}
