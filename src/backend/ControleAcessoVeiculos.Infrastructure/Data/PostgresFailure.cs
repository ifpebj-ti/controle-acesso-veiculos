using Npgsql;

namespace ControleAcessoVeiculos.Infrastructure.Data;

internal static class PostgresFailure
{
    /// <summary>
    /// EF Core wraps the failure in DbUpdateException, in InvalidOperationException when it is
    /// transient, or in both, and a commit throws it directly.
    /// </summary>
    public static string? FindSqlState(Exception? exception)
    {
        for (; exception is not null; exception = exception.InnerException)
        {
            if (exception is PostgresException postgres)
            {
                return postgres.SqlState;
            }
        }

        return null;
    }
}
