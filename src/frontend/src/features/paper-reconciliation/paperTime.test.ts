import { describe, expect, it } from "vitest";

import {
  emptyPaperLine,
  nextPaperLine,
  paperLineSchema,
  readObservedTimes,
  toPaperLineInput,
} from "./paperLine";
import {
  describePeriod,
  formatTimeInput,
  onlyDayOf,
  paperInstant,
  parseTime,
} from "./paperTime";

const oneDay = {
  createdAtUtc: "2026-12-24T12:00:00Z",
  createdById: 3,
  endedAtUtc: "2026-12-24T12:00:00Z",
  incidentId: "11111111-1111-4111-8111-111111111111",
  lastLineNumber: null,
  paperReference: "Folha fictícia",
  startedAtUtc: "2026-12-24T10:00:00Z",
};
// 23/12 22:00 to 24/12 05:00 in Recife.
const overnight = {
  ...oneDay,
  endedAtUtc: "2026-12-24T08:00:00Z",
  startedAtUtc: "2026-12-24T01:00:00Z",
};
const line = { ...emptyPaperLine, entryTime: "0710" };

describe("times copied from paper", () => {
  it.each([
    ["0710", "07:10"],
    ["07", "07"],
    ["7:10", "7:10"],
    ["07:105", "07:10"],
    ["12:", "12:"],
    ["ab", ""],
  ])("shows %s as %s while typing", (typed, shown) => {
    expect(formatTimeInput(typed)).toBe(shown);
  });

  it.each([
    ["7:05", "07:05"],
    ["705", "07:05"],
    ["23:59", "23:59"],
    ["24:00", null],
    ["12:60", null],
    ["7", null],
    ["", null],
  ])("reads %s as %s", (typed, time) => {
    expect(parseTime(typed)).toBe(time);
  });

  it("sends the campus time with its offset", () => {
    expect(paperInstant("2026-12-24", "0710")).toBe(
      "2026-12-24T07:10:00-03:00",
    );
    expect(paperInstant("", "0710")).toBeNull();
    expect(paperInstant("2026-12-24", "99")).toBeNull();
    expect(paperInstant("2026-13-40", "0710")).toBeNull();
  });

  it("uses the campus day, also when UTC is already on the next one", () => {
    expect(onlyDayOf(oneDay)).toBe("2026-12-24");
    expect(onlyDayOf(overnight)).toBeNull();
    expect(describePeriod(oneDay)).toBe("24/12, das 07:00 às 09:00");
    expect(describePeriod(overnight)).toBe("23/12 22:00 a 24/12 05:00");
  });
});

describe("observed times of a line", () => {
  it("keeps a missing exit absent, even with a day chosen for it", () => {
    expect(readObservedTimes(line, oneDay)).toEqual({
      entry: "2026-12-24T07:10:00-03:00",
      exit: null,
    });
    expect(
      readObservedTimes(
        {
          ...line,
          entryDay: "2026-12-23",
          entryTime: "2230",
          exitDay: "2026-12-24",
        },
        overnight,
      ),
    ).toEqual({ entry: "2026-12-23T22:30:00-03:00", exit: null });
  });

  it("reads an exit on the next day or, without a day, on the entry day", () => {
    const night = { ...line, entryDay: "2026-12-23", entryTime: "2230" };
    expect(
      readObservedTimes(
        { ...night, exitDay: "2026-12-24", exitTime: "0100" },
        overnight,
      ),
    ).toMatchObject({ exit: "2026-12-24T01:00:00-03:00" });
    expect(
      readObservedTimes({ ...night, exitTime: "2300" }, overnight),
    ).toMatchObject({ exit: "2026-12-23T23:00:00-03:00" });
    expect(
      readObservedTimes({ ...night, exitTime: "0100" }, overnight),
    ).toMatchObject({ field: "exitTime" });
  });

  it.each([
    [{ entryTime: "" }, oneDay, "entryTime"],
    [{ entryTime: "0659" }, oneDay, "entryTime"],
    [{ exitTime: "0901" }, oneDay, "exitTime"],
    [{ exitTime: "0700" }, oneDay, "exitTime"],
    [{}, overnight, "entryDay"],
  ])("points to the field when %j does not fit", (values, sheet, field) => {
    expect(readObservedTimes({ ...line, ...values }, sheet)).toMatchObject({
      field,
    });
  });
});

