using System.Text;
using System.Text.Json;
using ControleAcessoVeiculos.API.Middleware;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

/// <summary>Calls the middleware directly, because only its own thread tells what it allocated.</summary>
public sealed class InvalidTextMiddlewareTests
{
    private const int Items = 20_000;
    private const long MaximumAllocation = 32 * 1024 * 1024;
    private static readonly string LongName = new('a', 20_000);

    [Theory]
    [InlineData("1", false)]
    [InlineData("\"texto\"", false)]
    [InlineData("\"\\ufffd\"", true)]
    public async Task MemoryFollowsTheSizeOfTheBody(string item, bool refused)
    {
        var items = string.Join(',', Enumerable.Repeat(item, Items));
        // The escape makes the middleware read the fields.
        var context = CreateContext($$"""{"note":"\u0041","{{LongName}}":[{{items}}]}""");
        var continued = false;
        var middleware = new InvalidTextMiddleware(_ =>
        {
            continued = true;
            return Task.CompletedTask;
        });

        var before = GC.GetAllocatedBytesForCurrentThread();
        var call = middleware.InvokeAsync(context);
        var allocated = GC.GetAllocatedBytesForCurrentThread() - before;

        Assert.True(call.IsCompleted, "The call left the thread, so the measure is not complete.");
        await call;
        Assert.InRange(allocated, 1, MaximumAllocation);
        Assert.Equal(!refused, continued);
        if (refused)
        {
            Assert.Equal(StatusCodes.Status400BadRequest, context.Response.StatusCode);
            Assert.Equal(LongName[..100], Assert.Single(ReadFields(context)));
        }
    }

    [Fact]
    public async Task FieldNameKeepsItsPathInsideNestedValues()
    {
        var context = CreateContext("""{"Rules":[{"Kind":"a"},{"Names":[["b","\ufffd"]]}],"Note":"\ufffd"}""");

        await new InvalidTextMiddleware(_ => Task.CompletedTask).InvokeAsync(context);

        Assert.Equal(["rules[1].names[0][1]", "note"], ReadFields(context));
    }

    [Fact]
    public async Task ReadingStopsWhenTheClientGivesUp()
    {
        using var aborted = new CancellationTokenSource();
        var context = CreateContext("""{"note":"\u0041"}""");
        context.RequestAborted = aborted.Token;
        context.Request.Body = new AbortingStream(context.Request.Body, aborted);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            new InvalidTextMiddleware(_ => Task.CompletedTask).InvokeAsync(context));
    }

    private static DefaultHttpContext CreateContext(string json)
    {
        var context = new DefaultHttpContext
        {
            RequestServices = new ServiceCollection().AddLogging().AddProblemDetails().BuildServiceProvider()
        };
        context.SetEndpoint(new Endpoint(null, null, null));
        context.Request.ContentType = "application/json";
        context.Request.Body = new MemoryStream(Encoding.UTF8.GetBytes(json));
        context.Response.Body = new MemoryStream();
        return context;
    }

    private static string[] ReadFields(HttpContext context)
    {
        using var problem = JsonDocument.Parse(((MemoryStream)context.Response.Body).ToArray());
        return [.. problem.RootElement.GetProperty("errors").EnumerateObject().Select(field => field.Name)];
    }

    /// <summary>Delivers the whole body and then reports that the client left.</summary>
    private sealed class AbortingStream(Stream content, CancellationTokenSource aborted) : MemoryStream
    {
        public override async Task CopyToAsync(
            Stream destination, int bufferSize, CancellationToken cancellationToken)
        {
            await content.CopyToAsync(destination, bufferSize, CancellationToken.None);
            await aborted.CancelAsync();
        }
    }
}
