namespace ControleAcessoVeiculos.Application;

internal static class SearchPeriod
{
    private static readonly TimeSpan DefaultLength = TimeSpan.FromDays(30);

    /// <summary>
    /// Start used when the client sends only the end. Near the first day of the calendar there is
    /// no such start, and a value after the end makes the period invalid.
    /// </summary>
    public static DateTimeOffset DefaultStart(DateTimeOffset to) =>
        to - DateTimeOffset.MinValue >= DefaultLength ? to - DefaultLength : DateTimeOffset.MaxValue;
}
