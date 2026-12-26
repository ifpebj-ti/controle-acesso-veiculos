using System.Data.Common;

namespace ControleAcessoVeiculos.Application.Diagnostics;

/// <summary>
/// Describes a failure for the logs with types, database code and stack frames. An exception
/// message can carry names, plates or report fragments, so it never takes part.
/// </summary>
public static class ExceptionDescription
{
    private const int MaximumDepth = 8;
    private const int MaximumFrames = 40;

    /// <summary>The outer type first, as in <c>DbUpdateException &lt; PostgresException[23505]</c>.</summary>
    public static string Causes(Exception exception) =>
        string.Join(" < ", Chain(exception).Select(item =>
            item is DbException { SqlState: { } code }
                ? $"{item.GetType().FullName}[{code}]"
                : item.GetType().FullName));

    /// <summary>The frames of the whole chain in one line.</summary>
    public static string Frames(Exception exception) =>
        string.Join(" < ", Chain(exception).Select(item => string.Join(" | ",
            (item.StackTrace ?? "<no frames>")
                .Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
                .Where(frame => !frame.StartsWith("---", StringComparison.Ordinal))
                .Take(MaximumFrames))));

    private static IEnumerable<Exception> Chain(Exception exception)
    {
        Exception? current = exception;
        for (var depth = 0; current is not null && depth < MaximumDepth; depth++)
        {
            yield return current;
            current = current.InnerException;
        }
    }
}
