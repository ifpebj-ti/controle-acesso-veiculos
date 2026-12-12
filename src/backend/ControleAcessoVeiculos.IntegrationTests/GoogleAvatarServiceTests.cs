using System.Net;
using System.Net.Http.Headers;
using ControleAcessoVeiculos.API.Security;

namespace ControleAcessoVeiculos.IntegrationTests;

public sealed class GoogleAvatarServiceTests
{
    public const string AllowedPicture = "https://lh3.googleusercontent.com/fictional-avatar";
    public static byte[] Png => Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1sAAAAASUVORK5CYII=");

    [Theory]
    [InlineData(null)]
    [InlineData("http://lh3.googleusercontent.com/fictional-avatar")]
    [InlineData("https://assets.example.test/fictional-avatar")]
    [InlineData("https://lh3.googleusercontent.com:8443/fictional-avatar")]
    public async Task UnavailableOrUnapprovedPicturesNeverCauseAnOutboundRequest(string? picture)
    {
        var handler = new FixtureImageHandler(() => throw new InvalidOperationException("Unexpected request"));
        using var service = new GoogleAvatarService(new HttpClient(handler), TimeProvider.System);
        var family = Guid.NewGuid();
        service.Remember(1, family, picture, DateTime.UtcNow.AddMinutes(2));
        Assert.Null(service.GetPath(1, family));
        Assert.Null(await service.ReadAsync(1, family, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task PhotoIsBoundToTheExactAccountAndSessionFamily()
    {
        var handler = new FixtureImageHandler(() => ImageResponse(Png));
        using var service = new GoogleAvatarService(new HttpClient(handler), TimeProvider.System);
        var family = Guid.NewGuid();
        service.Remember(1, family, AllowedPicture, DateTime.UtcNow.AddMinutes(2));

        Assert.Equal(GoogleAvatarService.PublicPath, service.GetPath(1, family));
        Assert.Null(await service.ReadAsync(2, family, TestContext.Current.CancellationToken));
        Assert.Null(await service.ReadAsync(1, Guid.NewGuid(), TestContext.Current.CancellationToken));

        var image = await service.ReadAsync(1, family, TestContext.Current.CancellationToken);
        Assert.NotNull(image);
        Assert.Equal("image/png", image.ContentType);
        Assert.Equal(Png, image.Content);
        Assert.Equal(1, handler.RequestCount);
    }

    [Theory]
    [InlineData("redirect")]
    [InlineData("wrong-media-type")]
    [InlineData("wrong-signature")]
    [InlineData("oversized")]
    public async Task RefusesUnsafeOrUnavailableUpstreamResponses(string scenario)
    {
        var handler = new FixtureImageHandler(() => scenario switch
        {
            "redirect" => new HttpResponseMessage(HttpStatusCode.Redirect)
            {
                Headers = { Location = new Uri("https://assets.example.test/fictional-avatar") }
            },
            "wrong-media-type" => ImageResponse(Png, "image/svg+xml"),
            "wrong-signature" => ImageResponse("not an image"u8.ToArray()),
            "oversized" => ImageResponse(new byte[GoogleAvatarService.MaximumImageBytes + 1]),
            _ => throw new ArgumentOutOfRangeException(nameof(scenario))
        });
        using var service = new GoogleAvatarService(new HttpClient(handler), TimeProvider.System);
        var family = Guid.NewGuid();
        service.Remember(1, family, AllowedPicture, DateTime.UtcNow.AddMinutes(2));

        Assert.Null(await service.ReadAsync(1, family, TestContext.Current.CancellationToken));
        Assert.Equal(1, handler.RequestCount);
    }

    public static HttpResponseMessage ImageResponse(byte[] bytes, string mediaType = "image/png") =>
        new(HttpStatusCode.OK)
        {
            Content = new ByteArrayContent(bytes)
            {
                Headers = { ContentType = new MediaTypeHeaderValue(mediaType) }
            }
        };

    public sealed class FixtureImageHandler(Func<HttpResponseMessage> response) : HttpMessageHandler
    {
        public int RequestCount { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Assert.Equal(AllowedPicture, request.RequestUri?.AbsoluteUri);
            Assert.Null(request.Headers.Authorization);
            Assert.False(request.Headers.Contains("Cookie"));
            RequestCount++;
            return Task.FromResult(response());
        }
    }
}
