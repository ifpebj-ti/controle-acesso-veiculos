using System.Security.Cryptography;
using System.Text.Json;

namespace ControleAcessoVeiculos.Infrastructure.Data;

internal static class RequestSignature
{
    /// <summary>
    /// Tells whether a repeated key carries the same normalized content. A stored signature is
    /// compared after an update, so a new optional field must not change the text of old requests.
    /// </summary>
    public static string Compute<T>(T data) =>
        Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(data)));
}
