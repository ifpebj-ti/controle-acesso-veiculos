using System.Net;
using Microsoft.Extensions.Caching.Memory;
using OpenTelemetry;

namespace ControleAcessoVeiculos.API.Security;

public sealed class GoogleAvatarService(HttpClient client, TimeProvider timeProvider) : IDisposable
{
    public const string PublicPath = "/api/auth/avatar";
    public const int MaximumImageBytes = 256 * 1024;
    private const string AllowedHost = "lh3.googleusercontent.com";
    private static readonly TimeSpan ReferenceLifetime = TimeSpan.FromMinutes(30);
    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(3);

    private readonly MemoryCache references = new(new MemoryCacheOptions { SizeLimit = 1024 });
    private readonly SemaphoreSlim concurrentDownloads = new(8);

    public void Remember(int userId, Guid familyId, string? picture, DateTime expiresAtUtc)
    {
        if (familyId == Guid.Empty || !TryGetSource(picture, out var source))
        {
            return;
        }

        var remaining = expiresAtUtc - timeProvider.GetUtcNow().UtcDateTime;
        if (remaining > TimeSpan.Zero)
        {
            references.Set(
                (userId, familyId),
                source,
                new MemoryCacheEntryOptions
                {
                    Size = 1,
                    AbsoluteExpirationRelativeToNow = remaining < ReferenceLifetime ? remaining : ReferenceLifetime
                });
        }
    }

    public string? GetPath(int userId, Guid? familyId) =>
        familyId is { } id && references.TryGetValue((userId, id), out _)
            ? PublicPath
            : null;

    public async Task<AvatarImage?> ReadAsync(int userId, Guid familyId, CancellationToken cancellationToken)
    {
        if (!references.TryGetValue<Uri>((userId, familyId), out var source) ||
            source is null ||
            !concurrentDownloads.Wait(0, cancellationToken))
        {
            return null;
        }

        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(RequestTimeout);
            using var suppression = SuppressInstrumentationScope.Begin();
            using var response = await client.GetAsync(source, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            var contentType = response.Content.Headers.ContentType?.MediaType;
            if (response.StatusCode != HttpStatusCode.OK ||
                contentType is not ("image/jpeg" or "image/png" or "image/webp") ||
                response.Content.Headers.ContentLength > MaximumImageBytes)
            {
                return null;
            }

            await using var stream = await response.Content.ReadAsStreamAsync(timeout.Token);
            var buffer = new byte[MaximumImageBytes + 1];
            var count = await stream.ReadAtLeastAsync(buffer, buffer.Length, false, timeout.Token);
            return count <= MaximumImageBytes && HasImageSignature(buffer.AsSpan(0, count), contentType)
                ? new AvatarImage(buffer.AsSpan(0, count).ToArray(), contentType)
                : null;
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return null;
        }
        catch (HttpRequestException)
        {
            return null;
        }
        catch (IOException)
        {
            return null;
        }
        finally
        {
            concurrentDownloads.Release();
        }
    }

    public void Dispose()
    {
        references.Dispose();
        concurrentDownloads.Dispose();
        client.Dispose();
    }

    private static bool TryGetSource(string? picture, out Uri? source)
    {
        source = null;
        return picture is { Length: > 0 and <= 2048 } &&
            Uri.TryCreate(picture, UriKind.Absolute, out source) &&
            source.Scheme == Uri.UriSchemeHttps &&
            source.IsDefaultPort &&
            string.Equals(source.Host, AllowedHost, StringComparison.OrdinalIgnoreCase) &&
            string.IsNullOrEmpty(source.UserInfo) &&
            string.IsNullOrEmpty(source.Fragment);
    }

    private static bool HasImageSignature(ReadOnlySpan<byte> data, string contentType) =>
        contentType switch
        {
            "image/jpeg" => data.StartsWith<byte>([0xff, 0xd8, 0xff]) && data.EndsWith<byte>([0xff, 0xd9]),
            "image/png" => data.StartsWith<byte>([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
            "image/webp" => data.Length >= 12 &&
                data.StartsWith("RIFF"u8) && data[8..].StartsWith("WEBP"u8),
            _ => false
        };

    public sealed record AvatarImage(byte[] Content, string ContentType);
}
