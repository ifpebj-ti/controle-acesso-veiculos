using System.Globalization;
using System.Text;

namespace ControleAcessoVeiculos.Domain.Policies;

public static class PersonNamePolicy
{
    /// <summary>
    /// Ignores case, accents and repeated spaces. A match only suggests the same person;
    /// it never identifies one.
    /// </summary>
    public static bool AreSimilar(string first, string second) =>
        Normalize(first) == Normalize(second);

    private static string Normalize(string name)
    {
        var letters = name.Normalize(NormalizationForm.FormD)
            .Where(character =>
                CharUnicodeInfo.GetUnicodeCategory(character) != UnicodeCategory.NonSpacingMark);
        return string.Join(
            ' ',
            string.Concat(letters).ToUpperInvariant()
                .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
    }
}
