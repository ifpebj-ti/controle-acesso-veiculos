using System.Text;
using System.Text.RegularExpressions;
using ControleAcessoVeiculos.API.Reports;
using ControleAcessoVeiculos.Application.AdministrativeReports;
using QuestPDF.Infrastructure;

namespace ControleAcessoVeiculos.IntegrationTests;

public sealed class AdministrativeReportPdfRendererTests
{
    private const string LastMovementColumn = "Responsávelpelasaídaouencerramento";
    private const string LastFleetColumn = "Responsávelpeloretorno";

    private static readonly DateTime Start = new(2026, 10, 15, 11, 5, 0, DateTimeKind.Utc);
    private static readonly ReportActor Doorman = new(1, "Porteiro Fictício", "Porteiro");
    private static readonly ReportActor Guard = new(2, "Vigilante Fictícia", "Vigilante");

    private readonly AdministrativeReportPdfRenderer _renderer;

    public AdministrativeReportPdfRendererTests()
    {
        QuestPDF.Settings.License = LicenseType.Community;
        _renderer = new(TimeZoneInfo.FindSystemTimeZoneById("America/Recife"));
    }

    [Fact]
    public void EmptyReportsAreValidLandscapePagesWithoutATable()
    {
        foreach (var content in new[]
        {
            _renderer.RenderVehicleMovements(Export<VehicleMovementExportItem>([])),
            _renderer.RenderInstitutionalFleet(Export<InstitutionalFleetReportItem>([]))
        })
        {
            var page = Assert.Single(ReadLandscapePages(content));
            Assert.Contains("Nenhumregistroencontradoparaosfiltrosinformados.", page, StringComparison.Ordinal);
            Assert.Contains("Totalderegistros:0", page, StringComparison.Ordinal);
            Assert.Contains("Filtrosadicionais:nenhum", page, StringComparison.Ordinal);
            Assert.DoesNotContain("Reg.", page, StringComparison.Ordinal);
            Assert.DoesNotContain("Nãoinformado", page, StringComparison.Ordinal);
        }
    }

    [Fact]
    public void MovementReportPrintsEveryRequiredField()
    {
        var item = Movement(41) with
        {
            DriverDocument = MaskedDocument.Create("CPF", "000.000.012-34")
        };

        var page = Assert.Single(ReadLandscapePages(_renderer.RenderVehicleMovements(Export([item]))));

        // 11:05 UTC is 08:05 in Recife.
        Assert.Contains(
            "4115/10/202608:05Placa:TST1A23Ident.:INT-41Tipo:AutomóvelCondutorFictício41" +
            "CPF****1234VisitanteEntregadematerial15/10/202610:05SemanaFictícia" +
            "EncerradoEncerramento:RegularPorteiroFictício(Porteiro)VigilanteFictícia(Vigilante)",
            page, StringComparison.Ordinal);
    }

    [Fact]
    public void MovementReportStatesWhatIsMissing()
    {
        var item = Movement(42);
        item = item with
        {
            DriverDocument = null,
            Movement = item.Movement with
            {
                Plate = null,
                VehicleType = null,
                ExitAtUtc = null,
                Status = "Aberto",
                ClosureType = null,
                EventName = null,
                ExitRecordedBy = null
            }
        };

        var page = Assert.Single(ReadLandscapePages(_renderer.RenderVehicleMovements(Export([item]))));

        Assert.Contains(
            "Placa:NãoinformadoIdent.:INT-42Tipo:NãoinformadoCondutorFictício42Nãoinformado" +
            "VisitanteEntregadematerialNãoinformadoNãoinformadoAbertoEncerramento:Nãoinformado" +
            "PorteiroFictício(Porteiro)Nãoinformado",
            page, StringComparison.Ordinal);
    }

