using System.Collections.Concurrent;
using System.Diagnostics;
using System.Diagnostics.Metrics;
using System.Net;
using ControleAcessoVeiculos.API.Observability;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using OpenTelemetry;
using OpenTelemetry.Exporter;
using OpenTelemetry.Metrics;
using OpenTelemetry.Trace;

namespace ControleAcessoVeiculos.IntegrationTests;

public sealed class ObservabilityTests
{
    [Theory]
    [InlineData("/health")]
    [InlineData("/health/live")]
    [InlineData("/health/ready")]
    public void HealthEndpointsAreExcludedFromTraces(string path)
    {
        var context = new DefaultHttpContext();
        context.Request.Path = path;

        Assert.False(ApiObservability.ShouldTraceRequest(context));
    }

    [Fact]
    public void OperationalEndpointsRemainTraceable()
    {
        var context = new DefaultHttpContext();
        context.Request.Path = "/access-records/open";

        Assert.True(ApiObservability.ShouldTraceRequest(context));
    }

    [Fact]
    public void EnabledObservabilityRequiresAServiceName()
    {
        var options = new ObservabilityOptions
        {
            Enabled = true,
            ServiceName = " "
        };

        var exception = Assert.Throws<InvalidOperationException>(options.Validate);

        Assert.Contains("Observability:ServiceName", exception.Message);
    }

    [Fact]
    public void DisabledObservabilityDoesNotRequireAServiceName()
    {
        var options = new ObservabilityOptions
        {
            Enabled = false,
            ServiceName = " "
        };

        options.Validate();
    }

