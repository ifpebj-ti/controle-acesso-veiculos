using OpenTelemetry.Exporter;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace ControleAcessoVeiculos.API.Observability;

public static class ApiObservability
{
    public const string DisableQueryRedactionEnvironmentVariable =
        "OTEL_DOTNET_EXPERIMENTAL_ASPNETCORE_DISABLE_URL_QUERY_REDACTION";
    public const string OtlpEndpointEnvironmentVariable =
        "OTEL_EXPORTER_OTLP_ENDPOINT";

    public static void AddApiObservability(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var options = configuration
            .GetSection(ObservabilityOptions.SectionName)
            .Get<ObservabilityOptions>() ?? new ObservabilityOptions();
        options.Validate();

        if (options.Enabled &&
            configuration.GetValue<bool>(DisableQueryRedactionEnvironmentVariable))
        {
            throw new InvalidOperationException(
                $"{DisableQueryRedactionEnvironmentVariable} não pode ser habilitada porque valores de query string devem permanecer ocultos.");
        }

        OciApmExport? ociApm = null;
        if (options.Enabled)
        {
            ociApm = OciApmExport.FromConfiguration(configuration);
            if (ociApm is null)
            {
                ValidateOtlpEndpoint(configuration[OtlpEndpointEnvironmentVariable]);
            }
        }

        services.Configure<ObservabilityOptions>(
            configuration.GetSection(ObservabilityOptions.SectionName));

        if (!options.Enabled)
        {
            return;
        }

        var serviceVersion = typeof(Program).Assembly.GetName().Version?.ToString();

        services.AddOpenTelemetry()
            .ConfigureResource(resource => resource.AddService(
                options.ServiceName,
                serviceVersion: serviceVersion))
            .WithTracing(tracing =>
            {
                tracing.AddAspNetCoreInstrumentation(instrumentation =>
                    instrumentation.Filter = ShouldTraceRequest);
                if (ociApm is null)
                {
                    tracing.AddOtlpExporter();
                }
                else
                {
                    tracing.SetSampler(new TraceIdRatioBasedSampler(ociApm.TraceSampleRatio))
                        .AddOtlpExporter("oci-apm-traces", ociApm.ConfigureTraces);
                }
            })
            .WithMetrics(metrics =>
            {
                metrics.AddAspNetCoreInstrumentation().AddRuntimeInstrumentation();
                if (ociApm is null)
                {
                    metrics.AddOtlpExporter();
                }
                else
                {
                    metrics.AddOtlpExporter("oci-apm-metrics", ociApm.ConfigureMetrics);
                }
            });
    }

    public static bool ShouldTraceRequest(HttpContext context) =>
        !context.Request.Path.StartsWithSegments("/health");

    private static void ValidateOtlpEndpoint(string? endpointValue)
    {
        if (!Uri.TryCreate(endpointValue, UriKind.Absolute, out var endpoint) ||
            (endpoint.Scheme != Uri.UriSchemeHttp && endpoint.Scheme != Uri.UriSchemeHttps) ||
            !string.IsNullOrEmpty(endpoint.UserInfo) ||
            !string.IsNullOrEmpty(endpoint.Query) ||
            !string.IsNullOrEmpty(endpoint.Fragment))
        {
            throw new InvalidOperationException(
                $"{OtlpEndpointEnvironmentVariable} deve ser uma URL HTTP ou HTTPS absoluta, sem credenciais, query string ou fragmento.");
        }
    }

    private sealed class OciApmExport
    {
        private const string EndpointKey = "Observability:OciApmEndpoint";
        private const string IngestionKey = "Observability:OciApmIngestionKey";
        private const string SampleRatioKey = "Observability:OciApmTraceSampleRatio";

        private OciApmExport(Uri endpoint, string key, double traceSampleRatio)
        {
            Endpoint = endpoint;
            Key = key;
            TraceSampleRatio = traceSampleRatio;
        }

        private Uri Endpoint { get; }
        private string Key { get; }
        public double TraceSampleRatio { get; }

        public static OciApmExport? FromConfiguration(IConfiguration configuration)
        {
            var endpointValue = configuration[EndpointKey];
            var secret = configuration[IngestionKey];
            if (string.IsNullOrWhiteSpace(endpointValue) && string.IsNullOrWhiteSpace(secret))
            {
                return null;
            }

            if (!Uri.TryCreate(endpointValue, UriKind.Absolute, out var endpoint) ||
                endpoint.Scheme != Uri.UriSchemeHttps ||
                !endpoint.IsDefaultPort ||
                !endpoint.Host.EndsWith(".apm-agt.sa-saopaulo-1.oci.oraclecloud.com", StringComparison.Ordinal) ||
                endpoint.AbsolutePath != "/" ||
                endpoint.UserInfo.Length != 0 ||
                endpoint.Query.Length != 0 ||
                endpoint.Fragment.Length != 0)
            {
                throw new InvalidOperationException(
                    $"{EndpointKey} deve ser a URL HTTPS base de um domínio OCI APM de São Paulo.");
            }

            if (string.IsNullOrWhiteSpace(secret) || secret.Any(character => !char.IsAsciiLetterOrDigit(character)))
            {
                throw new InvalidOperationException(
                    "A chave privada do OCI APM é obrigatória e deve ser alfanumérica.");
            }

            var sampleRatio = configuration.GetValue(SampleRatioKey, 0.05);
            if (!double.IsFinite(sampleRatio) || sampleRatio < 0 || sampleRatio > 1)
            {
                throw new InvalidOperationException(
                    $"{SampleRatioKey} deve ser um número entre 0 e 1.");
            }

            return new OciApmExport(endpoint, secret, sampleRatio);
        }

        public void ConfigureTraces(OtlpExporterOptions exporter) =>
            Configure(exporter, "/20200101/opentelemetry/private/v1/traces");

        public void ConfigureMetrics(OtlpExporterOptions exporter) =>
            Configure(exporter, "/20200101/opentelemetry/v1/metrics");

        private void Configure(OtlpExporterOptions exporter, string path)
        {
            exporter.Endpoint = new Uri(Endpoint, path);
            exporter.Protocol = OtlpExportProtocol.HttpProtobuf;
            exporter.Headers = $"Authorization=dataKey {Key}";
        }
    }
}
