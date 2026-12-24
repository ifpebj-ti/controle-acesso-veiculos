// Fictitious API responses. Keep them aligned with the zod schema of each service.
const minutes = (value) => new Date(Date.now() + value * 60_000).toISOString();
const day = (offset = 0) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const people = [
  ["REC1A23", "Condutora Fictícia Um", "Aluno", 22, 33],
  ["REC2B34", "Condutor Fictício Dois", "Federal", 23, 34],
];

export const sessionHeaders = () => ({
  "X-Session-Inactivity-Expires-At": minutes(14),
  "X-Session-Absolute-Expires-At": minutes(300),
  "X-Session-Server-Time": minutes(0),
});

export function respond(method, url, profileName) {
  const session = () => ({
    accessToken: "fictitious",
    expiresAtUtc: minutes(10),
    user: {
      email: "pessoa@example.test",
      id: 1,
      profileName,
      requiresPasswordChange: false,
    },
  });
  const page = { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 };
  const routes = {
    "POST /auth/login": session,
    "POST /auth/refresh": session,
    "GET /auth/csrf": () => ({ requestToken: "fictitious" }),
    "GET /auth/providers": () => ({ googleEnabled: false }),
    "GET /access-records/entry-suggestions": () => {
      const query = (url.searchParams.get("query") ?? "").toLowerCase();
      return people
        .filter(([plate, name]) => `${plate} ${name}`.toLowerCase().includes(query))
        .map(([plate, driverName, affiliation, personId, vehicleId]) => ({
          vehicleId,
          personId,
          plate,
          driverName,
          vehicleType: "Automóvel",
          source: "CampusRegistration",
          affiliation,
          previousObjective: null,
          hasOpenAccess: false,
          expiresAtUtc: null,
        }));
    },
    "GET /access-records/open": () => [],
    "GET /access-records/history": () => page,
    "GET /institutional-drivers": () => [],
    "GET /institutional-vehicles": () => [],
    "GET /institutional-vehicle-usages/open": () => [],
    "GET /institutional-vehicle-usages/history": () => page,
    "GET /operations/daily-summary": () => ({
      localDate: day(),
      timeZoneId: "America/Recife",
      periodStartUtc: `${day()}T03:00:00Z`,
      periodEndUtcExclusive: `${day(1)}T03:00:00Z`,
      generalAccess: { entries: 12, exits: 8, openAtStart: 1, openAtEnd: 5 },
      institutionalUsages: {
        departures: 3,
        returns: 2,
        openAtStart: 0,
        openAtEnd: 1,
        averageCompletedUsageSeconds: 5400,
      },
      eventAccess: { entries: 0, eventsWithEntries: 0 },
      hourlyAccess: Array.from({ length: 24 }, (_, hour) => ({
        hour,
        entries: 0,
        exits: 0,
      })),
      recentDailyAccess: Array.from({ length: 14 }, (_, index) => ({
        localDate: day(index - 13),
        entries: 10 + index,
        exits: 9 + index,
      })),
      accessCategories: [],
      vehicleTypes: [],
    }),
  };
  return routes[`${method} ${url.pathname.replace(/^\/api/, "")}`]?.();
}