    [Fact]
    public void EnabledObservabilityRegistersTraceAndMetricProviders()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Observability:Enabled"] = "true",
                ["Observability:ServiceName"] = "test-api",
                [ApiObservability.OtlpEndpointEnvironmentVariable] = "http://localhost:4317"
            })
            .Build();
        var services = new ServiceCollection();

        services.AddLogging();
        services.AddApiObservability(configuration);

        using var provider = services.BuildServiceProvider();
        Assert.NotNull(provider.GetService<TracerProvider>());
        Assert.NotNull(provider.GetService<MeterProvider>());
    }

    [Fact]
    public void QueryStringRedactionCannotBeDisabled()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Observability:Enabled"] = "true",
                ["Observability:ServiceName"] = "test-api",
                [ApiObservability.OtlpEndpointEnvironmentVariable] = "http://localhost:4317",
                [ApiObservability.DisableQueryRedactionEnvironmentVariable] = "true"
            })
            .Build();
        var services = new ServiceCollection();

        var exception = Assert.Throws<InvalidOperationException>(() =>
            services.AddApiObservability(configuration));

        Assert.Contains(
            ApiObservability.DisableQueryRedactionEnvironmentVariable,
            exception.Message);
    }

    [Fact]
    public void OciApmUsesSeparateHttpProtobufExporters()
    {
        const string endpoint = "https://example.apm-agt.sa-saopaulo-1.oci.oraclecloud.com";
        const string sourceName = "cav-oci-apm-fixture";
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Observability:Enabled"] = "true",
                ["Observability:OciApmEndpoint"] = endpoint,
                ["Observability:OciApmIngestionKey"] = "SyntheticOciKey",
                ["Observability:OciApmTraceSampleRatio"] = "1",
            })
            .Build();
        var services = new ServiceCollection();
        var requests = new ConcurrentDictionary<Uri, (string? Authorization, string? MediaType)>();

        services.AddLogging();
        services.AddApiObservability(configuration);
        services.AddOpenTelemetry()
            .WithTracing(builder => builder.AddSource(sourceName))
            .WithMetrics(builder => builder.AddMeter(sourceName));
        services.PostConfigure<OtlpExporterOptions>("oci-apm-traces", CaptureRequests);
        services.PostConfigure<OtlpExporterOptions>("oci-apm-metrics", CaptureRequests);

        using var provider = services.BuildServiceProvider();
        var traces = provider.GetRequiredService<TracerProvider>();
        var metrics = provider.GetRequiredService<MeterProvider>();
        using var activitySource = new ActivitySource(sourceName);
        using var meter = new Meter(sourceName);
        using (var activity = activitySource.StartActivity("fictional request"))
        {
            Assert.NotNull(activity);
        }

        meter.CreateCounter<long>("fictional.requests").Add(1);
        Assert.True(traces.ForceFlush());
        Assert.True(metrics.ForceFlush());

        var expected = ("dataKey SyntheticOciKey", "application/x-protobuf");
        Assert.Equal(expected, requests[new Uri(endpoint + "/20200101/opentelemetry/private/v1/traces")]);
        Assert.Equal(expected, requests[new Uri(endpoint + "/20200101/opentelemetry/v1/metrics")]);

        void CaptureRequests(OtlpExporterOptions options) =>
            options.HttpClientFactory = () => new HttpClient(new RecordingHandler(requests));
    }

    [Theory]
    [InlineData("https://example.com", "SyntheticKey", "0.05", "OciApmEndpoint")]
    [InlineData("http://x.apm-agt.sa-saopaulo-1.oci.oraclecloud.com", "SyntheticKey", "0.05", "OciApmEndpoint")]
    [InlineData("https://x.apm-agt.sa-saopaulo-1.oci.oraclecloud.com/path", "SyntheticKey", "0.05", "OciApmEndpoint")]
    [InlineData("https://x.apm-agt.sa-saopaulo-1.oci.oraclecloud.com", null, "0.05", "chave privada")]
    [InlineData("https://x.apm-agt.sa-saopaulo-1.oci.oraclecloud.com", "SyntheticKey,Injected", "0.05", "chave privada")]
    [InlineData("https://x.apm-agt.sa-saopaulo-1.oci.oraclecloud.com", "SyntheticKey", "NaN", "OciApmTraceSampleRatio")]
    public void InvalidOciApmConfigurationIsRejectedWithoutEchoingSecrets(
        string endpoint, string? key, string sampleRatio, string expectedError)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Observability:Enabled"] = "true",
                ["Observability:OciApmEndpoint"] = endpoint,
                ["Observability:OciApmIngestionKey"] = key,
                ["Observability:OciApmTraceSampleRatio"] = sampleRatio,
            })
            .Build();
        var services = new ServiceCollection();

        var exception = Assert.Throws<InvalidOperationException>(() =>
            services.AddApiObservability(configuration));

        Assert.Contains(expectedError, exception.Message);
        Assert.DoesNotContain("SyntheticKey", exception.Message);
    }

    [Fact]
    public void EnabledObservabilityRequiresAnExplicitOtlpEndpoint()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Observability:Enabled"] = "true",
                ["Observability:ServiceName"] = "test-api"
            })
            .Build();
        var services = new ServiceCollection();

        var exception = Assert.Throws<InvalidOperationException>(() =>
            services.AddApiObservability(configuration));

        Assert.Contains(
            ApiObservability.OtlpEndpointEnvironmentVariable,
            exception.Message);
    }

    [Fact]
    public void OtlpEndpointCannotContainEmbeddedCredentials()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Observability:Enabled"] = "true",
                ["Observability:ServiceName"] = "test-api",
                [ApiObservability.OtlpEndpointEnvironmentVariable] =
                    "https://user:password@collector.example:4317"
            })
            .Build();
        var services = new ServiceCollection();

        var exception = Assert.Throws<InvalidOperationException>(() =>
            services.AddApiObservability(configuration));

        Assert.Contains("sem credenciais", exception.Message);
    }

    private sealed class RecordingHandler(
        ConcurrentDictionary<Uri, (string? Authorization, string? MediaType)> requests) : HttpMessageHandler
    {
        protected override HttpResponseMessage Send(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            requests[request.RequestUri!] = (
                request.Headers.Authorization?.ToString(),
                request.Content?.Headers.ContentType?.MediaType);
            return new HttpResponseMessage(HttpStatusCode.OK);
        }

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(Send(request, cancellationToken));
    }
}
