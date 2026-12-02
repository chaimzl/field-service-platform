import { inject, Injectable, signal } from '@angular/core';
import { DialogService } from '@field-service/shared/ui-design-system';
import { TechnicianSession } from '@field-service/technician/data-access-offline';
import { SignOutDialog } from './sign-out-dialog';

/**
 * What every "sign out" button of the technician app does.
 * Signing out erases the local copy. Changes that could not be sent would be erased with it,
 * so the technician decides: stay signed in, or sign out and lose them.
 *
 * עברית: מה שכל כפתור "יציאה" באפליקציית הטכנאי עושה.
 * יציאה מוחקת את העותק המקומי. שינויים שלא הצליחו להישלח היו נמחקים איתו,
 * ולכן הטכנאי מחליט: להישאר מחובר, או לצאת ולאבד אותם.
 */
@Injectable({ providedIn: 'root' })
export class SignOutFlow {
  private readonly session = inject(TechnicianSession);
  private readonly dialogs = inject(DialogService);

  /**
   * True while the app tries to send what is waiting, before it knows whether to ask.
   * עברית: true בזמן שהאפליקציה מנסה לשלוח את מה שממתין, לפני שהיא יודעת אם לשאול.
   */
  readonly checking = signal(false);

  async start(): Promise<void> {
    if (this.checking()) return;

    this.checking.set(true);
    const waiting = await this.session.sendWaitingChanges().finally(() => this.checking.set(false));

    if (waiting === 0) {
      await this.session.signOut();
      return;
    }
    this.dialogs.open<boolean, number>(SignOutDialog, waiting).subscribe((confirmed) => {
      if (confirmed) void this.session.signOut();
    });
  }
}
