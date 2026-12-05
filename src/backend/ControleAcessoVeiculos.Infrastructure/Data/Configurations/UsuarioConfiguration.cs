using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ControleAcessoVeiculos.Infrastructure.Data.Configurations;

public class UsuarioConfiguration : IEntityTypeConfiguration<Usuario>
{
    public void Configure(EntityTypeBuilder<Usuario> builder)
    {
        builder.ToTable("usuarios", "dbo");

        builder.HasKey(usuario => usuario.Id)
            .HasName("pk_usuarios");

        builder.Property(usuario => usuario.Id)
            .HasColumnName("id")
            .HasColumnType("integer")
            .ValueGeneratedOnAdd();

        builder.Property(usuario => usuario.Email)
            .HasColumnName("email")
            .HasColumnType("character varying(254)")
            .HasMaxLength(254)
            .IsRequired();

        builder.Property(usuario => usuario.SenhaHash)
            .HasColumnName("senha_hash")
            .HasColumnType("character varying(255)")
            .HasMaxLength(255);

        builder.Property(usuario => usuario.MetodoAutenticacao)
            .HasColumnName("metodo_autenticacao")
            .HasColumnType("character varying(16)")
            .HasMaxLength(16)
            .HasConversion<string>()
            .IsRequired();

        builder.Property(usuario => usuario.PessoaId)
            .HasColumnName("pessoa_id")
            .HasColumnType("integer")
            .IsRequired();

        builder.Property(usuario => usuario.PerfilId)
            .HasColumnName("perfil_id")
            .HasColumnType("integer")
            .IsRequired();

        builder.Property(usuario => usuario.Ativo)
            .HasColumnName("ativo")
            .HasColumnType("boolean")
            .HasDefaultValue(true)
            .IsRequired();

        builder.Property(usuario => usuario.DataCriacao)
            .HasColumnName("data_criacao")
            .HasColumnType("timestamp with time zone")
            .HasDefaultValueSql("CURRENT_TIMESTAMP")
            .IsRequired();

        builder.Property(usuario => usuario.DataAlteracao)
            .HasColumnName("data_alteracao")
            .HasColumnType("timestamp with time zone");

        builder.Property(usuario => usuario.TentativasFalhas)
            .HasColumnName("tentativas_falhas")
            .HasColumnType("integer")
            .HasDefaultValue(0)
            .IsRequired();

        builder.Property(usuario => usuario.BloqueadoAte)
            .HasColumnName("bloqueado_ate")
            .HasColumnType("timestamp with time zone");

        builder.Property(usuario => usuario.FalhasConfirmacaoSenha)
            .HasColumnName("falhas_confirmacao_senha")
            .HasDefaultValue(0)
            .IsRequired();

        builder.Property(usuario => usuario.PrimeiraFalhaConfirmacaoSenhaEm)
            .HasColumnName("primeira_falha_confirmacao_senha_em")
            .HasColumnType("timestamp with time zone");

        builder.Property(usuario => usuario.PausaConfirmacaoSenhaAte)
            .HasColumnName("pausa_confirmacao_senha_ate")
            .HasColumnType("timestamp with time zone");

        builder.Property(usuario => usuario.VersaoCredencial)
            .HasColumnName("versao_credencial")
            .HasColumnType("integer")
            .HasDefaultValue(1)
            .IsRequired();

        builder.Property(usuario => usuario.TrocaSenhaObrigatoria)
            .HasColumnName("troca_senha_obrigatoria")
            .HasColumnType("boolean")
            .HasDefaultValue(false)
            .IsRequired();

        builder.Property(usuario => usuario.CredencialTemporariaExpiraEm)
            .HasColumnName("credencial_temporaria_expira_em")
            .HasColumnType("timestamp with time zone");

        builder.Property(usuario => usuario.CredencialTemporariaUtilizadaEm)
            .HasColumnName("credencial_temporaria_utilizada_em")
            .HasColumnType("timestamp with time zone");

        builder.Property(usuario => usuario.GoogleSubject)
            .HasColumnName("google_subject")
            .HasColumnType("character varying(255)")
            .HasMaxLength(255);

        builder.Property(usuario => usuario.GoogleVinculadoEm)
            .HasColumnName("google_vinculado_em")
            .HasColumnType("timestamp with time zone");

        builder.ToTable(table => table.HasCheckConstraint(
            "ck_usuarios_credencial_temporaria",
            "(troca_senha_obrigatoria AND credencial_temporaria_expira_em IS NOT NULL AND " +
            "(credencial_temporaria_utilizada_em IS NULL OR " +
            "credencial_temporaria_utilizada_em < credencial_temporaria_expira_em)) OR " +
            "(NOT troca_senha_obrigatoria AND credencial_temporaria_expira_em IS NULL AND " +
            "credencial_temporaria_utilizada_em IS NULL)"));

        builder.ToTable(table => table.HasCheckConstraint(
            "ck_usuarios_vinculo_google",
            "(metodo_autenticacao = 'Local' AND senha_hash IS NOT NULL AND " +
            "google_subject IS NULL AND google_vinculado_em IS NULL) OR " +
            "(metodo_autenticacao = 'Google' AND senha_hash IS NULL AND " +
            "((google_subject IS NULL AND google_vinculado_em IS NULL) OR " +
            "(google_subject IS NOT NULL AND google_vinculado_em IS NOT NULL)))"));

        builder.HasIndex(usuario => usuario.Email)
            .IsUnique()
            .HasDatabaseName("ux_usuarios_email");

        builder.HasIndex(usuario => usuario.PessoaId)
            .IsUnique()
            .HasDatabaseName("ux_usuarios_pessoa_id");

        builder.HasIndex(usuario => usuario.PerfilId)
            .HasDatabaseName("ix_usuarios_perfil_id");

        builder.HasIndex(usuario => usuario.Ativo)
            .HasDatabaseName("ix_usuarios_ativo");

        builder.HasIndex(usuario => usuario.GoogleSubject)
            .IsUnique()
            .HasFilter("google_subject IS NOT NULL")
            .HasDatabaseName("ux_usuarios_google_subject");

        builder.HasOne<Pessoa>()
            .WithMany()
            .HasForeignKey(usuario => usuario.PessoaId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("fk_usuarios_pessoas_pessoa_id");

        builder.HasOne<Perfil>()
            .WithMany()
            .HasForeignKey(usuario => usuario.PerfilId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("fk_usuarios_perfis_perfil_id");
    }
}
