# Segurança do OPERA X — como ativar login e regras

Esta branch (`seguranca-login-regras`) adiciona login obrigatório (Firebase Auth,
e-mail e senha) nas três telas e traz as regras do Realtime Database corrigidas
para os caminhos que o código realmente usa. **Não faça merge nem aplique as
regras antes de concluir os passos abaixo**, senão a operação fica sem acesso.

## Por que três arquivos de regras?

Cada módulo usa um projeto Firebase diferente, então cada projeto recebe o seu
arquivo da pasta `regras/`:

| Módulo | Arquivo de regras |
| --- | --- |
| Reposição (`index.html`) | `regras/reposicao.rules.json` |
| Monitor de Performance (`dashbort.html`) | `regras/performance.rules.json` |
| Controle de Validades (`validade.html`) | `regras/validade.rules.json` |

`regras/cps.rules.json` é a versão corrigida das regras multi-CP (admins,
usuarios, cps, config_planilhas, fotos_separadores): leitura de cada CP só para
quem é operador dele, admin ou super_admin; lista de admins não é mais legível
por qualquer usuário logado; e super_admin/operator valem de forma consistente
em todos os nós. Use esse arquivo no projeto que tiver essa estrutura de dados.

## Passo a passo para ativar (nesta ordem)

1. **Ative o login** em cada um dos três projetos Firebase:
   Console do Firebase → Authentication → Sign-in method → E-mail/senha → Ativar.
2. **Crie os usuários** (Authentication → Users → Add user) em cada projeto,
   com o mesmo e-mail e senha para facilitar. Anote o UID do seu usuário.
3. **Marque o admin**: no Realtime Database de cada projeto, crie o nó
   `admins/<seu-uid>` com o valor `true`. Só admins conseguem importar
   produtos (`master_products`), atualizar estoque de Pinheiro/Vitória e gravar
   no nó `estoque` das validades.
4. **Teste a branch** (deploy preview ou abrindo os arquivos localmente):
   faça login nas três telas e confirme que os dados carregam.
   Atenção: se outro sistema grava no nó `estoque` das validades sem login,
   ele precisa passar a autenticar também, senão a gravação será negada.
5. **Aplique as regras** de cada projeto (Realtime Database → Rules → colar o
   arquivo correspondente → Publicar).
6. **Faça o merge** desta branch na `main` e confira as três telas em produção.

## Chave do imgbb

A chave antiga da API do imgbb estava exposta no código público e foi removida
(`IMGBB_API_KEY` ficou vazia em `js/performance.js`, então o upload de foto fica
pausado). Gere uma chave nova na sua conta do imgbb e considere migrar as fotos
para o Firebase Storage com regras de login, para a chave não ficar no código.
