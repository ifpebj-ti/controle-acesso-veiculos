using System.Text;
using System.Text.Json;
using System.Text.Unicode;
using Microsoft.Net.Http.Headers;

namespace ControleAcessoVeiculos.API.Middleware;

/// <summary>
/// Refuses text that would be stored damaged. NUL, which PostgreSQL cannot store, is refused in
/// the query and in the JSON body. U+FFFD, which takes the place of a letter that some program
/// could not read, and bytes that do not match the declared encoding are refused in the body.
/// It runs after the authorization, so who has no permission still receives 401 or 403.
/// </summary>
public sealed class InvalidTextMiddleware(RequestDelegate next)
{
    private const int MaximumErrors = 20;
    private const int MaximumFieldLength = 100;
    private const string NullMessage = "O campo não pode conter o caractere NUL.";
    private const string UnreadableMessage =
        "O campo tem uma letra ilegível (\uFFFD). Digite o texto novamente.";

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
            .Distinct(StringComparer.Ordinal)
            .ToDictionary(field => field, _ => NullMessage, StringComparer.Ordinal);

        if (context.Request.HasJsonContentType())
        {
            if (!TryGetEncoding(context.Request, out var encoding))
            {
                await Results.Problem(statusCode: StatusCodes.Status415UnsupportedMediaType)
                    .ExecuteAsync(context);
                return;
            }

            await FindInBodyAsync(context, encoding, fields);
        }

        if (fields.Count == 0)
        {
            await next(context);
            return;
        }

        await Results.ValidationProblem(fields.Take(MaximumErrors).ToDictionary(
                field => field.Key,
                field => new[] { field.Value }))
            .ExecuteAsync(context);
    }

    private static async Task FindInBodyAsync(
        HttpContext context, Encoding encoding, Dictionary<string, string> fields)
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

        var content = ToUtf8(encoding, body.GetBuffer().AsMemory(0, (int)body.Length));
        // An escape can hide either character.
        if (content.Span.IndexOf("\\u"u8) < 0 && content.Span.IndexOf("\uFFFD"u8) < 0)
        {
            return;
        }

        try
        {
            using var document = JsonDocument.Parse(content);
            FindInElement(document.RootElement, [], fields, context.RequestAborted);
        }
        catch (JsonException)
        {
            // The binding refuses malformed content with its own answer.
        }
    }

    private static bool TryGetEncoding(HttpRequest request, out Encoding encoding)
    {
        encoding = Encoding.UTF8;
        if (!MediaTypeHeaderValue.TryParse(request.ContentType, out var mediaType) || !mediaType.Charset.HasValue)
        {
            return true;
        }

        try
        {
            encoding = mediaType.Encoding ?? encoding;
            return mediaType.Encoding is not null;
        }
        catch (NotSupportedException)
        {
            // The runtime knows UTF-7 but refuses to use it.
            return false;
        }
    }

    // What cannot be read becomes U+FFFD, so the answer can name the field.
    private static ReadOnlyMemory<byte> ToUtf8(Encoding encoding, ReadOnlyMemory<byte> content)
    {
        var utf8 = content;
        if (encoding.CodePage != Encoding.UTF8.CodePage || !Utf8.IsValid(content.Span))
        {
            var decoder = Encoding.GetEncoding(
                encoding.CodePage, EncoderFallback.ReplacementFallback, new DecoderReplacementFallback("\uFFFD"));
            utf8 = Encoding.UTF8.GetBytes(decoder.GetString(content.Span));
        }

        // The binding skips the byte-order mark, but JsonDocument refuses it.
        return utf8.Span.StartsWith(Encoding.UTF8.Preamble) ? utf8[Encoding.UTF8.Preamble.Length..] : utf8;
    }

    // The path stays in segments, and only a refused field turns it into text.
    private static void FindInElement(
        JsonElement element,
        List<PathSegment> path,
        Dictionary<string, string> fields,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (fields.Count >= MaximumErrors)
        {
            return;
        }

        switch (element.ValueKind)
        {
            case JsonValueKind.Object:
                foreach (var property in element.EnumerateObject())
                {
                    path.Add(new(Shorten(FieldName(Read(() => property.Name))), 0));
                    FindInElement(property.Value, path, fields, cancellationToken);
                    path.RemoveAt(path.Count - 1);
                }

                break;
            case JsonValueKind.Array:
                var index = 0;
                foreach (var item in element.EnumerateArray())
                {
                    path.Add(new(null, index++));
                    FindInElement(item, path, fields, cancellationToken);
                    path.RemoveAt(path.Count - 1);
                }

                break;
            case JsonValueKind.String:
                var text = Read(element.GetString);
                if (text.Contains('\0'))
                {
                    fields[Describe(path)] = NullMessage;
                }
                else if (text.Contains('\uFFFD') && !IsPassword(path))
                {
                    fields.TryAdd(Describe(path), UnreadableMessage);
                }

                break;
        }
    }

    // A password is compared and never shown. Refusing it would close the account that uses it.
    private static bool IsPassword(List<PathSegment> path) =>
        path.Count > 0 && path[^1].Name?.EndsWith("password", StringComparison.OrdinalIgnoreCase) == true;

    private static string Describe(List<PathSegment> path)
    {
        var field = new StringBuilder();
        foreach (var (name, index) in path)
        {
            if (field.Length >= MaximumFieldLength)
            {
                break;
            }

            if (name is null)
            {
                field.Append('[').Append(index).Append(']');
            }
            else
            {
                field.Append(field.Length == 0 ? string.Empty : ".").Append(name);
            }
        }

        return Shorten(field.ToString());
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

    private readonly record struct PathSegment(string? Name, int Index);
}
