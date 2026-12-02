import { afterRenderEffect, ChangeDetectionStrategy, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import type { Message } from '@field-service/shared/api-models';
import { Button, Icon, TimePipe } from '@field-service/shared/ui-design-system';

/** A message as the chat shows it. `pending` marks a message that waits to be sent (technician offline). */
export type ChatMessage = Message & { pending?: boolean };

/**
 * The conversation of one event between the dispatchers and the assigned technician.
 * It only displays messages and emits what the user typed; sending is up to the parent.
 */
@Component({
  selector: 'fs-event-chat',
  imports: [Button, Icon, TimePipe],
  templateUrl: './event-chat.html',
  host: { class: 'panel flex flex-col overflow-hidden' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventChat {
  readonly heading = input.required<string>();
  readonly messages = input.required<ChatMessage[]>();
  readonly currentUserId = input.required<string>();
  readonly placeholder = input('כתיבת הודעה');
  /** When set, the composer is replaced by this explanation (no technician yet, event closed). */
  readonly readOnlyReason = input<string | null>(null);

  readonly send = output<string>();

  protected readonly draft = signal('');
  private readonly messageList = viewChild<ElementRef<HTMLElement>>('messageList');

  constructor() {
    // Keep the newest message in view whenever the list changes.
    afterRenderEffect(() => {
      this.messages();
      const list = this.messageList()?.nativeElement;
      if (list) list.scrollTop = list.scrollHeight;
    });
  }

  protected submit(): void {
    const text = this.draft().trim();
    if (!text) return;

    this.send.emit(text);
    this.draft.set('');
  }

  /** Enter sends; Shift+Enter adds a line. */
  protected onEnter(event: Event): void {
    if ((event as KeyboardEvent).shiftKey) return;
    event.preventDefault();
    this.submit();
  }
}
