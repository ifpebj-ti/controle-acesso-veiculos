using ControleAcessoVeiculos.Domain.Policies;

namespace ControleAcessoVeiculos.Domain.Tests;

public sealed class PersonNamePolicyTests
{
    [Theory]
    [InlineData("José da Silva", "  JOSE  da silva ", true)]
    [InlineData("Conceição", "conceicao", true)]
    [InlineData("José da Silva", "José Silva", false)]
    [InlineData("Ana Lima", "Analima", false)]
    public void AreSimilar_ShouldIgnoreCaseAccentsAndRepeatedSpaces(
        string first, string second, bool expected) =>
        Assert.Equal(expected, PersonNamePolicy.AreSimilar(first, second));
}
