namespace FieldService.Backend.Persistence;

public enum NotificationKind
{
    EventCreated,
    EventAssigned,
    EventTransferredToYou,
    EventTransferredAway,
    StatusChanged,
    MessageReceived,
    AssignmentRequested,
    AssignmentRequestApproved,
    AssignmentRequestRejected,
}

/// <summary>
/// A stored message to one user about something that happened. The row is written in the same
/// transaction as the change that caused it, so a notification is never lost and never invented.
/// The `Push...` columns make the row its own delivery task (a transactional outbox): the
/// <see cref="Notifications.PushDeliveryWorker"/> sends a Web Push message when `PushDueAt` passes
/// and the client has not confirmed the notification by then.
///
/// עברית: התראה (notification) - הודעה שמורה למשתמש אחד על משהו שקרה. השורה נכתבת באותה טרנזקציה
/// של השינוי שגרם לה, כך שהתראה לא הולכת לאיבוד ולא נוצרת סתם.
/// עמודות ה-Push הופכות את השורה למשימת המסירה של עצמה (transactional outbox): ה-PushDeliveryWorker
/// שולח התראת Push כש-PushDueAt חולף והלקוח עוד לא אישר את קבלת ההתראה.
/// </summary>
public sealed class Notification
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public NotificationKind Kind { get; set; }
    public int? EventId { get; set; }
    public string Title { get; set; } = "";
    public string? Body { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ReadAt { get; set; }

    /// <summary>
    /// When a connected client confirmed that the notification reached the screen.
    /// עברית: מתי לקוח מחובר אישר שההתראה הגיעה למסך.
    /// </summary>
    public DateTimeOffset? ReceivedAt { get; set; }

    /// <summary>
    /// When to send it as Web Push if it is still unconfirmed. Null: nothing left to do.
    /// עברית: מתי לשלוח אותה כהתראת Push אם היא עדיין לא אושרה. null: לא נשאר מה לעשות.
    /// </summary>
    public DateTimeOffset? PushDueAt { get; set; }

    public DateTimeOffset? PushSentAt { get; set; }
    public int PushAttempts { get; set; }
}

/// <summary>
/// One browser of one user that agreed to receive Web Push.
/// עברית: דפדפן אחד של משתמש אחד שהסכים לקבל התראות Push.
/// </summary>
public sealed class PushSubscription
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string Endpoint { get; set; } = "";
    public string P256dh { get; set; } = "";
    public string Auth { get; set; } = "";
    public string? DeviceName { get; set; }
}

/// <summary>
/// How many messages of an event one user has not read yet.
/// עברית: כמה הודעות של אירוע משתמש מסוים עוד לא קרא.
/// </summary>
public sealed class UnreadCounter
{
    public int EventId { get; set; }
    public int UserId { get; set; }
    public int Count { get; set; }
}

/// <summary>
/// The stored answer to a command that carried an idempotency key, so a repeat returns it unchanged.
/// עברית: התשובה השמורה לפקודה שנשאה מפתח idempotency, כדי שחזרה עליה תחזיר אותה ללא שינוי.
/// </summary>
public sealed class HandledCommand
{
    public int UserId { get; set; }
    public string Key { get; set; } = "";
    public string ResponseJson { get; set; } = "";
    public DateTimeOffset HandledAt { get; set; }
}
