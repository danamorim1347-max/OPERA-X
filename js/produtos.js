// OPERA X — Base única de produtos por CP
// Importar a planilha em qualquer opção atualiza esta base, e todas as
// opções (Ferramentas, Gestão, Dashboard, Admin) leem dela.
import { ref, get, update, set } from "firebase/database";

function limparCodigo(codigo) {
    return String(codigo || '').trim().replace(/[.#$\[\]\/]/g, '-');
}

export function normalizarProduto(p) {
    return {
        COD: String(p.COD || p.codigo || '').trim(),
        NOM: String(p.NOM || p.desc || p.nome || 'SEM DESCRIÇÃO').trim(),
        RUA: String(p.RUA || p.estacao || '-').trim() || '-',
        RCK: String(p.RCK || p.rack || '-').trim() || '-',
        LIN: String(p.LIN || p.linha || '-').trim() || '-',
        COL: String(p.COL || p.coluna || '-').trim() || '-',
        FIS: String(p.FIS ?? p.qtde ?? p.fisico ?? '0'),
        EST: String(p.EST ?? p.disponivel ?? p.qtde ?? '0')
    };
}

// Converte linhas de planilha (array de arrays, 1ª linha = cabeçalho)
// em mapa de produtos, detectando as colunas pelo cabeçalho.
export function produtosDasLinhas(rows) {
    const produtos = {};
    if (!rows || rows.length < 2) return produtos;
    const headers = rows[0].map(h => String(h || '').toLowerCase().trim());
    const achar = (termos, padrao) => {
        for (const termo of termos) {
            const i = headers.findIndex(h => h.includes(termo));
            if (i >= 0) return i;
        }
        return padrao;
    };
    const cCod = achar(['cod material', 'código', 'codigo', 'cod'], 0);
    const cDesc = achar(['desc material', 'descrição', 'descricao', 'nome', 'produto'], 1);
    const cEstacao = achar(['estacao', 'estação', 'rua'], 4);
    const cRack = achar(['rack', 'rck'], 5);
    const cLinha = achar(['linha prod alocado', 'linha prod'], 6); // nunca 'linha' generico: pegaria Cod Linha Separacao (2232)
    const cColuna = achar(['coluna prod alocado', 'coluna prod'], 7);
    const cFisico = achar(['total físico', 'total fisico', 'físico', 'fisico'], 8);
    const cDisponivel = achar(['disponível', 'disponivel'], 10);
    for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length === 0) continue;
        const codigo = String(row[cCod] || '').trim();
        if (!codigo || codigo.toLowerCase() === 'undefined') continue;
        const produto = normalizarProduto({
            COD: codigo,
            NOM: row[cDesc],
            RUA: row[cEstacao],
            RCK: row[cRack],
            LIN: row[cLinha],
            COL: row[cColuna],
            FIS: row[cFisico],
            EST: row[cDisponivel] !== undefined && row[cDisponivel] !== '' ? row[cDisponivel] : row[cFisico]
        });
        produtos[limparCodigo(codigo)] = produto;
    }
    return produtos;
}

// Conta só produtos com físico maior que zero, igual à Operação.
// A base guarda também os de físico zero (o Localizar usa o catálogo
// inteiro), mas os avisos de contagem mostram só os com físico,
// para os números baterem entre as telas.
export function contarComFisico(produtos) {
    const lista = Array.isArray(produtos) ? produtos : Object.values(produtos || {});
    return lista.filter(p => parseFloat(String(p.FIS ?? '0').replace(',', '.')) > 0).length;
}

// Salva/atualiza a base única sem apagar produtos que não vieram na
// planilha. Retorna { novos, atualizados, total }.
export async function salvarBaseProdutos(db, cpId, produtosNovos) {
    const baseRef = ref(db, `cps/${cpId}/produtos`);
    const snap = await get(baseRef);
    const atual = snap.exists() ? snap.val() : {};
    const updates = {};
    let novos = 0, atualizados = 0;
    const agora = Date.now();
    for (const [chave, produto] of Object.entries(produtosNovos)) {
        const anterior = atual[chave];
        if (!anterior) novos++;
        else if (JSON.stringify(normalizarProduto(anterior)) !== JSON.stringify(produto)) atualizados++;
        updates[chave] = { ...produto, atualizadoEm: agora };
    }
    if (Object.keys(updates).length > 0) {
        await update(baseRef, updates);
        // Espelho no caminho antigo das Ferramentas, para compatibilidade
        await update(ref(db, `${cpId}/inventory`), updates);
    }
    const baseFinal = { ...atual, ...updates };
    const resumo = { novos, atualizados, total: Object.keys(baseFinal).length, totalFisico: contarComFisico(baseFinal) };
    // Resumo leve: contagem sem baixar a base inteira (Gestao/inicial)
    try { await set(ref(db, `cps/${cpId}/resumo_base`), { total: resumo.total, totalFisico: resumo.totalFisico, atualizadoEm: Date.now() }); } catch (e) {}
    // Node leve so com produtos disponiveis (EST > 0), para a Gestao
    // mostrar so disponiveis sem baixar a base inteira (Dan, 23/12/2026).
    try {
        const disponiveis = {};
        for (const [chave, produto] of Object.entries(baseFinal)) {
            const est = parseFloat(String(produto.EST ?? '0').replace(',', '.'));
            if (est > 0) disponiveis[produto.COD || chave] = est;
        }
        await set(ref(db, `cps/${cpId}/disponiveis`), disponiveis);
    } catch (e) {}
    cacheBase.delete(cpId);
    return resumo;
}

// Cache unico por pagina: varias funcoes pedindo a base baixam uma vez so
const cacheBase = new Map();
export function carregarBaseProdutos(db, cpId) {
    if (!cacheBase.has(cpId)) {
        cacheBase.set(cpId, (async () => {
            const snap = await get(ref(db, `cps/${cpId}/produtos`));
            if (snap.exists()) return Object.values(snap.val()).map(normalizarProduto);
            const legado = await get(ref(db, `${cpId}/inventory`));
            return legado.exists() ? Object.values(legado.val()).map(normalizarProduto) : [];
        })().catch(e => { cacheBase.delete(cpId); throw e; }));
    }
    return cacheBase.get(cpId);
}

// Contagem leve da base, sem baixar os produtos
export async function carregarResumoBase(db, cpId) {
    const snap = await get(ref(db, `cps/${cpId}/resumo_base`));
    return snap.exists() ? snap.val() : null;
}