describe("another reason", () => {
  it.each([
    ["...", false],
    [". . .", false],
    ["ab.", false],
    ["123", false],
    ["Troca do computador.", true],
  ])("accepts %s: %s", (reasonOther, accepted) => {
    const result = paperLineSchema.safeParse({
      ...line,
      author: "Pessoa Fictícia",
      incidentId: oneDay.incidentId,
      lineNumber: "1",
      reason: "Outro",
      reasonOther,
    });
    expect(result.success).toBe(accepted);
    if (!result.success)
      expect(result.error.issues).toMatchObject([
        {
          message: "Escreva pelo menos 3 letras.",
          path: ["reasonOther"],
        },
      ]);
  });
});

describe("one line of the sheet", () => {
  const entry = {
    categoryName: "Visitante",
    driverName: "Pessoa Fictícia",
    eventAuthorizationId: "",
    objective: "Reunião" as const,
    objectiveOther: "",
    observation: "",
    plate: "ABC-1234",
    vehicleType: "" as const,
    vehicleTypeOther: "",
  };
  const times = { entry: "2026-12-24T07:10:00-03:00", exit: null };

  it("keeps the sheet and the author for the next line, never its times", () => {
    expect(
      nextPaperLine({
        author: "Plantão B",
        entryDay: "2026-12-24",
        entryTime: "07:10",
        exitDay: "2026-12-24",
        exitTime: "07:40",
        incidentId: oneDay.incidentId,
        authorIsOther: true,
        lineNumber: "9",
        reason: "Outro",
        reasonOther: "Troca fictícia do computador",
      }),
    ).toEqual({
      author: "Plantão B",
      entryDay: "2026-12-24",
      entryTime: "",
      exitDay: "",
      exitTime: "",
      incidentId: oneDay.incidentId,
      authorIsOther: true,
      lineNumber: "10",
      reason: "Outro",
      reasonOther: "Troca fictícia do computador",
    });
  });

  it.each([
    [{ reason: "Falta de energia" as const }, "Falta de energia"],
    [
      { reason: "Outro" as const, reasonOther: " Troca do computador. " },
      "Troca do computador",
    ],
  ])("keeps the sheet in the reason of %j", (values, reason) => {
    expect(
      toPaperLineInput({ ...line, ...values }, entry, oneDay, times, null)
        .justification,
    ).toBe(`${reason}. Copiado do papel: ${oneDay.paperReference}.`);
  });

  it("asks for the other reason only when it was chosen", () => {
    const valid = {
      ...line,
      author: "Plantão B",
      incidentId: oneDay.incidentId,
      lineNumber: "1",
    };
    expect(paperLineSchema.safeParse(valid).success).toBe(true);
    const missing = paperLineSchema.safeParse({ ...valid, reason: "Outro" });
    expect(missing.error?.issues[0].path).toEqual(["reasonOther"]);
  });

  it("sends free texts, the event and the chosen register", () => {
    expect(
      toPaperLineInput(
        { ...line, lineNumber: "2" },
        {
          ...entry,
          eventAuthorizationId: "4",
          objective: "Outro",
          objectiveOther: "Visita fictícia",
          observation: "Anotação fictícia",
          vehicleType: "Outro",
          vehicleTypeOther: "Trator",
        },
        oneDay,
        times,
        { personId: 22, vehicleId: 33 },
      ).entry,
    ).toEqual({
      categoryName: "Visitante",
      driverName: "Pessoa Fictícia",
      eventAuthorizationId: 4,
      objective: "Visita fictícia",
      observation: "Anotação fictícia",
      personId: 22,
      plate: "ABC1234",
      vehicleId: 33,
      vehicleType: "Trator",
    });
  });
});
