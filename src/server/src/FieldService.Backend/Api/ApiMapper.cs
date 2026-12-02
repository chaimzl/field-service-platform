using FieldService.Backend.Application;
using FieldService.Backend.Persistence;
using FieldService.Domain;

namespace FieldService.Backend.Api;

/// <summary>
/// Builds the API bodies from the domain objects, as the signed-in user is allowed to see them.
/// This is the one place where a technician's view of an event differs from a dispatcher's.
/// עברית: בונה את גופי ה-API מאובייקטי הדומיין, כפי שהמשתמש המחובר רשאי לראות אותם.
/// זה המקום היחיד שבו מה שטכנאי רואה באירוע שונה ממה שסדרן רואה.
/// </summary>
public sealed class ApiMapper(UserDirectory users, EventQueries queries, ICurrentUser currentUser)
{
    public async Task<FieldEventDto> ToDtoAsync(FieldEvent fieldEvent) => (await ToDtosAsync([fieldEvent]))[0];

    public async Task<List<FieldEventDto>> ToDtosAsync(IReadOnlyCollection<FieldEvent> events)
    {
        var unread = await queries.UnreadCountsAsync([.. events.Select(e => e.Id)]);
        var names = await users.AllAsync();
        return [.. events.Select(e => Fill(new FieldEventDto(), e, names, unread))];
    }

    public async Task<FieldEventDetailsDto> ToDetailsAsync(FieldEvent fieldEvent)
    {
        var unread = await queries.UnreadCountsAsync([fieldEvent.Id]);
        var names = await users.AllAsync();

        var details = Fill(new FieldEventDetailsDto(), fieldEvent, names, unread);
        details.History =
        [
            .. fieldEvent.History.OrderBy(change => change.At).ThenBy(change => change.Id).Select(change => new StatusChangeDto(
                change.Id.ToString(),
                change.At,
                change.From,
                change.To,
                Ref(names, change.ActorId),
                Ref(names, change.AssigneeId),
                Ref(names, change.PreviousAssigneeId),
                change.Note)),
        ];
        details.Messages = [.. fieldEvent.Messages.OrderBy(message => message.SentAt).ThenBy(message => message.Id).Select(message => ToDto(message, names))];
        return details;
    }

    public async Task<MessageDto> ToDtoAsync(Message message) => ToDto(message, await users.AllAsync());

    public async Task<List<AssignmentRequestDto>> ToDtosAsync(IEnumerable<AssignmentRequest> requests)
    {
        var names = await users.AllAsync();
        return
        [
            .. requests.Select(request => new AssignmentRequestDto(
                request.Id.ToString(),
                EventIds.Format(request.EventId),
                Ref(names, request.TechnicianId)!,
                request.Note,
                request.Status,
                request.CreatedAt,
                request.DecidedAt,
                Ref(names, request.DecidedById))),
        ];
    }

    public static TechnicianDto ToDto(TechnicianView technician) =>
        new(
            technician.User.Id.ToString(),
            technician.User.Name,
            technician.Online,
            technician.User.LastSeenAt,
            technician.PushRegistered,
            technician.PushDeviceName,
            [.. technician.ActiveEventIds.Select(EventIds.Format)]);

    public static UserDto ToDto(User user) => new(user.Id.ToString(), user.Name, user.Role);

    /// <summary>
    /// `Channel` tells how the notification reached the user: confirmed by a connected client,
    /// sent as Web Push, or neither yet.
    /// עברית: Channel אומר איך ההתראה הגיעה למשתמש: אושרה על ידי לקוח מחובר, נשלחה כהתראת Push, או עדיין אף אחד מהם.
    /// </summary>
    public static UserNotificationDto ToDto(Notification notification) =>
        new(
            notification.Id.ToString(),
            notification.Kind,
            notification.EventId is { } eventId ? EventIds.Format(eventId) : null,
            notification.Title,
            notification.Body,
            notification.CreatedAt,
            Read: notification.ReadAt is not null,
            notification.ReceivedAt is not null ? NotificationChannel.Live
                : notification.PushSentAt is not null ? NotificationChannel.Push
                : NotificationChannel.Stored);

    private T Fill<T>(T dto, FieldEvent fieldEvent, IReadOnlyDictionary<int, User> names, Dictionary<int, int> unread)
        where T : FieldEventDto
    {
        // Personal details of the reporter are for dispatchers only.
        // עברית: פרטים אישיים של המדווח מיועדים לסדרנים בלבד.
        var visibleFields = currentUser.Actor.IsDispatcher ? fieldEvent.Fields : fieldEvent.Fields.Where(field => !field.DispatcherOnly);

        dto.Id = EventIds.Format(fieldEvent.Id);
        dto.Title = fieldEvent.Title;
        dto.Description = fieldEvent.Description;
        dto.Status = fieldEvent.Status;
        dto.Priority = fieldEvent.Priority;
        dto.Location = new EventLocationDto(fieldEvent.Location.Address, fieldEvent.Location.Latitude, fieldEvent.Location.Longitude);
        dto.Source = new EventSourceDto(fieldEvent.Source.SourceId, fieldEvent.Source.Name, fieldEvent.Source.AgentName, fieldEvent.Source.ExternalId);
        dto.Fields = [.. visibleFields.Select(field => new EventFieldDto(field.Label, field.Value, field.Abnormal))];
        dto.Assignee = Ref(names, fieldEvent.AssigneeId);
        dto.Version = fieldEvent.Version;
        dto.AssignmentNumber = fieldEvent.AssignmentNumber;
        dto.CreatedAt = fieldEvent.CreatedAt;
        dto.AssignedAt = fieldEvent.AssignedAt;
        dto.ClosedAt = fieldEvent.ClosedAt;
        dto.Acknowledged = fieldEvent.Acknowledged;
        dto.UnreadMessages = unread.GetValueOrDefault(fieldEvent.Id);
        return dto;
    }

    private static MessageDto ToDto(Message message, IReadOnlyDictionary<int, User> names) =>
        new(message.Id.ToString(), EventIds.Format(message.EventId), Ref(names, message.SenderId)!, message.SenderRole, message.Text, message.SentAt);

    private static UserRefDto? Ref(IReadOnlyDictionary<int, User> names, int? userId) =>
        userId is { } id && names.TryGetValue(id, out var user) ? new UserRefDto(user.Id.ToString(), user.Name) : null;
}
