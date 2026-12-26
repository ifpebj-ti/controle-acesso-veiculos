using ControleAcessoVeiculos.Application.AdministrativeReports;

namespace ControleAcessoVeiculos.Application.Tests;

public sealed class AdministrativeReportServiceTests
{
    private static readonly TimeZoneInfo InstitutionalTimeZone =
        TimeZoneInfo.FindSystemTimeZoneById("America/Recife");

    private static readonly ReportExportSession Session = new(7, 3, Guid.NewGuid());

    [Theory]
    [InlineData("ABC-1234", "ABC1234")]
    [InlineData(" abc - 1d23 ", "abc1d23")]
    [InlineData("-", "-")]
    public async Task PlateFilterIgnoresTheSeparatorsShownOnScreen(string typed, string expected)
    {
        var store = new FakeStore();

        var result = await CreateService(store).SearchVehicleMovementsAsync(
            new(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 2), Plate: typed),
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportStatus.Success, result.Status);
        Assert.Equal(expected, store.Criteria!.Plate);
    }

    [Fact]
    public async Task VehicleMovementQueryUsesInstitutionalBoundariesAndAuditsConsultation()
    {
        var store = new FakeStore();
        var service = CreateService(store);

        var result = await service.SearchVehicleMovementsAsync(
            new(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 2), Plate: " abc "),
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportStatus.Success, result.Status);
        Assert.NotNull(store.Criteria);
        Assert.Equal("abc", store.Criteria.Plate);
        Assert.Equal(
            new DateTime(2026, 10, 1, 3, 0, 0, DateTimeKind.Utc),
            store.Criteria.FromUtc);
        Assert.Equal(
            new DateTime(2026, 10, 3, 3, 0, 0, DateTimeKind.Utc),
            store.Criteria.ToExclusiveUtc);
        Assert.Equal((7, "VehicleMovements"), store.LastAudit);
    }

    [Theory]
    [InlineData("2026-10-02", "2026-10-01", 1, 25, "period")]
    [InlineData("2026-09-01", "2026-10-02", 1, 25, "period")]
    [InlineData("2026-10-01", "2026-10-01", 0, 25, "page")]
    [InlineData("2026-10-01", "2026-10-01", 1, 101, "pageSize")]
    [InlineData("9999-12-31", "9999-12-31", 1, 25, "period")]
    public async Task InvalidVehicleMovementQueryIsRejectedWithoutStoreAccess(
        string from,
        string to,
        int page,
        int pageSize,
        string expectedError)
    {
        var store = new FakeStore();
        var service = CreateService(store);

        var result = await service.SearchVehicleMovementsAsync(
            new(DateOnly.Parse(from), DateOnly.Parse(to), Page: page, PageSize: pageSize),
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportStatus.Invalid, result.Status);
        Assert.Contains(expectedError, result.Errors.Keys);
        Assert.Null(store.Criteria);
        Assert.Null(store.LastAudit);
    }

    [Fact]
    public async Task InstitutionalFleetQueryAcceptsEmptyResultAndAuditsConsultation()
    {
        var store = new FakeStore();
        var service = CreateService(store);

        var result = await service.SearchInstitutionalFleetAsync(
            new(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 1)),
            9,
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportStatus.Success, result.Status);
        Assert.Empty(result.Report!.Items);
        Assert.Equal((9, "InstitutionalFleet"), store.LastAudit);
    }

    [Fact]
    public async Task UnknownStatusIsRejectedInsteadOfReturningAFalseEmptyReport()
    {
        var store = new FakeStore();
        var service = CreateService(store);

        var result = await service.SearchVehicleMovementsAsync(
            new(
                new DateOnly(2026, 10, 1),
                new DateOnly(2026, 10, 1),
                Status: "situacao-inexistente"),
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportStatus.Invalid, result.Status);
        Assert.Contains("status", result.Errors.Keys);
        Assert.Null(store.Criteria);
    }

    [Fact]
    public async Task ExportConfirmsPasswordRendersPdfAndAuditsSuccess()
    {
        var store = new FakeStore();
        var security = new FakeExportSecurity();
        var renderer = new FakePdfRenderer();
        var service = CreateService(store, security, renderer);

        var result = await service.ExportVehicleMovementsAsync(
            new(
                new DateOnly(2026, 10, 1),
                new DateOnly(2026, 10, 2),
                Plate: " abc1234 "),
            Session,
            "Current-test-password-123!",
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportExportStatus.Success, result.Status);
        Assert.Equal("movimentacoes-veiculos-2026-10-01-a-2026-10-02.pdf",
            result.Report!.FileName);
        Assert.Equal("Current-test-password-123!", security.Password);
        Assert.Equal((7, "VehicleMovements", true), store.LastExportAudit);
        Assert.Equal("ABC1234", renderer.LastVehicleReport!.Filters["plate"]?.ToUpperInvariant());
    }

    [Fact]
    public async Task ExportRejectsInvalidPasswordBeforeLoadingReportAndAuditsFailure()
    {
        var store = new FakeStore();
        var security = new FakeExportSecurity { Authorized = false };
        var service = CreateService(store, security, new FakePdfRenderer());

        var result = await service.ExportVehicleMovementsAsync(
            new(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 1)),
            Session,
            "Wrong-test-password-123!",
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportExportStatus.Unauthorized, result.Status);
        Assert.Null(store.Criteria);
        Assert.Equal((7, "VehicleMovements", false), store.LastExportAudit);
    }

    [Fact]
    public async Task ExportReportsThePasswordConfirmationPauseWithoutLoadingTheReport()
    {
        var store = new FakeStore();
        var security = new FakeExportSecurity { RetryAfter = TimeSpan.FromMinutes(5) };
        var service = CreateService(store, security, new FakePdfRenderer());

        var result = await service.ExportInstitutionalFleetAsync(
            new(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 1)),
            Session,
            "Current-test-password-123!",
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportExportStatus.Throttled, result.Status);
        Assert.Equal(TimeSpan.FromMinutes(5), result.RetryAfter);
        Assert.Equal(3, security.CredentialVersion);
        Assert.Null(store.Criteria);
        Assert.Equal((7, "InstitutionalFleet", false), store.LastExportAudit);
    }

    [Fact]
    public async Task InstitutionalFleetExportUsesDedicatedRendererAndFileName()
    {
        var store = new FakeStore();
        var renderer = new FakePdfRenderer();
        var service = CreateService(store, renderer: renderer);

        var result = await service.ExportInstitutionalFleetAsync(
            new(
                new DateOnly(2026, 10, 1),
                new DateOnly(2026, 10, 2),
                VehicleIdentification: " van-01 "),
            Session,
            "Current-test-password-123!",
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportExportStatus.Success, result.Status);
        Assert.Equal(
            "utilizacoes-frota-2026-10-01-a-2026-10-02.pdf",
            result.Report!.FileName);
        Assert.Equal(
            "van-01",
            renderer.LastInstitutionalFleetReport!.Filters["vehicleIdentification"]);
        Assert.Equal((7, "InstitutionalFleet", true), store.LastExportAudit);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("   ")]
    public async Task ExportWithoutPasswordIsRefusedForAnAccountThatConfirmsWithPassword(string? password)
    {
        var store = new FakeStore();
        var security = new FakeExportSecurity();
        var service = CreateService(store, security);

        var result = await service.ExportVehicleMovementsAsync(
            new(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 1)),
            Session,
            password,
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportExportStatus.Invalid, result.Status);
        Assert.Contains("currentPassword", result.Errors.Keys);
        Assert.Null(security.Password);
        Assert.Null(store.Criteria);
        Assert.Null(store.LastExportAudit);
    }

    [Fact]
    public async Task ExportRejectsResultAboveMaximumAndAuditsFailure()
    {
        var store = new FakeStore { TotalCount = 1001 };
        var service = CreateService(store);

        var result = await service.ExportVehicleMovementsAsync(
            new(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 1)),
            Session,
            "Current-test-password-123!",
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportExportStatus.TooLarge, result.Status);
        Assert.Contains("report", result.Errors.Keys);
        Assert.Equal((7, "VehicleMovements", false), store.LastExportAudit);
    }

    [Fact]
    public async Task ExportConvertsRenderingFailureIntoAuditedResult()
    {
        var store = new FakeStore();
        var renderer = new FakePdfRenderer { ThrowOnRender = true };
        var service = CreateService(store, renderer: renderer);

        var result = await service.ExportVehicleMovementsAsync(
            new(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 1)),
            Session,
            "Current-test-password-123!",
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportExportStatus.GenerationFailed, result.Status);
        Assert.Equal((7, "VehicleMovements", false), store.LastExportAudit);
    }

    [Theory]
    [InlineData(1000, false)]
    [InlineData(1001, true)]
    public async Task SizeIsCheckedBeforeTheGooglePassForBothReports(int totalCount, bool refused)
    {
        var store = new FakeStore { TotalCount = totalCount };
        var service = CreateService(store);
        var day = new DateOnly(2026, 10, 1);

        foreach (var (request, _) in new[]
        {
            service.PrepareVehicleMovementExport(new(day, day)),
            service.PrepareInstitutionalFleetExport(new(day, day))
        })
        {
            var errors = await service.CheckExportSizeAsync(request!, TestContext.Current.CancellationToken);

            Assert.Equal(refused, errors.ContainsKey("report"));
            Assert.Equal(1, store.Criteria!.PageSize);
        }

        Assert.Null(store.LastExportAudit);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ExportAuditsQueryFailureWithoutInvokingRenderer(bool wrappedByEntityFramework)
    {
        var store = new FakeStore
        {
            VehicleQueryFailure = wrappedByEntityFramework
                ? new InvalidOperationException("transient failure", new TimeoutException())
                : new TimeoutException()
        };
        var renderer = new FakePdfRenderer();
        var failureLog = new FakeFailureLog();
        var service = CreateService(store, renderer: renderer, failureLog: failureLog);

        var result = await service.ExportVehicleMovementsAsync(
            new(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 1)),
            Session,
            "Current-test-password-123!",
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportExportStatus.GenerationFailed, result.Status);
        Assert.Null(result.Report);
        Assert.Null(renderer.LastVehicleReport);
        Assert.Equal(("VehicleMovements", wrappedByEntityFramework
            ? "System.InvalidOperationException < System.TimeoutException"
            : "System.TimeoutException"), Assert.Single(failureLog.Failures));
        Assert.Equal((7, "VehicleMovements", false), store.LastExportAudit);
        Assert.Equal(1, store.ExportAuditAttempts);
    }

    [Fact]
    public async Task ExportDoesNotHideAProgrammingErrorAsADatabaseFailure()
    {
        var service = CreateService(new FakeStore { VehicleQueryFailure = new InvalidOperationException() });

        await Assert.ThrowsAsync<InvalidOperationException>(() => service.ExportVehicleMovementsAsync(
            new(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 1)),
            Session,
            "Current-test-password-123!",
            TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task ExportDoesNotReturnPdfOrRetryWhenAuditCannotBeRecorded()
    {
        var store = new FakeStore { ExportAuditAvailable = false };
        var renderer = new FakePdfRenderer();
        var service = CreateService(store, renderer: renderer);

        var result = await service.ExportVehicleMovementsAsync(
            new(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 1)),
            Session,
            "Current-test-password-123!",
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportExportStatus.GenerationFailed, result.Status);
        Assert.Null(result.Report);
        Assert.NotNull(renderer.LastVehicleReport);
        Assert.Null(store.LastExportAudit);
        Assert.Equal(1, store.ExportAuditAttempts);
    }

    [Fact]
    public async Task ExportPropagatesRequestCancellationWithoutRecordingFailure()
    {
        using var cancellation = new CancellationTokenSource();
        cancellation.Cancel();
        var store = new FakeStore
        {
            VehicleQueryFailure = new OperationCanceledException(cancellation.Token)
        };
        var service = CreateService(store);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            service.ExportVehicleMovementsAsync(
                new(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 1)),
                Session,
                "Current-test-password-123!",
                cancellation.Token));

        Assert.Equal(0, store.ExportAuditAttempts);
    }

    [Fact]
    public async Task SearchRejectsOversizedFilterAndPageOffsetOverflow()
    {
        var store = new FakeStore();
        var service = CreateService(store);

        var result = await service.SearchVehicleMovementsAsync(
            new(
                new DateOnly(2026, 10, 1),
                new DateOnly(2026, 10, 1),
                Plate: new string('A', 11),
                Page: int.MaxValue,
                PageSize: 2),
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(AdministrativeReportStatus.Invalid, result.Status);
        Assert.Contains("plate", result.Errors.Keys);
        Assert.Contains("page", result.Errors.Keys);
        Assert.Null(store.Criteria);
    }

    private sealed class FakeStore : IAdministrativeReportStore
    {
        public int TotalCount { get; init; }
        public Exception? VehicleQueryFailure { get; init; }
        public bool ExportAuditAvailable { get; init; } = true;
        public int ExportAuditAttempts { get; private set; }
        public AdministrativeReportCriteria? Criteria { get; private set; }
        public (int ActorId, string ReportType)? LastAudit { get; private set; }
        public (int ActorId, string ReportType, bool Succeeded)? LastExportAudit
        { get; private set; }

        public Task<PagedAdministrativeReport<VehicleMovementReportItem>>
            SearchVehicleMovementsAsync(
                AdministrativeReportCriteria criteria,
                string timeZoneId,
                CancellationToken cancellationToken)
        {
            Criteria = criteria;
            if (VehicleQueryFailure is not null)
            {
                return Task.FromException<PagedAdministrativeReport<VehicleMovementReportItem>>(VehicleQueryFailure);
            }

            return Task.FromResult(new PagedAdministrativeReport<VehicleMovementReportItem>(
                [], criteria.Page, criteria.PageSize, TotalCount, 0,
                criteria.From, criteria.To, timeZoneId));
        }

        public async Task<PagedAdministrativeReport<VehicleMovementExportItem>>
            LoadVehicleMovementExportAsync(
                AdministrativeReportCriteria criteria,
                string timeZoneId,
                CancellationToken cancellationToken)
        {
            await SearchVehicleMovementsAsync(criteria, timeZoneId, cancellationToken);
            return new([], criteria.Page, criteria.PageSize, TotalCount, 0,
                criteria.From, criteria.To, timeZoneId);
        }

        public Task<PagedAdministrativeReport<InstitutionalFleetReportItem>>
            SearchInstitutionalFleetAsync(
                AdministrativeReportCriteria criteria,
                string timeZoneId,
                CancellationToken cancellationToken)
        {
            Criteria = criteria;
            return Task.FromResult(new PagedAdministrativeReport<InstitutionalFleetReportItem>(
                [], criteria.Page, criteria.PageSize, TotalCount, 0,
                criteria.From, criteria.To, timeZoneId));
        }

        public Task RecordConsultationAsync(
            int actorUserId,
            string reportType,
            DateOnly from,
            DateOnly to,
            bool succeeded,
            CancellationToken cancellationToken)
        {
            LastAudit = (actorUserId, reportType);
            return Task.CompletedTask;
        }

        public Task<bool> TryRecordExportConfirmationAsync(
            int actorUserId,
            string reportType,
            ReportExportConfirmationState outcome,
            CancellationToken cancellationToken) =>
            Task.FromResult(true);

        public Task<bool> TryRecordExportAsync(
            int actorUserId,
            string reportType,
            DateOnly from,
            DateOnly to,
            bool succeeded,
            CancellationToken cancellationToken)
        {
            ExportAuditAttempts++;
            if (ExportAuditAvailable)
            {
                LastExportAudit = (actorUserId, reportType, succeeded);
            }

            return Task.FromResult(ExportAuditAvailable);
        }
    }

    private static AdministrativeReportService CreateService(
        FakeStore store,
        FakeExportSecurity? security = null,
        FakePdfRenderer? renderer = null,
        FakeFailureLog? failureLog = null) =>
        new(
            store,
            security ?? new FakeExportSecurity(),
            renderer ?? new FakePdfRenderer(),
            failureLog ?? new FakeFailureLog(),
            InstitutionalTimeZone,
            TimeProvider.System);

    private sealed class FakeFailureLog : IReportExportFailureLog
    {
        public List<(string ReportType, string Causes)> Failures { get; } = [];

        public void GenerationFailed(string reportType, string causes) => Failures.Add((reportType, causes));
    }

    private sealed class FakeExportSecurity : IAdministrativeReportExportSecurity
    {
        public bool Authorized { get; init; } = true;
        public TimeSpan? RetryAfter { get; init; }
        public int CredentialVersion { get; private set; }
        public string? Password { get; private set; }

        public Task<AdministrativeReportExportConfirmation> ConfirmLocalPasswordAsync(
            int actorUserId,
            int credentialVersion,
            string password,
            CancellationToken cancellationToken)
        {
            Password = password;
            CredentialVersion = credentialVersion;
            if (RetryAfter is { } retryAfter)
            {
                return Task.FromResult(AdministrativeReportExportConfirmation.Throttled(retryAfter));
            }

            return Task.FromResult(Authorized
                ? AdministrativeReportExportConfirmation.Success("Administrador")
                : AdministrativeReportExportConfirmation.Unauthorized());
        }

        public Task<ReportExportAccount?> FindAccountAsync(
            ReportExportSession session,
            CancellationToken cancellationToken) =>
            Task.FromResult<ReportExportAccount?>(new("Administrador", false, null));

        public Task<AdministrativeReportExportConfirmation> ConsumeGoogleConfirmationAsync(
            ReportExportSession session,
            ReportExportRequest request,
            CancellationToken cancellationToken) =>
            Task.FromResult(AdministrativeReportExportConfirmation.PasswordRequired());
    }

    private sealed class FakePdfRenderer : IAdministrativeReportPdfRenderer
    {
        public bool ThrowOnRender { get; init; }
        public AdministrativeReportExport<VehicleMovementExportItem>? LastVehicleReport
        { get; private set; }
        public AdministrativeReportExport<InstitutionalFleetReportItem>?
            LastInstitutionalFleetReport
        { get; private set; }

        public byte[] RenderVehicleMovements(
            AdministrativeReportExport<VehicleMovementExportItem> report)
        {
            if (ThrowOnRender)
            {
                throw new AdministrativeReportRenderingException();
            }

            LastVehicleReport = report;
            return [1];
        }

        public byte[] RenderInstitutionalFleet(
            AdministrativeReportExport<InstitutionalFleetReportItem> report)
        {
            LastInstitutionalFleetReport = report;
            return [1];
        }
    }
}