    [Fact]
    public void FleetReportPrintsEveryRequiredField()
    {
        var page = Assert.Single(ReadLandscapePages(_renderer.RenderInstitutionalFleet(Export([Usage(51)]))));

        Assert.Contains(
            "51Placa:TST1B23Ident.:FROTA-51MotoristaFictício5115/10/202608:051.000km" +
            "15/10/202611:051.030km30kmBeloJardim—PesqueiraConcluído" +
            "PorteiroFictício(Porteiro)VigilanteFictícia(Vigilante)",
            page, StringComparison.Ordinal);
    }

    [Fact]
    public void FleetReportStatesAMissingDistanceInsteadOfZero()
    {
        var item = Usage(52) with { Plate = null, Distance = null, Status = "PendenteRetorno" };

        var page = Assert.Single(ReadLandscapePages(_renderer.RenderInstitutionalFleet(Export([item]))));

        Assert.Contains("52Placa:NãoinformadoIdent.:FROTA-52", page, StringComparison.Ordinal);
        Assert.Contains("1.030kmNãoinformadoBeloJardim", page, StringComparison.Ordinal);
        Assert.Contains("Pendentederetorno", page, StringComparison.Ordinal);
        Assert.DoesNotContain("PendenteRetorno", page, StringComparison.Ordinal);
    }

    [Fact]
    public void FleetReportNeverPrintsANegativeDistanceUnderReview()
    {
        var item = Usage(53) with { DepartureMileage = 125000, Distance = null };

        var page = Assert.Single(ReadLandscapePages(_renderer.RenderInstitutionalFleet(Export([item]))));

        Assert.Contains(
            "125.000km15/10/202611:051.030kmEmrevisão:retornomenorqueasaídaBeloJardim",
            page, StringComparison.Ordinal);
    }

    [Fact]
    public void EveryPageRepeatsTheContextAndTheTableHeader()
    {
        var filters = new Dictionary<string, string?>
        {
            ["plate"] = "TST",
            ["driverName"] = null,
            ["status"] = "EmUso"
        };
        var movements = ReadLandscapePages(_renderer.RenderVehicleMovements(
            Export(Enumerable.Range(1001, 40).Select(Movement).ToList(), filters)));
        var usages = ReadLandscapePages(_renderer.RenderInstitutionalFleet(
            Export(Enumerable.Range(1001, 40).Select(Usage).ToList(), filters)));

        AssertPages(movements, "Relatóriodemovimentaçõesdeveículos", LastMovementColumn, "TST1A23");
        AssertPages(usages, "Relatóriodeutilizaçõesdafrotainstitucional", LastFleetColumn, "TST1B23");

        static void AssertPages(
            IReadOnlyList<string> pages, string title, string lastColumn, string plate)
        {
            Assert.True(pages.Count > 1);
            for (var index = 0; index < pages.Count; index++)
            {
                Assert.All(
                    new[]
                    {
                        "IFPE—CampusBeloJardim", title,
                        "Período:01/10/2026a31/10/2026", "Fuso:America/Recife",
                        "Totalderegistros:40",
                        "Geradoem:04/11/202608:05:00", "Exportadopor:AdministradoraFictícia",
                        "Filtrosadicionais:Placa:TST·Situação:Emuso",
                        "Reg.", lastColumn, $"Página{index + 1}de{pages.Count}"
                    },
                    expected => Assert.Contains(expected, pages[index], StringComparison.Ordinal));
            }

            // Every record is printed once, so none was lost at a page break.
            Assert.Equal(40, Regex.Count(string.Concat(pages), $"Placa:{plate}"));
        }
    }

    [Fact]
    public void ARecordIsNotSplitWhenItFitsOnThePage()
    {
        var items = Enumerable.Range(1001, 40).Select(Usage).ToList();

        var pages = ReadLandscapePages(_renderer.RenderInstitutionalFleet(Export(items)));

        Assert.All(items, item => Assert.Single(pages, page =>
            page.Contains($"{item.Id}Placa:TST1B23Ident.:FROTA-{item.Id}MotoristaFictício{item.Id}",
                StringComparison.Ordinal)));
    }

