using System.Text;
using System.Text.Json;
using Microsoft.Net.Http.Headers;

namespace ControleAcessoVeiculos.API.Middleware;

/// <summary>
/// Refuses the NUL character, which PostgreSQL cannot store, in the query and in the JSON body.
/// It runs after the authorization, so who has no permission still receives 401 or 403.
/// </summary>
public sealed class NullCharacterMiddleware(RequestDelegate next)
{
    private const int MaximumErrors = 20;
    private const int MaximumFieldLength = 100;

    public async Task InvokeAsync(HttpContext context)
    {
        if (context.GetEndpoint() is null)
        {
            await next(context);
            return;
        }

        var fields = context.Request.Query
            .Where(parameter => parameter.Value.Any(value => value?.Contains('\0') == true))
            .Select(parameter => Shorten(FieldName(parameter.Key)))
            .ToHashSet(StringComparer.Ordinal);

        if (context.Request.HasJsonContentType())
        {
            await FindInBodyAsync(context, fields);
        }

        if (fields.Count == 0)
        {
            await next(context);
            return;
        }

        await Results.ValidationProblem(fields.Take(MaximumErrors).ToDictionary(
                field => field,
                _ => new[] { "O campo não pode conter o caractere NUL." }))
            .ExecuteAsync(context);
    }

    private static async Task FindInBodyAsync(HttpContext context, HashSet<string> fields)
    {
        var body = new MemoryStream();
        context.Response.RegisterForDispose(body);

        try
        {
            // The server already limits the body to RequestSafetyMiddleware.MaximumRequestBodySize.
            await context.Request.Body.CopyToAsync(body, context.RequestAborted);
        }
        catch (IOException exception) when (exception is not BadHttpRequestException)
        {
            throw new BadHttpRequestException(
                "The request body could not be read.", StatusCodes.Status400BadRequest, exception);
        }

        body.Position = 0;
        context.Request.Body = body;

        var content = ToUtf8(context.Request, body.GetBuffer().AsMemory(0, (int)body.Length));
        if (content.Span.IndexOf("\\u0000"u8) < 0)
        {
            return;
        }

        try
        {
            using var document = JsonDocument.Parse(content);
            FindInElement(document.RootElement, string.Empty, fields);
        }
        catch (JsonException)
        {
            // The binding refuses malformed content with its own answer.
        }
    }

    private static ReadOnlyMemory<byte> ToUtf8(HttpRequest request, ReadOnlyMemory<byte> content)
    {
        var charset = MediaTypeHeaderValue.TryParse(request.ContentType, out var mediaType)
            ? mediaType.Encoding
            : null;
        var utf8 = charset is null || charset.CodePage == Encoding.UTF8.CodePage
            ? content
            : Encoding.Convert(charset, Encoding.UTF8, content.ToArray());
        // The binding skips the byte-order mark, but JsonDocument refuses it.
        return utf8.Span.StartsWith(Encoding.UTF8.Preamble) ? utf8[Encoding.UTF8.Preamble.Length..] : utf8;
    }

    private static void FindInElement(JsonElement element, string path, HashSet<string> fields)
    {
        if (fields.Count >= MaximumErrors)
        {
            return;
        }

        switch (element.ValueKind)
        {
            case JsonValueKind.Object:
                foreach (var property in element.EnumerateObject())
                {
                    var name = FieldName(Read(() => property.Name));
                    FindInElement(property.Value, path.Length == 0 ? name : $"{path}.{name}", fields);
                }

                break;
            case JsonValueKind.Array:
                var index = 0;
                foreach (var item in element.EnumerateArray())
                {
                    FindInElement(item, $"{path}[{index++}]", fields);
                }

                break;
            case JsonValueKind.String when Read(element.GetString).Contains('\0'):
                fields.Add(Shorten(path));
                break;
        }
    }

    // An incomplete surrogate cannot be read. The binding refuses it when the field exists.
    private static string Read(Func<string?> read)
    {
        try
        {
            return read() ?? string.Empty;
        }
        catch (InvalidOperationException)
        {
            return string.Empty;
        }
    }

    private static string Shorten(string field) =>
        field.Length > MaximumFieldLength ? field[..MaximumFieldLength] : field;

    private static string FieldName(string name) => JsonNamingPolicy.CamelCase.ConvertName(name);
}
