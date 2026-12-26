namespace ControleAcessoVeiculos.Application;

/// <summary>The last change an editor saw, sent back so that an outdated edition is refused.</summary>
internal static class ExpectedVersion
{
    /// <summary>PostgreSQL stores microseconds and .NET counts 100 nanoseconds.</summary>
    public static DateTime? ToStoredPrecision(DateTimeOffset? value) =>
        value is { } version
            ? version.UtcDateTime.AddTicks(-(version.UtcTicks % TimeSpan.TicksPerMicrosecond))
            : null;
}
