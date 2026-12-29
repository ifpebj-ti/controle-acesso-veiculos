using ControleAcessoVeiculos.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace ControleAcessoVeiculos.Infrastructure.Data;

public class ControleAcessoVeiculosDbContext(
    DbContextOptions<ControleAcessoVeiculosDbContext> options) : DbContext(options)
{
    public DbSet<Pessoa> Pessoas => Set<Pessoa>();
    public DbSet<Veiculo> Veiculos => Set<Veiculo>();
    public DbSet<PessoaVeiculo> PessoasVeiculos => Set<PessoaVeiculo>();
    public DbSet<CategoriaAcesso> CategoriasAcesso => Set<CategoriaAcesso>();
    public DbSet<Perfil> Perfis => Set<Perfil>();
    public DbSet<Usuario> Usuarios => Set<Usuario>();
    public DbSet<SessaoAutenticacao> SessoesAutenticacao =>
        Set<SessaoAutenticacao>();
    public DbSet<RegistroAcesso> RegistrosAcesso => Set<RegistroAcesso>();
    public DbSet<SolicitacaoCorrecaoAcesso> SolicitacoesCorrecaoAcesso => Set<SolicitacaoCorrecaoAcesso>();
    public DbSet<UsoVeiculoInstitucional> UsosVeiculosInstitucionais =>
        Set<UsoVeiculoInstitucional>();
    public DbSet<SolicitacaoCorrecaoQuilometragem> SolicitacoesCorrecaoQuilometragem =>
        Set<SolicitacaoCorrecaoQuilometragem>();
    public DbSet<MotoristaInstitucional> MotoristasInstitucionais =>
        Set<MotoristaInstitucional>();
    public DbSet<ChaveAutorizacaoMotorista> ChavesAutorizacaoMotorista =>
        Set<ChaveAutorizacaoMotorista>();
    public DbSet<EventoAcesso> EventosAcesso => Set<EventoAcesso>();
    public DbSet<AutorizacaoVeiculoEvento> AutorizacoesVeiculosEventos =>
        Set<AutorizacaoVeiculoEvento>();
    public DbSet<IncidenteContingencia> IncidentesContingencia => Set<IncidenteContingencia>();
    public DbSet<ReconciliacaoContingencia> ReconciliacoesContingencia => Set<ReconciliacaoContingencia>();
    public DbSet<Auditoria> Auditorias => Set<Auditoria>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema("dbo");
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(ControleAcessoVeiculosDbContext).Assembly);

        base.OnModelCreating(modelBuilder);
    }
}
