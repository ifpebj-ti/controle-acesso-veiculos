using System.Diagnostics;
using ControleAcessoVeiculos.Application.Diagnostics;
using Microsoft.AspNetCore.Mvc;

namespace ControleAcessoVeiculos.API.Middleware;

public sealed class RequestSafetyMiddleware(
    RequestDelegate next,
    ILogger<RequestSafetyMiddleware> logger)
{
    public const string CorrelationIdHeaderName = "X-Correlation-ID";
    public const int MaximumRequestBodySize = 1024 * 1024;

    private const string CorrelationIdItemKey = "RequestCorrelationId";

    public async Task InvokeAsync(
        HttpContext context,
        IProblemDetailsService problemDetailsService)
    {
        var correlationId = Guid.NewGuid().ToString("D");
        context.Items[CorrelationIdItemKey] = correlationId;
        context.Response.OnStarting(() =>
        {
            context.Response.Headers[CorrelationIdHeaderName] = correlationId;
            return Task.CompletedTask;
        });

        using var scope = logger.BeginScope(new Dictionary<string, object>
        {
            ["CorrelationId"] = correlationId
        });

        var startedAt = Stopwatch.GetTimestamp();

        try
        {
            if (context.Request.ContentLength > MaximumRequestBodySize)
            {
                context.Response.StatusCode = StatusCodes.Status413PayloadTooLarge;
                await problemDetailsService.WriteAsync(new ProblemDetailsContext
                {
                    HttpContext = context,
                    ProblemDetails = new ProblemDetails
                    {
                        Status = StatusCodes.Status413PayloadTooLarge,
                        Title = "Payload muito grande.",
                        Detail = "O corpo da requisição excede o limite permitido de 1 MiB."
                    }
                });
                return;
            }

            await next(context);
        }
        catch (BadHttpRequestException exception) when (!context.Response.HasStarted)
        {
            logger.LogWarning(
                "HTTP request rejected with {StatusCode}",
                exception.StatusCode);

            context.Response.Clear();
            context.Response.StatusCode = exception.StatusCode;
            await problemDetailsService.WriteAsync(new ProblemDetailsContext
            {
                HttpContext = context,
                ProblemDetails = new ProblemDetails
                {
                    Status = exception.StatusCode,
                    Title = exception.StatusCode == StatusCodes.Status413PayloadTooLarge
                        ? "Payload muito grande."
                        : "Requisição inválida."
                }
            });
        }
        catch (Exception exception) when (IsClientCancellation(context, exception))
        {
            // The client gave up, so nobody reads a response and nothing failed.
            if (!context.Response.HasStarted)
            {
                context.Response.Clear();
                context.Response.StatusCode = StatusCodes.Status499ClientClosedRequest;
            }
        }
        catch (Exception exception) when (!context.Response.HasStarted)
        {
            LogUnhandled(exception);
            context.Response.Clear();
            context.Response.StatusCode = StatusCodes.Status500InternalServerError;
            await problemDetailsService.WriteAsync(new ProblemDetailsContext
            {
                HttpContext = context,
                ProblemDetails = new ProblemDetails
                {
                    Status = StatusCodes.Status500InternalServerError,
                    Title = "Ocorreu um erro inesperado."
                }
            });
        }
        // Second, because a response may only go from not started to started: nothing escapes.
        catch (Exception exception) when (context.Response.HasStarted)
        {
            LogUnhandled(exception);
            // Rethrowing would make the server log the message. Aborting has the same
            // effect for the client: the response is not taken as complete.
            context.Abort();
        }
        finally
        {
            var elapsed = Stopwatch.GetElapsedTime(startedAt);
            logger.LogInformation(
                "HTTP request completed {RequestMethod} {RequestPath} with {StatusCode} in {ElapsedMilliseconds} ms",
                GetSafeRequestMethod(context.Request.Method),
                GetSafeRequestPath(context),
                context.Response.StatusCode,
                elapsed.TotalMilliseconds);
        }
    }

    private void LogUnhandled(Exception exception) =>
        logger.LogError(
            "Unhandled exception of type {ExceptionTypes} at {StackFrames}",
            ExceptionDescription.Causes(exception),
            ExceptionDescription.Frames(exception));

    private static bool IsClientCancellation(HttpContext context, Exception? exception)
    {
        if (!context.RequestAborted.IsCancellationRequested)
        {
            return false;
        }

        while (exception is not null and not OperationCanceledException)
        {
            exception = exception.InnerException;
        }

        return exception is not null;
    }

    public static string? GetCorrelationId(HttpContext context) =>
        context.Items.TryGetValue(CorrelationIdItemKey, out var value)
            ? value as string
            : null;

    public static string GetSafeRequestMethod(string? method) => method switch
    {
        "GET" => "GET",
        "HEAD" => "HEAD",
        "POST" => "POST",
        "PUT" => "PUT",
        "DELETE" => "DELETE",
        "CONNECT" => "CONNECT",
        "OPTIONS" => "OPTIONS",
        "TRACE" => "TRACE",
        "PATCH" => "PATCH",
        _ => "<other-method>"
    };

    private static string GetSafeRequestPath(HttpContext context) =>
        context.GetEndpoint() is RouteEndpoint routeEndpoint
            ? routeEndpoint.RoutePattern.RawText ?? "<matched-route>"
            : "<unmatched-route>";
}
