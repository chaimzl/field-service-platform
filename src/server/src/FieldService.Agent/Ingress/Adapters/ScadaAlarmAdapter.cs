using System.Globalization;

namespace FieldService.Agent.Ingress.Adapters;

// What a SCADA system sends when an alarm is raised at a pumping station: the alarm, the station, and
// the readings around it, each with its limits.
// עברית: מה שמערכת SCADA שולחת כשהתראה (alarm) עולה בתחנת שאיבה: ההתראה, התחנה, והקריאות סביבה,
// כל אחת עם הגבולות שלה.

public sealed record ScadaAlarm(
    string? AlarmId,
    string? Tag,
    string? Message,
    int? Priority,
    DateTimeOffset? RaisedAt,
    ScadaStation? Station,
    IReadOnlyList<ScadaReading>? Readings);

public sealed record ScadaStation(string? Code, string? Name, string? Address, double? Latitude, double? Longitude);

public sealed record ScadaReading(string? Tag, string? Name, double? Value, string? Unit, double? Low, double? High);

/// <summary>
/// The example source adapter: a SCADA alarm becomes a report. The alarm id is the external id, the
/// station is the location, and every reading is a field, marked abnormal when it is outside its limits.
/// The station's address comes in the alarm; a SCADA system that sends only a station code would need
/// a list of stations here.
///
/// עברית: ה-source adapter לדוגמה: התראת SCADA הופכת לדיווח. מזהה ההתראה הוא המזהה החיצוני, התחנה
/// היא המיקום, וכל קריאה היא שדה (field), שמסומן חריג (abnormal) כשהיא מחוץ לגבולות שלה.
/// הכתובת של התחנה מגיעה בהתראה; מערכת SCADA ששולחת רק קוד תחנה הייתה צריכה כאן רשימת תחנות.
/// </summary>
public sealed class ScadaAlarmAdapter : ISourceAdapter<ScadaAlarm>
{
    public const string FormatName = "scada-alarm";

    public string Format => FormatName;

    public AdaptedReport Adapt(ScadaAlarm alarm)
    {
        if (string.IsNullOrWhiteSpace(alarm.AlarmId))
        {
            return AdaptedReport.Invalid("alarmId is required");
        }

        if (string.IsNullOrWhiteSpace(alarm.Message))
        {
            return AdaptedReport.Invalid("message is required");
        }

        if (alarm.Station is not { Address: { Length: > 0 } address } station)
        {
            return AdaptedReport.Invalid("station.address is required");
        }

        if (alarm.Readings?.Any(reading => string.IsNullOrWhiteSpace(reading.Name) || reading.Value is null) == true)
        {
            return AdaptedReport.Invalid("every reading needs a name and a value");
        }

        var stationName = string.IsNullOrWhiteSpace(station.Name) ? station.Code : station.Name;
        List<ReportField> fields = [];
        if (!string.IsNullOrWhiteSpace(alarm.Tag))
        {
            fields.Add(new ReportField("תג SCADA", alarm.Tag));
        }

        if (alarm.Priority is { } priority)
        {
            fields.Add(new ReportField("עדיפות התראה", PriorityName(priority), Abnormal: priority == 1));
        }

        fields.AddRange((alarm.Readings ?? []).Select(reading => new ReportField(
            reading.Name,
            FormatValue(reading),
            Abnormal: reading.Value < reading.Low || reading.Value > reading.High)));

        return AdaptedReport.Of(new SourceReport(
            ExternalEventId: alarm.AlarmId,
            Title: string.IsNullOrWhiteSpace(stationName) ? alarm.Message : $"{alarm.Message} · {stationName}",
            Description: $"התראת SCADA{(string.IsNullOrWhiteSpace(station.Code) ? "" : $" מתחנה {station.Code}")}: {alarm.Message}",
            Location: new ReportLocation(address, station.Latitude, station.Longitude),
            OccurredAt: alarm.RaisedAt,
            Fields: fields));
    }

    /// <summary>
    /// SCADA priorities run from 1 (critical) to 4 (low).
    /// עברית: העדיפויות של SCADA הן מ-1 (קריטית) עד 4 (נמוכה).
    /// </summary>
    private static string PriorityName(int priority) => priority switch
    {
        1 => "1 · קריטית",
        2 => "2 · גבוהה",
        3 => "3 · בינונית",
        4 => "4 · נמוכה",
        _ => priority.ToString(CultureInfo.InvariantCulture),
    };

    private static string FormatValue(ScadaReading reading)
    {
        var value = reading.Value!.Value.ToString("0.##", CultureInfo.InvariantCulture);
        return string.IsNullOrWhiteSpace(reading.Unit) ? value : $"{value} {reading.Unit}";
    }
}
