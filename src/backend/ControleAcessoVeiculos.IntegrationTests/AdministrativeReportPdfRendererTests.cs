using System.Text;
using System.Text.RegularExpressions;
using ControleAcessoVeiculos.API.Reports;
using ControleAcessoVeiculos.Application.AdministrativeReports;
using QuestPDF.Infrastructure;

namespace ControleAcessoVeiculos.IntegrationTests;

public sealed class AdministrativeReportPdfRendererTests
{
    private const string MovementColumns =
        "NOMECOMPLETODOCONDUTORNÚMERODERGOUCPFVEÍCULOPLACAHORÁRIODEENTRADA" +
        "HORÁRIODESAÍDAOBJETIVOREGISTRONOSISTEMA";
    private const string FleetColumns =
        "VEÍCULOPLACAKMDESAÍDAHORÁRIODESAÍDAKMDEENTRADAHORÁRIODEENTRADA" +
        "MOTORISTAITINERÁRIOREGISTRONOSISTEMA";
    private const string SignatureLine = "Porteiro:Assinatura:";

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
    public void EmptyReportsAreValidLandscapeSheetsWithoutRows()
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
            Assert.Contains("Filtros:nenhum", page, StringComparison.Ordinal);
            Assert.Contains(SignatureLine, page, StringComparison.Ordinal);
            Assert.DoesNotContain("Nº1:", page, StringComparison.Ordinal);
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
            MovementColumns +
            "CondutorFictício41CPF****1234AutomóvelIdent.:INT-41TST1A23" +
            "15/10/202608:0515/10/202610:05Entregadematerial" +
            "Nº41:Encerrado·Encerramento:RegularCategoria:VisitanteEvento:SemanaFictícia" +
            "Entradapor:PorteiroFictício(Porteiro)Saídapor:VigilanteFictícia(Vigilante)",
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
            "CondutorFictício42NãoinformadoNãoinformadoIdent.:INT-42Nãoinformado" +
            "15/10/202608:05NãoinformadoEntregadematerial" +
            "Nº42:Aberto·Encerramento:NãoinformadoCategoria:Visitante" +
            "Entradapor:PorteiroFictício(Porteiro)Saídapor:Nãoinformado",
            page, StringComparison.Ordinal);
    }

    [Fact]
    public void MovementReportSeparatesAnUnrecordedExitFromAVehicleOnCampus()
    {
        var item = Movement(43);
        item = item with { Movement = item.Movement with { ExitAtUtc = null, ClosureType = "Excepcional" } };

        var page = Assert.Single(ReadLandscapePages(_renderer.RenderVehicleMovements(Export([item]))));

        Assert.Contains("15/10/202608:05NãoanotadaEntregadematerial" +
            "Nº43:Encerrado·Encerramento:Excepcional", page, StringComparison.Ordinal);
    }

    [Fact]
    public void FleetReportPrintsEveryRequiredField()
    {
        var page = Assert.Single(ReadLandscapePages(_renderer.RenderInstitutionalFleet(Export([Usage(51)]))));

        Assert.Contains(
            FleetColumns +
            "FROTA-51TST1B231.00015/10/202608:051.03015/10/202611:05" +
            "MotoristaFictício51BeloJardim—PesqueiraNº51:Concluído·Distância:30km" +
            "Saídapor:PorteiroFictício(Porteiro)Entradapor:VigilanteFictícia(Vigilante)",
            page, StringComparison.Ordinal);
    }

    [Fact]
    public void FleetReportStatesAMissingDistanceInsteadOfZero()
    {
        var item = Usage(52) with { Plate = null, Distance = null, Status = "PendenteRetorno" };

        var page = Assert.Single(ReadLandscapePages(_renderer.RenderInstitutionalFleet(Export([item]))));

        Assert.Contains("FROTA-52Nãoinformado1.000", page, StringComparison.Ordinal);
        Assert.Contains("Nº52:Pendentederetorno·Distância:Nãoinformado", page, StringComparison.Ordinal);
        Assert.DoesNotContain("PendenteRetorno", page, StringComparison.Ordinal);
    }

    [Fact]
    public void FleetReportNeverPrintsANegativeDistanceUnderReview()
    {
        var item = Usage(53) with { DepartureMileage = 125000, Distance = null };

        var page = Assert.Single(ReadLandscapePages(_renderer.RenderInstitutionalFleet(Export([item]))));

        Assert.Contains(
            "Distância:emrevisão(KMdeentradamenorqueodesaída)", page, StringComparison.Ordinal);
        Assert.Contains("FROTA-53TST1B23125.000", page, StringComparison.Ordinal);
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

        AssertPages(
            movements,
            "PLANILHANº02Planilha:Entradaesaídageraldeveículos",
            "CONTROLEGERALDEENTRADAESAÍDADEVEÍCULOSNOCAMPUSBELOJARDIM",
            MovementColumns);
        AssertPages(
            usages,
            "PLANILHANº01Planilha:SaídaeentradadeveículosdoCampus",
            "CONTROLEDESAÍDAEENTRADADEVEÍCULOSDOCAMPUSBELOJARDIM",
            FleetColumns);

        static void AssertPages(
            IReadOnlyList<string> pages, string sheet, string title, string columns)
        {
            Assert.True(pages.Count > 1);
            for (var index = 0; index < pages.Count; index++)
            {
                Assert.All(
                    new[]
                    {
                        sheet +
                        "MINISTÉRIODAEDUCAÇÃO" +
                        "SECRETARIADEEDUCAÇÃOPROFISSIONALETECNOLÓGICA" +
                        "INSTITUTOFEDERALDEEDUCAÇÃO,CIÊNCIAETECNOLOGIADEPERNAMBUCO" +
                        "CAMPUSBELOJARDIM/SETORDETRANSPORTEEVIGILÂNCIA–STV",
                        title,
                        "Período:01/10/2026a31/10/2026", "Totalderegistros:40",
                        "Geradoem:04/11/202608:05:00(America/Recife)",
                        "Exportadopor:AdministradoraFictícia",
                        "Filtros:Placa:TST,Situação:Emuso",
                        columns, $"Página{index + 1}de{pages.Count}"
                    },
                    expected => Assert.Contains(expected, pages[index], StringComparison.Ordinal));
            }

            // Every record is printed once, so none was lost at a page break.
            Assert.Equal(40, Regex.Count(string.Concat(pages), @"Nº1\d{3}:"));

            // The blank signature line is signed once, on the first page.
            Assert.Contains(SignatureLine + title, pages[0], StringComparison.Ordinal);
            Assert.All(pages.Skip(1), page =>
                Assert.DoesNotContain("Assinatura", page, StringComparison.Ordinal));
        }
    }

    [Fact]
    public void ARecordIsNotSplitWhenItFitsOnThePage()
    {
        var items = Enumerable.Range(1001, 40).Select(Usage).ToList();

        var pages = ReadLandscapePages(_renderer.RenderInstitutionalFleet(Export(items)));

        Assert.All(items, item => Assert.Single(pages, page =>
            page.Contains($"FROTA-{item.Id}TST1B23", StringComparison.Ordinal) &&
            page.Contains(
                $"Nº{item.Id}:Concluído·Distância:30kmSaídapor:PorteiroFictício(Porteiro)" +
                "Entradapor:VigilanteFictícia(Vigilante)",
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
        // Longer than the database accepts, to force a record taller than a page.
        var movement = Movement(71);
        movement = movement with
        {
            Movement = movement.Movement with { Objective = new string('W', 2000) }
        };

        var pages = ReadLandscapePages(_renderer.RenderVehicleMovements(Export([movement])));

        Assert.True(pages.Count > 1);
        Assert.Equal(2000, string.Concat(pages).Count(character => character == 'W'));
        Assert.All(pages, page => Assert.Contains(MovementColumns, page, StringComparison.Ordinal));
    }

    [Fact]
    public void TheIfSymbolIsEmbeddedInTheDocument()
    {
        var content = Encoding.Latin1.GetString(
            _renderer.RenderInstitutionalFleet(Export([Usage(81)])));

        // Original pixels of the crop: no downsampling and no external file.
        Assert.Contains("/Width 159", content, StringComparison.Ordinal);
        Assert.Contains("/Height 208", content, StringComparison.Ordinal);
        Assert.Contains("/SMask", content, StringComparison.Ordinal);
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
