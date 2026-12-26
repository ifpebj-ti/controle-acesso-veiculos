using ControleAcessoVeiculos.Domain.Policies;

namespace ControleAcessoVeiculos.Domain.Tests;

public sealed class StoredTextPolicyTests
{
    [Theory]
    [InlineData(9, false)]
    [InlineData(10, true)]
    [InlineData(500, true)]
    [InlineData(501, false)]
    public void Fits_ShouldCountEachEmojiAsOneCharacter(int count, bool expected)
    {
        var emojis = string.Concat(Enumerable.Repeat("\U0001F697", count));

        Assert.Equal(expected, StoredTextPolicy.Fits($"  {emojis}  ", 10, 500));
        Assert.Equal(expected, StoredTextPolicy.Fits(new string('a', count), 10, 500));
    }

    [Fact]
    public void Fits_ShouldRejectMissingBlankAndNullCharacter()
    {
        Assert.False(StoredTextPolicy.Fits(null, 1, 10));
        Assert.False(StoredTextPolicy.Fits("   ", 1, 10));
        Assert.False(StoredTextPolicy.Fits("texto\0", 1, 10));
    }
}
