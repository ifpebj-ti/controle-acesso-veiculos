# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html)
from its first published release.

## [Unreleased]

### Added

- Accept an optional `requestKey` when an event, a fleet driver or a campus driver is
  created, so the same request sent again returns the stored record instead of a second
  one. Requests without the key work as before (Refs #1160).
- Test the main journeys in a real browser with the frontend, the API and PostgreSQL,
  on the machine and in the container workflow, with accessibility and side overflow
  checks in four widths (Refs #1162).

### Changed

- Let an event, a fleet driver or a campus driver be sent again safely when the answer
  is lost. The screen repeats the same `requestKey`, says that nothing is saved twice,
  tells when the first values were already saved, and never announces as registered
  what was cancelled or deactivated meanwhile (Refs #1160).
- Describe every attempt limit, how to recover and the availability risks in a single
  policy, with tests for two addresses, a lock caused by another person, simultaneous
  failures and uniform refusals (Refs #727).
- Use one name for each closure in the access history. The list, the details and the
  filter now say "Já saiu" or "Já saiu e ninguém registrou" (Refs #1147).
- Tell, on the login screen, that the exit deadline warnings of that device stop when
  the session ends for inactivity (Refs #1147).

### Fixed

- Refuse with the name of the field a JSON text that lost a letter to a wrong encoding,
  instead of storing it damaged, and answer 415 instead of 500 to an unknown encoding
  (Refs #862).
- Keep the memory used to check the text of a request proportional to its size, and
  stop the check when the client gives up (Refs #862).
- Refuse to authorize a fleet driver when the document already belongs to a person with
  another name, without showing the stored name (Refs #1151).
- Read every number of the daily summary at the same instant, so the total and the chart
  agree while somebody registers an access (Refs #1148).
- Leave a refused and closed paper line out of the daily summary, so the line typed again
  does not count the vehicle twice (Refs #1151).
- Refuse a numeric status in the reports, keep the order of a sheet stable between pages
  and refuse a mistyped year in the period of an outage (Refs #1151).
- Refuse to type a refused line again with another plate while its access is open, and
  make a paper line wait for the first entry of a new plate, so it sees that stay
  before it is saved (Refs #1151).
- Show a message in Portuguese and a reload button when a screen does not load or
  fails while drawing. The menu and the exit deadline warning stay (Refs #1147).
- Discard unknown fields in the login, account, driver and correction responses, so a
  newer API does not end the session of an open tab (Refs #1147).
- Show the notice of a registered entry once, with the plate (Refs #1147).
- Recalculate a ready period of the access history when the filters are applied or a
  category is chosen after midnight (Refs #1147).
- Give every write a time limit and treat a missing answer as an unknown result:
  the screen consults again when it can, tells what it found, keeps what was typed
  and never sends again by itself. The report PDF keeps a longer limit
  (Refs #1137).
- Limit the session renewal and keep a valid session when it is not answered
  (Refs #1137).
- Guide the Administrator when the answer with a temporary credential is lost
  (Refs #1137).
- Remove the "could not check" sentence of the forgotten exit once a later
  consultation answers (Refs #1137).
- Keep the overview of today and the vehicles on campus up to date without a click, show
  when they were read and keep the numbers when a consultation fails (Refs #1148).
- Read the event authorizations again when the section is opened, after a linked entry
  and after a conflict, with a button to update them (Refs #1148).
- End every consultation without an answer in an error after 20 seconds, with a new
  attempt. Writes, login, session renewal and the report PDF keep their own limits
  (Refs #1148).
- Offer a new attempt where a failed consultation had none: the entry search, the
  pending mileage requests and the list of who wrote the paper (Refs #1148).
- Use the server time, once known, for the time on campus, the forgotten exit and the
  periods, so a wrong device clock does not refuse a true time (Refs #1148).
- Check the exit deadlines right after the session is renewed (Refs #1148).
- Start whoever signs in after "Sair" from the overview, not from the screen of the
  previous person, in the other open tabs too (Refs #1148).

### Security

- Keep only the path of each request in the logs of the frontend proxy and of the edge
  example. The query may hold a plate, a driver name or the code of the Google callback
  (Refs #1152).

## [0.9.0] - 2026-12-28

### Added

- Choose how long a quick entry may take and warn the gatehouse, on every screen,
  which vehicle has not left yet. The gatehouse registers the exit or gives more
  time, which is audited. Nothing is closed automatically (Refs #1129).
- Accept an optional deadline, from 1 to 120 minutes, in a general entry and let the
  gatehouse give more time, with the previous and the new deadline in the audit. The
  open list returns the deadline and the server time (Refs #1129).
- Warn, while registering an entry, that the vehicle still counts as on campus, and
  register the forgotten exit with a justification without losing what was typed. An
  entry saved without an answer is recognised and never offered for closure
  (Refs #1124).
- Save, after a confirmation, a paper line without the exit time when the vehicle
  has a later record. Reports and the PDF show that nobody recorded the exit
  (Refs #1123).
- Choose who wrote the paper sheet from the active gatehouse accounts and the reason
  from a list, with free text for other cases (Refs #1128).
- Add an attacker agent that runs only against an isolated local stack, with the
  sanitized record of its first run (Refs #1125).
- Show Transport, on the home screen, how many mileage requests, access corrections
  and paper lines wait for a decision, with a link that opens each queue. Paper
  records are now in the menu (Refs #1118).
- Refuse the edition of a fleet vehicle that another person changed meanwhile, when
  the client sends the version it read. The API returns the last change of each
  vehicle (Refs #1114).
- Return the names of who requested and who decided each access or mileage
  correction. The gatehouse does not receive the name of who decided (Refs #1119).
- Add an infrastructure agent and a skill that promotes the homologation with a
  rehearsal, a checked backup and automatic rollback of the images (Refs #1121).

### Changed

- Give session renewal its own request limits, one with and another without the
  session cookie, so it no longer spends the login limit (Refs #1113).
- Read only the records that can count in the daily summary, with an index on the
  exit time, instead of the whole history (Refs #1110).
- Stop writing the text of every SQL query to the application log. Failed queries
  are still logged (Refs #1112).
- Offer in the report and audit filters only the values that the system records.
  Older records keep their labels (Refs #1116).
- Show how far the vehicle went before confirming its return, and name the
  button that goes back to correct it (Refs #1119).
- Mark everything missing in a new entry at once, with the driver confirmation
  beside its box (Refs #1119).
- Show the name of who asked for and who decided a correction, when the API
  sends it (Refs #1119).
- Say reserved spaces in the event form and mark its fields only after trying to
  save (Refs #1119).
- Use everyday words to register an exit that nobody registered (Refs #1119).
- Leave refused paper lines out of the vehicle movement report and its PDF. The
  system keeps the line, the refusal and its reason. Once the refused access is
  closed, the right line can be typed again with the same number and keeps the exit
  that the system had registered (Refs #1120).

### Removed

- Remove the old search of recurring drivers, `/access-records/entry-candidates`,
  which no screen used. The entry suggestions replace it (Refs #1115).

### Fixed

- Tell what happened when an exit, an exceptional closure or a fleet trip gets no
  answer: the screen gives up after 30 seconds, asks the server and never sends it
  again by itself. Every conflict answer has a stable code, and dates follow the
  campus and server time instead of the device (Refs #1135).
- Give the focus back only after the button or field is enabled again, in the
  deactivated drivers and in the pre-registration forms (Refs #1139).
- Keep the session when the page is reloaded while it is being renewed. A token
  replaced more than 30 seconds ago still ends the whole session (Refs #1131).
- Store two campus driver registrations sent at the same time. One of them used to
  fail with an internal error, even for unrelated people. Equal ones keep the first
  and report a conflict (Refs #1112, #1117).
- Answer 400 with the field name, instead of an internal error, when a text has the
  NUL character, a history ends in the first days of the calendar or an event has an
  empty vehicle rule. Accesses with an identifier below 1 are not found (Refs #1117).
- Require the mileage of a fleet departure or return and the decision of a paper
  review. A missing value used to count as zero or as a refusal (Refs #1117).
- Record the causes, the database code and the stack frames of an internal error,
  without its message, warn when a report PDF or its audit fails, and stop treating
  a request cancelled by the client as an error (Refs #1112).
- Find older plates typed with a hyphen in the reports, the official PDF, the open
  accesses, the fleet and the drivers (Refs #1111).
- Open the history on the access of a paper line when its vehicle type must be
  corrected (Refs #712).
- Read and show the times of accesses, events, fleet trips and audit on the campus
  clock, whatever the time zone of the device is (Refs #1116).
- Show the paper review status in the access history and in the access details
  (Refs #1116).
- Warn when another person changed the same fleet vehicle, keep what was typed
  and offer the current data (Refs #1114).

### Security

- Send the API the address of the client instead of the address of the proxy, so one
  person can no longer spend the login limit of everyone. The containers workflow
  checks it (Refs #1125).
- Send `X-Content-Type-Options` from the API and stop naming its server
  (Refs #1125).

## [0.8.0] - 2026-12-26

### Added

- Offer an optional first-access guide on the dashboard with existing tasks for each profile (Refs #819).
- Add a read-only queue of paper transcriptions and show the paper review status
  on open accesses (Refs #712).
- Register the sheet of a system outage, type its lines with the times written
  on paper and record the decision of a second person (Refs #712).
- Show the reviewer every field of a paper line, who typed it and what was
  corrected later, filter by sheet and continue from the last typed line
  (Refs #1096).
- Keep the vehicle type typed from a paper sheet and show it beside the registered
  one when they differ. The import never replaces the registered type, and lines
  typed before this version stay without it (Refs #1102).
- Review fleet mileage corrections before applying them. The gatehouse requests
  with a justification and Transport decides. The vehicle
  catalogue also reports the last return mileage (Refs #1076).
- Request, follow and decide mileage corrections on the fleet screen, and warn
  when a departure is below the last return of the vehicle (Refs #1076).
- Start the fleet return from the departure mileage, and register a return below
  the departure at once, leaving the trip marked for Transport to review
  (Refs #1076).
- List deactivated fleet vehicles and reactivate them on the fleet screen, ask
  before moving a plate known by the gatehouse to the fleet, and warn about an
  open trip before deactivating a vehicle or a driver (Refs #1078).
- Accept a return below a departure reported as mistyped, so the vehicle and the
  driver are released at once. The trip stays under review, without a distance,
  until a mileage correction is approved (Refs #1076).
- List deactivated fleet drivers and reactivate the same registration, with or
  without a document, for Transport (Refs #1098).
- List and reactivate deactivated drivers on the driver screen, and lead a
  repeated name to the deactivated registration (Refs #1098).
- Let Transport correct the stored type of a vehicle outside
  the fleet, with a reason and an audit of both values. An access occupying an
  event slot of another type blocks the change (Refs #1079).
- Correct the type from the access details and from the linked drivers screen,
  compare it when someone else changed it first, and name the change in the
  audit trail (Refs #1079).
- Let Google accounts of the Transport department confirm a PDF export with a new
  pass through the same Google account, valid once for the same report and filters.
  Password accounts are unchanged (Refs #699).
- Download the official sheet from the reports screen with a Google account. The
  page returns from Google with the same report and filters and starts the
  download once (Refs #699).
- Return the current name and profile of who acted and the plate or name of the
  record in the audit trail, with the same scope for each profile (Refs #1106).

### Changed

- Make the Administrator profile read-only on the operation. It manages accounts,
  reads the same lists as Transport and exports reports, and receives 403 on every
  change to accesses, trips, fleet, drivers, events, corrections and paper sheets.
  Entry suggestions are no longer available to it. The other profiles keep their
  permissions (Refs #1104).
- Hide every operational action from the Administrator screens, put accounts first
  in its menu and home, and keep the deactivated lists and the correction and paper
  queues for consultation (Refs #1104).
- Pause password change and PDF export for five minutes after five wrong current
  passwords in 15 minutes, counted together, without affecting login. The screens
  show how long to wait (Refs #727).
- Limit event quotas to vehicles present at the same time, so an authorized
  vehicle can leave and return until the event ends (Refs #1080).
- Store the event organizer e-mail and phone separately and allow vehicle rules to
  be edited after the first entry without changing registered entries. Refuse an
  edit based on an outdated version when the client sends it (Refs #1081).
- Replace the direct access correction form, which the API already rejects by
  default, with an audited request and review flow (Refs #610).
- Print administrative PDFs in the layout of the official campus sheets no. 01 and
  no. 02: A4 landscape, same header, title and columns, a blank signature line and
  the IF symbol. A last column keeps the data the sheets do not have. The movement
  PDF shows the driver document masked on the server, while the JSON query stays
  without it (Refs #496).
- Present Portuguese audit summaries from structured events and contain long descriptions and original details in responsive cards (Refs #638).
- Describe each audit event with its own sentence, plate or name and author, and
  keep numbers, original text and stored values in a single details section
  (Refs #1106).

### Fixed

- Refuse a report above 1,000 records before the Google pass, bring the person back
  to the reports when the database fails, and release the window when Google does
  not open (Refs #699).
- Keep a vehicle type marked by hand when a registered vehicle is chosen for a
  paper line (Refs #1102).
- Name the vehicle links of the home and the category filters of the history by
  their visible text, for voice control (Refs #1069).
- Validate access correction reasons and exceptional closure observations with the
  same character count as the database, and refuse the NUL character with 400
  instead of 500 (Refs #1086).
- Fill an empty vehicle type with the value informed on a new entry or campus
  driver registration. A stored type is never replaced (Refs #1079).
- Move a plate already known by the gatehouse to the fleet after an explicit
  confirmation, unless it has an open access, and list inactive fleet vehicles
  for their managers (Refs #1078).
- Ask for confirmation before authorizing a fleet driver whose name matches an
  active or inactive driver (Refs #1077).
- Show the stored vehicle type at the refused field of a campus driver
  registration and in the success message of an entry when it differs from the
  informed one (Refs #1079).
- Refuse a general entry while the vehicle is on a fleet trip and a fleet
  departure while it has an open access, including concurrent requests. Paper
  imports report `paper_fleet_usage_overlap` when the observed stay contradicts
  a trip (Refs #1075).
- Refuse a fleet departure while the driver has another open trip, with a
  message on the driver field and a partial unique index. The migration stops
  without changing records when duplicates exist (Refs #1072).
- Keep the mobile overview, native date controls and event action usable on narrow screens while preserving existing form behavior (Refs #762).

### Operations

- Publish allowlisted application logs to OCI and version the management
  dashboard for the pilot (#1006, #1010, #1013).
- Provide a read-only Dockhand panel behind a restricted socket proxy (#1007).
- Archive PostgreSQL WAL to OCI and measure lag from the oldest pending
  segment, with alarms for lag, uploader silence and disk usage (#1009, #1011).
- Automate DNS-01 certificate renewal, verify the key algorithm and import
  status, and normalize certificate serials for rollback (#1008, #1012, #1014).

## [0.7.4] - 2026-12-14

### Operations

- Add opt-in OCI APM export with a file-backed ingestion key (#951).
- Provide restricted host commands for container status, sanitized backend log
  summaries and frontend-only restart (#955).
- Version the protected daily PostgreSQL backup timer and check remote object
  size using the OCI HEAD response (#995, #997).

## [0.7.3] - 2026-12-10

### Security

- Update the backend runtime, authentication packages and transitive
  cryptography dependency for CVE-2026-128145 (#948).

## [0.7.2] - 2026-12-09

### Fixed

- Clear stale open-access results after an authorization denial (#915).
- Serialize institutional fleet departure and return actions, and discard
  protected results when the API rejects a mutation (#918).
- Keep the last accepted fleet history filters when paginating after a
  validation failure (#920).

### Security

- Require Ubuntu's fixed glibc runtime packages in the backend image for
  CVE-2026-136270 (#923).

## [0.7.1] - 2026-12-08

### Security

- Restrict Transportation audit results to operational events before filtering,
  counting and pagination. Keep administrator access to the complete trail
  and reset stale results when session scope changes (#877).
- Limit optional OCI Docker log collection to the explicitly configured
  backend JSON log path (#846).

### Tests and operations

- Cover accented names in the original audit snapshots, stale access-history
  responses, cancellation and recovery in fleet operations, and recovery
  after account profile changes (#869, #898, #905, #909).
- Record the v0.7.0 promotion preflight, the current report profile matrix and
  the reviewed academic delivery evidence (#897, #901, #904).

## [0.7.0] - 2026-12-08

### Added

- Show operational charts on the Transportation overview (#865).

### Changed

- Add collapsible desktop navigation, a compact appearance selector and
  collapsible history filters (#866, #867, #870).
- Update the unprivileged Nginx base image and the frontend dependency tree
  (#854, #872, #873).

### Fixed

- Preserve readable card spacing in operational screens (#868).
- Clean eligible PR caches from trusted closed-PR events (#852).

### Security

- Keep internal trace identifiers out of public errors while preserving the
  legacy field as a public correlation alias (CAV-20, #887).

### Tests and operations

- Exercise frontend session continuity, fleet reports, pre-registration and
  audit filters and record the measured coverage (#855).
- Record the independent recovery exercise and update the v0.6.1 demonstration
  guide and academic checklist (#875, #876).

## [0.6.1] - 2026-12-05

### Security

- Generate request correlation identifiers on the server and return the same
  identifier in HTTP error responses (CAV-16, #843, #845).
- Return field validation errors for malformed local login requests while
  keeping credential denials generic (CAV-25, #843, #845).

## [0.6.0] - 2026-12-05

### Added

- Run a daily public TLS and readiness check in GitHub Actions, with a manual
  trigger and explicit certificate-expiry thresholds (#827).

- Show a warning to gatehouse operators when a motorcycle taxi remains checked
  in for at least ten minutes (Refs #820).

- Shared application footer with optional public build-version metadata and an
  explicit unavailable-version fallback, without inferring the deployed release
  from package placeholders or GitHub (Refs #782).

- Audited access correction requests with immutable snapshots, scoped queries,
  independent decisions and transactional approval/audit (#451).

### Fixed

- Restrict general vehicle entry to Doorman, Security Guard and Administrator.
  Transportation keeps open-access consultation and normal exit operations
  (#823, #825, #838).
- Keep PDF export blocked when its audit record cannot be persisted and handle
  query and rendering failures separately (#831, #833).
- Restore focus after a failed PDF export only once the password control is
  enabled and rendered (#788, #796).
- Keep database readiness responses sanitized and describe existing account
  administration responses in OpenAPI (#829, #832, #837).

- Focus callback errors after the login message mounts, without interrupting
  administrative input or moving focus to the initial Google action (Refs #786).

- Group login guidance, Google action and administrative access with bounded
  spacing instead of distributing empty space across tall screens; preserve
  authentication and existing focus indicators (Refs #768).

- Preserve the original exit author after descriptive corrections, using
  unambiguous closure audit evidence for legacy attribution (#609).

### Security

- Update cross-spawn and minimatch in the frontend development dependency tree
  (#814, #824, #826).

## [0.5.1] - 2026-11-30

### Changed

- Pin the official unprivileged Nginx 1.30.8 Alpine Slim image by manifest
  digest for AMD64 and ARM64 (#792).
- Generate backend line and branch coverage badges from successful default
  branch runs and surface them in the repository README (#794, #776).

### Fixed

- Align edge Referrer-Policy with no-referrer and reject missing, divergent or duplicate effective headers in the HTTP smoke verification (Refs #772).
- Clarify controlled security-fixture path concatenation with Path.Join while preserving negative cases and protective application catches (Refs #771).
- Preserve concise, reviewed Technical MVP release notes with both Docker
  commands, verified semantic/source manifest digests, architecture checks and
  explicit pending/deployment limits; protect existing published releases
  without requiring retroactive review files (Refs #763).
- Identify application version, checked-out source and repository in final OCI
  image labels; verify metadata for development/release builds before scanning
  and publication on both architectures (Refs #761).

## [0.5.0] - 2026-11-18

### Added

- Transportation navigation and actions aligned with the incorporated business
  matrix, including independent audit queries without user management and report
  consultation; keep PDF export unavailable until compatible confirmation is
  available, without asking for a Google password (#705, Refs #703).
- Campus-driver registration and vehicle association for Administrator and
  Transportation, with explicit homonym confirmation and uncertain-write
  protection; extend the existing entry search with source-aware, expiring
  suggestions and current driver/objective confirmation (#704, Refs #689).
- Persist paper incidents and attributed import/review transactions with replay
  protection, observed-time event checks, scoped queues and PostgreSQL constraints
  (#611, Refs #100). Frontend and hosted rollout remain separately reviewed.

- Connect secure account reactivation to the validated administrative catalog:
  Local credential reset, password-free Google reactivation, one-time disclosure,
  bounded read-only reconciliation, persistent uncertain-write guards and focus/
  applied-filter preservation. Acceptance evidence remains candidate-specific
  (#672, Refs #669).
- A read-only PR quality gate that verifies the applicable existing workflows
  and CodeQL result for the reviewed source, rejecting failed, cancelled or
  missing validations. Branch-protection activation is tracked in #661.

- Frontend support for Aluno, Terceirizado and Federal across access forms,
  history categories/counts, open accesses, summaries and reports, displaying
  Federal as Servidor federal while preserving canonical keys, partial filters,
  bounded counting concurrency and unavailable-count states (#702, Refs #688).
- Register verified adult campus drivers and private vehicles, with audited
  management, transactional persistence and operator-scoped same-day entry
  suggestions (#690, Refs #689).
- Extend the canonical vehicle-access catalog with Aluno, Terceirizado and
  Federal while retaining the original nine categories (#694, Refs #688).
- Optional native fullscreen controls and an authenticated overview invitation,
  with per-tab dismissal guidance and persistent access (#621, #629).
- History category shelf with bounded parallel counting, independent failures,
  applied-filter preservation and pagination (#568).
- Google account selection on explicit OIDC attempts, preserving minimal scopes
  and preauthorization (#601).
- Disabled-by-default, bounded synthetic local access for selected operational
  test accounts in homologation; real operators retain Google authentication
  (#614). Configuration and expiry are separate from publication.
- Read-only public HTTPS/readiness probe with certificate validation, bounded
  responses and expiry states; scheduling, renewal and alert delivery remain
  operational work (#556).

### Changed

- Refresh the .NET 10 authentication/EF packages, OpenTelemetry, QuestPDF and
  Swagger UI dependencies, and update frontend build/form/request tooling
  with the reviewed lockfiles (#738, #739).

- Keep report-specific filters independent between general movements and fleet
  reports while sharing only draft/applied dates; preserve each tab's choices,
  reset pagination and retain the existing clear-period behavior (Refs #746).

- Increase spacing between sign-in guidance and administrative access while
  retaining the established login alignment, typography and panel composition.
- Cap the Google sign-in action at 18rem within the available width, retaining
  its touch-target height and consistent enabled/disabled presentation.
  Add a detached sage contour, shorten introductory copy and align the separate
  administrative action without changing authentication behavior.

### Fixed

- Isolate the history pagination test from another driver's use of the same
  vehicle while preserving partial-plate, order and exact-total assertions
  (#757).

- Send the explicit `status=all` event-authorization query for all states while
  retaining `active=true/false` for individual states, preserving server totals,
  filters and pagination without combining pages in the browser (Refs #743).

- Capture the optional paper-import vehicle ID before the EF query and use the
  supported parameterized SQL execution API, preserving transaction locks and
  the self-review constraint test; clarify the load-workflow assertion (#747).

- Add explicit `status=all` event queries while preserving the active-only default
  and boolean filters; reject ambiguous queries and retain server-side totals
  and pagination (Refs #743).

- Run local k6 baselines with the native executable so loopback reaches the host
  API; validate target URLs before authentication and preserve separate profile
  summaries without changing load thresholds (Refs #502).
- Keep frontend API-root redirects relative, emit one DENY frame policy and
  revalidate SPA HTML while caching hashed bundles immutably. Missing static
  resources return 404; integrated smoke verifies these responses (#723).

- Require one-time credential recovery for suspended Local accounts while
  preserving method-aware Google reactivation and transactional auditing (#663).
- Restore Google sign-in after a cached browser-history return, rechecking
  provider availability before an explicit retry and preventing overlapping
  departures or callback restoration. Preserve administrative access and focus.
- Return `Local`/`Google` strings for `authenticationMethod` in administrative
  account listings, consistently with account creation and profile changes.
  Preserve pagination and all existing public fields without changing the
  domain, authentication policy or global JSON converters.
- Reject invalid session-family identifiers, preserve historical vehicle
  identity, apply literal administrative searches and institutional date
  boundaries, and prevent caching of sensitive API responses
  (#653, #654, #648, #651, #655).
- Reject NUL characters consistently in text and search inputs without exposing
  database failures (#659, #664).
- Route Google completion to the API, handle provider cancellation, preserve
  forwarded HTTPS and scope WAF authentication exceptions
  (#590, #599, #524, #589).
- Load runtime secrets by file with non-root container compatibility and correct
  public API hostname handling (#518, #584, #520).
- Serialize account authentication methods as Local/Google and enforce
  method-aware account governance (#543).
- Distinguish transport, response-contract and cancellation errors in the
  frontend; preserve vehicle edit values and public conflict guidance (#608, #666).
- Preserve focus in candidate searches and keyboard selection navigation
  (#570, #492), and reject invalid full vehicle plates in the frontend (#458).
- Upgrade backend APT/libapt for USN-8996-1 and pin runtime 10.0.14 to prevent
  vulnerable cached floating tags (#627, #616). The subsequent 10.0.15 security
  patch is incorporated in #675, together with strict APT index refresh and
  bounded explicit attempts (#676). VM promotion remains separate.

### Changed

- Extend Transportation business policies to access operations, events, audit
  queries and reports while enforcing Administrator account governance and
  method-aware PDF confirmation (#693). Federated export confirmation is #699.
- Remove unused frontend demonstration state and modernize administrative
  reports without treating mock data as integrated functionality (#531, #487).
- Update reviewed frontend, .NET, GitHub Actions and OCI provider dependencies,
  including security fixes (#557, #560, #571, #639–#642).

### Quality and operations

- Reconcile current role, registry, release and academic documentation with
  incorporated contracts and published backend coverage evidence (#706).
- Consolidate backend line coverage across test reports with a 70% CI floor,
  excluding generated migrations and reporting module-level totals (#691).
- Expand Google protocol/signed-token and session-response-loss regressions,
  keeping controlled tests distinct from real OAuth acceptance (#538, #563, #595).
- Prepare reviewed version/changelog proposals and publish immutable release
  tags and GitHub Releases after gated container publication (#698).
- Document security analysis, threat-model consistency, protected operations,
  TLS renewal, deployment evidence and readiness limits (#635, #552, #517, #512,
  #637, #660, #670). Documentation does not prove operational completion.

## [0.4.0] - 2026-10-22

### Added

- Administrator-only vehicle-movement and institutional-fleet report queries
  with institutional date boundaries, bounded pagination, canonical actor
  attribution, data minimization, and consultation auditing.
- Server-generated PDF exports for administrative reports with local-password
  step-up, bounded volume, predictable filenames, no-store responses, and
  content-minimized export auditing.
- An accepted architecture decision for backend-mediated Google OIDC, locally
  governed profiles, stable subject binding, single-Administrator governance,
  method-aware authentication, and local-only Administrator continuity accounts.
- A disabled-by-default Google OIDC backend foundation validates secure
  configuration, uses Authorization Code with PKCE, links only verified
  preauthorized accounts by stable subject, rotates local credential state and
  creates the existing protected application session without exposing provider
  tokens to the browser.
- The frontend discovers whether Google authentication is enabled, starts the
  backend-mediated redirect as its primary sign-in action, restores the local
  session after the callback, and keeps local credentials behind an explicit
  Administrator-only access action.

- Semantic frontend design tokens and a documented WCAG 2.2 contrast matrix
  for the future light, dark, and system appearance foundation.

- An OCI homologation preflight runbook separates safe account verification,
  cost and capacity gates from Terraform planning and resource creation.
- A proposed OCI homologation topology records the single-node pilot boundary,
  public exposure, administrative access, cost preflight and evolution gates
  before any cloud resource is provisioned.
- A guided operational-pilot runbook separates real users, real environments,
  operational data and production, with staged gates, sanitized observation,
  incident severity and explicit pause criteria.
- A reviewable OCI backup baseline provisions a private retention-protected
  bucket, customer-managed encryption, separated IAM roles, absence monitoring,
  and an instance-principal publisher without committing tenancy identifiers.
- A development-only Swagger UI presents the native OpenAPI contract, marks
  protected operations with Bearer authentication, and remains unavailable in
  production.
- Repository governance now includes a public security-reporting policy,
  contribution guidance, and area-based code-owner routing.

### Changed

- Shared frontend selection menus now close on `Tab` and `Shift+Tab` while
  preserving the expected forward or backward focus order.
- Backend plate validation now distinguishes complete Brazilian plates from
  partial search filters, rejects numeric-only values such as `777777`, and
  applies the canonical rule to general access, institutional fleet, and event
  authorization records.

- The API authorizes the Transport Sector to perform supervised descriptive
  access corrections under the same audited server-side rules used by the
  other authorized profiles; matching frontend exposure remains pending.
- The backend test suite uses xUnit v3 and propagates cancellation through
  application, authentication, access, fleet, event, and platform scenarios.
- Closed Pull Request caches are removed automatically, while signed SBOM and
  provenance attestations remain in GitHub Artifact Attestations instead of
  appearing as digest-like GHCR package versions.

### Security

- The OCI WAF body-inspection limit now matches the regional 8 KiB API maximum
  and rejects oversized request bodies instead of allowing partial inspection.
- The pinned unprivileged Nginx frontend runtime image was refreshed to the
  patched multi-platform manifest after fixable high-severity findings in the
  previous Alpine package set.
- ASP.NET Core Data Protection keys persist across API container replacement,
  use a shared application discriminator, and are encrypted with an external
  X.509 certificate mounted separately from its password.
- Backend runtime base packages and the frontend transitive `brace-expansion`
  dependency were refreshed to patched versions.

## [0.3.0] - 2026-09-29

### Added

- A production-oriented Compose file consumes matching versioned backend and
  frontend images from GHCR without rebuilding application images on the host.
- Exceptional access closure records the declared outcome without fabricating
  an exit time and keeps its reason, observation, actor, and audit trail.
- A verified PostgreSQL dump manifest records size and SHA-256, is checked before
  restore, and is exercised with a negative tampering test in CI.
- Authenticated password changes require the current credential and atomically
  replace its hash, revoke renewable sessions, invalidate previously issued
  access tokens, and write a credential-free audit record.
- Administrative account provisioning can issue an expiring temporary
  credential, and administrative resets rotate credential state while revoking
  existing sessions and requiring the account holder to choose a permanent password.

### Changed

- Primary backend and frontend GHCR packages publish only from reviewed semantic
  release tags, keeping ordinary `main` pushes validation-only.
- User-facing text and high-priority actions use consistent language, visual
  hierarchy, and accessible confirmation patterns across the main workflows.
- Destructive and sensitive frontend operations use reusable accessible
  confirmation dialogs with focus management and keyboard support.
- Unit 1 evidence, the integrated homologation guide, ZAP evidence, retention,
  recovery targets, and the protected OCI backup design were consolidated.

### Fixed

- Conditional form controls receive focus only after they become available,
  preserving keyboard operation without focus races.

### Security

- JWT validation now checks a server-side credential version, and password
  changes have a dedicated per-user rate limit and PostgreSQL concurrency lock.
- Shared-device sessions now expire after 15 minutes without valid human
  activity and retain an absolute server-controlled limit of 12 hours.
- Temporary credentials are generated with operating-system cryptographic
  randomness, consumed atomically on first login, stored only as password hashes,
  returned with no-store headers, and restricted from business operations until
  their mandatory replacement.
- Event authorization creation, changes, and cancellation are restricted to the
  Administrator profile while read access remains available to all MVP profiles.
- HTTP telemetry records route templates instead of user-controlled request
  targets, avoiding query-string and path-value disclosure.

This is a technical MVP release for demonstration and evaluation. It is not an
institutional production approval or deployment.

## [0.2.0] - 2026-09-20

### Added

- Integrated vehicle-access MVP for general entries, open records, exits,
  audited descriptive corrections, history, recurring vehicle-and-driver lookup,
  institutional fleet and drivers, vehicle usages, event authorizations, daily
  summaries, user accounts, and audit-trail consultation.
- Individual authentication with short-lived access tokens, server-controlled
  renewable sessions, protected cookies, CSRF validation, rotation, revocation,
  logout, account lockout, and progressive password-hash upgrades.
- Responsive React interface with profile-aware navigation, accessible feedback,
  keyboard flows, mobile layouts, and automated accessibility checks.
- Operational shortcuts for reusing canonical recurring vehicle and driver data
  and filtering open accesses by the categories present in the current result.
- Structured Issue forms for defects, improvements, and documentation.
- Pull Request checklist for traceability, validation, security, privacy, and operations.
- Project favicon based on the vehicle-access artwork.
- PostgreSQL persistence with versioned Entity Framework Core migrations,
  transactionally consistent auditing, constraints, and concurrency controls.
- Disposable PostgreSQL recovery and integrated Compose smoke-test workflows.
- OpenTelemetry instrumentation for configurable OTLP export.
- Multi-platform `linux/amd64` and `linux/arm64` container validation and publication.
- Architecture-specific SPDX SBOMs attached to each published multi-platform manifest.
- Passive OWASP ZAP baseline reports for the disposable integrated stack.
- Semantic container tags associated with reviewed Git tags and GitHub Releases.

### Changed

- Authenticated navigation now uses a contained active state and the accessible
  drawer through tablet widths, preserving the fixed sidebar for wide screens.
- Container scanning now rejects every critical vulnerability, including findings
  without an available fix, while continuing to reject fixable high-severity findings.
- Backend and frontend runtime containers use non-root users, read-only root
  filesystems, dropped capabilities, and defensive HTTP headers.

### Fixed

- Warning-level GitHub Code Quality Reliability findings in backend queries and tests.
- Intermittent recurring-search tests by isolating mock state and controlling only
  the debounce clock in the affected scenarios.
- OCI attestation jobs can persist artifact storage metadata with job-scoped permission.

### Security

- GitHub Actions use job-scoped minimum permissions and third-party actions pinned
  to reviewed commit SHAs.
- Published manifests include signed provenance and architecture-specific SBOM
  attestations bound to their immutable digest.

This is a technical MVP release for demonstration and evaluation. It is not an
institutional production approval or deployment.

## Release process

Before publishing a release:

1. review the changes accumulated under `Unreleased` against merged Pull Requests;
2. move those entries to a new `MAJOR.MINOR.PATCH` section with the release date;
3. keep only user-facing, security, operational, and compatibility-relevant changes;
4. create the Git tag and GitHub Release from the reviewed commit on `main`;
5. open a new empty `Unreleased` section and advance its comparison link.

The tag identifies the reviewed source. Record published container digests in
the GitHub Release. Confirm the running version separately on the host after
deployment. Neither a tag nor a published image proves promotion.

Changes merged before this changelog was introduced remain traceable through the
Git history, Pull Requests, Issues, and project Wiki. They must not be
retroactively presented as a published release without an evidence-based review.

[Unreleased]: https://github.com/ifpebj-ti/controle-acesso-veiculos/compare/v0.9.0...HEAD
[0.9.0]: https://github.com/ifpebj-ti/controle-acesso-veiculos/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/ifpebj-ti/controle-acesso-veiculos/compare/v0.7.4...v0.8.0
[0.7.4]: https://github.com/ifpebj-ti/controle-acesso-veiculos/compare/v0.7.3...v0.7.4
[0.7.3]: https://github.com/ifpebj-ti/controle-acesso-veiculos/compare/v0.7.2...v0.7.3
[0.7.2]: https://github.com/ifpebj-ti/controle-acesso-veiculos/compare/v0.7.1...v0.7.2
[0.7.1]: https://github.com/ifpebj-ti/controle-acesso-veiculos/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/ifpebj-ti/controle-acesso-veiculos/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/ifpebj-ti/controle-acesso-veiculos/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.6.0
[0.5.1]: https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.5.1
[0.5.0]: https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.5.0
[0.4.0]: https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.4.0
[0.3.0]: https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.3.0
[0.2.0]: https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.2.0
