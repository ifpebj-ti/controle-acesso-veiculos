# Política de placas de veículos

Esta decisão implementa o recorte de backend da Issue #444 e separa validação de
cadastro completo de normalização para pesquisa.

## Formatos aceitos

Uma placa informada em cadastro ou operação deve corresponder a um dos padrões
brasileiros em circulação:

- padrão nacional anterior: `LLLNNNN`, por exemplo `ABC-1234`;
- PIV Mercosul: `LLLNLNN`, por exemplo `ABC1D23`.

Espaços e hífen são aceitos na digitação. A persistência usa sete caracteres
ASCII, em maiúsculas e sem separadores. `777777`, posições incompatíveis,
quantidade diferente de sete, letras acentuadas e símbolos são rejeitados.

A validação confirma somente o **formato**. Ela não afirma que a placa foi
emitida, pertence ao veículo apresentado ou está regular. Uma integração futura
com fonte oficial da Senatran/Serpro exigirá estudo próprio de contrato, custo,
disponibilidade e proteção de dados; indisponibilidade externa não poderá parar
a portaria.

## Veículo sem placa convencional

O catálogo institucional já permite omitir a placa quando existe identificação
alternativa, como patrimônio ou número de frota. Essa exceção não transforma a
identificação interna em placa e não se aplica ao registro geral nem a uma regra
de evento vinculada a placa.

Placa estrangeira, de experiência/fabricante ou outro padrão especial não será
convertida ou inventada. Caso ocorra no campus, o caso deve ser registrado para
validação institucional e tratado por uma extensão explícita desta política.

## Pesquisa

Filtros e busca rápida aceitam de um a sete caracteres parciais, com a mesma
normalização de espaços, hífen e caixa. Eles não exigem uma placa completa e não
são usados para persistir ou autorizar um novo registro.

## Auditoria dos dados existentes

Use o [inventário agregado](../../infrastructure/database/Get-VehiclePlateInventory.sql)
em uma restauração isolada e autorizada, com um papel de banco somente leitura:

```bash
psql -X --set ON_ERROR_STOP=1 --dbname "$DAT_AUDIT_DATABASE" \
  --file infrastructure/database/Get-VehiclePlateInventory.sql
```

Informe em `DAT_AUDIT_DATABASE` apenas o nome da base isolada. Use a
configuração local de conexão para autenticar sem expor credenciais. A consulta
retorna, por origem, o total, a quantidade sem placa e os formatos compatíveis
e incompatíveis. Ela compara o valor persistido sem normalizar, inclui tabelas
vazias e omite identificadores e placas. Campo ausente é contado separadamente;
o enquadramento na exceção depende da regra de cada cadastro. Compartilhe
somente os totais e a data da cópia.

Registros incompatíveis permanecem como evidência histórica. A correção, quando
necessária e autorizada, deve preservar valor anterior, responsável, motivo e
data na auditoria; uma migration de restrição só poderá ser criada depois de a
consulta retornar vazia ou de existir estratégia aprovada para exceções.
