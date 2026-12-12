namespace FieldService.Backend.Notifications;

/// <summary>
/// Runs a round of `IPushDelivery` every second, each in a scope of its own (and so with a new
/// DbContext). It holds no rule of delivery; those are in PushDelivery.
/// One worker is enough for one Backend process; several processes would need a lease on the rows.
///
/// עברית: מריץ סבב של IPushDelivery בכל שנייה, כל סבב ב-scope משלו (ולכן עם DbContext חדש).
/// אין בו אף כלל של מסירה; הם נמצאים ב-PushDelivery.
/// worker אחד מספיק לתהליך Backend יחיד; כמה תהליכים יצטרכו נעילה זמנית (lease) על השורות.
/// </summary>
public sealed class PushDeliveryWorker(IServiceScopeFactory scopes, TimeProvider clock, ILogger<PushDeliveryWorker> logger) : BackgroundService
{
    private static readonly TimeSpan PollInterval = TimeSpan.FromSeconds(1);

    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        using var timer = new PeriodicTimer(PollInterval, clock);
        while (await timer.WaitForNextTickAsync(stopping))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<IPushDelivery>().DeliverDueAsync(stopping);
            }
            catch (Exception exception) when (!stopping.IsCancellationRequested)
            {
                // Only a shutdown ends the worker. Any other failure, a cancellation included (an
                // HttpClient timeout is one), costs one round: an exception that left ExecuteAsync
                // would stop the whole Backend process.
                // עברית: רק כיבוי עוצר את ה-worker. כל כישלון אחר, כולל ביטול (timeout של HttpClient הוא
                // כזה), עולה סבב אחד: חריגה שיוצאת מ-ExecuteAsync הייתה עוצרת את כל תהליך ה-Backend.
                logger.LogError(exception, "Push delivery round failed; it will run again");
            }
        }
    }
}
