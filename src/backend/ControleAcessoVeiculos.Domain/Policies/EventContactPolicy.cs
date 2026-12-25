using System.Text.RegularExpressions;

namespace ControleAcessoVeiculos.Domain.Policies;

public static partial class EventContactPolicy
{
    public const int MaximumEmailLength = 254;

    // PostgreSQL enforces the same pattern in ck_eventos_acesso_telefone_responsavel.
    public const string StoredPhonePattern = @"^\+55[1-9][1-9](9[0-9]{8}|[2-5][0-9]{7})$";

    /// <summary>
    /// Converts a Brazilian landline or mobile number with area code to +55 followed by digits only.
    /// Returns null when the value is not one.
    /// </summary>
    public static string? NormalizePhone(string? value)
    {
        var text = value?.Trim() ?? string.Empty;
        if (!PhoneInput().IsMatch(text))
            return null;

        var digits = string.Concat(text.Where(char.IsAsciiDigit));
        if (text.Contains('+') && !digits.StartsWith("55", StringComparison.Ordinal))
            return null;
        if (text.Contains('+') ||
            (digits.Length is 12 or 13 && digits.StartsWith("55", StringComparison.Ordinal)))
            digits = digits[2..];
        if (digits.Length is 11 or 12 && digits[0] == '0')
            digits = digits[1..];

        var normalized = $"+55{digits}";
        return IsStoredPhone(normalized) ? normalized : null;
    }

    public static bool IsStoredPhone(string value) => StoredPhone().IsMatch(value) && !value.EndsWith('\n');

    [GeneratedRegex(@"^\(?\+?[0-9() .-]+$")]
    private static partial Regex PhoneInput();

    [GeneratedRegex(StoredPhonePattern)]
    private static partial Regex StoredPhone();
}
