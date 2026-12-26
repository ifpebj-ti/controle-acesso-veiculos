namespace ControleAcessoVeiculos.Domain.Policies;

/// <summary>A stay occupies its slot from the entry up to, but not including, the end; no end means still present.</summary>
public readonly record struct EventStay(DateTime EnteredAtUtc, DateTime? EndedAtUtc);

public static class EventOccupancyPolicy
{
    /// <summary>Returns the largest number of stays present at the same instant within the interval.</summary>
    public static int MaximumSimultaneous(
        IEnumerable<EventStay> stays,
        DateTime startsAtUtc,
        DateTime? endsAtUtc)
    {
        var changes = new List<(DateTime At, int Delta)>();
        foreach (var stay in stays)
        {
            var from = stay.EnteredAtUtc > startsAtUtc ? stay.EnteredAtUtc : startsAtUtc;
            var until = stay.EndedAtUtc ?? DateTime.MaxValue;
            if (until <= from || (from > startsAtUtc && from >= endsAtUtc))
                continue;

            changes.Add((from, 1));
            changes.Add((until, -1));
        }

        var present = 0;
        var maximum = 0;
        // Departures sort first, so a slot freed at an instant can be taken at that same instant.
        foreach (var (_, delta) in changes.OrderBy(change => change.At).ThenBy(change => change.Delta))
        {
            present += delta;
            maximum = Math.Max(maximum, present);
        }

        return maximum;
    }
}
