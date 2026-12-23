using System.Reflection;

namespace ControleAcessoVeiculos.Application.Tests;

public sealed class ArchitectureTests
{
    private const string Application = "ControleAcessoVeiculos.Application";
    private const string Domain = "ControleAcessoVeiculos.Domain";

    [Fact]
    public void ApplicationDoesNotReferenceOuterLayers() => AssertLayerBoundary(Application);

    [Fact]
    public void DomainDoesNotReferenceOuterLayers() => AssertLayerBoundary(Domain);

    [Theory]
    [InlineData("ControleAcessoVeiculos.API")]
    [InlineData("ControleAcessoVeiculos.Infrastructure")]
    [InlineData("Microsoft.AspNetCore.Http.Abstractions")]
    [InlineData("Microsoft.EntityFrameworkCore")]
    [InlineData("Microsoft.EntityFrameworkCore.Relational")]
    [InlineData("Npgsql")]
    [InlineData("Npgsql.EntityFrameworkCore.PostgreSQL")]
    [InlineData("Microsoft.Data.SqlClient")]
    [InlineData("System.Data.SqlClient")]
    [InlineData("Camera.VendorSdk")]
    public void ExternalDependenciesAreRejectedInBothLayers(string dependency)
    {
        Assert.False(IsAllowed(Domain, dependency));
        Assert.False(IsAllowed(Application, dependency));
    }

    [Fact]
    public void DomainContractsCanOnlyBeConsumedInward()
    {
        Assert.True(IsAllowed(Application, Domain));
        Assert.False(IsAllowed(Domain, Application));
        Assert.True(IsAllowed(Application, "System.Data.Common"));
        Assert.True(IsAllowed(Domain, "System.Runtime"));
        Assert.True(IsAllowed(Domain, "netstandard"));
        Assert.True(IsAllowed(Application, "netstandard"));
    }

    private static void AssertLayerBoundary(string layer)
    {
        var references = Assembly.Load(layer).GetReferencedAssemblies();
        Assert.NotEmpty(references);
        Assert.All(references, reference =>
            Assert.True(IsAllowed(layer, reference.Name), $"{layer} must not reference {reference.Name}."));
    }

    private static bool IsAllowed(string layer, string? dependency) =>
        (layer == Application && dependency == Domain)
        || dependency == "netstandard"
        || (dependency is not null
            && dependency.StartsWith("System.", StringComparison.Ordinal)
            && dependency is not ("System.Data.SqlClient" or "System.Data.Odbc" or "System.Data.OleDb"));
}
