namespace ControleAcessoVeiculos.Application;

/// <summary>
/// Stable codes of the 409 responses. Clients compare them, so a published value never changes.
/// A code names the cause only: it carries no personal data and does not tell that an e-mail is registered.
/// </summary>
public static class ConflictCodes
{
    // Shared by more than one operation with the same cause.
    public const string VehicleHasOpenAccess = "vehicle_has_open_access";
    public const string VehicleInFleetTrip = "vehicle_in_fleet_trip";
    public const string EventAuthorizationCancelled = "event_authorization_cancelled";

    // The deadline extension published this value first; the exit and the closure have the same cause.
    public const string AccessClosed = "AccessClosed";

    // One code for the vehicle, the person and the category, as the message does. Telling them
    // apart would confirm to the gatehouse that a typed document belongs to an inactive person.
    public const string EntryDataInactive = "entry_data_inactive";
    public const string EntryConcurrentConflict = "entry_concurrent_conflict";
    public const string EntrySelectionUnavailable = "entry_selection_unavailable";
    public const string EventAuthorizationNotFound = "event_authorization_not_found";
    public const string EventOutsideWindow = "event_outside_window";
    public const string EventVehicleNotAuthorized = "event_vehicle_not_authorized";
    public const string EventQuotaExceeded = "event_quota_exceeded";

    public const string AccessCorrectionUnchanged = "access_correction_unchanged";
    public const string AccessCategoryInactive = "access_category_inactive";
    public const string AccessCorrectionConcurrentConflict = "access_correction_concurrent_conflict";

    public const string EventAuthorizationVersionChanged = "event_authorization_version_changed";
    public const string EventAuthorizationHasEntries = "event_authorization_has_entries";
    public const string EventAuthorizationConflict = "event_authorization_conflict";
    public const string EventAuthorizationRequestKeyReused = "event_authorization_request_key_reused";

    public const string DriverNameMatchesActive = "institutional_driver_name_matches_active";
    public const string DriverNameMatchesInactive = "institutional_driver_name_matches_inactive";
    public const string DriverDocumentHasAnotherName = "institutional_driver_document_has_another_name";
    public const string DriverPersonInactive = "institutional_driver_person_inactive";
    public const string DriverAlreadyActive = "institutional_driver_already_active";
    public const string DriverAlreadyInactive = "institutional_driver_already_inactive";
    public const string DriverConcurrentConflict = "institutional_driver_concurrent_conflict";
    public const string DriverRequestKeyReused = "institutional_driver_request_key_reused";

    // The pre-registration published one code for every other cause; errors tells them apart.
    public const string CampusDriverConflict = "campus_driver_conflict";
    public const string CampusDriverRequestKeyReused = "campus_driver_request_key_reused";

    public const string VehicleIdentityAlreadyExists = "vehicle_identity_already_exists";
    public const string FleetVehicleInactive = "institutional_vehicle_inactive";
    public const string FleetTransferNotConfirmed = "fleet_transfer_not_confirmed";
    public const string VehicleLinkedToCampusDriver = "vehicle_linked_to_campus_driver";
    public const string FleetVehicleIdentityInUse = "institutional_vehicle_identity_in_use";
    public const string FleetVehicleVersionChanged = "institutional_vehicle_version_changed";
    public const string FleetVehicleAlreadyActive = "institutional_vehicle_already_active";
    public const string FleetVehicleAlreadyInactive = "institutional_vehicle_already_inactive";

    public const string DriverInFleetTrip = "driver_in_fleet_trip";
    public const string FleetTripAlreadyReturned = "fleet_trip_already_returned";

    public const string VehicleBelongsToFleet = "vehicle_belongs_to_fleet";
    public const string VehicleOccupiesEventQuota = "vehicle_occupies_event_quota";
    public const string VehicleTypeChanged = "vehicle_type_changed";

    public const string AccountCreationConflict = "account_creation_conflict";
    public const string AccountInactive = "account_inactive";
    public const string AccountAlreadyActive = "account_already_active";
    public const string AccountAlreadyInactive = "account_already_inactive";
    public const string AccountUsesGoogle = "account_uses_google";
    public const string AccountOwnCredentialReset = "account_own_credential_reset";
    public const string AccountOwnReactivation = "account_own_reactivation";
    public const string AccountOwnDeactivation = "account_own_deactivation";
    public const string AccountOwnProfileChange = "account_own_profile_change";
    public const string AccountProfileUnavailable = "account_profile_unavailable";
    public const string AccountProfileUnchanged = "account_profile_unchanged";
    public const string LastAdministrator = "last_administrator";
}
