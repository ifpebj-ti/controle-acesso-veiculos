using ControleAcessoVeiculos.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ControleAcessoVeiculos.Infrastructure.Data.Configurations;

public sealed class ChaveAutorizacaoMotoristaConfiguration :
    IEntityTypeConfiguration<ChaveAutorizacaoMotorista>
{
    public void Configure(EntityTypeBuilder<ChaveAutorizacaoMotorista> builder)
    {
        builder.ToTable("chaves_autorizacao_motorista", "dbo", table =>
            table.HasCheckConstraint(
                "ck_chaves_autorizacao_motorista_chave",
                "chave_requisicao <> '00000000-0000-0000-0000-000000000000'::uuid"));

        builder.HasKey(item => new { item.AutorId, item.ChaveRequisicao })
            .HasName("pk_chaves_autorizacao_motorista");
        builder.Property(item => item.AutorId).HasColumnName("autor_id");
        builder.Property(item => item.ChaveRequisicao).HasColumnName("chave_requisicao");
        builder.Property(item => item.AssinaturaRequisicao)
            .HasColumnName("assinatura_requisicao")
            .HasMaxLength(64)
            .IsRequired();
        builder.Property(item => item.MotoristaInstitucionalId).HasColumnName("motorista_institucional_id");
        builder.Property(item => item.RegistradaEmUtc).HasColumnName("registrada_em_utc");

        builder.HasIndex(item => item.MotoristaInstitucionalId)
            .HasDatabaseName("ix_chaves_autorizacao_motorista_motorista_id");
        builder.HasOne<MotoristaInstitucional>()
            .WithMany()
            .HasForeignKey(item => item.MotoristaInstitucionalId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("fk_chaves_autorizacao_motorista_motorista");
        builder.HasOne<Usuario>()
            .WithMany()
            .HasForeignKey(item => item.AutorId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("fk_chaves_autorizacao_motorista_autor");
    }
}
