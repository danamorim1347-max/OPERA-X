// OPERA X — Controle de Validades
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
    import { getDatabase, ref, onValue } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";
    import { getAuth, onAuthStateChanged, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

    const firebaseConfig = {
        apiKey: "AIzaSyDr8Q2oJJ46ZANAjnV0_iSokdHnZ-YqGP4",
        authDomain: "controle-validade-de623.firebaseapp.com",
        projectId: "controle-validade-de623",
        storageBucket: "controle-validade-de623.firebasestorage.app",
        messagingSenderId: "788364390731",
        appId: "1:788364390731:web:6c92c01576a3c64ed7b8ce"
    };

    const app = initializeApp(firebaseConfig);
    const db = getDatabase(app);

    // --- Login obrigatório (Firebase Auth) ---
    (function operaAuthGate() {
        const overlay = document.createElement('div');
        overlay.id = 'opera-login';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0f172a;display:flex;align-items:center;justify-content:center;font-family:sans-serif';
        overlay.innerHTML = '<form id="opera-login-form" style="background:#1e293b;padding:32px;border-radius:16px;width:min(92vw,360px);color:#fff">'
            + '<h2 style="margin:0 0 4px;font-size:22px">OPERA X</h2>'
            + '<p style="margin:0 0 20px;color:#94a3b8;font-size:14px">Entre para acessar o sistema</p>'
            + '<input id="opera-login-email" type="email" required placeholder="E-mail" autocomplete="username" style="width:100%;box-sizing:border-box;padding:12px;margin-bottom:12px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#fff">'
            + '<input id="opera-login-senha" type="password" required placeholder="Senha" autocomplete="current-password" style="width:100%;box-sizing:border-box;padding:12px;margin-bottom:12px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#fff">'
            + '<p id="opera-login-erro" style="display:none;color:#f87171;font-size:13px;margin:0 0 12px"></p>'
            + '<button type="submit" style="width:100%;padding:12px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-weight:700;cursor:pointer">Entrar</button></form>';
        document.body.appendChild(overlay);
        onAuthStateChanged(getAuth(app), user => { overlay.style.display = user ? 'none' : 'flex'; });
        overlay.querySelector('#opera-login-form').addEventListener('submit', async e => {
            e.preventDefault();
            const erro = overlay.querySelector('#opera-login-erro');
            erro.style.display = 'none';
            try {
                await signInWithEmailAndPassword(getAuth(app), 
                    overlay.querySelector('#opera-login-email').value.trim(),
                    overlay.querySelector('#opera-login-senha').value);
                location.reload();
            } catch (err) {
                erro.textContent = 'Não foi possível entrar. Confira e-mail e senha.';
                erro.style.display = 'block';
            }
        });
    })();

    
    let produtosComValidade = [];
    let produtosPendentes = [];
    let todosProdutos = [];
    
    // Data atual
    document.getElementById('display-date').innerText = new Date().toLocaleDateString('pt-BR', { 
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });

    // Tema
    if (localStorage.getItem('darkMode') === 'true') {
        document.body.classList.add('dark-mode');
        const icon = document.querySelector('.theme-toggle i');
        if (icon) icon.classList.replace('fa-moon', 'fa-sun');
    }

    window.toggleDarkMode = () => {
        document.body.classList.toggle('dark-mode');
        const isDark = document.body.classList.contains('dark-mode');
        localStorage.setItem('darkMode', isDark);
        const icon = document.querySelector('.theme-toggle i');
        if (icon) {
            if (isDark) icon.classList.replace('fa-moon', 'fa-sun');
            else icon.classList.replace('fa-sun', 'fa-moon');
        }
    };

    function mostrarToast(mensagem, tipo = 'info') {
        const container = document.getElementById('toastContainer');
        const toast = document.createElement('div');
        toast.className = `toast-notification ${tipo}`;
        toast.innerHTML = `<i class="fas fa-${tipo === 'success' ? 'check-circle' : (tipo === 'warning' ? 'exclamation-triangle' : 'info-circle')}"></i><div>${mensagem}</div>`;
        container.appendChild(toast);
        setTimeout(() => toast.remove(), 5000);
    }

    function calcularDiasRestantes(validade) {
        if (!validade || validade === '') return null;
        const partes = validade.split('/');
        if (partes.length !== 3) return null;
        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);
        const dataValidade = new Date(partes[2], partes[1] - 1, partes[0]);
        return Math.ceil((dataValidade - hoje) / (1000 * 60 * 60 * 24));
    }

    function carregarDadosFirebase() {
        const estoqueRef = ref(db, 'estoque/');
        onValue(estoqueRef, (snapshot) => {
            const dados = snapshot.val() || {};
            processarDados(dados);
            mostrarToast('Dashboard atualizado!', 'success');
        });
    }

    function processarDados(dados) {
        const produtosPorCodigo = new Map();
        
        // Filtrar apenas itens com quantidade > 0
        const itensValidos = Object.entries(dados).filter(([_, item]) => item && item.qtde && item.qtde > 0);
        
        for (const [id, item] of itensValidos) {
            const codigo = item.codigo;
            if (!codigo) continue;
            
            if (!produtosPorCodigo.has(codigo)) {
                produtosPorCodigo.set(codigo, {
                    codigo: codigo,
                    desc: item.desc || 'Sem descrição',
                    endereco: item.endereco || 'S/E',
                    temEndereco: item.endereco && item.endereco !== 'S/E' && item.endereco.trim() !== '',
                    total: 0,
                    lotes: [],
                    temPendente: false,
                    temValidade: false,
                    menorDias: null,
                    diasSemVenda: 999,
                    ultimaVenda: null,
                    historicoCompleto: []
                });
            }
            
            const prod = produtosPorCodigo.get(codigo);
            const qtde = Math.round(item.qtde);
            prod.total += qtde;
            
            const temValidade = item.done === true && item.validade && item.validade !== '';
            const diasRestantes = temValidade ? calcularDiasRestantes(item.validade) : null;
            
            prod.lotes.push({ 
                id, qtde, validade: item.validade, done: item.done === true, 
                diasRestantes, historico: item.historico || []
            });
            
            if (temValidade && diasRestantes !== null) {
                prod.temValidade = true;
                if (prod.menorDias === null || diasRestantes < prod.menorDias) {
                    prod.menorDias = diasRestantes;
                }
            } else {
                prod.temPendente = true;
            }
            
            if (item.historico && Array.isArray(item.historico)) {
                prod.historicoCompleto.push(...item.historico);
            }
        }
        
        // Calcular dias sem venda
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
        
        produtosComValidade = Array.from(produtosPorCodigo.values())
            .filter(p => p.temValidade)
            .sort((a, b) => {
                if (a.menorDias === null) return 1;
                if (b.menorDias === null) return -1;
                return a.menorDias - b.menorDias;
            });
        
        produtosPendentes = Array.from(produtosPorCodigo.values())
            .filter(p => p.temPendente && !p.temValidade);
        
        todosProdutos = Array.from(produtosPorCodigo.values());
        
        atualizarMetricas();
        renderizarTopCriticos();
        renderizarTopParados();
        calcularSaudeEstoque();
    }
    
    function atualizarMetricas() {
        const totalUnidades = todosProdutos.reduce((acc, p) => acc + p.total, 0);
        const totalProdutos = todosProdutos.length;
        const produtosComEndereco = todosProdutos.filter(p => p.temEndereco).length;
        const produtosSemEndereco = totalProdutos - produtosComEndereco;
        const percentEndereco = totalProdutos > 0 ? Math.round((produtosComEndereco / totalProdutos) * 100) : 0;
        const pendentes = produtosPendentes.length;
        const parados30 = todosProdutos.filter(p => p.diasSemVenda >= 30 && p.diasSemVenda < 999).length;
        const parados90 = todosProdutos.filter(p => p.diasSemVenda >= 90 && p.diasSemVenda < 999).length;
        const vencidos = produtosComValidade.filter(p => p.menorDias !== null && p.menorDias < 0).length;
        // Críticos: produtos com validade entre 0 e 60 dias (exclui vencidos)
        const criticos = produtosComValidade.filter(p => p.menorDias !== null && p.menorDias >= 0 && p.menorDias <= 60).length;
        // Seis meses: produtos com validade entre 61 e 180 dias
        const seisMeses = produtosComValidade.filter(p => p.menorDias !== null && p.menorDias >= 61 && p.menorDias <= 180).length;
        
        document.getElementById('total-estoque').innerText = Math.round(totalUnidades);
        document.getElementById('total-produtos').innerText = totalProdutos;
        document.getElementById('total-com-endereco').innerText = produtosComEndereco;
        document.getElementById('total-sem-endereco').innerText = produtosSemEndereco;
        document.getElementById('total-endereco-percent').innerText = percentEndereco + '%';
        document.getElementById('total-pendentes').innerText = pendentes;
        document.getElementById('total-parados30').innerText = parados30;
        document.getElementById('total-parados90').innerText = parados90;
        document.getElementById('total-vencidos').innerText = vencidos;
        document.getElementById('total-criticos').innerText = criticos;
        document.getElementById('total-seis-meses').innerText = seisMeses;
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
        } else {
            document.getElementById('healthScore').innerText = '0';
        }
    }
    
    // Top 10 - Mais Críticos (até 60 dias, NÃO inclui vencidos)
    function renderizarTopCriticos() {
        const topList = document.getElementById('topCriticos');
        const criticos = produtosComValidade
            .filter(p => p.menorDias !== null && p.menorDias >= 0 && p.menorDias <= 60)
            .sort((a, b) => a.menorDias - b.menorDias)
            .slice(0, 10);
        
        if (criticos.length > 0) {
            topList.innerHTML = criticos.map((p, index) => {
                const percent = ((60 - p.menorDias) / 60) * 100;
                return `<div class="top-item" onclick="abrirModalProduto('${p.codigo}')">
                    <div class="top-position">${index + 1}</div>
                    <div class="top-info">
                        <h4>${p.desc.substring(0, 40)}${p.desc.length > 40 ? '...' : ''}</h4>
                        <p>Cód: ${p.codigo} • ${Math.round(p.total)} un • ${p.endereco}</p>
                        <div class="progress-bar">
                            <div class="progress-fill" style="width: ${percent}%; background: var(--danger);"></div>
                        </div>
                    </div>
                    <div class="top-value">${p.menorDias} dias</div>
                </div>`;
            }).join('');
        } else {
            topList.innerHTML = '<div class="empty">Nenhum produto com menos de 60 dias para vencer</div>';
        }
    }
    
    // Top 10 - Mais Parados (maior tempo sem venda)
    function renderizarTopParados() {
        const topList = document.getElementById('topParados');
        const parados = todosProdutos
            .filter(p => p.diasSemVenda >= 30 && p.diasSemVenda < 999)
            .sort((a, b) => b.diasSemVenda - a.diasSemVenda)
            .slice(0, 10);
        
        if (parados.length > 0) {
            topList.innerHTML = parados.map((p, index) => {
                let statusText = p.diasSemVenda + ' dias';
                let corStatus = '';
                if (p.diasSemVenda >= 90) corStatus = 'var(--danger)';
                else if (p.diasSemVenda >= 60) corStatus = 'var(--warning)';
                else corStatus = 'var(--sem-mov-30)';
                
                const percent = Math.min(100, (p.diasSemVenda / 180) * 100);
                return `<div class="top-item" onclick="abrirModalProduto('${p.codigo}')">
                    <div class="top-position">${index + 1}</div>
                    <div class="top-info">
                        <h4>${p.desc.substring(0, 40)}${p.desc.length > 40 ? '...' : ''}</h4>
                        <p>Cód: ${p.codigo} • ${Math.round(p.total)} un • ${p.endereco}</p>
                        <div class="progress-bar">
                            <div class="progress-fill" style="width: ${percent}%; background: ${corStatus};"></div>
                        </div>
                    </div>
                    <div class="top-value" style="color: ${corStatus};">${statusText}</div>
                </div>`;
            }).join('');
        } else {
            topList.innerHTML = '<div class="empty">Nenhum produto parado há mais de 30 dias</div>';
        }
    }
    
    window.mostrarListaProdutos = (tipo) => {
        let titulo = '', lista = [], classe = '';
        switch(tipo) {
            case 'vencido': 
                titulo = 'Produtos Vencidos'; 
                lista = produtosComValidade.filter(p => p.menorDias !== null && p.menorDias < 0); 
                classe = 'vencido'; 
                break;
            case 'critico': 
                titulo = 'Produtos Críticos (≤60 dias para vencer)'; 
                lista = produtosComValidade.filter(p => p.menorDias !== null && p.menorDias >= 0 && p.menorDias <= 60)
                    .sort((a, b) => a.menorDias - b.menorDias); 
                classe = 'critico'; 
                break;
            case 'seis-meses': 
                titulo = 'Produtos que Vencem em até 6 meses (61-180 dias)'; 
                lista = produtosComValidade.filter(p => p.menorDias !== null && p.menorDias >= 61 && p.menorDias <= 180)
                    .sort((a, b) => a.menorDias - b.menorDias); 
                classe = 'seis-meses'; 
                break;
            case 'pendente': 
                titulo = 'Produtos Pendentes (sem validade)'; 
                lista = produtosPendentes; 
                classe = 'pendente'; 
                break;
            case 'parado30': 
                titulo = 'Produtos Parados 30d+'; 
                lista = todosProdutos.filter(p => p.diasSemVenda >= 30 && p.diasSemVenda < 999)
                    .sort((a, b) => b.diasSemVenda - a.diasSemVenda); 
                classe = 'parado30'; 
                break;
            case 'parado90': 
                titulo = 'Produtos Parados 90d+'; 
                lista = todosProdutos.filter(p => p.diasSemVenda >= 90 && p.diasSemVenda < 999)
                    .sort((a, b) => b.diasSemVenda - a.diasSemVenda); 
                classe = 'parado90'; 
                break;
            case 'com-endereco': 
                titulo = 'Produtos com Endereço'; 
                lista = todosProdutos.filter(p => p.temEndereco); 
                classe = 'normal'; 
                break;
            case 'sem-endereco': 
                titulo = 'Produtos sem Endereço'; 
                lista = todosProdutos.filter(p => !p.temEndereco); 
                classe = 'sem-endereco'; 
                break;
            default: return;
        }
        
        document.getElementById('modalListaTitulo').innerText = titulo;
        if (lista.length > 0) {
            document.getElementById('modalListaBody').innerHTML = lista.map(p => {
                let infoExtra = '';
                if (p.menorDias !== null) {
                    infoExtra = p.menorDias < 0 ? ' • VENCIDO' : ' • ' + p.menorDias + ' dias';
                } else if (p.diasSemVenda < 999) {
                    infoExtra = ' • ' + p.diasSemVenda + ' dias parado';
                }
                let classeItem = '';
                if (p.menorDias !== null) {
                    if (p.menorDias < 0) classeItem = 'vencido';
                    else if (p.menorDias <= 60) classeItem = 'critico';
                    else if (p.menorDias <= 180) classeItem = 'seis-meses';
                } else if (p.diasSemVenda >= 30) {
                    classeItem = 'parado30';
                } else {
                    classeItem = classe;
                }
                return `<div class="produto-item-modal ${classeItem}" onclick="abrirModalProduto('${p.codigo}')">
                    <h4>${p.desc.substring(0, 50)}${p.desc.length > 50 ? '...' : ''}</h4>
                    <p>Cód: ${p.codigo} • ${Math.round(p.total)} un • ${p.endereco}${infoExtra}</p>
                </div>`;
            }).join('');
        } else {
            document.getElementById('modalListaBody').innerHTML = '<div class="empty">Nenhum produto encontrado</div>';
        }
        document.getElementById('modalLista').style.display = 'flex';
    };
    
    window.fecharModalLista = () => { 
        document.getElementById('modalLista').style.display = 'none'; 
    };
    
    window.abrirModalProduto = (codigo) => {
        let produto = todosProdutos.find(p => p.codigo === codigo);
        if (!produto) produto = produtosComValidade.find(p => p.codigo === codigo);
        if (!produto) produto = produtosPendentes.find(p => p.codigo === codigo);
        if (!produto) { 
            mostrarToast('Produto não encontrado', 'error'); 
            return; 
        }
        
        document.getElementById('modalProdutoTitulo').innerText = produto.desc;
        
        const hoje = new Date(); 
        hoje.setHours(0, 0, 0, 0);
        
        const lotesComValidade = produto.lotes.filter(l => l.done && l.validade);
        const lotesAgrupados = new Map();
        for (const lote of lotesComValidade) {
            if (!lotesAgrupados.has(lote.validade)) lotesAgrupados.set(lote.validade, 0);
            lotesAgrupados.set(lote.validade, lotesAgrupados.get(lote.validade) + lote.qtde);
        }
        
        const historicoOrdenado = [...produto.historicoCompleto]
            .sort((a, b) => b.data - a.data)
            .slice(0, 20);
        
        let statusText = '', statusColor = '';
        if (produto.menorDias !== null) {
            if (produto.menorDias < 0) { 
                statusText = 'VENCIDO'; 
                statusColor = 'var(--expired)'; 
            } else if (produto.menorDias <= 60) { 
                statusText = `${produto.menorDias} dias restantes (CRÍTICO)`; 
                statusColor = 'var(--danger)'; 
            } else if (produto.menorDias <= 180) { 
                statusText = `${produto.menorDias} dias restantes`; 
                statusColor = 'var(--six-months)'; 
            } else { 
                statusText = `${produto.menorDias} dias restantes`; 
                statusColor = 'var(--success)'; 
            }
        } else if (produto.temPendente) { 
            statusText = 'PENDENTE (sem validade)'; 
            statusColor = 'var(--warning)'; 
        }
        
        const diasSemVendaText = produto.diasSemVenda >= 999 ? 'Nunca' : produto.diasSemVenda + ' dias';
        
        document.getElementById('modalProdutoBody').innerHTML = `
            <div style="background: var(--bg-primary); border-radius: 16px; padding: 15px; margin-bottom: 20px;">
                <p><strong>Código:</strong> ${produto.codigo}</p>
                <p><strong>Localização:</strong> ${produto.endereco}</p>
                <p><strong>Total em estoque:</strong> ${Math.round(produto.total)} unidades</p>
                <p><strong>Status:</strong> <span style="color: ${statusColor};">${statusText}</span></p>
                <p><strong>Dias sem venda:</strong> ${diasSemVendaText}</p>
                ${produto.ultimaVenda ? `<p><strong>Última venda:</strong> ${new Date(produto.ultimaVenda).toLocaleDateString('pt-BR')}</p>` : ''}
            </div>
            
            ${lotesAgrupados.size > 0 ? `
                <div style="font-weight: 600; margin-bottom: 10px;">📅 Lotes por validade:</div>
                ${Array.from(lotesAgrupados.entries())
                    .sort((a, b) => {
                        const dataA = new Date(a[0].split('/').reverse().join('-'));
                        const dataB = new Date(b[0].split('/').reverse().join('-'));
                        return dataA - dataB;
                    })
                    .map(([validade, qtde]) => {
                        const diff = calcularDiasRestantes(validade);
                        let cor = '';
                        if (diff !== null) { 
                            if (diff < 0) cor = 'var(--expired)'; 
                            else if (diff <= 60) cor = 'var(--danger)'; 
                            else if (diff <= 180) cor = 'var(--six-months)'; 
                            else cor = 'var(--success)'; 
                        }
                        return `<div class="lote-row">
                            <span>📅 ${validade}</span>
                            <span>${Math.round(qtde)} un</span>
                            ${diff !== null ? `<span style="color: ${cor};">${diff < 0 ? 'VENCIDO' : diff + ' dias'}</span>` : ''}
                        </div>`;
                    }).join('')}
            ` : (produto.temPendente ? `
                <div style="background: var(--bg-primary); border-radius: 16px; padding: 15px; text-align: center;">
                    <i class="fas fa-hourglass-half" style="color: var(--warning); font-size: 1.5rem;"></i>
                    <p>Produto pendente de validade.</p>
                </div>
            ` : '<div style="text-align:center; padding:15px;">Nenhum lote com validade</div>')}
            
            ${historicoOrdenado.length > 0 ? `
                <div style="font-weight: 600; margin: 15px 0 10px;">📊 Histórico recente:</div>
                ${historicoOrdenado.map(h => {
                    const data = new Date(h.data).toLocaleDateString('pt-BR');
                    const tipo = h.tipo === 'venda' ? 'Venda' : (h.tipo === 'reposicao' ? 'Reposição' : (h.tipo === 'validade_atribuida' ? 'Validade atribuída' : 'Importação'));
                    const sinal = h.tipo === 'venda' ? '▼' : (h.tipo === 'reposicao' ? '▲' : '•');
                    const classe = h.tipo === 'venda' ? 'negativo' : (h.tipo === 'reposicao' ? 'positivo' : '');
                    return `<div class="historico-row">
                        <span>${data}</span>
                        <span>${tipo}</span>
                        <span class="${classe}">${sinal} ${Math.abs(Math.round(h.quantidade || 0))} un</span>
                    </div>`;
                }).join('')}
            ` : '<div style="text-align:center; padding:15px;">Sem histórico disponível</div>'}
        `;
        
        document.getElementById('modalProduto').style.display = 'flex';
    };
    
    window.fecharModalProduto = () => { 
        document.getElementById('modalProduto').style.display = 'none'; 
    };
    
    window.carregarDados = () => { 
        mostrarToast('Recarregando dados...', 'info'); 
        carregarDadosFirebase(); 
    };
    
    window.exportarPDF = async () => {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();
        
        doc.setFontSize(18); 
        doc.text('Relatório de Estoque - Dashboard', 20, 20);
        doc.setFontSize(10); 
        doc.text(`Gerado em: ${new Date().toLocaleDateString('pt-BR')}`, 20, 30);
        doc.setFontSize(12); 
        doc.text('Resumo do Estoque:', 20, 45); 
        doc.setFontSize(10);
        
        const totalEstoque = document.getElementById('total-estoque')?.innerText || 0;
        const totalProdutos = document.getElementById('total-produtos')?.innerText || 0;
        const totalComEndereco = document.getElementById('total-com-endereco')?.innerText || 0;
        const totalSemEndereco = document.getElementById('total-sem-endereco')?.innerText || 0;
        const totalPendentes = document.getElementById('total-pendentes')?.innerText || 0;
        const totalVencidos = document.getElementById('total-vencidos')?.innerText || 0;
        const totalCriticos = document.getElementById('total-criticos')?.innerText || 0;
        const totalSeisMeses = document.getElementById('total-seis-meses')?.innerText || 0;
        const totalParados30 = document.getElementById('total-parados30')?.innerText || 0;
        const totalParados90 = document.getElementById('total-parados90')?.innerText || 0;
        
        doc.text(`Total em estoque: ${totalEstoque} unidades`, 25, 55);
        doc.text(`Produtos distintos: ${totalProdutos} SKUs`, 25, 62);
        doc.text(`Com endereço: ${totalComEndereco} | Sem endereço: ${totalSemEndereco}`, 25, 69);
        doc.text(`Pendentes: ${totalPendentes} | Vencidos: ${totalVencidos}`, 25, 76);
        doc.text(`Críticos (≤60d): ${totalCriticos} | Vencem ≤6m: ${totalSeisMeses}`, 25, 83);
        doc.text(`Parados 30d+: ${totalParados30} | Parados 90d+: ${totalParados90}`, 25, 90);
        
        let y = 110;
        
        // Top 10 Críticos
        const criticos = produtosComValidade.filter(p => p.menorDias !== null && p.menorDias >= 0 && p.menorDias <= 60).slice(0, 10);
        if (criticos.length > 0) {
            doc.setFontSize(11);
            doc.text('Top 10 - Mais Críticos (≤60 dias):', 20, y);
            y += 7;
            criticos.forEach((p, i) => {
                if (y > 270) { doc.addPage(); y = 20; }
                doc.setFontSize(8);
                doc.text(`${i+1}. ${p.desc.substring(0, 35)} - ${p.menorDias}d`, 25, y);
                y += 5;
            });
            y += 5;
        }
        
        // Top 10 Parados
        const parados = todosProdutos.filter(p => p.diasSemVenda >= 30 && p.diasSemVenda < 999).slice(0, 10);
        if (parados.length > 0) {
            doc.setFontSize(11);
            doc.text('Top 10 - Mais Parados:', 20, y);
            y += 7;
            parados.forEach((p, i) => {
                if (y > 270) { doc.addPage(); y = 20; }
                doc.setFontSize(8);
                doc.text(`${i+1}. ${p.desc.substring(0, 35)} - ${p.diasSemVenda}d sem venda`, 25, y);
                y += 5;
            });
        }
        
        doc.save('dashboard_estoque.pdf');
        mostrarToast('PDF gerado com sucesso!', 'success');
    };
    
    window.exportarRelatorioCompleto = () => {
        let csv = "Categoria;Código;Descrição;Endereço;Quantidade;DiasRestantes;DiasSemVenda;UltimaVenda\n";
        for (const produto of todosProdutos) {
            let categoria = '';
            if (produto.menorDias !== null) {
                if (produto.menorDias < 0) categoria = 'Vencido';
                else if (produto.menorDias <= 60) categoria = 'Crítico (≤60d)';
                else if (produto.menorDias <= 180) categoria = '6 meses';
                else if (produto.menorDias <= 365) categoria = 'Normal';
                else categoria = 'Longa duração';
            } else if (produto.temPendente) {
                categoria = 'Pendente';
            } else {
                categoria = 'Sem informação';
            }
            const diasRestantes = produto.menorDias !== null ? produto.menorDias : 'N/A';
            const diasSemVenda = produto.diasSemVenda >= 999 ? 'Nunca' : produto.diasSemVenda;
            const ultimaVenda = produto.ultimaVenda ? new Date(produto.ultimaVenda).toLocaleDateString('pt-BR') : 'Nunca';
            csv += `${categoria};${produto.codigo};${produto.desc};${produto.endereco};${Math.round(produto.total)};${diasRestantes};${diasSemVenda};${ultimaVenda}\n`;
        }
        const blob = new Blob(["\uFEFF" + csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `dashboard_completo_${new Date().toISOString().split('T')[0]}.csv`;
        link.click();
        mostrarToast('CSV exportado!', 'success');
    };
    
    // Iniciar
    carregarDadosFirebase();
