namespace ControleAcessoVeiculos.Application.AdministrativeReports;

public sealed class ReportExportConfirmationService(
    ReportExportConfirmationStore confirmations,
    IAdministrativeReportExportSecurity exportSecurity,
    IAdministrativeReportStore reportStore)
{
    // Null when the account confirms exports with its local password.
    public async Task<ReportExportConfirmation?> BeginAsync(
        ReportExportSession session,
        ReportExportRequest request,
        CancellationToken cancellationToken) =>
        await exportSecurity.FindAccountAsync(session, cancellationToken) is { UsesGoogle: true }
            ? confirmations.Begin(session, request)
            : null;

    public async Task<(ReportExportAccount? Account, ReportExportConfirmation? Confirmation)> GetAsync(
        ReportExportSession session,
        CancellationToken cancellationToken) =>
        (await exportSecurity.FindAccountAsync(session, cancellationToken), confirmations.Find(session));

    // The subject comes from a Google identity token already validated with a verified email.
    public async Task<ReportExportConfirmationState> CompleteAsync(
        string id,
        string? googleSubject,
        CancellationToken cancellationToken)
    {
        if (confirmations.Find(id) is not { State: ReportExportConfirmationState.Pending } pending)
        {
            return ReportExportConfirmationState.Expired;
        }

        var account = await exportSecurity.FindAccountAsync(pending.Session, cancellationToken);
        var outcome = account is not { UsesGoogle: true }
            ? ReportExportConfirmationState.Failed
            : string.Equals(account.GoogleSubject, googleSubject?.Trim(), StringComparison.Ordinal)
                ? ReportExportConfirmationState.Confirmed
                : ReportExportConfirmationState.WrongAccount;
        return await ResolveAsync(pending, outcome, cancellationToken);
    }

    public async Task<ReportExportConfirmationState> RejectAsync(
        string id,
        ReportExportConfirmationState outcome,
        CancellationToken cancellationToken) =>
        confirmations.Find(id) is { State: ReportExportConfirmationState.Pending } pending
            ? await ResolveAsync(pending, outcome, cancellationToken)
            : ReportExportConfirmationState.Expired;

    private async Task<ReportExportConfirmationState> ResolveAsync(
        ReportExportConfirmation pending,
        ReportExportConfirmationState outcome,
        CancellationToken cancellationToken)
    {
        if (!confirmations.TryClaimAnswer(pending.Id))
        {
            return ReportExportConfirmationState.Expired;
        }

        var audited = await reportStore.TryRecordExportConfirmationAsync(
            pending.Session.UserId,
            pending.Request.ReportType,
            outcome,
            cancellationToken);
        return confirmations.Resolve(
            pending.Id,
            audited ? outcome : ReportExportConfirmationState.Failed);
    }
}
