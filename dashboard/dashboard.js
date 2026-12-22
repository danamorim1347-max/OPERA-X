// OPERA X — Dashboard de Validades
import { initializeApp } from "firebase/app";
    import { getDatabase, ref, get, onValue, set } from "firebase/database";
    import { getAuth, onAuthStateChanged, signOut } from "firebase/auth";
import { firebaseConfig } from "../js/firebase-config.js";
    
    // Firebase configuration
        
    const app = initializeApp(firebaseConfig);
    const db = getDatabase(app);
    const auth = getAuth(app);
    
    // Helper functions
    function mostrarToast(msg, tipo = 'info') {
        const container = document.getElementById('toastContainer');
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.style.borderLeftColor = tipo === 'success' ? '#10b981' : (tipo === 'error' ? '#ef4444' : '#4f46e5');
        toast.innerHTML = `<i class="fas ${tipo === 'success' ? 'fa-check-circle' : 'fa-info-circle'}" style="margin-right: 8px;"></i> ${msg}`;
        container.appendChild(toast);
        setTimeout(() => toast.remove(), 3000);
    }
    
    function toggleDarkMode() {
        document.body.classList.toggle('dark-mode');
        localStorage.setItem('darkMode', document.body.classList.contains('dark-mode'));
    }
    
    window.toggleDarkMode = toggleDarkMode;
    if (localStorage.getItem('darkMode') === 'true') document.body.classList.add('dark-mode');
    
    function formatarNumero(num) {
        if (num === undefined || num === null) return '0';
        return Math.round(num).toLocaleString('pt-BR');
    }
    
    function formatarData(timestamp) {
        if (!timestamp) return 'N/A';
        return new Date(timestamp).toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    }
    
    function escapeHtml(str) {
        if (!str) return '';
        return String(str).replace(/[&<>]/g, function(m) {
            if (m === '&') return '&amp;';
            if (m === '<') return '&lt;';
            if (m === '>') return '&gt;';
            return m;
        });
    }
    
    // Global variables
    let produtosComValidade = [];
    let produtosPendentes = [];
    let produtosSemVencimento = [];
    let todosProdutos = [];
    let inconsistenciasAtivas = [];
    let cpIdAtual = null;
    let cpNomeAtual = null;
    let userRoleAtual = null;
    let usuarioAtual = null;
    
    function calcularDiasRestantes(validade) {
        if (!validade || validade === '' || validade === 'SEM VENCIMENTO') return null;
        const partes = validade.split('/');
        if (partes.length !== 3) return null;
        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);
        const dataValidade = new Date(partes[2], partes[1] - 1, partes[0]);
        return Math.ceil((dataValidade - hoje) / (1000 * 60 * 60 * 24));
    }
    
    function carregarDadosFirebase() {
        if (!cpIdAtual) return;
        
        const estoqueRef = ref(db, `cps/${cpIdAtual}/estoque`);
        const inconsistenciasRef = ref(db, `cps/${cpIdAtual}/inconsistencias`);
        
        onValue(estoqueRef, (snapshot) => {
            const dados = snapshot.val() || {};
            processarDados(dados);
        });
        
        onValue(inconsistenciasRef, (snapshot) => {
            const dadosInc = snapshot.val() || {};
            processarInconsistencias(dadosInc);
        });
        
        mostrarToast('Dashboard atualizado!', 'success');
    }
    
    function processarInconsistencias(dadosInc) {
        inconsistenciasAtivas = Object.values(dadosInc)
            .filter(inc => inc && inc.resolvido !== true)
            .map(inc => ({
                ...inc,
                dataRegistroFormatada: inc.dataRegistro ? new Date(inc.dataRegistro).toLocaleDateString('pt-BR') : 'N/A'
            }));
        atualizarMetricas();
    }
    
    function processarDados(dados) {
        const produtosPorCodigo = new Map();
        const itensValidos = Object.entries(dados).filter(([_, item]) => item && item.qtde && item.qtde > 0);
        
        for (const [id, item] of itensValidos) {
            const codigo = item.codigo;
            if (!codigo) continue;
            
            if (!produtosPorCodigo.has(codigo)) {
                produtosPorCodigo.set(codigo, {
                    codigo: codigo,
                    desc: item.desc || 'Sem descrição',
                    endereco: item.endereco || 'S/E',
                    total: 0,
                    lotes: [],
                    temPendente: false,
                    temValidade: false,
                    temSemVencimento: false,
                    menorDias: null,
                    diasSemVenda: 999,
                    ultimaVenda: null,
                    historicoCompleto: []
                });
            }
            
            const prod = produtosPorCodigo.get(codigo);
            const qtde = Math.round(item.qtde);
            prod.total += qtde;
            
            const isSemVencimento = item.semVencimento === true;
            const temValidade = !isSemVencimento && item.done === true && item.validade && item.validade !== '' && item.validade !== 'SEM VENCIMENTO';
            const diasRestantes = temValidade ? calcularDiasRestantes(item.validade) : null;
            
            prod.lotes.push({ 
                id, qtde, validade: item.validade, done: item.done === true,
                semVencimento: isSemVencimento, diasRestantes, historico: item.historico || []
            });
            
            if (isSemVencimento) {
                prod.temSemVencimento = true;
            } else if (temValidade && diasRestantes !== null) {
                prod.temValidade = true;
                if (prod.menorDias === null || diasRestantes < prod.menorDias) {
                    prod.menorDias = diasRestantes;
                }
            } else if (!isSemVencimento && !temValidade) {
                prod.temPendente = true;
            }
            
            if (item.historico && Array.isArray(item.historico)) {
                prod.historicoCompleto.push(...item.historico);
            }
        }
        
        for (const prod of produtosPorCodigo.values()) {
            const vendas = prod.historicoCompleto.filter(h => h && h.tipo === 'venda');
            if (vendas.length > 0) {
                const ultimaVenda = Math.max(...vendas.map(v => v.data));
                prod.ultimaVenda = ultimaVenda;
                prod.diasSemVenda = Math.floor((Date.now() - ultimaVenda) / 86400000);
                if (prod.diasSemVenda < 0) prod.diasSemVenda = 0;
            } else {
                const importacoes = prod.historicoCompleto.filter(h => h && h.tipo === 'importacao');
                if (importacoes.length > 0) {
                    const primeiraImportacao = Math.min(...importacoes.map(i => i.data));
                    prod.diasSemVenda = Math.floor((Date.now() - primeiraImportacao) / 86400000);
                }
                prod.ultimaVenda = null;
            }
        }
        
        try { const listaVal = Array.from(produtosPorCodigo.values()).filter(p=>p.temValidade && p.menorDias!==null);
            set(ref(db, `cps/${cpIdAtual}/resumo_validade`), { vencendo30: listaVal.filter(p=>p.menorDias>=0&&p.menorDias<=30).length, vencidos: listaVal.filter(p=>p.menorDias<0).length, atualizadoEm: new Date().toISOString() }); } catch(e) {}
        produtosComValidade = Array.from(produtosPorCodigo.values())
            .filter(p => p.temValidade)
            .sort((a, b) => {
                if (a.menorDias === null) return 1;
                if (b.menorDias === null) return -1;
                return a.menorDias - b.menorDias;
            });
        
        produtosPendentes = Array.from(produtosPorCodigo.values())
            .filter(p => p.temPendente && !p.temValidade && !p.temSemVencimento);
        
        produtosSemVencimento = Array.from(produtosPorCodigo.values())
            .filter(p => p.temSemVencimento);
        
        todosProdutos = Array.from(produtosPorCodigo.values());
        
        atualizarMetricas();
        renderizarTopCriticos();
        renderizarTopParados();
        calcularSaudeEstoque();
        
        document.getElementById('loadingOverlay').classList.add('hidden');
        document.getElementById('dashboardContent').style.display = 'block';
    }
    
    function atualizarMetricas() {
        const totalUnidades = todosProdutos.reduce((acc, p) => acc + p.total, 0);
        const totalProdutos = todosProdutos.length;
        const pendentes = produtosPendentes.length;
        
        const criticos = produtosComValidade.filter(p => p.menorDias !== null && p.menorDias >= 0 && p.menorDias <= 90).length;
        const alertas = produtosComValidade.filter(p => p.menorDias !== null && p.menorDias > 90 && p.menorDias <= 180).length;
        
        const parados90 = todosProdutos.filter(p => p.diasSemVenda >= 90 && p.diasSemVenda < 999).length;
        const parados30 = todosProdutos.filter(p => p.diasSemVenda >= 30 && p.diasSemVenda < 90 && p.diasSemVenda < 999).length;
        
        const totalInconsistencias = inconsistenciasAtivas.length;
        const vencidos = produtosComValidade.filter(p => p.menorDias !== null && p.menorDias < 0).length;
        
        document.getElementById('total-estoque').innerText = formatarNumero(totalUnidades);
        document.getElementById('total-produtos').innerText = totalProdutos;
        document.getElementById('total-pendentes').innerText = pendentes;
        document.getElementById('total-criticos').innerText = criticos;
        document.getElementById('total-alertas').innerText = alertas;
        document.getElementById('total-parados30').innerText = parados30;
        document.getElementById('total-parados90').innerText = parados90;
        document.getElementById('total-inconsistencias').innerText = totalInconsistencias;
        document.getElementById('total-vencidos').innerText = vencidos;
    }
    
    function calcularSaudeEstoque() {
        const categorias = { excellent: 0, good: 0, fair: 0, poor: 0, critical: 0 };
        
        for (const produto of produtosComValidade) {
            const dias = produto.menorDias;
            if (dias !== null) {
                if (dias < 0) categorias.critical += produto.total;
                else if (dias <= 30) categorias.critical += produto.total;
                else if (dias <= 90) categorias.poor += produto.total;
                else if (dias <= 180) categorias.fair += produto.total;
                else if (dias <= 365) categorias.good += produto.total;
                else categorias.excellent += produto.total;
            }
        }
        
        const total = categorias.excellent + categorias.good + categorias.fair + categorias.poor + categorias.critical;
        
        if (total > 0) {
            const pctExc = (categorias.excellent / total * 100).toFixed(1);
            const pctGood = (categorias.good / total * 100).toFixed(1);
            const pctFair = (categorias.fair / total * 100).toFixed(1);
            const pctPoor = (categorias.poor / total * 100).toFixed(1);
            const pctCrit = (categorias.critical / total * 100).toFixed(1);
            
            document.getElementById('healthExcellent').style.width = pctExc + '%';
            document.getElementById('healthExcellent').innerText = pctExc + '%';
            document.getElementById('healthGood').style.width = pctGood + '%';
            document.getElementById('healthGood').innerText = pctGood + '%';
            document.getElementById('healthFair').style.width = pctFair + '%';
            document.getElementById('healthFair').innerText = pctFair + '%';
            document.getElementById('healthPoor').style.width = pctPoor + '%';
            document.getElementById('healthPoor').innerText = pctPoor + '%';
            document.getElementById('healthCritical').style.width = pctCrit + '%';
            document.getElementById('healthCritical').innerText = pctCrit + '%';
            
            const score = (categorias.excellent * 100 + categorias.good * 80 + categorias.fair * 60 + categorias.poor * 30 + categorias.critical * 10) / total;
            document.getElementById('healthScore').innerText = Math.round(score);
            const comValidade = produtosComValidade.filter(p => p.menorDias !== null).length;
            const cobertura = document.getElementById('validadeCobertura');
            if (cobertura) cobertura.textContent = `Validade cadastrada em ${comValidade} de ${produtosComValidade.length} produtos`;
        } else {
            document.getElementById('healthScore').innerText = '—';
            const cobertura = document.getElementById('validadeCobertura');
            if (cobertura) cobertura.textContent = 'Nenhuma validade cadastrada ainda — cadastre na Gestão para ver a saúde do estoque';
        }
    }
    
    function renderizarTopCriticos() {
        const topList = document.getElementById('topCriticos');
        const criticos = produtosComValidade
            .filter(p => p.menorDias !== null && p.menorDias >= 0 && p.menorDias <= 90)
            .sort((a, b) => a.menorDias - b.menorDias)
            .slice(0, 10);
        
        if (criticos.length > 0) {
            topList.innerHTML = criticos.map((p, index) => {
                const percent = ((90 - p.menorDias) / 90) * 100;
                let corBarra = p.menorDias <= 30 ? '#ef4444' : '#f59e0b';
                return `<div class="top-item" onclick="window.abrirModalProduto('${p.codigo}')">
                    <div class="top-position">${index + 1}</div>
                    <div class="top-info">
                        <h4>${escapeHtml(p.desc.substring(0, 40))}${p.desc.length > 40 ? '...' : ''}</h4>
                        <p>Cód: ${p.codigo} • ${formatarNumero(p.total)} un • ${p.endereco}</p>
                        <div class="progress-bar">
                            <div class="progress-fill" style="width: ${percent}%; background: ${corBarra};"></div>
                        </div>
                    </div>
                    <div class="top-value" style="color: ${corBarra};">${p.menorDias} dias</div>
                </div>`;
            }).join('');
        } else {
            topList.innerHTML = '<div class="empty">Nenhum produto crítico (≤3 meses)</div>';
        }
    }
    
    function renderizarTopParados() {
        const topList = document.getElementById('topParados');
        const parados = todosProdutos
            .filter(p => p.diasSemVenda >= 30 && p.diasSemVenda < 999)
            .sort((a, b) => b.diasSemVenda - a.diasSemVenda)
            .slice(0, 10);
        
        if (parados.length > 0) {
            topList.innerHTML = parados.map((p, index) => {
                let corStatus = p.diasSemVenda >= 90 ? '#ef4444' : '#fbbf24';
                const percent = Math.min(100, (p.diasSemVenda / 180) * 100);
                return `<div class="top-item" onclick="window.abrirModalProduto('${p.codigo}')">
                    <div class="top-position">${index + 1}</div>
                    <div class="top-info">
                        <h4>${escapeHtml(p.desc.substring(0, 40))}${p.desc.length > 40 ? '...' : ''}</h4>
                        <p>Cód: ${p.codigo} • ${formatarNumero(p.total)} un • ${p.endereco}</p>
                        <div class="progress-bar">
                            <div class="progress-fill" style="width: ${percent}%; background: ${corStatus};"></div>
                        </div>
                    </div>
                    <div class="top-value" style="color: ${corStatus};">${p.diasSemVenda} dias</div>
                </div>`;
            }).join('');
        } else {
            topList.innerHTML = '<div class="empty">Nenhum produto parado há mais de 30 dias</div>';
        }
    }
    
    window.mostrarDetalheInconsistencia = (codigo) => {
        const inc = inconsistenciasAtivas.find(i => i.codigo === codigo);
        if (!inc) { mostrarToast('Inconsistência não encontrada', 'warning'); return; }
        
        document.getElementById('modalProdutoTitulo').innerText = `⚠️ Inconsistência: ${inc.codigo}`;
        const tipoTexto = inc.tipoInconsistencia === 'ausente_no_sistema' ? 'Ausente no sistema' : 'Quantidade divergente';
        
        document.getElementById('modalProdutoBody').innerHTML = `
            <div class="inconsistencia-alert-box" style="margin-bottom:15px;padding:15px;">
                <p style="font-size:1rem;font-weight:700;margin-bottom:10px;"><i class="fas fa-exclamation-triangle"></i> ${tipoTexto}</p>
            </div>
            <div style="background:var(--bg-primary);border-radius:16px;padding:15px;margin-bottom:15px;">
                <p><strong>Código:</strong> ${inc.codigo}</p>
                <p><strong>Descrição:</strong> ${inc.desc || 'Não informada'}</p>
                <p><strong>Sistema:</strong> <span style="color:#f97316;font-weight:700;">${inc.qtdeSistema || 0} un</span></p>
                <p><strong>Físico:</strong> <span style="color:#3b82f6;font-weight:700;">${inc.qtdeFisico || 0} un</span></p>
                <p><strong>Diferença:</strong> <span style="color:#ef4444;font-weight:700;">${Math.abs((inc.qtdeSistema||0)-(inc.qtdeFisico||0))} un</span></p>
                <p><strong>Registrado:</strong> ${inc.dataRegistroFormatada}</p>
            </div>
        `;
        document.getElementById('modalProduto').style.display = 'flex';
    };
    
    window.mostrarListaProdutos = (tipo) => {
        let titulo = '', lista = [], classe = '';
        switch(tipo) {
            case 'vencido': 
                titulo = 'Produtos Vencidos'; 
                lista = produtosComValidade.filter(p => p.menorDias !== null && p.menorDias < 0); 
                classe = 'vencido'; break;
            case 'critico': 
                titulo = 'Críticos (≤3 meses / ≤90 dias)'; 
                lista = produtosComValidade.filter(p => p.menorDias !== null && p.menorDias >= 0 && p.menorDias <= 90)
                    .sort((a, b) => a.menorDias - b.menorDias); 
                classe = 'critico'; break;
            case 'alerta': 
                titulo = 'Alerta (3-6 meses / 91-180 dias)'; 
                lista = produtosComValidade.filter(p => p.menorDias !== null && p.menorDias > 90 && p.menorDias <= 180)
                    .sort((a, b) => a.menorDias - b.menorDias); 
                classe = 'alerta'; break;
            case 'pendente': 
                titulo = 'Produtos Pendentes (sem validade)'; 
                lista = produtosPendentes; 
                classe = 'pendente'; break;
            case 'todos': 
                titulo = 'Todos os Produtos'; 
                lista = todosProdutos.sort((a, b) => (b.total||0) - (a.total||0)); 
                classe = ''; break;
            case 'parado30': 
                titulo = 'Parados +30 dias (30-89 dias)'; 
                lista = todosProdutos.filter(p => p.diasSemVenda >= 30 && p.diasSemVenda < 90 && p.diasSemVenda < 999)
                    .sort((a, b) => b.diasSemVenda - a.diasSemVenda); 
                classe = 'parado30'; break;
            case 'parado90': 
                titulo = 'Parados +90 dias'; 
                lista = todosProdutos.filter(p => p.diasSemVenda >= 90 && p.diasSemVenda < 999)
                    .sort((a, b) => b.diasSemVenda - a.diasSemVenda); 
                classe = 'parado90'; break;
            case 'inconsistente':
                titulo = 'Itens com Inconsistência';
                lista = inconsistenciasAtivas;
                classe = 'inconsistente'; break;
            default: return;
        }
        
        document.getElementById('modalListaTitulo').innerText = titulo;
        
        if (tipo === 'inconsistente') {
            if (lista.length > 0) {
                document.getElementById('modalListaBody').innerHTML = lista.map(inc => {
                    const diff = Math.abs((inc.qtdeSistema||0)-(inc.qtdeFisico||0));
                    return `<div class="produto-item-modal ${classe}" onclick="window.mostrarDetalheInconsistencia('${inc.codigo}')">
                        <h4>⚠️ ${inc.codigo} - ${inc.desc || 'Sem descrição'}</h4>
                        <p>Sistema: ${inc.qtdeSistema||0} un • Físico: ${inc.qtdeFisico||0} un (dif: ${diff} un) • ${inc.dataRegistroFormatada}</p>
                    </div>`;
                }).join('');
            } else {
                document.getElementById('modalListaBody').innerHTML = '<div class="empty">✅ Nenhuma inconsistência</div>';
            }
        } else {
            if (lista.length > 0) {
                document.getElementById('modalListaBody').innerHTML = lista.map(p => {
                    let infoExtra = '';
                    if (p.menorDias !== null) {
                        infoExtra = p.menorDias < 0 ? ' • VENCIDO' : ' • ' + p.menorDias + ' dias';
                    } else if (p.temSemVencimento) {
                        infoExtra = ' • ♾️ SEM VENCIMENTO';
                    } else if (p.diasSemVenda < 999) {
                        infoExtra = ' • ' + p.diasSemVenda + ' dias parado';
                    }
                    let classeItem = classe;
                    if (p.menorDias !== null) {
                        if (p.menorDias < 0) classeItem = 'vencido';
                        else if (p.menorDias <= 90) classeItem = 'critico';
                        else if (p.menorDias <= 180) classeItem = 'alerta';
                    }
                    return `<div class="produto-item-modal ${classeItem}" onclick="window.abrirModalProduto('${p.codigo}')">
                        <h4>${escapeHtml(p.desc.substring(0,50))}${p.desc.length>50?'...':''}</h4>
                        <p>Cód: ${p.codigo} • ${formatarNumero(p.total)} un • ${p.endereco}${infoExtra}</p>
                    </div>`;
                }).join('');
            } else {
                document.getElementById('modalListaBody').innerHTML = '<div class="empty">Nenhum produto encontrado</div>';
            }
        }
        document.getElementById('modalLista').style.display = 'flex';
    };
    
    window.fecharModalLista = () => { document.getElementById('modalLista').style.display = 'none'; };
    
    window.abrirModalProduto = (codigo) => {
        let produto = todosProdutos.find(p => p.codigo === codigo);
        if (!produto) produto = produtosComValidade.find(p => p.codigo === codigo);
        if (!produto) produto = produtosPendentes.find(p => p.codigo === codigo);
        if (!produto) produto = produtosSemVencimento.find(p => p.codigo === codigo);
        if (!produto) { mostrarToast('Produto não encontrado', 'error'); return; }
        
        document.getElementById('modalProdutoTitulo').innerText = `${produto.desc} - ${cpNomeAtual}`;
        
        const lotesComValidade = produto.lotes.filter(l => l.done && l.validade && !l.semVencimento);
        const lotesSemVencimento = produto.lotes.filter(l => l.semVencimento === true);
        
        const lotesAgrupados = new Map();
        for (const lote of lotesComValidade) {
            if (!lotesAgrupados.has(lote.validade)) lotesAgrupados.set(lote.validade, { qtde: 0, semVencimento: false });
            lotesAgrupados.get(lote.validade).qtde += lote.qtde;
        }
        for (const lote of lotesSemVencimento) {
            const key = "SEM VENCIMENTO";
            if (!lotesAgrupados.has(key)) lotesAgrupados.set(key, { qtde: 0, semVencimento: true });
            lotesAgrupados.get(key).qtde += lote.qtde;
        }
        
        const historicoOrdenado = [...produto.historicoCompleto].sort((a,b) => b.data - a.data).slice(0,20);
        
        let statusText = '', statusColor = '';
        if (produto.menorDias !== null) {
            if (produto.menorDias < 0) { statusText = 'VENCIDO'; statusColor = '#991b1b'; }
            else if (produto.menorDias <= 90) { statusText = `${produto.menorDias} dias (CRÍTICO ≤3m)`; statusColor = '#ef4444'; }
            else if (produto.menorDias <= 180) { statusText = `${produto.menorDias} dias (ALERTA 3-6m)`; statusColor = '#f59e0b'; }
            else { statusText = `${produto.menorDias} dias`; statusColor = '#10b981'; }
        } else if (produto.temSemVencimento) { statusText = '♾️ SEM VENCIMENTO'; statusColor = '#3b82f6'; }
        else if (produto.temPendente) { statusText = 'PENDENTE'; statusColor = '#f59e0b'; }
        
        const diasSemVendaText = produto.diasSemVenda >= 999 ? 'Nunca' : produto.diasSemVenda + ' dias';
        
        const incAtiva = inconsistenciasAtivas.find(inc => inc.codigo === produto.codigo);
        let alertaInc = '';
        if (incAtiva) {
            const diff = Math.abs((incAtiva.qtdeSistema||0)-(incAtiva.qtdeFisico||0));
            alertaInc = `<div class="inconsistencia-alert-box" style="margin-bottom:15px;padding:12px;">
                <p style="font-weight:700;margin-bottom:5px;"><i class="fas fa-exclamation-triangle"></i> INCONSISTÊNCIA ATIVA</p>
                <p>Sistema: ${incAtiva.qtdeSistema||0} un • Físico: ${incAtiva.qtdeFisico||0} un • Dif: ${diff} un</p>
            </div>`;
        }
        
        document.getElementById('modalProdutoBody').innerHTML = `
            ${alertaInc}
            <div style="background:var(--bg-primary);border-radius:16px;padding:15px;margin-bottom:20px;">
                <p><strong>Código:</strong> ${produto.codigo}</p>
                <p><strong>Localização:</strong> ${produto.endereco}</p>
                <p><strong>Total:</strong> ${formatarNumero(produto.total)} un</p>
                <p><strong>Status:</strong> <span style="color:${statusColor};">${statusText}</span></p>
                <p><strong>Dias sem venda:</strong> ${diasSemVendaText}</p>
                ${produto.ultimaVenda ? `<p><strong>Última venda:</strong> ${formatarData(produto.ultimaVenda)}</p>` : ''}
            </div>
            ${lotesAgrupados.size > 0 ? `
                <div style="font-weight:600;margin-bottom:10px;">📦 Lotes:</div>
                ${Array.from(lotesAgrupados.entries()).sort((a,b) => {
                    if (a[0]==='SEM VENCIMENTO') return 1;
                    if (b[0]==='SEM VENCIMENTO') return -1;
                    return new Date(a[0].split('/').reverse().join('-')) - new Date(b[0].split('/').reverse().join('-'));
                }).map(([validade, info]) => {
                    if (!info.semVencimento) {
                        const diff = calcularDiasRestantes(validade);
                        let cor = diff < 0 ? '#991b1b' : (diff <= 90 ? '#ef4444' : (diff <= 180 ? '#f59e0b' : '#10b981'));
                        return `<div class="lote-row"><span style="font-weight:700;">📅 ${validade}</span><span>${formatarNumero(info.qtde)} un</span><span style="color:${cor};">${diff} dias</span></div>`;
                    }
                    return `<div class="lote-row"><span style="font-weight:700;">♾️ SEM VENCIMENTO</span><span>${formatarNumero(info.qtde)} un</span><span style="color:#3b82f6;">-</span></div>`;
                }).join('')}
            ` : (produto.temPendente ? `<div style="text-align:center;padding:15px;"><i class="fas fa-hourglass-half" style="color:#f59e0b;font-size:1.5rem;"></i><p>Pendente de validade.</p></div>` : '<div style="text-align:center;padding:15px;">Nenhum lote</div>')}
            ${historicoOrdenado.length > 0 ? `
                <div style="font-weight:600;margin:15px 0 10px;">📊 Histórico:</div>
                ${historicoOrdenado.map(h => {
                    const data = formatarData(h.data);
                    const tipo = h.tipo === 'venda' ? 'Venda' : (h.tipo === 'reposicao' ? 'Reposição' : (h.tipo === 'validade_atribuida' ? 'Validade' : (h.tipo === 'inconsistencia' ? '⚠️ Inconsist.' : 'Importação')));
                    const sinal = h.tipo === 'venda' ? '▼' : (h.tipo === 'reposicao' ? '▲' : (h.tipo === 'inconsistencia' ? '⚠️' : '•'));
                    const classe = h.tipo === 'venda' ? 'negativo' : (h.tipo === 'reposicao' ? 'positivo' : (h.tipo === 'inconsistencia' ? 'negativo' : ''));
                    return `<div class="historico-row"><span>${data}</span><span>${tipo}</span><span class="${classe}">${sinal} ${Math.abs(Math.round(h.quantidade||0))} un</span></div>`;
                }).join('')}
            ` : '<div style="text-align:center;padding:15px;">Sem histórico</div>'}
        `;
        document.getElementById('modalProduto').style.display = 'flex';
    };
    
    window.fecharModalProduto = () => { document.getElementById('modalProduto').style.display = 'none'; };
    window.carregarDados = () => { mostrarToast('Recarregando...', 'info'); carregarDadosFirebase(); };
    
    window.exportarPDF = async () => {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();
        doc.setFontSize(18); doc.text(`Relatório de Estoque - ${cpNomeAtual}`, 20, 20);
        doc.setFontSize(10); doc.text(`Gerado: ${new Date().toLocaleDateString('pt-BR')}`, 20, 30);
        doc.setFontSize(10);
        doc.text(`Estoque: ${document.getElementById('total-estoque')?.innerText||0} un | Produtos: ${document.getElementById('total-produtos')?.innerText||0} SKUs`, 20, 45);
        doc.text(`Pendentes: ${document.getElementById('total-pendentes')?.innerText||0} | Vencidos: ${document.getElementById('total-vencidos')?.innerText||0}`, 20, 52);
        doc.text(`Críticos (≤3m): ${document.getElementById('total-criticos')?.innerText||0} | Alerta (3-6m): ${document.getElementById('total-alertas')?.innerText||0}`, 20, 59);
        doc.text(`Parados +30d: ${document.getElementById('total-parados30')?.innerText||0} | +90d: ${document.getElementById('total-parados90')?.innerText||0}`, 20, 66);
        doc.text(`Inconsistências: ${document.getElementById('total-inconsistencias')?.innerText||0}`, 20, 73);
        doc.save(`dashboard_${cpIdAtual}_${new Date().toISOString().split('T')[0]}.pdf`);
        mostrarToast('PDF gerado!', 'success');
    };
    
    window.exportarRelatorioCompleto = () => {
        let csv = "Categoria;Código;Descrição;Endereço;Quantidade;DiasValidade;DiasSemVenda;UltimaVenda;Inconsistencia;CP\n";
        for (const produto of todosProdutos) {
            let categoria = '';
            if (produto.menorDias !== null) {
                if (produto.menorDias < 0) categoria = 'Vencido';
                else if (produto.menorDias <= 90) categoria = 'Crítico (≤3m)';
                else if (produto.menorDias <= 180) categoria = 'Alerta (3-6m)';
                else if (produto.menorDias <= 365) categoria = 'Normal';
                else categoria = 'Longa duração';
            } else if (produto.temSemVencimento) categoria = 'Sem Vencimento';
            else if (produto.temPendente) categoria = 'Pendente';
            else categoria = 'S/I';
            const diasRestantes = produto.menorDias !== null ? produto.menorDias : 'N/A';
            const diasSemVenda = produto.diasSemVenda >= 999 ? 'Nunca' : produto.diasSemVenda;
            const ultimaVenda = produto.ultimaVenda ? formatarData(produto.ultimaVenda) : 'Nunca';
            const incAtiva = inconsistenciasAtivas.find(inc => inc.codigo === produto.codigo);
            const incTexto = incAtiva ? 'Sim' : 'Não';
            csv += `${categoria};${produto.codigo};${produto.desc};${produto.endereco};${formatarNumero(produto.total)};${diasRestantes};${diasSemVenda};${ultimaVenda};${incTexto};${cpNomeAtual}\n`;
        }
        const blob = new Blob(["\uFEFF" + csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `dashboard_${cpIdAtual}_${new Date().toISOString().split('T')[0]}.csv`;
        link.click();
        mostrarToast('CSV exportado!', 'success');
    };
    
    window.fazerLogout = async () => {
        if (true) {
            await signOut(auth);
            window.location.href = '../index.html';
        }
    };
    
    // Authentication
    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            window.location.href = '../index.html';
            return;
        }
        
        usuarioAtual = user;
        cpIdAtual = sessionStorage.getItem('cpId');
        cpNomeAtual = sessionStorage.getItem('cpNome');
        userRoleAtual = sessionStorage.getItem('userRole');
        
        if (!cpIdAtual) {
            mostrarToast('Erro ao carregar CP. Faça login novamente.', 'error');
            window.location.href = '../index.html';
            return;
        }
        
        // Update UI
        document.getElementById('userEmail').innerHTML = user.email || '';
        document.getElementById('cpHeaderNome').innerHTML = cpNomeAtual || cpIdAtual;
        document.getElementById('display-date').innerText = new Date().toLocaleDateString('pt-BR', { 
            weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        });
        
        const roleNames = {
            'super_admin': '👑 SUPER ADMIN',
            'operator': '🔧 OPERADOR',
            'viewer': '👀 VISUALIZADOR'
        };
        document.getElementById('userRoleBadge').innerHTML = roleNames[userRoleAtual] || userRoleAtual || 'USUÁRIO';
        document.getElementById('userRoleBadge').className = `role-badge ${userRoleAtual === 'super_admin' ? 'super-admin' : (userRoleAtual === 'operator' ? 'operator' : 'viewer')}`;
        
        carregarDadosFirebase();
    });