    [Fact]
    public void LongTextWrapsWithoutLosingContent()
    {
        static string Long(string word, int length) =>
            string.Concat(Enumerable.Range(0, length).Select(index => index % 12 == 11
                ? ' '
                : word[index % word.Length]))[..(length - 1)] + "#";

        var actor = new ReportActor(3, Long("responsavel", 200), "Setor de Transporte");
        var driver = Long("condutor", 200);
        var objective = Long("objetivo", 500);
        var itinerary = Long("itinerario", 500);
        var movement = Movement(61);
        movement = movement with
        {
            Movement = movement.Movement with
            {
                DriverName = driver,
                Objective = objective,
                EntryRecordedBy = actor
            }
        };

        var movementText = string.Concat(ReadLandscapePages(
            _renderer.RenderVehicleMovements(Export([movement]))));
        var fleetText = string.Concat(ReadLandscapePages(
            _renderer.RenderInstitutionalFleet(Export([Usage(62) with { Itinerary = itinerary }]))));

        Assert.Contains(Compact(driver), movementText, StringComparison.Ordinal);
        Assert.Contains(Compact(objective), movementText, StringComparison.Ordinal);
        Assert.Contains(Compact(actor.Name) + "(SetordeTransporte)", movementText, StringComparison.Ordinal);
        Assert.Contains(Compact(itinerary), fleetText, StringComparison.Ordinal);
    }

    [Fact]
    public void ARecordTallerThanAPageContinuesOnTheNextOne()
    {
        // 500 wide letters without a space are the tallest objective the database accepts.
        var movement = Movement(71);
        movement = movement with
        {
            Movement = movement.Movement with { Objective = new string('W', 500) }
        };

        var pages = ReadLandscapePages(_renderer.RenderVehicleMovements(Export([movement])));

        Assert.True(pages.Count > 1);
        Assert.Equal(500, string.Concat(pages).Count(character => character == 'W'));
        Assert.All(pages, page => Assert.Contains(LastMovementColumn, page, StringComparison.Ordinal));
    }

    private static IReadOnlyList<string> ReadLandscapePages(byte[] content)
    {
        Assert.Equal("%PDF-", Encoding.ASCII.GetString(content, 0, 5));
        var pages = PdfTextReader.ReadPages(content);
        var sizes = PdfTextReader.ReadPageSizes(content);
        Assert.Equal(pages.Count, sizes.Count);
        Assert.All(sizes, size =>
        {
            Assert.Equal(842, size.Width, 1d);
            Assert.Equal(595, size.Height, 1d);
        });
        return pages;
    }

    private static string Compact(string value) => value.Replace(" ", "", StringComparison.Ordinal);

    private static AdministrativeReportExport<T> Export<T>(
        IReadOnlyList<T> items,
        IReadOnlyDictionary<string, string?>? filters = null) =>
        new(
            items,
            items.Count,
            new DateOnly(2026, 10, 1),
            new DateOnly(2026, 10, 31),
            "America/Recife",
            Start.AddDays(20),
            "Administradora Fictícia",
            filters ?? new Dictionary<string, string?>());

    private static VehicleMovementExportItem Movement(int id) => new(
        new(
            id,
            Start,
            Start.AddHours(2),
            $"Condutor Fictício {id}",
            "Automóvel",
            "TST1A23",
            $"INT-{id}",
            "Visitante",
            "Entrega de material",
            "Encerrado",
            "Regular",
            "Semana Fictícia",
            Doorman,
            Guard),
        null);

    private static InstitutionalFleetReportItem Usage(int id) => new(
        id,
        "TST1B23",
        $"FROTA-{id}",
        $"Motorista Fictício {id}",
        Start,
        1000,
        Start.AddHours(3),
        1030,
        30,
        "Belo Jardim — Pesqueira",
        "Concluido",
        Doorman,
        Guard);
}
