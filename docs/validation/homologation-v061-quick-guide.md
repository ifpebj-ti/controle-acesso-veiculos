# Guia rápido da homologação v0.6.1

Referência para a apresentação de 08/12/2026. A conferência pública de 07/12
identificou a v0.6.1, fonte `2d2cd0b`. Consulte a
[release](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.6.1)
para os identificadores das imagens e a
[#162](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/162) para
o aceite dos fluxos. Use dados fictícios na demonstração.

## Entrar e escolher uma tarefa

Abra a [homologação](https://dat.ernandescosta.me/login). Porteiro, Vigilante e
Transporte usam uma conta Google previamente autorizada. Administrador usa
**Entrar com usuário e senha** com credencial local.

| Perfil                               | Tarefa na interface                                                                                                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Porteiro ou Vigilante                | Em **Registrar entrada**, informe condutor, placa, categoria e objetivo. Se houver sugestão, confirme os dados antes de salvar.                                                                                     |
| Porteiro, Vigilante ou Administrador | Em **Acessos em aberto**, localize o registro, confirme a saída e confira o resultado em **Histórico de acessos**.                                                                                                  |
| Setor de Transporte                  | Consulte **Acessos em aberto** e registre a saída quando necessário. Consulte histórico, relatórios e catálogos conforme seu perfil. O registro de entrada geral é reservado a Porteiro, Vigilante e Administrador. |
| Administrador                        | Abra **Gestão técnica → Usuários e permissões**. Use uma conta fictícia separada para ensaiar cadastro ou mudança de perfil, com justificativa quando solicitada.                                                   |

A frota institucional tem seu próprio fluxo, com motorista autorizado,
quilometragem e itinerário. A confirmação por Google para exportação de PDF
do Transporte é acompanhada na
[#699](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/699).

## Demonstração

1. Mostre a versão no menu autenticado e a visão geral da portaria.
2. Registre uma entrada fictícia, procure a placa em **Acessos em aberto**,
   registre a saída e confira a autoria e o horário no histórico.
3. Se houver outra sessão já preparada, mostre a consulta do Transporte ou
   a gestão de contas do Administrador. Encerre as sessões ao terminar.

Se o ambiente estiver indisponível, use o material offline e identifique a
origem de cada evidência. Os painéis e ajustes de interface dos PRs em revisão
ainda são candidatos. O [manual na Wiki](https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki/Manual-de-Uso)
preserva explicações e registros de versões anteriores.

## Registrar a validação

Na #162, informe perfil, ambiente, versão, dispositivo, horário, cenário,
resultado observado e bloqueio, se houver. Inclua a recarga normal e o logout
de cada perfil. Remova identidades, credenciais e dados de sessão das evidências.
