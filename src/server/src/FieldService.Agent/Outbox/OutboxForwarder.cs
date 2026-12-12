namespace FieldService.Agent.Outbox;

/// <summary>
/// Runs a round of `IOutboxDelivery` every two seconds, the first one at start, each in a scope of
/// its own (and so with a new DbContext). It holds no rule of delivery; those are in OutboxDelivery.
///
/// עברית: מריץ סבב של IOutboxDelivery כל שתי שניות, את הראשון מיד בעלייה, כל סבב ב-scope משלו
/// (ולכן עם DbContext חדש). אין בו אף כלל של מסירה; הם נמצאים ב-OutboxDelivery.
/// </summary>
public sealed class OutboxForwarder(IServiceScopeFactory scopes, TimeProvider clock, ILogger<OutboxForwarder> logger) : BackgroundService
{
    private static readonly TimeSpan PollInterval = TimeSpan.FromSeconds(2);

    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        using var timer = new PeriodicTimer(PollInterval, clock);
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<IOutboxDelivery>().ForwardDueAsync(stopping);
            }
            catch (Exception exception) when (!stopping.IsCancellationRequested)
            {
                // Only a shutdown ends the forwarder. Any other failure, a cancellation included,
                // costs one round: an exception that left ExecuteAsync would stop the whole Agent.
                // עברית: רק כיבוי עוצר את ה-forwarder. כל כישלון אחר, כולל ביטול, עולה סבב אחד:
                // חריגה שיוצאת מ-ExecuteAsync הייתה עוצרת את כל ה-Agent.
                logger.LogError(exception, "Outbox round failed; it will run again");
            }
        }
        while (await timer.WaitForNextTickAsync(stopping));
    }
}
