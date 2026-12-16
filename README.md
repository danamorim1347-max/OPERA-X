# OPERA X — Sistema Integrado de Gestão Logística

Sistema web multi-CP para a operação logística: gestão de validades, reposição,
filas de separação e impressão, monitor de performance dos separadores e
administração de CPs e usuários, com login e dados em tempo real no Firebase.

## Telas

| Tela | Arquivo | Função |
| --- | --- | --- |
| Início | `index.html` | Login, seleção do CP e menu do sistema |
| Admin | `admin.html` | Gestão de CPs e usuários |
| Dashboard de Validades | `dashboard.html` | Indicadores e controle de estoque por validade |
| Gestão de Validades | `gestao.html` | Cadastro e movimentação de validades |
| Ferramentas | `operax.html` | Reposição, etiquetas e filas de separação/impressão |
| Monitor de Performance | `performance.html` | Desempenho dos separadores |

## Estrutura do código

```
*.html        Telas do sistema
css/          Estilos de cada tela
js/           Scripts de cada tela (módulos ES)
regras/       Regras de segurança do Realtime Database
SEGURANCA.md  Como aplicar as regras e pontos de atenção
```

## Tecnologias

- HTML5, CSS3 e JavaScript (módulos ES)
- Firebase Authentication e Realtime Database
- Tailwind CSS, Chart.js, SheetJS (XLSX) e jsPDF

## Acesso

O sistema exige login. Usuários e permissões por CP são gerenciados na tela
Admin; as regras do banco estão em `regras/database.rules.json`.

Desenvolvido por **Dan Amorim**.
