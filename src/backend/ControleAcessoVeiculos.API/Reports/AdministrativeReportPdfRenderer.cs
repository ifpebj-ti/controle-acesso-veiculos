using System.Globalization;
using ControleAcessoVeiculos.Application.AdministrativeReports;
using ControleAcessoVeiculos.Application.Diagnostics;
using QuestPDF.Drawing.Exceptions;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace ControleAcessoVeiculos.API.Reports;

public sealed class AdministrativeReportPdfRenderer(
    TimeZoneInfo institutionalTimeZone) : IAdministrativeReportPdfRenderer
{
    private const string NotInformed = "Não informado";
    private const string ExitNotRecorded = "Não anotada";
    private static readonly CultureInfo Culture = CultureInfo.GetCultureInfo("pt-BR");

    private static readonly Dictionary<string, string> FilterLabels =
        new(StringComparer.Ordinal)
        {
            ["plate"] = "Placa",
            ["driverName"] = "Condutor",
            ["categoryName"] = "Categoria",
            ["vehicleIdentification"] = "Identificação",
            ["status"] = "Situação"
        };

    private static readonly Dictionary<string, string> StatusLabels =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ["EmUso"] = "Em uso",
            ["Concluido"] = "Concluído",
            ["PendenteRetorno"] = "Pendente de retorno"
        };

    // Symbol cropped, without retouching, from the official IFPE mark in
    // src/frontend/public/brand/ifpe-vertical.png.
    private static readonly Image Symbol = LoadSymbol();

    // Both reports follow the official campus sheets: same number, title, columns and
    // order. What the sheets do not have goes into the last column.
    public byte[] RenderVehicleMovements(
        AdministrativeReportExport<VehicleMovementExportItem> report) =>
        Render(
            new("PLANILHA Nº 02", "Entrada e saída geral de veículos", "",
                "CONTROLE GERAL DE ENTRADA E SAÍDA DE VEÍCULOS NO "),
            report,
            [
                new("NOME COMPLETO DO CONDUTOR", 1.6f, item => Text(item.Movement.DriverName)),
                new("NÚMERO DE RG OU CPF", 1f, item => Text(FormatDocument(item.DriverDocument)), true),
                new("VEÍCULO", 1.2f, item => FormatVehicle(
                    item.Movement.VehicleType, item.Movement.VehicleIdentification)),
                new("PLACA", 0.8f, item => Text(ValueOrFallback(item.Movement.Plate)), true),
                new("HORÁRIO DE ENTRADA", 0.8f, item => FormatDateTime(item.Movement.EntryAtUtc), true),
                new("HORÁRIO DE SAÍDA", 0.8f, item => FormatExit(item.Movement), true),
                new("OBJETIVO", 1.9f, item => Text(item.Movement.Objective))
            ],
            item =>
            [
                new($"Nº {Id(item.Movement.Id)}",
                    $"{FormatStatus(item.Movement.Status)} · " +
                    $"Encerramento: {ValueOrFallback(item.Movement.ClosureType)}"),
                new("Categoria", item.Movement.CategoryName),
                .. string.IsNullOrWhiteSpace(item.Movement.EventName)
                    ? Array.Empty<CellLine>()
                    : [new("Evento", item.Movement.EventName)],
                new("Entrada por", FormatActor(item.Movement.EntryRecordedBy)),
                new("Saída por", FormatActor(item.Movement.ExitRecordedBy))
            ]);

    public byte[] RenderInstitutionalFleet(
        AdministrativeReportExport<InstitutionalFleetReportItem> report) =>
        Render(
            new("PLANILHA Nº 01", "Saída e entrada de veículos do ", "Campus",
                "CONTROLE DE SAÍDA E ENTRADA DE VEÍCULOS DO "),
            report,
            [
                new("VEÍCULO", 1.35f, item => Text(ValueOrFallback(item.VehicleIdentification))),
                new("PLACA", 0.8f, item => Text(ValueOrFallback(item.Plate)), true),
                new("KM DE SAÍDA", 0.8f, item => Text(FormatMileage(item.DepartureMileage)), true),
                new("HORÁRIO DE SAÍDA", 0.8f, item => FormatDateTime(item.DepartureAtUtc), true),
                new("KM DE ENTRADA", 0.8f, item => Text(FormatMileage(item.ReturnMileage)), true),
                new("HORÁRIO DE ENTRADA", 0.8f, item => FormatDateTime(item.ReturnAtUtc), true),
                new("MOTORISTA", 1.35f, item => Text(item.DriverName)),
                new("ITINERÁRIO", 1.9f, item => Text(item.Itinerary))
            ],
            item =>
            [
                new($"Nº {Id(item.Id)}",
                    $"{FormatStatus(item.Status)} · Distância: {FormatDistance(item)}"),
                new("Saída por", FormatActor(item.DepartureRecordedBy)),
                new("Entrada por", FormatActor(item.ReturnRecordedBy))
            ]);

    private byte[] Render<T>(
        OfficialSheet sheet,
        AdministrativeReportExport<T> report,
        IReadOnlyList<ReportColumn<T>> officialColumns,
        Func<T, IReadOnlyList<CellLine>> systemRecord)
    {
        IReadOnlyList<ReportColumn<T>> columns =
            [.. officialColumns, new("REGISTRO NO SISTEMA", 2.4f, systemRecord, IsSystemRecord: true)];
        var pdf = Document.Create(document =>
        {
            document.Page(page =>
            {
                page.Size(PageSizes.A4.Landscape());
                page.Margin(24);
                page.DefaultTextStyle(style => style
                    .FontFamily("Lato")
                    .FontSize(7.5f)
                    .FontColor(Colors.Black));

                page.Header().PaddingBottom(6).Element(header =>
                    ComposeHeader(header, sheet, report));
                page.Content().Element(content =>
                    ComposeTable(content, report.Items, columns));
                page.Footer().PaddingTop(6).AlignCenter().Text(text =>
                {
                    text.Span("Página ");
                    text.CurrentPageNumber();
                    text.Span(" de ");
                    text.TotalPages();
                });
            });
        });

        try
        {
            return pdf.GeneratePdf();
        }
        catch (Exception exception) when (exception is
            DocumentComposeException or DocumentDrawingException or DocumentLayoutException)
        {
            // QuestPDF exception messages can include fragments of the report.
            throw new AdministrativeReportRenderingException(ExceptionDescription.Causes(exception));
        }
    }

    private void ComposeHeader<T>(
        IContainer container,
        OfficialSheet sheet,
        AdministrativeReportExport<T> report)
    {
        var generatedAt = ToInstitutionalTime(report.GeneratedAtUtc)
            .ToString("dd/MM/yyyy HH:mm:ss", Culture);
        var filters = report.Filters
            .Where(filter => !string.IsNullOrWhiteSpace(filter.Value))
            .Select(filter =>
                $"{FilterLabels.GetValueOrDefault(filter.Key, filter.Key)}: " +
                (filter.Key == "status" ? FormatStatus(filter.Value!) : filter.Value))
            .ToArray();

        container.Column(column =>
        {
            column.Item().Row(row =>
            {
                row.RelativeItem().Column(left =>
                {
                    left.Item().Text(sheet.Number).FontSize(12).Bold().Underline();
                    left.Item().Text(text =>
                    {
                        text.DefaultTextStyle(style => style.FontSize(9));
                        text.Span($"Planilha: {sheet.Name}");
                        text.Span(sheet.NameInItalic).Italic();
                    });
                });
                row.RelativeItem(1.5f).AlignMiddle().Text(text =>
                {
                    text.AlignCenter();
                    text.Line("MINISTÉRIO DA EDUCAÇÃO");
                    text.Line("SECRETARIA DE EDUCAÇÃO PROFISSIONAL E TECNOLÓGICA");
                    text.Line("INSTITUTO FEDERAL DE EDUCAÇÃO, CIÊNCIA E TECNOLOGIA DE PERNAMBUCO");
                    text.Span("CAMPUS").Italic();
                    text.Span(" BELO JARDIM/SETOR DE TRANSPORTE E VIGILÂNCIA – STV");
                });
                row.RelativeItem().AlignRight().Height(42).Image(Symbol)
                    .FitHeight().UseOriginalImage();
            });

            // Signed by hand once per report, so only the first page has the line.
            column.Item().ShowOnce().PaddingTop(6).Row(row =>
            {
                foreach (var label in new[] { "Porteiro:", "Assinatura:" })
                {
                    row.RelativeItem().Border(0.75f).Height(20).PaddingHorizontal(4)
                        .AlignMiddle().Text(label).FontSize(8.5f).Bold();
                }
            });

            column.Item().PaddingTop(6).Text(text =>
            {
                text.AlignCenter();
                text.DefaultTextStyle(style => style.FontSize(11).Bold());
                text.Span(sheet.Title);
                text.Span("CAMPUS").Italic();
                text.Span(" BELO JARDIM");
            });
            column.Item().PaddingTop(2).Text(text =>
            {
                text.AlignCenter();
                text.DefaultTextStyle(style => style.FontSize(7));
                AddDetail(text, "Período",
                    $"{report.From.ToString("dd/MM/yyyy", Culture)} a " +
                    $"{report.To.ToString("dd/MM/yyyy", Culture)}");
                AddDetail(text, " · Filtros",
                    filters.Length == 0 ? "nenhum" : string.Join(", ", filters));
                AddDetail(text, " · Total de registros", report.TotalCount.ToString("N0", Culture));
                AddDetail(text, " · Gerado em", $"{generatedAt} ({report.TimeZoneId})");
                AddDetail(text, " · Exportado por", report.GeneratedBy);
            });
        });
    }

    private static void AddDetail(TextDescriptor text, string label, string value)
    {
        text.Span($"{label}: ").SemiBold();
        text.Span(value);
    }

    private static void ComposeTable<T>(
        IContainer container,
        IReadOnlyList<T> items,
        IReadOnlyList<ReportColumn<T>> columns) =>
        container.Decoration(table =>
        {
            // Content placed before the body is repeated on every page.
            table.Before().Row(row =>
            {
                foreach (var column in columns)
                {
                    row.RelativeItem(column.Width)
                        .Border(0.75f)
                        .Background(Background(column))
                        .Padding(3)
                        .AlignMiddle()
                        .AlignCenter()
                        .Text(column.Title)
                        .AlignCenter()
                        .Bold();
                }
            });

            table.Content().Column(rows =>
            {
                if (items.Count == 0)
                {
                    rows.Item().Border(0.75f).Padding(12).AlignCenter()
                        .Text("Nenhum registro encontrado para os filtros informados.")
                        .FontSize(10)
                        .SemiBold();
                }

                foreach (var item in items)
                {
                    // A record moves whole to the next page. It is split only when
                    // it is taller than a page, so no content is lost.
                    rows.Item().PreventPageBreak().Row(row =>
                    {
                        foreach (var column in columns)
                        {
                            row.RelativeItem(column.Width)
                                .Border(0.5f)
                                .BorderColor(Colors.Grey.Darken1)
                                .Background(Background(column))
                                .Padding(3)
                                .Text(text =>
                                {
                                    if (column.IsCentered)
                                    {
                                        text.AlignCenter();
                                    }

                                    ComposeCell(text, column.Lines(item));
                                });
                        }
                    });
                }
            });
        });

    private static void ComposeCell(TextDescriptor text, IReadOnlyList<CellLine> lines)
    {
        for (var index = 0; index < lines.Count; index++)
        {
            if (index > 0)
            {
                text.EmptyLine();
            }

            if (lines[index].Label is { } label)
            {
                text.Span($"{label}: ").SemiBold();
            }

            text.Span(lines[index].Value);
        }
    }

    // A light tone separates the official columns from the data added by the system.
    private static Color Background<T>(ReportColumn<T> column) =>
        column.IsSystemRecord ? Colors.Grey.Lighten4 : Colors.White;

    private static Image LoadSymbol()
    {
        using var stream = typeof(AdministrativeReportPdfRenderer).Assembly
            .GetManifestResourceStream("if-symbol.png")
            ?? throw new InvalidOperationException("The IF symbol is not embedded in the assembly.");
        return Image.FromStream(stream);
    }

    private static CellLine[] Text(string value) => [new(null, value)];

    // The plate has its own column. An internal identification is labeled so that it
    // is never read as a plate.
    private static CellLine[] FormatVehicle(string? type, string? identification) =>
        string.IsNullOrWhiteSpace(identification)
            ? Text(ValueOrFallback(type))
            : [new(null, ValueOrFallback(type)), new("Ident.", identification)];

    // Closed without a time: the vehicle left and nobody wrote when. It is not on campus.
    private CellLine[] FormatExit(VehicleMovementReportItem movement) =>
        movement is { ExitAtUtc: null, Status: "Encerrado" }
            ? Text(ExitNotRecorded)
            : FormatDateTime(movement.ExitAtUtc);

    private CellLine[] FormatDateTime(DateTime? value)
    {
        if (!value.HasValue)
        {
            return [new(null, NotInformed)];
        }

        var local = ToInstitutionalTime(value.Value);
        return
        [
            new(null, local.ToString("dd/MM/yyyy", Culture)),
            new(null, local.ToString("HH:mm", Culture))
        ];
    }

    private DateTime ToInstitutionalTime(DateTime value) =>
        TimeZoneInfo.ConvertTimeFromUtc(
            DateTime.SpecifyKind(value, DateTimeKind.Utc),
            institutionalTimeZone);

    private static string Id(int id) => id.ToString(CultureInfo.InvariantCulture);

    private static string FormatDocument(MaskedDocument? document) => document is null
        ? NotInformed
        : $"{document.Type} {document.MaskedNumber}";

    private static string FormatStatus(string status) =>
        StatusLabels.GetValueOrDefault(status, status);

    private static string FormatActor(ReportActor? actor) => actor is null
        ? NotInformed
        : $"{actor.Name} ({actor.Profile})";

    private static string FormatDistance(InstitutionalFleetReportItem item) =>
        item.MileageUnderReview
            ? "em revisão (KM de entrada menor que o de saída)"
            : item.Distance.HasValue ? $"{FormatMileage(item.Distance)} km" : NotInformed;

    private static string FormatMileage(int? mileage) => mileage.HasValue
        ? mileage.Value.ToString("N0", Culture)
        : NotInformed;

    private static string ValueOrFallback(string? value) =>
        string.IsNullOrWhiteSpace(value) ? NotInformed : value;

    // The official titles print the word "campus" in italics.
    private sealed record OfficialSheet(
        string Number,
        string Name,
        string NameInItalic,
        string Title);

    private sealed record CellLine(string? Label, string Value);

    private sealed record ReportColumn<T>(
        string Title,
        float Width,
        Func<T, IReadOnlyList<CellLine>> Lines,
        bool IsCentered = false,
        bool IsSystemRecord = false);
}
