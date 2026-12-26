namespace ControleAcessoVeiculos.API.Security;

public static class AuthorizationPolicies
{
    public const string ManagePaperReconciliation = "paper-reconciliation:manage";
    public const string ManageCampusDrivers = "campus-drivers:manage";
    public const string OperateAccess = "access:operate";
    public const string RegisterGeneralAccessEntry = "access-records:register-entry";
    public const string ReviewAccessRecords = "access-records:review";
    public const string CorrectAccessRecords = "access-records:correct";
    public const string ReviewAccessCorrections = "access-corrections:review";
    public const string ExceptionallyCloseAccessRecords =
        "access-records:exceptionally-close";
    public const string ReviewTransportationRecords = "transportation:review";
    public const string ReadInstitutionalVehicleCatalog = "institutional-vehicles:read";
    public const string ManageInstitutionalVehicleCatalog = "institutional-vehicles:manage";
    public const string CorrectVehicleTypes = "vehicles:correct-type";
    public const string ReadInstitutionalDrivers = "institutional-drivers:read";
    public const string ManageInstitutionalDrivers = "institutional-drivers:manage";
    public const string ReadEventAuthorizations = "event-authorizations:read";
    public const string ManageEventAuthorizations = "event-authorizations:manage";
    public const string ManageUsers = "users:manage";
    public const string ReviewAuditTrail = "audits:read";
    public const string ReviewOperationalSummary = "operations:summary:read";
    public const string ReviewAdministrativeReports = "reports:read";
}
