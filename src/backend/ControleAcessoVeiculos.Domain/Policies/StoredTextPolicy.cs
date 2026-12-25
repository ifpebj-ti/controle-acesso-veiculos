namespace ControleAcessoVeiculos.Domain.Policies;

public static class StoredTextPolicy
{
    /// <summary>
    /// Checks the trimmed length as PostgreSQL does: by character, not by UTF-16 unit.
    /// PostgreSQL text cannot store NUL.
    /// </summary>
    public static bool Fits(string? value, int minimumLength, int maximumLength)
    {
        if (value is null || value.Contains('\0'))
            return false;

        var length = value.Trim().EnumerateRunes().Count();
        return length >= minimumLength && length <= maximumLength;
    }
}
