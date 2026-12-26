using System.Security.Cryptography;

namespace ControleAcessoVeiculos.Application.AdministrativeReports;

// Kept in memory on purpose: a restart only forces a new confirmation. It requires a single
// API instance; more than one needs shared storage (ADR 0015).
public sealed class ReportExportConfirmationStore(TimeProvider timeProvider)
{
    public const int Capacity = 1000;
    public static readonly TimeSpan PassLifetime = TimeSpan.FromMinutes(5);
    public static readonly TimeSpan UseLifetime = TimeSpan.FromMinutes(2);

    // Finished entries stay a little longer so that the person learns why the export was refused.
    private static readonly TimeSpan Retention = TimeSpan.FromMinutes(10);

    private readonly Lock gate = new();
    private readonly Dictionary<ReportExportSession, ReportExportConfirmation> entries = [];

    public ReportExportConfirmation Begin(ReportExportSession session, ReportExportRequest request)
    {
        lock (gate)
        {
            var now = Now();
            foreach (var expired in entries.Values.Where(item => item.ExpiresAtUtc + Retention <= now).ToArray())
            {
                entries.Remove(expired.Session);
            }

            if (entries.Count >= Capacity && !entries.ContainsKey(session))
            {
                entries.Remove(entries.Values.MinBy(item => item.ExpiresAtUtc)!.Session);
            }

            var confirmation = new ReportExportConfirmation(
                RandomNumberGenerator.GetHexString(64, lowercase: true),
                session,
                request,
                ReportExportConfirmationState.Pending,
                now + PassLifetime);
            entries[session] = confirmation;
            return confirmation;
        }
    }

    public ReportExportConfirmation? Find(string id)
    {
        lock (gate)
        {
            return entries.Values.FirstOrDefault(item => item.Id == id) is { } entry
                ? WithCurrentState(entry)
                : null;
        }
    }

    public ReportExportConfirmation? Find(ReportExportSession session)
    {
        lock (gate)
        {
            return entries.TryGetValue(session, out var entry) ? WithCurrentState(entry) : null;
        }
    }

    // Only the first answer to a pending pass counts. Claiming it before the audit keeps the
    // audited outcome equal to the stored one.
    public bool TryClaimAnswer(string id)
    {
        lock (gate)
        {
            if (Find(id) is not { State: ReportExportConfirmationState.Pending, Answered: false } entry)
            {
                return false;
            }

            entries[entry.Session] = entry with { Answered = true };
            return true;
        }
    }

    // The deadline was checked by the claim, so it is not checked again here.
    public ReportExportConfirmationState Resolve(string id, ReportExportConfirmationState outcome)
    {
        lock (gate)
        {
            if (entries.Values.FirstOrDefault(item => item.Id == id) is not
                { State: ReportExportConfirmationState.Pending, Answered: true } entry)
            {
                return ReportExportConfirmationState.Expired;
            }

            entries[entry.Session] = entry with { State = outcome, ExpiresAtUtc = Now() + UseLifetime };
            return outcome;
        }
    }

    // Returns Confirmed to exactly one caller and removes the entry.
    public ReportExportConfirmationState Consume(ReportExportSession session, ReportExportRequest request)
    {
        lock (gate)
        {
            if (Find(session) is not { } entry || entry.Request != request)
            {
                return ReportExportConfirmationState.None;
            }

            if (entry.State == ReportExportConfirmationState.Confirmed)
            {
                entries.Remove(session);
            }

            return entry.State;
        }
    }

    private ReportExportConfirmation WithCurrentState(ReportExportConfirmation entry) =>
        entry.ExpiresAtUtc <= Now() &&
        entry.State is (ReportExportConfirmationState.Pending or ReportExportConfirmationState.Confirmed)
            ? entry with { State = ReportExportConfirmationState.Expired }
            : entry;

    private DateTime Now() => timeProvider.GetUtcNow().UtcDateTime;
}
