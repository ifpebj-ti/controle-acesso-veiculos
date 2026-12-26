using ControleAcessoVeiculos.Application.AdministrativeReports;

namespace ControleAcessoVeiculos.Application.Tests;

public sealed class MaskedDocumentTests
{
    [Theory]
    [InlineData("CPF", "00000001234", "****1234")]
    [InlineData("CPF", "000.000.012-34", "****1234")]
    [InlineData("RG", "9.876.543", "****543")]
    [InlineData("OUTRO", "ABCD-00XY9Z", "****XY9Z")]
    [InlineData("ID", "12345678", "****5678")]
    public void CreateShowsAtMostTheLastFourCharacters(string type, string number, string expected)
    {
        var document = MaskedDocument.Create(type, number);

        Assert.NotNull(document);
        Assert.Equal(type, document.Type);
        Assert.Equal(expected, document.MaskedNumber);
    }

    [Theory]
    [InlineData("7", "****")]
    [InlineData("987", "****")]
    [InlineData("9876", "****")]
    [InlineData("9-8-7-6", "****")]
    [InlineData("---", "****")]
    [InlineData("98765", "****65")]
    [InlineData("987654", "****654")]
    public void CreateNeverShowsMoreThanHalfOfAShortNumber(string number, string expected) =>
        Assert.Equal(expected, MaskedDocument.Create("RG", number)?.MaskedNumber);

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void CreateReturnsNothingWithoutANumber(string? number) =>
        Assert.Null(MaskedDocument.Create("CPF", number));

    [Theory]
    [InlineData(null)]
    [InlineData(" ")]
    [InlineData("9876543")]
    public void CreateDoesNotRepeatATypeThatMayBeTheNumber(string? type) =>
        Assert.Equal("Documento", MaskedDocument.Create(type, "00000001234")?.Type);

    [Fact]
    public void MaskedDocumentDoesNotKeepTheOriginalNumber() =>
        Assert.DoesNotContain(
            "0000000",
            MaskedDocument.Create("CPF", "00000001234")!.ToString(),
            StringComparison.Ordinal);
}
