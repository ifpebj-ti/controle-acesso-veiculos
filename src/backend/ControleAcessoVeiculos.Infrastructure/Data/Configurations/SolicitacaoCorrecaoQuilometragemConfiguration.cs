using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ControleAcessoVeiculos.Infrastructure.Data.Configurations;

public sealed class SolicitacaoCorrecaoQuilometragemConfiguration : IEntityTypeConfiguration<SolicitacaoCorrecaoQuilometragem>
{
    public void Configure(EntityTypeBuilder<SolicitacaoCorrecaoQuilometragem> builder)
    {
        builder.ToTable("solicitacoes_correcao_quilometragem", "dbo", table =>
        {
            table.HasCheckConstraint("ck_correcao_quilometragem_chave",
                "chave_requisicao <> '00000000-0000-0000-0000-000000000000'::uuid");
            table.HasCheckConstraint("ck_correcao_quilometragem_estado",
                "(status = 'Pendente' AND decidido_por_id IS NULL AND decidido_em_utc IS NULL AND motivo_decisao IS NULL) OR " +
                "(status IN ('Aprovada', 'Rejeitada', 'Cancelada') AND decidido_por_id IS NOT NULL AND " +
                "decidido_em_utc IS NOT NULL AND decidido_em_utc >= solicitado_em_utc AND motivo_decisao IS NOT NULL AND " +
                "((status = 'Cancelada' AND decidido_por_id = solicitado_por_id) OR " +
                "(status <> 'Cancelada' AND decidido_por_id <> solicitado_por_id)))");
            table.HasCheckConstraint("ck_correcao_quilometragem_motivos",
                "length(btrim(justificativa)) BETWEEN 10 AND 500 AND " +
                "(motivo_decisao IS NULL OR length(btrim(motivo_decisao)) BETWEEN 10 AND 500)");
            table.HasCheckConstraint("ck_correcao_quilometragem_valores",
                "original_saida >= 0 AND proposto_saida >= 0 AND " +
                "(original_retorno IS NULL) = (proposto_retorno IS NULL) AND " +
                "(original_retorno IS NULL OR original_retorno >= original_saida) AND " +
                "(proposto_retorno IS NULL OR proposto_retorno >= proposto_saida) AND " +
                "(original_saida <> proposto_saida OR original_retorno IS DISTINCT FROM proposto_retorno)");
        });
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.ChaveRequisicao).HasColumnName("chave_requisicao");
        builder.Property(x => x.UsoVeiculoInstitucionalId).HasColumnName("uso_veiculo_institucional_id");
        builder.Property(x => x.SolicitadoPorId).HasColumnName("solicitado_por_id");
        builder.Property(x => x.SolicitadoEmUtc).HasColumnName("solicitado_em_utc");
        builder.Property(x => x.Justificativa).HasColumnName("justificativa").HasMaxLength(500).IsRequired();
        builder.Property(x => x.Status).HasColumnName("status").HasConversion<string>().HasMaxLength(20);
        builder.Property(x => x.DecididoPorId).HasColumnName("decidido_por_id");
        builder.Property(x => x.DecididoEmUtc).HasColumnName("decidido_em_utc");
        builder.Property(x => x.MotivoDecisao).HasColumnName("motivo_decisao").HasMaxLength(500);
        builder.OwnsOne(x => x.Original, snapshot => ConfigureValues(snapshot, "original"));
        builder.OwnsOne(x => x.Proposto, snapshot => ConfigureValues(snapshot, "proposto"));
        builder.Navigation(x => x.Original).IsRequired();
        builder.Navigation(x => x.Proposto).IsRequired();
        builder.HasIndex(x => new { x.SolicitadoPorId, x.ChaveRequisicao }).IsUnique()
            .HasDatabaseName("ux_correcao_quilometragem_solicitante_chave");
        builder.HasIndex(x => x.UsoVeiculoInstitucionalId).IsUnique().HasFilter("status = 'Pendente'")
            .HasDatabaseName("ux_correcao_quilometragem_uso_pendente");
        builder.HasIndex(x => new { x.Status, x.SolicitadoEmUtc, x.Id })
            .HasDatabaseName("ix_correcao_quilometragem_status_data");
        builder.HasOne<UsoVeiculoInstitucional>().WithMany().HasForeignKey(x => x.UsoVeiculoInstitucionalId).OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("fk_correcao_quilometragem_uso");
        builder.HasOne<Usuario>().WithMany().HasForeignKey(x => x.SolicitadoPorId).OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("fk_correcao_quilometragem_solicitante");
        builder.HasOne<Usuario>().WithMany().HasForeignKey(x => x.DecididoPorId).OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("fk_correcao_quilometragem_decisor");
    }

    private static void ConfigureValues(
        OwnedNavigationBuilder<SolicitacaoCorrecaoQuilometragem, QuilometragemViagem> snapshot, string prefix)
    {
        snapshot.Property(x => x.Saida).HasColumnName($"{prefix}_saida");
        snapshot.Property(x => x.Retorno).HasColumnName($"{prefix}_retorno");
    }
}
