# OPERA X — Sistema Logístico

Sistema web para a operação logística do dia a dia: reposição de estoque, acompanhamento de performance dos separadores e controle de validades, com dados em tempo real.

## Módulos

### Reposição (`index.html`)
- Localização de produtos por código
- Lista de reposição com impressão
- Geração de etiquetas ZPL
- Importação e exportação em Excel (XLSX)

### Monitor de Performance (`dashbort.html`)
- Participação e eficiência (min/pedido) por separador
- Gráficos de desempenho em tempo real
- Pódio dos separadores

### Controle de Validades (`validade.html`)
- Dashboard de produtos por validade e lote
- Histórico e quantidades por produto
- Exportação em PDF

## Tecnologias

- HTML5, CSS3 e JavaScript
- Tailwind CSS
- Firebase Realtime Database
- Chart.js
- SheetJS (XLSX) e jsPDF

## Estrutura do código

```
index.html          Reposição
dashbort.html       Monitor de Performance
validade.html       Controle de Validades
css/                Estilos de cada módulo
js/                 Scripts de cada módulo
```

Cada módulo tem seu próprio CSS e JavaScript em `css/` e `js/`, com o mesmo nome do módulo (`reposicao`, `performance` e `validade`).

## Como usar

Abra o módulo desejado no navegador. Os dados são sincronizados em tempo real pelo Firebase, então a operação acompanha as atualizações sem recarregar a página.

Desenvolvido por **Dan Amorim**.
