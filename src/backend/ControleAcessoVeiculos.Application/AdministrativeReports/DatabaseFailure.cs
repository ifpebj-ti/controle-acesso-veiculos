using System.Data.Common;

namespace ControleAcessoVeiculos.Application.AdministrativeReports;

public static class DatabaseFailure
{
    // EF Core wraps transient PostgreSQL failures in InvalidOperationException, so the cause
    // has to be looked for in the inner exceptions.
    public static bool IsCauseOf(Exception? exception)
    {
        for (; exception is not null; exception = exception.InnerException)
        {
            if (exception is DbException or TimeoutException)
            {
                return true;
            }
        }

        return false;
    }
}
