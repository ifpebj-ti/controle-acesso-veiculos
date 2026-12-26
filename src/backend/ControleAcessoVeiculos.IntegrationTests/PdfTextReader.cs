using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;

namespace ControleAcessoVeiculos.IntegrationTests;

/// <summary>
/// Reads the text of the PDFs written by QuestPDF, so tests can check what is printed
/// without a new dependency. It is not a general PDF parser. White space is removed
/// because a wrapped line has no reliable separator.
/// </summary>
internal static partial class PdfTextReader
{
    public static IReadOnlyList<string> ReadPages(byte[] pdf)
    {
        // Latin-1 keeps one character per byte, so offsets and binary data survive.
        var objects = ObjectPattern().Matches(Encoding.Latin1.GetString(pdf))
            .ToDictionary(match => match.Groups[1].Value, match => match.Groups[2].Value);

        return objects.Values
            .Where(value => value.Contains("/Type /Page\n", StringComparison.Ordinal))
            .Select(page => ReadPage(page, objects))
            .ToList();
    }

    public static IReadOnlyList<(double Width, double Height)> ReadPageSizes(byte[] pdf) =>
        MediaBoxPattern().Matches(Encoding.Latin1.GetString(pdf))
            .Select(match => (
                double.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture),
                double.Parse(match.Groups[2].Value, CultureInfo.InvariantCulture)))
            .ToList();

    private static string ReadPage(string page, Dictionary<string, string> objects)
    {
        var fonts = FontReferencePattern().Matches(page).ToDictionary(
            match => match.Groups[1].Value,
            match => ReadGlyphs(objects[match.Groups[2].Value], objects));
        var content = Inflate(objects[ContentsPattern().Match(page).Groups[1].Value]);

        var text = new StringBuilder();
        var glyphs = new Dictionary<int, string>();
        foreach (Match token in ContentTokenPattern().Matches(content))
        {
            if (token.Groups[1].Success)
            {
                glyphs = fonts[token.Groups[1].Value];
                continue;
            }

            var hex = token.Groups[2].Value;
            for (var index = 0; index < hex.Length; index += 4)
            {
                text.Append(glyphs[ParseHex(hex.Substring(index, 4))]);
            }
        }

        return WhiteSpacePattern().Replace(text.ToString(), "");
    }

    private static Dictionary<int, string> ReadGlyphs(
        string font,
        Dictionary<string, string> objects)
    {
        var map = Inflate(objects[ToUnicodePattern().Match(font).Groups[1].Value]);
        var glyphs = new Dictionary<int, string>();
        foreach (Match entry in GlyphPattern().Matches(map))
        {
            var first = ParseHex(entry.Groups[1].Value);
            if (!entry.Groups[3].Success)
            {
                glyphs[first] = Encoding.BigEndianUnicode.GetString(
                    Convert.FromHexString(entry.Groups[2].Value));
                continue;
            }

            for (var glyph = first; glyph <= ParseHex(entry.Groups[2].Value); glyph++)
            {
                glyphs[glyph] = ((char)(ParseHex(entry.Groups[3].Value) + glyph - first)).ToString();
            }
        }

        return glyphs;
    }

    private static string Inflate(string value)
    {
        const string marker = "stream\n";
        var start = value.IndexOf(marker, StringComparison.Ordinal) + marker.Length;
        using var input = new MemoryStream(Encoding.Latin1.GetBytes(value[start..]));
        using var inflated = new ZLibStream(input, CompressionMode.Decompress);
        using var reader = new StreamReader(inflated, Encoding.Latin1);
        return reader.ReadToEnd();
    }

    private static int ParseHex(string value) =>
        int.Parse(value, NumberStyles.HexNumber, CultureInfo.InvariantCulture);

    [GeneratedRegex(@"(?<=^|\n)(\d+) 0 obj\n(.*?)\nendobj\n", RegexOptions.Singleline)]
    private static partial Regex ObjectPattern();

    [GeneratedRegex(@"/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]")]
    private static partial Regex MediaBoxPattern();

    [GeneratedRegex(@"/(F\d+) (\d+) 0 R")]
    private static partial Regex FontReferencePattern();

    [GeneratedRegex(@"/Contents (\d+) 0 R")]
    private static partial Regex ContentsPattern();

    [GeneratedRegex(@"/ToUnicode (\d+) 0 R")]
    private static partial Regex ToUnicodePattern();

    [GeneratedRegex(@"/(F\d+) [\d.]+ Tf|<([0-9A-F]+)>")]
    private static partial Regex ContentTokenPattern();

    [GeneratedRegex(@"(?<=\n)<([0-9A-F]{4})> <([0-9A-F]+)>(?: <([0-9A-F]+)>)?(?=\n)")]
    private static partial Regex GlyphPattern();

    [GeneratedRegex(@"\s+")]
    private static partial Regex WhiteSpacePattern();
}
