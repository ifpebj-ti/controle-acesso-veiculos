namespace ControleAcessoVeiculos.Application.AdministrativeReports;

/// <summary>
/// Representação de um documento que nunca guarda o número original.
/// </summary>
public sealed record MaskedDocument
{
    private const string Mask = "****";
    private const string GenericType = "Documento";
    private const int MaximumVisibleCharacters = 4;

    private MaskedDocument(string type, string maskedNumber)
    {
        Type = type;
        MaskedNumber = maskedNumber;
    }

    public string Type { get; }

    public string MaskedNumber { get; }

    /// <summary>
    /// Mostra no máximo os quatro últimos caracteres alfanuméricos e nunca mais
    /// da metade do número. Até quatro caracteres, o número fica todo oculto.
    /// A máscara tem tamanho fixo para não informar o comprimento do original.
    /// </summary>
    public static MaskedDocument? Create(string? type, string? number)
    {
        if (string.IsNullOrWhiteSpace(number))
        {
            return null;
        }

        var characters = number.Where(char.IsLetterOrDigit).ToArray();
        var visible = characters.Length <= MaximumVisibleCharacters
            ? 0
            : Math.Min(MaximumVisibleCharacters, characters.Length / 2);

        return new(
            NormalizeType(type),
            Mask + new string(characters[^visible..]));
    }

    // O tipo é texto livre no cadastro. Com algarismos, ele pode ser o próprio
    // número digitado no campo errado.
    private static string NormalizeType(string? type) =>
        string.IsNullOrWhiteSpace(type) || type.Any(char.IsDigit)
            ? GenericType
            : type.Trim();
}
