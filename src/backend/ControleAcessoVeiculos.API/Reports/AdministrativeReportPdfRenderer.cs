using System.Globalization;
using ControleAcessoVeiculos.Application.AdministrativeReports;
using QuestPDF.Drawing.Exceptions;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace ControleAcessoVeiculos.API.Reports;

public sealed class AdministrativeReportPdfRenderer(
    TimeZoneInfo institutionalTimeZone) : IAdministrativeReportPdfRenderer
{
    private const string NotInformed = "Não informado";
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

    public byte[] RenderVehicleMovements(
        AdministrativeReportExport<VehicleMovementExportItem> report) =>
        Render(
            "Relatório de movimentações de veículos",
            report,
            [
                Column<VehicleMovementExportItem>("Reg.", 0.45f, item => Id(item.Movement.Id)),
                new("Entrada", 0.85f, item => FormatDateTime(item.Movement.EntryAtUtc)),
                new("Veículo", 1.4f, item => FormatVehicle(
                    item.Movement.Plate,
                    item.Movement.VehicleIdentification,
                    ("Tipo", ValueOrFallback(item.Movement.VehicleType)))),
                Column<VehicleMovementExportItem>("Condutor", 1.2f, item => item.Movement.DriverName),
                Column<VehicleMovementExportItem>(
                    "Documento do condutor", 0.95f, item => FormatDocument(item.DriverDocument)),
                Column<VehicleMovementExportItem>("Categoria", 0.95f, item => item.Movement.CategoryName),
                Column<VehicleMovementExportItem>("Objetivo", 1.6f, item => item.Movement.Objective),
                new("Saída ou encerramento", 1f, item => FormatDateTime(item.Movement.ExitAtUtc)),
                Column<VehicleMovementExportItem>(
                    "Evento", 1f, item => ValueOrFallback(item.Movement.EventName)),
                new("Situação", 1.15f, item =>
                [
                    new(null, FormatStatus(item.Movement.Status)),
                    new("Encerramento", ValueOrFallback(item.Movement.ClosureType))
                ]),
                Column<VehicleMovementExportItem>(
                    "Responsável pela entrada", 1.15f,
                    item => FormatActor(item.Movement.EntryRecordedBy)),
                Column<VehicleMovementExportItem>(
                    "Responsável pela saída ou encerramento", 1.15f,
                    item => FormatActor(item.Movement.ExitRecordedBy))
            ]);

    public byte[] RenderInstitutionalFleet(
        AdministrativeReportExport<InstitutionalFleetReportItem> report) =>
        Render(
            "Relatório de utilizações da frota institucional",
            report,
            [
                Column<InstitutionalFleetReportItem>("Reg.", 0.45f, item => Id(item.Id)),
                new("Veículo", 1.4f, item => FormatVehicle(item.Plate, item.VehicleIdentification)),
                Column<InstitutionalFleetReportItem>("Motorista", 1.25f, item => item.DriverName),
                new("Saída", 0.8f, item => FormatDateTime(item.DepartureAtUtc)),
                Column<InstitutionalFleetReportItem>(
                    "Km de saída", 0.85f, item => FormatMileage(item.DepartureMileage)),
                new("Retorno", 0.8f, item => FormatDateTime(item.ReturnAtUtc)),
                Column<InstitutionalFleetReportItem>(
                    "Km de retorno", 0.85f, item => FormatMileage(item.ReturnMileage)),
                Column<InstitutionalFleetReportItem>("Distância registrada", 0.85f, FormatDistance),
                Column<InstitutionalFleetReportItem>("Itinerário", 1.9f, item => item.Itinerary),
                Column<InstitutionalFleetReportItem>("Situação", 0.9f, item => FormatStatus(item.Status)),
                Column<InstitutionalFleetReportItem>(
                    "Responsável pela saída", 1.2f, item => FormatActor(item.DepartureRecordedBy)),
                Column<InstitutionalFleetReportItem>(
                    "Responsável pelo retorno", 1.2f, item => FormatActor(item.ReturnRecordedBy))
            ]);

    private byte[] Render<T>(
        string title,
        AdministrativeReportExport<T> report,
        IReadOnlyList<ReportColumn<T>> columns)
    {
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

                page.Header().PaddingBottom(8).Element(header =>
                    ComposeHeader(header, title, report));
                page.Content().Element(content =>
                {
                    if (report.Items.Count == 0)
                    {
                        ComposeEmptyState(content);
                        return;
                    }

                    ComposeTable(content, report.Items, columns);
                });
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
            throw new AdministrativeReportRenderingException();
        }
    }

    private void ComposeHeader<T>(
        IContainer container,
        string title,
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

        // The top right corner stays empty until an approved IF symbol is versioned (#496).
        container.BorderBottom(1).PaddingBottom(6).Column(column =>
        {
            column.Spacing(2);
            column.Item().Text("IFPE — Campus Belo Jardim").FontSize(10).SemiBold();
            column.Item().Text(title).FontSize(15).Bold();
            column.Item().PaddingTop(2).Text(text =>
            {
                text.DefaultTextStyle(style => style.FontSize(8.5f));
                AddDetail(text, "Período",
                    $"{report.From.ToString("dd/MM/yyyy", Culture)} a " +
                    $"{report.To.ToString("dd/MM/yyyy", Culture)}");
                AddDetail(text, " · Fuso", report.TimeZoneId);
                AddDetail(text, " · Total de registros", report.TotalCount.ToString("N0", Culture));
            });
            column.Item().Text(text =>
            {
                text.DefaultTextStyle(style => style.FontSize(8.5f));
                AddDetail(text, "Gerado em", generatedAt);
                AddDetail(text, " · Exportado por", report.GeneratedBy);
            });
            column.Item().Text(text =>
            {
                text.DefaultTextStyle(style => style.FontSize(8.5f));
                AddDetail(text, "Filtros adicionais",
                    filters.Length == 0 ? "nenhum" : string.Join(" · ", filters));
            });
        });
    }

    private static void AddDetail(TextDescriptor text, string label, string value)
    {
        text.Span($"{label}: ").SemiBold();
        text.Span(value);
    }

    private static void ComposeEmptyState(IContainer container) =>
        container
            .AlignTop()
            .Border(1)
            .Padding(16)
            .Text("Nenhum registro encontrado para os filtros informados.")
            .FontSize(10)
            .SemiBold();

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
                        .Background(Colors.Grey.Lighten3)
                        .Padding(3)
                        .AlignMiddle()
                        .Text(column.Title)
                        .SemiBold();
                }
            });

            table.Content().Column(rows =>
            {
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
                                .Padding(3)
                                .Text(text => ComposeCell(text, column.Lines(item)));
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

    private static ReportColumn<T> Column<T>(string title, float width, Func<T, string> value) =>
        new(title, width, item => [new(null, value(item))]);

    // A plate and an internal identification are different data, so each has its own label.
    private static CellLine[] FormatVehicle(
        string? plate,
        string? identification,
        params (string Label, string Value)[] details) =>
        [
            new("Placa", ValueOrFallback(plate)),
            new("Ident.", ValueOrFallback(identification)),
            .. details.Select(detail => new CellLine(detail.Label, detail.Value))
        ];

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
            ? "Em revisão: retorno menor que a saída"
            : FormatMileage(item.Distance);

    private static string FormatMileage(int? mileage) => mileage.HasValue
        ? $"{mileage.Value.ToString("N0", Culture)} km"
        : NotInformed;

    private static string ValueOrFallback(string? value) =>
        string.IsNullOrWhiteSpace(value) ? NotInformed : value;

    private sealed record CellLine(string? Label, string Value);

    private sealed record ReportColumn<T>(
        string Title,
        float Width,
        Func<T, IReadOnlyList<CellLine>> Lines);
}
