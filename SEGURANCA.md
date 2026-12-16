# Segurança do OPERA X

As regras corrigidas do Realtime Database estão em
`regras/database.rules.json`. Para aplicar: Console do Firebase →
Realtime Database → Rules → colar o conteúdo do arquivo → Publicar.
Teste com um usuário operador e um admin logo depois de publicar.

## O que foi corrigido em relação às regras anteriores

- **Leitura por CP**: antes qualquer usuário logado lia todos os CPs
  (`cps` com `.read: auth != null`). Agora cada CP só é lido/escrito por
  admin, super_admin ou operador daquele CP. A leitura da lista completa
  de CPs, usuários, `auth_mapping` e `estoque_unidades` ficou só para
  admin/super_admin (é o que a tela Admin usa).
- **Lista de admins**: não é mais legível por qualquer usuário logado;
  cada um só lê o próprio registro em `admins/<uid>`.
- **Consistência de papéis**: super_admin e o `role: operator` global agora
  valem também em `config_planilhas` e `fotos_separadores`.
- **Nós que faltavam**: `auth_mapping` e `estoque_unidades`, usados pela
  tela Admin, não existiam nas regras e seriam negados.
- **Filas na raiz**: o módulo `operax/` usa `<cpId>/print_queue`,
  `<cpId>/picking_queue`, `<cpId>/inventory` e `<cpId>/spreadsheet_config`
  fora do nó `cps/`. As regras dinâmicas cobrem esses caminhos exigindo
  operador daquele CP, e também `estoque_<unidade>/<cpId>` do monitor de
  performance.

## Chave do imgbb

A chave antiga da API do imgbb estava exposta no código público e foi
removida (`IMGBB_API_KEY` vazia em `operax/operax.js` e `performance/performance.js`,
então o upload de foto fica pausado). Gere uma chave nova na sua conta do
imgbb e considere migrar as fotos para o Firebase Storage com regras de
login, para a chave não ficar no código.
