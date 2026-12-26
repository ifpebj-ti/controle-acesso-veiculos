using System.Collections.Concurrent;
using Microsoft.Extensions.Logging;

namespace ControleAcessoVeiculos.IntegrationTests;

/// <summary>Captures every logger category, at the levels the application enables.</summary>
internal sealed class AllCategoriesLogProvider : ILoggerProvider
{
    private readonly ConcurrentQueue<Entry> _entries = new();

    public IEnumerable<Entry> Entries => _entries;

    public IEnumerable<string> Messages => _entries.Select(entry => entry.Message);

    public IEnumerable<string> Categories => _entries.Select(entry => entry.Category).Distinct();

    public ILogger CreateLogger(string categoryName) => new Logger(categoryName, _entries);

    public void Clear() => _entries.Clear();

    public void Dispose()
    {
    }

    public sealed record Entry(string Category, LogLevel Level, string Message);

    private sealed class Logger(string category, ConcurrentQueue<Entry> entries) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter) =>
            entries.Enqueue(new(category, logLevel, $"{formatter(state, exception)}\n{exception}"));
    }
}
