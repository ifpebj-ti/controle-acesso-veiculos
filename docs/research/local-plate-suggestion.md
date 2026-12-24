# Sugestão local de placa

O contrato experimental da #1032 recebe um identificador efêmero de
tentativa e um sinal de cancelamento. O leitor entrega uma placa sugerida,
abstenção ou indisponibilidade. O consumidor distingue também tempo limite
e tentativa substituída. O identificador existe na memória da página e
não é usado como identidade de veículo, condutor ou acesso.

O módulo retorna sugestões para exibição após validação de formato. Ele não
mantém o conteúdo do formulário e não grava a entrada. Uma futura interface
deve invalidar a tentativa em edição manual, reset, troca de sessão e saída
da tela, limpar sugestões já exibidas nesses eventos e pedir aceitação
explícita antes de escrever o campo. O servidor continua aplicando
autorização e regras de negócio no momento da gravação.

O recorte é um contrato local com dublês. Os testes simulam um campo em
memória para mostrar que respostas atrasadas de uma tentativa antiga não
trocam o texto digitado nem chegam à visita seguinte. Ainda não há tela
nem leitor ligados a ele. A integração futura depende do
E1, do adaptador, da interface de confirmação e da revisão do modelo de
ameaças da nova fronteira. O contrato não transporta imagens e não emite
telemetria. O adaptador e a interface devem excluir quadros e placas de
logs, métricas e traces.
