// OPERA X — Monitor de Performance
// TODO(segurança): chave antiga do imgbb removida do código público.
// Gere uma chave nova e avalie migrar as fotos para o Firebase Storage.
const IMGBB_API_KEY = '';
    import { initializeApp } from "firebase/app";
    import { getDatabase, ref, get, set, onValue, update, push, query, orderByKey, startAt, endAt } from "firebase/database";
    import { getAuth, onAuthStateChanged, signOut } from "firebase/auth";
import { firebaseConfig } from "../js/firebase-config.js";
import { carregarBaseProdutos } from "../js/produtos.js?v=20261223linha";
    
    // Firebase configuration
        
    const app = initializeApp(firebaseConfig);
    const db = getDatabase(app);
    const auth = getAuth(app);
    
    // Helper functions
    function notificar(msg, erro = false) {
        const toast = document.getElementById('toast');
        const msgEl = document.getElementById('toastMsg');
        if (!toast || !msgEl) return;
        msgEl.innerHTML = msg;
        toast.classList.remove('hidden');
        toast.style.borderColor = erro ? '#ef4444' : '#3b82f6';
        setTimeout(() => toast.classList.add('hidden'), 4000);
    }
    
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
    let cpIdAtualLocal = null;
    let cpNomeAtualLocal = null;
    let userRoleAtualLocal = null;
    
    let unidadesConfig = [];
    let dadosUnidades = {};
    let estoquesUnidades = {};
    let fotos = {};
    let filtroAtual = 'mes';
    let modoAtual = null;
    let tempoProgresso = 0;
    let chartPizza = null, chartTempo = null;
    let carregamentoConcluido = false;
    
    const coresDisponiveis = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#d946ef'];
    
    function getRoleName(role) {
        const names = {
            'super_admin': '👑 SUPER ADMIN',
            'operator': '🔧 OPERADOR',
            'viewer': '👀 VISUALIZADOR'
        };
        return names[role] || role || 'USUÁRIO';
    }
    
    function getRoleStyle(role) {
        const styles = {
            'super_admin': 'super-admin',
            'operator': 'operator',
            'viewer': 'viewer'
        };
        return styles[role] || 'operator';
    }
    
    function atualizarRoleDisplayLocal() {
        const roleDisplay = document.getElementById('roleDisplay');
        if (roleDisplay) {
            roleDisplay.innerHTML = getRoleName(userRoleAtualLocal);
            roleDisplay.className = `role-badge ${getRoleStyle(userRoleAtualLocal)}`;
        }
        document.getElementById('cpDisplay').innerHTML = `<i class="fas fa-building mr-1"></i> ${cpNomeAtualLocal || cpIdAtualLocal}`;
        document.getElementById('configCpNome').innerHTML = cpNomeAtualLocal || cpIdAtualLocal;
    }
    
    async function carregarConfiguracoes() {
        if (!db || !cpIdAtualLocal) return;
        
        return new Promise((resolve) => {
            const configRef = ref(db, `config_planilhas/${cpIdAtualLocal}/unidades`);
            get(configRef).then((snap) => {
                const data = snap.val();
                if (data && Array.isArray(data) && data.length > 0) {
                    unidadesConfig = data;
                } else {
                    unidadesConfig = [{ id: 'principal', nome: (cpNomeAtualLocal || 'PRINCIPAL').toUpperCase(), principal: true, sheetId: '', aba: '', cor: coresDisponiveis[0] }];
                    set(ref(db, `config_planilhas/${cpIdAtualLocal}/unidades`), unidadesConfig);
                }
                atualizarSelectUnidades();
                resolve();
            });
        });
    }
    
    function atualizarSelectUnidades() {
        const select = document.getElementById('unidadeSelect');
        if (!select) return;
        
        select.innerHTML = unidadesConfig.length > 1 ? '<option value="COMPARE">📊 COMPARATIVO</option>' : '';
        
        unidadesConfig.forEach((unidade, index) => {
            const corIcon = unidade.cor || coresDisponiveis[index % coresDisponiveis.length];
            select.innerHTML += `<option value="${unidade.id}" style="color: ${corIcon}">🏪 ${unidade.nome}</option>`;
        });
        
        if (unidadesConfig.length <= 1 && modoAtual === 'COMPARE') modoAtual = null;
        if (modoAtual === null && unidadesConfig.length > 0) {
            modoAtual = unidadesConfig.length > 1 ? 'COMPARE' : unidadesConfig[0].id;
        }
        select.value = modoAtual || '';
    }
    
    async function carregarTodosEstoques() {
        if (!db || !cpIdAtualLocal) return;
        
        for (const unidade of unidadesConfig) {
            try {
                const snap = await get(ref(db, `estoque_${unidade.id}/${cpIdAtualLocal}`));
                estoquesUnidades[unidade.id] = snap.val() || [];
            } catch(e) {
                estoquesUnidades[unidade.id] = [];
            }
        }
    }
    
    async function carregarFotosLocal() {
        if (!db || !cpIdAtualLocal) return;
        try {
            const fotosSnap = await get(ref(db, `fotos_separadores/${cpIdAtualLocal}`));
            fotos = fotosSnap.val() || {};
        } catch(e) { fotos = {}; }
    }
    
    window.adicionarUnidade = function() {
        const novoId = 'unidade_' + Date.now();
        const novaCor = coresDisponiveis[unidadesConfig.length % coresDisponiveis.length];
        unidadesConfig.push({ id: novoId, nome: `UNIDADE ${unidadesConfig.length + 1}`, sheetId: '', aba: '', cor: novaCor });
        renderizarConfigModal();
    };
    
    window.removerUnidade = function(index) {
        if (confirm(`Remover "${unidadesConfig[index].nome}"?`)) {
            unidadesConfig.splice(index, 1);
            renderizarConfigModal();
        }
    };
    
    function renderizarConfigModal() {
        const container = document.getElementById('unidadesConfigContainer');
        if (!container) return;
        
        container.innerHTML = unidadesConfig.map((unidade, idx) => `
            <div class="mb-4 p-3 bg-slate-800/50 rounded-lg border border-slate-700">
                <div class="flex justify-between items-center mb-2">
                    <h3 class="text-sm font-bold" style="color: ${unidade.cor || coresDisponiveis[idx % coresDisponiveis.length]}">
                        <i class="fas fa-store mr-2"></i> UNIDADE ${idx + 1}
                    </h3>
                    <button onclick="window.removerUnidade(${idx})" class="text-rose-500 text-xs px-2 py-1 rounded hover:bg-rose-500/20">
                        <i class="fas fa-trash"></i> REMOVER
                    </button>
                </div>
                <div class="mb-2">
                    <label class="config-label">NOME DA UNIDADE</label>
                    <input type="text" id="configNome_${idx}" class="config-field" value="${unidade.nome.replace(/"/g, '&quot;')}">
                </div>
                <div class="mb-2">
                    <label class="config-label">LINK OU ID DA PLANILHA (Google Sheets)</label>
                    <input type="text" id="configSheet_${idx}" class="config-field" placeholder="Cole o link da planilha online" value="${unidade.sheetId}">
                </div>
                <div class="mb-2">
                    <label class="config-label">NOME DA ABA</label>
                    <input type="text" id="configAba_${idx}" class="config-field" value="${unidade.aba}">
                </div>
                <div class="mt-2">
                    <button class="btn-test-sheet text-xs" onclick="window.testarPlanilhaUnidade(${idx})">
                        <i class="fas fa-vial mr-1"></i> TESTAR ESTA PLANILHA
                    </button>
                </div>
            </div>
        `).join('');
        
        if (unidadesConfig.length === 0) {
            container.innerHTML = `<div class="text-center text-slate-400 py-8"><i class="fas fa-info-circle text-3xl mb-2"></i><p>Nenhuma unidade configurada</p></div>`;
        }
    }
    

    // Aceita o link completo da planilha online ou só o ID
    function extrairSheetId(valor) {
        if (!valor) return '';
        const texto = String(valor).trim();
        const publicado = texto.match(/\/spreadsheets\/d\/e\/(2PACX-[a-zA-Z0-9-_]+)/);
        if (publicado) return publicado[1];
        if (texto.startsWith('2PACX-')) return texto;
        const doLink = texto.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
        if (doLink) return doLink[1];
        const doParam = texto.match(/[?&]id=([a-zA-Z0-9-_]+)/);
        if (doParam) return doParam[1];
        return texto;
    }

    // ============================================
    // FUNÇÃO CORRIGIDA DE LEITURA DA PLANILHA (MULTI MÉTODO)
    // ============================================
    async function carregarPlanilhaPublicada(sheetId, abaNome) {
        const base = `https://docs.google.com/spreadsheets/d/e/${sheetId}`;
        let gid = null;
        try {
            const respHtml = await fetch(`${base}/pubhtml`);
            if (respHtml.ok) {
                const html = await respHtml.text();
                const botoes = [...html.matchAll(/gid=(\d+)[^>]*>([^<]+)</g)];
                const alvo = (abaNome || '').trim().toUpperCase();
                const achado = botoes.find(b => b[2].trim().toUpperCase() === alvo) ||
                               botoes.find(b => b[2].trim().toUpperCase().includes(alvo));
                if (achado) gid = achado[1];
            }
        } catch (e) { console.error('Falha ao listar abas publicadas:', e); }
        const urls = gid
            ? [`${base}/pub?gid=${gid}&single=true&output=csv`]
            : [`${base}/pub?output=csv`];
        for (const url of urls) {
            try {
                const response = await fetch(url);
                if (response.ok) {
                    const csvText = await response.text();
                    if (!csvText.trim().startsWith('<')) {
                        const dados = parseCSV(csvText);
                        if (dados.length > 0) return dados;
                    }
                }
            } catch (e) { console.error('Falha na planilha publicada:', e); }
        }
        return [];
    }

    async function carregarPlanilhaMultiMetodo(sheetIdBruto, abaNome) {
        const sheetId = extrairSheetId(sheetIdBruto);
        if (!sheetId || !abaNome) return [];
        if (sheetId.startsWith('2PACX-')) return carregarPlanilhaPublicada(sheetId, abaNome);
        try {
            const urlCSV = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(abaNome)}`;
            const response = await fetch(urlCSV);
            if (response.ok) {
                const csvText = await response.text();
                const dados = parseCSV(csvText);
                if (dados.length > 0) return dados;
            }
        } catch (e) { console.error('Falha no método Gviz:', e); }
        try {
            const urlPublic = `https://docs.google.com/spreadsheets/d/${sheetId}/pub?output=csv`;
            const response = await fetch(urlPublic);
            if (response.ok) {
                const csvText = await response.text();
                const dados = parseCSV(csvText);
                if (dados.length > 0) return dados;
            }
        } catch (e) { console.error('Falha no método Public:', e); }
        return [];
    }

    function dividirLinhaCSV(linha, delimitador) {
        const colunas = [];
        let atual = '';
        let dentroAspas = false;
        for (let i = 0; i < linha.length; i++) {
            const c = linha[i];
            if (c === '"') {
                if (dentroAspas && linha[i + 1] === '"') { atual += '"'; i++; }
                else dentroAspas = !dentroAspas;
            } else if (c === delimitador && !dentroAspas) {
                colunas.push(atual); atual = '';
            } else atual += c;
        }
        colunas.push(atual);
        return colunas.map(v => v.trim());
    }

    function parseDataPlanilha(valor) {
        if (!valor) return null;
        const texto = String(valor).trim();
        let m = texto.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
        if (m) {
            let dia = parseInt(m[1]), mes = parseInt(m[2]);
            if (mes > 12 && dia <= 12) { const t = dia; dia = mes; mes = t; }
            const d = new Date(parseInt(m[3]), mes - 1, dia);
            return isNaN(d.getTime()) ? null : d;
        }
        m = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) {
            const d = new Date(parseInt(m[1]), parseInt(m[2]) - 1, parseInt(m[3]));
            return isNaN(d.getTime()) ? null : d;
        }
        m = texto.match(/^(\d{1,2})[\/-](\d{1,2})$/);
        if (m) {
            const d = new Date(new Date().getFullYear(), parseInt(m[2]) - 1, parseInt(m[1]));
            return isNaN(d.getTime()) ? null : d;
        }
        const tentativa = new Date(texto);
        return isNaN(tentativa.getTime()) ? null : tentativa;
    }

    function parseNumeroPlanilha(valor) {
        if (!valor) return 0;
        const limpo = String(valor).trim().replace(/\./g, '').replace(',', '.');
        return parseInt(limpo) || 0;
    }

    function parseCSV(csvText) {
        const linhas = csvText.split(/\r?\n/);
        if (linhas.length < 2) return [];
        const primeira = linhas.find(l => l.trim()) || '';
        const delimitador = primeira.includes(';') && !primeira.includes('","') ? ';' : ',';
        const dados = [];
        let totalIgnorados = 0;
        let col = { data: 0, nome: 2, qtd: 3, itens: 4, inicio: 5, fim: 6 };
        let ultimaData = null;
        for (const linhaBruta of linhas) {
            const linha = linhaBruta.trim();
            if (!linha) continue;
            const colunas = dividirLinhaCSV(linha, delimitador);
            const cab = colunas.map(c => c.toUpperCase());
            if (cab.some(c => c.includes('ESTOQUISTA') || c === 'NOME') && cab.some(c => c.includes('PEDIDO'))) {
                const idx = (termos, padrao) => { const i = cab.findIndex(c => termos.some(t => c.includes(t))); return i >= 0 ? i : padrao; };
                col = {
                    data: idx(['DATA'], 0),
                    nome: idx(['ESTOQUISTA', 'NOME', 'COLABORADOR'], 2),
                    qtd: idx(['PEDIDO'], 3),
                    itens: idx(['ITEM', 'ITENS'], 4),
                    inicio: idx(['INÍCIO', 'INICIO'], 5),
                    fim: idx(['FIM'], 6)
                };
                continue;
            }
            const nome = (colunas[col.nome] || '').trim();
            const qtd = parseNumeroPlanilha(colunas[col.qtd]);
            const itens = parseNumeroPlanilha(colunas[col.itens]);
            if (!nome || nome.toUpperCase() === 'NOME' || nome.toUpperCase().includes('TOTAL') || (qtd <= 0 && itens <= 0)) {
                totalIgnorados++; continue;
            }
            const dataLinha = parseDataPlanilha(colunas[col.data]);
            if (dataLinha) ultimaData = dataLinha;
            const dataObj = dataLinha || ultimaData;
            if (!dataObj) { totalIgnorados++; continue; }
            dados.push({
                data: dataObj,
                nome: nome.toUpperCase(),
                qtd: qtd,
                itens: itens,
                tempo: calcularDiferencaTempo(parseHoraStr(colunas[col.inicio]), parseHoraStr(colunas[col.fim]))
            });
        }
        console.log(`📈 Registros válidos: ${dados.length} | ignorados: ${totalIgnorados}`);
        return dados;
    }

    function parseHoraStr(val) {
        if (!val) return null;
        let horaStr = String(val).trim();
        const regex = /(\d{1,2}):(\d{2})/;
        const match = horaStr.match(regex);
        if (match) {
            let horas = parseInt(match[1]);
            const minutos = parseInt(match[2]);
            if (horas >= 0 && horas <= 23 && minutos >= 0 && minutos <= 59) return (horas * 60) + minutos;
        }
        const numVal = parseFloat(val);
        if (!isNaN(numVal) && numVal > 0 && numVal < 1.5) return Math.round(numVal * 24 * 60);
        return null;
    }
    
    function calcularDiferencaTempo(inicio, fim) {
        if (inicio === null || fim === null) return 0;
        let diff = fim - inicio;
        if (diff < 0) diff = 1440 + diff;
        if (diff > 600) return 0;
        if (diff < 1) return 0;
        return diff;
    }
    
    async function testarPlanilhaUnidade(index) {
        const nomeInput = document.getElementById(`configNome_${index}`);
        const sheetInput = document.getElementById(`configSheet_${index}`);
        const abaInput = document.getElementById(`configAba_${index}`);
        if (nomeInput) unidadesConfig[index].nome = nomeInput.value.toUpperCase();
        if (sheetInput) unidadesConfig[index].sheetId = extrairSheetId(sheetInput.value);
        if (abaInput) unidadesConfig[index].aba = abaInput.value.trim();
        const unidade = unidadesConfig[index];
        if (!unidade) return;
        
        notificar(`🔍 Testando planilha da unidade "${unidade.nome}"...`);
        
        if (!unidade.sheetId || !unidade.aba) {
            notificar(`❌ Cole o link (ou ID) da planilha e o nome da aba primeiro!`, true);
            return;
        }
        
        const dados = await carregarPlanilhaMultiMetodo(unidade.sheetId, unidade.aba);
        
        if (dados.length > 0) {
            const datas = dados.map(d => d.data).sort((a, b) => a - b);
            const fmt = (d) => d.toLocaleDateString('pt-BR');
            notificar(`✅ Planilha OK! ${dados.length} registros (${fmt(datas[0])} a ${fmt(datas[datas.length - 1])}).`, false);
            console.log('Primeiros registros:', dados.slice(0, 5));
        } else {
            notificar(`❌ Nenhum dado encontrado. Verifique se a planilha está pública e as colunas corretas.`, true);
        }
    }
    
    window.testarPlanilhaUnidade = testarPlanilhaUnidade;
    
    window.testarPlanilha = async function() {
        if (!unidadesConfig.length) {
            notificar(`❌ Nenhuma unidade configurada!`, true);
            return;
        }
        for (let i = 0; i < unidadesConfig.length; i++) {
            await testarPlanilhaUnidade(i);
        }
    };
    
    window.saveConfig = async function() {
        for (let i = 0; i < unidadesConfig.length; i++) {
            const nomeInput = document.getElementById(`configNome_${i}`);
            const sheetInput = document.getElementById(`configSheet_${i}`);
            const abaInput = document.getElementById(`configAba_${i}`);
            if (nomeInput) unidadesConfig[i].nome = nomeInput.value.toUpperCase();
            if (sheetInput) unidadesConfig[i].sheetId = extrairSheetId(sheetInput.value);
            if (abaInput) unidadesConfig[i].aba = abaInput.value.trim();
        }
        
        const configParaSalvar = unidadesConfig.filter(u => u.principal || (u.sheetId && u.aba));
        if (db && cpIdAtualLocal) {
            await set(ref(db, `config_planilhas/${cpIdAtualLocal}/unidades`), configParaSalvar);
            notificar(`✅ ${configParaSalvar.length} unidade(s) configurada(s)!`);
        }
        unidadesConfig = configParaSalvar;
        atualizarSelectUnidades();
        window.closeConfigModal();
        await carregarTudo();
    };
    
    window.openConfigModal = function() {
        renderizarConfigModal();
        document.getElementById('modalConfig').classList.add('active');
    };
    
    window.closeConfigModal = function() {
        document.getElementById('modalConfig').classList.remove('active');
    };
    
    function atualizarStatusLoading(msg) {
        const statusEl = document.getElementById('loadingStatus');
        if (statusEl) statusEl.textContent = msg;
    }
    
    function esconderLoading() {
        const overlay = document.getElementById('loadingOverlayModule');
        if (overlay) {
            overlay.style.opacity = '0';
            setTimeout(() => { overlay.classList.add('hidden'); }, 500);
        }
        carregamentoConcluido = true;
    }
    
    function mostrarConfiguracaoVazia() {
        const mainContent = document.getElementById('mainContent');
        mainContent.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-cog"></i>
                <h3 class="text-xl font-bold mb-2">⚠️ Configuração Necessária</h3>
                <p class="text-slate-400 mb-4">Este CP ainda não possui unidades configuradas.</p>
                <button onclick="window.openConfigModal()" class="btn-primary"><i class="fas fa-cog mr-2"></i> CONFIGURAR AGORA</button>
            </div>
        `;
        esconderLoading();
    }
    
    async function carregarTudo() {
        atualizarStatusLoading("Carregando configurações...");
        if (!unidadesConfig.length) { mostrarConfiguracaoVazia(); return; }
        
        atualizarStatusLoading(`Carregando dados de ${unidadesConfig.length} unidade(s)...`);
        
        for (const unidade of unidadesConfig) {
            if (unidade.sheetId && unidade.aba) {
                atualizarStatusLoading(`Lendo planilha: ${unidade.nome}...`);
                const dados = await carregarPlanilhaMultiMetodo(unidade.sheetId, unidade.aba);
                dadosUnidades[unidade.id] = dados;
                
                if (dados.length > 0) {
                    const datas = dados.map(d => d.data).sort((a, b) => a - b);
                    notificar(`✅ ${unidade.nome}: ${dados.length} registros (${datas[0].toLocaleDateString('pt-BR')} a ${datas[datas.length - 1].toLocaleDateString('pt-BR')})`);
                    console.log(`📊 ${unidade.nome}:`, dados.slice(0, 3));
                } else {
                    notificar(`⚠️ ${unidade.nome}: Nenhum dado encontrado. Verifique a planilha.`, true);
                }
            } else {
                dadosUnidades[unidade.id] = [];
                // sem planilha de pedidos: indicadores ficam ocultos, sem aviso
            }
        }
        
        atualizarStatusLoading("Finalizando...");
        setTimeout(() => { esconderLoading(); atualizarUI(); }, 500);
    }
    
    function filtrarPeriodo(dados) {
        const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
        return dados.filter(item => {
            if (!item.data) return false;
            if (filtroAtual === 'hoje') return item.data.toDateString() === hoje.toDateString();
            if (filtroAtual === 'semana') {
                const diaSemana = hoje.getDay();
                let inicioSemana = new Date(hoje);
                if (diaSemana === 0) inicioSemana.setDate(hoje.getDate() - 6);
                else inicioSemana.setDate(hoje.getDate() - (diaSemana - 1));
                inicioSemana.setHours(0, 0, 0, 0);
                const fimSemana = new Date(inicioSemana);
                fimSemana.setDate(inicioSemana.getDate() + 6);
                fimSemana.setHours(23, 59, 59, 999);
                return item.data >= inicioSemana && item.data <= fimSemana;
            }
            if (filtroAtual === 'mes') return item.data.getMonth() === hoje.getMonth() && item.data.getFullYear() === hoje.getFullYear();
            return false;
        });
    }
    
    function processarDados(dados) {
        const grupo = {};
        dados.forEach(d => {
            if (!grupo[d.nome]) grupo[d.nome] = { qtd: 0, tempo: 0, itens: 0 };
            grupo[d.nome].qtd += d.qtd;
            grupo[d.nome].tempo += d.tempo;
            grupo[d.nome].itens += d.itens;
        });
        
        const ranking = Object.entries(grupo).map(([nome, v]) => ({
            nome, qtd: v.qtd, itens: v.itens,
            tempoMedio: (v.qtd > 0 && v.tempo > 0) ? (v.tempo / v.qtd).toFixed(1) : '0',
            mediaItens: (v.qtd > 0) ? (v.itens / v.qtd).toFixed(1) : '0',
            produtividade: (v.tempo > 0 && v.itens > 0) ? ((v.itens / (v.tempo / 60)).toFixed(1)) : '0'
        })).sort((a, b) => b.qtd - a.qtd);
        
        const totalPedidos = dados.reduce((sum, d) => sum + d.qtd, 0);
        const totalItens = dados.reduce((sum, d) => sum + d.itens, 0);
        const totalTempo = dados.reduce((sum, d) => sum + d.tempo, 0);
        const mediaEquipe = ranking.length ? Math.round(totalPedidos / ranking.length) : 0;
        
        return { ranking, totalPedidos, totalItens, totalTempo, mediaEquipe };
    }
    
    // ABA ACOMPANHAMENTO DE ROTAS (tempo real, sincronizado da Plataforma Logística)
    let abaOperacaoAtual = 'operacao';
    let rotasDados = [];
    let rotasAtualizadoEm = null;
    let rotasCarregadas = false;
    let rotasPeriodo = 'hoje';
    let rotasBusca = '';
    const rotasAbertas = new Set();
    window.toggleRotaCard = function(chave) { rotasAbertas.has(chave) ? rotasAbertas.delete(chave) : rotasAbertas.add(chave); renderRotasLista(); };
    function detalhePedidosHtml(titulo, itens, cor) {
        if (!itens || !itens.length) return '';
        return `<div style="margin-top:10px;"><div style="font-weight:800;color:${cor};font-size:.82rem;">${titulo} (${itens.length})</div>` +
            itens.map(i => `<div class="rota-pedido"><span><b>${escapeHtml(i.cliente || 'Cliente')}</b>${i.bairro ? ` · ${escapeHtml(i.bairro)}` : ''}</span><span class="rota-detalhe">${escapeHtml(i.pedido || '')}${i.status ? ` · ${escapeHtml(i.status)}` : ''}</span></div>`).join('') + `</div>`;
    }

    window.escolherModoOperacao = function(aba) {
        document.getElementById('escolhaOperacao').style.display = 'none';
        document.getElementById('abasOperacao').style.display = '';
        window.setAbaOperacao(aba);
    };

    // Abertura direta pelo card Rotas de hoje (#acompanhamento)
    if (location.hash === '#acompanhamento') {
        let tentAcomp = 0;
        const vigiaAcomp = setInterval(() => {
            const esc = document.getElementById('escolhaOperacao');
            if (esc && esc.style.display !== 'none' && document.getElementById('dashboardContent').style.display === 'block') {
                window.escolherModoOperacao('rotas');
            }
            if (++tentAcomp > 20) clearInterval(vigiaAcomp);
        }, 500);
    }

    window.setAbaOperacao = async function(aba) {
        abaOperacaoAtual = aba;
        document.getElementById('abaOperacao').classList.toggle('active', aba === 'operacao');
        document.getElementById('abaRotas').classList.toggle('active', aba === 'rotas');
        document.getElementById('mainContent').style.display = aba === 'operacao' ? '' : 'none';
        const filtros = document.getElementById('filtrosOperacao'); if (filtros) filtros.style.display = aba === 'operacao' ? '' : 'none';
        document.getElementById('rotasContent').style.display = aba === 'rotas' ? '' : 'none';
        if (aba === 'rotas' && !rotasCarregadas) await carregarRotas();
        if (aba === 'operacao' && !window.__operacaoCarregada) { window.__operacaoCarregada = true; await carregarProdutosBase(); carregarFotosLocal(); await carregarTudo(); }
    };

    // Recebe a sincronização feita pela Ferramenta a partir da Plataforma Logística
    let importandoRotas = false;
    async function importarSincronizacaoRotas() {
        if (importandoRotas) return;
        if (!location.hash.startsWith('#sincronizar-rotas=')) return;
        importandoRotas = true;
        const marcador = '#sincronizar-rotas=';
        if (!location.hash.startsWith(marcador)) return;
        try {
            const json = decodeURIComponent(escape(atob(decodeURIComponent(location.hash.slice(marcador.length)))));
            const dados = JSON.parse(json);
            if (dados && Array.isArray(dados.rotas)) {
                let gravou = false;
                for (let tent = 0; tent < 3 && !gravou; tent++) {
                    try { await set(ref(db, `cps/${cpIdAtualLocal}/rotas_acompanhamento`), dados); gravou = true; }
                    catch (e2) { console.error(e2); await new Promise(r => setTimeout(r, 1500)); }
                }
                if (!gravou) throw new Error('acompanhamento');
                const diaHist = (dados.rotas[0]?.data || '').split('/').reverse().join('-');
                if (/^\d{4}-\d{2}-\d{2}$/.test(diaHist)) {
                    await set(ref(db, `cps/${cpIdAtualLocal}/rotas_historico/${diaHist}`), dados);
                    for (const r of dados.rotas) {
                        await push(ref(db, `cps/${cpIdAtualLocal}/rotas_rastreio/${diaHist}/${r.id}`),
                            { t: dados.atualizadoEm || new Date().toISOString(), entregues: r.entregues || 0, faltam: r.faltam || 0, falhas: r.falhas || 0, total: r.total || 0, motorista: r.motorista || '', cidade: r.cidade || '' });
                    }
                }
                notificar(`✅ Rotas sincronizadas: ${dados.rotas.length} rota(s)`);
            }
        } catch (e) {
            console.error(e);
            notificar('❌ Falha ao importar a sincronização das rotas', true);
        }
        history.replaceState(null, '', location.pathname + location.search);
        importandoRotas = false;
    }

    let rotasOuvindo = false;
    let rotasVisao = 'hoje';
    let historicoPeriodo = 7;
    let historicoDados = null;
    async function carregarRotas() {
        const container = document.getElementById('rotasContent');
        if (!rotasCarregadas) container.innerHTML = '<div class="empty-state"><i class="fas fa-route"></i><p>Carregando acompanhamento...</p></div>';
        if (rotasOuvindo) return;
        rotasOuvindo = true;
        // Tempo real: qualquer sincronização nova atualiza a tela sem recarregar
        onValue(ref(db, `cps/${cpIdAtualLocal}/rotas_acompanhamento`), (snap) => {
            const dados = snap.val() || {};
            rotasAtualizadoEm = dados.atualizadoEm || null;
            rotasDados = (dados.rotas || []).map(r => ({ ...r, dataObj: parseDataPlanilha(r.data) })).filter(r => r.dataObj);
            const primeira = !rotasCarregadas;
            rotasCarregadas = true;
            if (primeira || !document.getElementById('rotasLista')) renderRotas();
            else {
                const info = document.getElementById('rotasAtualizadoInfo');
                if (info && rotasAtualizadoEm) info.innerHTML = `<i class="fas fa-satellite-dish"></i> Atualizado da Plataforma Logística em ${new Date(rotasAtualizadoEm).toLocaleString('pt-BR')} · sincronização automática a cada 15 minutos`;
                renderRotasLista();
            }
        }, (e) => { console.error(e); rotasCarregadas = true; renderRotas(); });
    }
    window.atualizarRotas = function() { if (rotasCarregadas) renderRotas(); else carregarRotas(); };
    window.setPeriodoRotas = function(periodo) { rotasPeriodo = periodo; renderRotas(); };
    window.buscarRotas = function(valor) { rotasBusca = valor; renderRotasLista(); };

    function rotasFiltradas() {
        const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
        const amanha = new Date(hoje); amanha.setDate(hoje.getDate() + 1);
        const busca = rotasBusca.toUpperCase().trim();
        return rotasDados
            .filter(r => {
                const d = new Date(r.dataObj); d.setHours(0, 0, 0, 0);
                if (rotasPeriodo === 'hoje') return d.getTime() === hoje.getTime();
                if (rotasPeriodo === 'amanha') return d.getTime() === amanha.getTime();
                if (rotasPeriodo === 'aberto') return !(r.status || '').toUpperCase().startsWith('FINALIZADA') && !(r.status || '').toUpperCase().startsWith('FECHADA');
                const fim = new Date(hoje); fim.setDate(hoje.getDate() + 6);
                return d >= hoje && d <= fim;
            })
            .filter(r => !busca || `${r.cidade} ${r.motorista} ${r.id} ${r.status}`.toUpperCase().includes(busca))
            .sort((a, b) => a.dataObj - b.dataObj || String(a.cidade).localeCompare(String(b.cidade)));
    }

    function corStatusRota(status) {
        const s = (status || '').toUpperCase();
        if (s.includes('COM FALHA')) return 'background:#fee2e2;color:#b91c1c;';
        if (s.startsWith('FINALIZADA')) return 'background:#dcfce7;color:#15803d;';
        if (s.includes('TRÂNSITO') || s.includes('TRANSITO')) return 'background:#ede9fe;color:#6d28d9;';
        if (s.includes('AGUARDANDO')) return 'background:#fce7f3;color:#be185d;';
        if (s.includes('EXECUÇÃO') || s.includes('EXECUCAO')) return 'background:#fef9c3;color:#a16207;';
        if (s.startsWith('FECHADA')) return 'background:#e2e8f0;color:#475569;';
        return 'background:#e0e7ff;color:#3730a3;';
    }

    function renderRotas() {
        const container = document.getElementById('rotasContent');
        if (!container) return;
        const atualizado = rotasAtualizadoEm
            ? `Atualizado da Plataforma Logística em ${new Date(rotasAtualizadoEm).toLocaleString('pt-BR')} · sincronização automática a cada 15 minutos`
            : 'Aguardando a primeira sincronização da Plataforma Logística (automática a cada 15 minutos)';
        container.innerHTML = `
            <div class="card" style="padding:20px;">
                <div class="rotas-toolbar">
                    <input type="text" class="config-field" style="flex:1;min-width:180px;" placeholder="Filtrar por cidade, motorista, rota ou status" value="${escapeHtml(rotasBusca)}" oninput="window.buscarRotas(this.value)">
                    <button class="filter-btn ${rotasVisao === 'hoje' ? 'active' : ''}" onclick="window.setVisaoRotas('hoje')">HOJE</button>
                    <button class="filter-btn ${rotasVisao === 'desempenho' ? 'active' : ''}" data-permissao="operacao.desempenho" onclick="window.setVisaoRotas('desempenho')"><i class="fas fa-trophy"></i> DESEMPENHO</button>
                    <button class="filter-btn ${rotasVisao === 'historico' ? 'active' : ''}" data-permissao="operacao.historico" onclick="window.setVisaoRotas('historico')"><i class="fas fa-chart-column"></i> HISTÓRICO</button>
                    <button class="filter-btn" onclick="window.atualizarRotas()"><i class="fas fa-rotate"></i> ATUALIZAR</button>
                </div>
                <p id="rotasAtualizadoInfo" style="color:#64748b;font-size:.8rem;margin-bottom:14px;"><i class="fas fa-satellite-dish"></i> ${atualizado}</p>
                <div id="rotasLista"></div>
            </div>`;
        if (rotasVisao === 'historico') renderHistorico(); else if (rotasVisao === 'desempenho') renderDesempenho(); else renderRotasLista();
    }

    window.setVisaoRotas = function(v) { rotasVisao = v; renderRotas(); };
    window.setHistoricoPeriodo = function(d) { historicoPeriodo = d; renderHistorico(); };

    async function renderHistorico() {
        const lista = document.getElementById('rotasLista');
        if (!lista) return;
        lista.innerHTML = '<div class="empty-state"><i class="fas fa-chart-column"></i><p>Carregando histórico...</p></div>';
        // So o periodo pedido e nunca datas futuras: rotas em preparacao
        // (amanha em diante) tambem ficam em rotas_historico/<data> e nao
        // podem entrar no historico nem virar o "resumo do ultimo dia".
        const hojeStr = new Date().toLocaleDateString('en-CA');
        const limiteStr = new Date(Date.now() - (historicoPeriodo - 1) * 86400000).toLocaleDateString('en-CA');
        try {
            const snap = await get(query(ref(db, `cps/${cpIdAtualLocal}/rotas_historico`), orderByKey(), startAt(limiteStr), endAt(hojeStr)));
            historicoDados = snap.val() || {};
        } catch (e) { console.error(e); historicoDados = {}; }
        const dias = Object.keys(historicoDados).filter(d => d <= hojeStr).sort().reverse();
        if (!dias.length) { lista.innerHTML = '<div class="empty-state"><i class="fas fa-chart-column"></i><p>Histórico começa a ser guardado a partir da próxima sincronização</p></div>'; return; }
        const limite = new Date(); limite.setDate(limite.getDate() - (historicoPeriodo - 1)); limite.setHours(0,0,0,0);
        const noPeriodo = dias.filter(d => new Date(d + 'T12:00:00') >= limite);
        const porMotorista = {}, porCidade = {};
        let totPed = 0, totEnt = 0, totFal = 0;
        const soma = (obj, chave, r) => { obj[chave] = obj[chave] || { rotas: 0, total: 0, entregues: 0, falhas: 0 }; obj[chave].rotas++; obj[chave].total += r.total || 0; obj[chave].entregues += r.entregues || 0; obj[chave].falhas += r.falhas || 0; };
        noPeriodo.forEach(d => (historicoDados[d].rotas || []).forEach(r => { soma(porMotorista, r.motorista || '—', r); soma(porCidade, r.cidade || '—', r); totPed += r.total || 0; totEnt += r.entregues || 0; totFal += r.falhas || 0; }));
        const pct = totPed ? Math.round(totEnt / totPed * 100) : 0;
        const tabela = (titulo, obj) => `<h4 style="margin:16px 0 8px;">${titulo}</h4>` + Object.entries(obj).sort((a,b) => b[1].total - a[1].total).map(([nome, v]) => `<div class="rota-item" style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;"><strong>${escapeHtml(nome)}</strong><span>${v.rotas} rota(s) · ${v.entregues}/${v.total} entregues (${v.total ? Math.round(v.entregues / v.total * 100) : 0}%) · <span style="color:#dc2626;">${v.falhas} falha(s)</span></span></div>`).join('');
        const ultimo = historicoDados[dias[0]];
        const resumoDia = (ultimo.rotas || []).map(r => `<div class="rota-item" style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;"><strong>${escapeHtml(r.cidade)}</strong><span>${escapeHtml(r.motorista)} · ${r.entregues}/${r.total} · ${r.falhas} falha(s) · ${escapeHtml(r.status || '')}</span></div>`).join('');
        lista.innerHTML = `
            <div style="display:flex;gap:8px;margin-bottom:12px;">
                <button class="filter-btn ${historicoPeriodo === 7 ? 'active' : ''}" onclick="window.setHistoricoPeriodo(7)">7 DIAS</button>
                <button class="filter-btn ${historicoPeriodo === 30 ? 'active' : ''}" onclick="window.setHistoricoPeriodo(30)">30 DIAS</button>
            </div>
            <div class="stats-grid">
                <div class="stat-card"><div class="stat-label">PEDIDOS</div><div class="stat-value">${totPed}</div></div>
                <div class="stat-card"><div class="stat-label">ENTREGUES</div><div class="stat-value">${totEnt}</div></div>
                <div class="stat-card"><div class="stat-label">FALHAS</div><div class="stat-value">${totFal}</div></div>
                <div class="stat-card"><div class="stat-label">% ENTREGUE</div><div class="stat-value">${pct}%</div></div>
            </div>
            <h4 style="margin:16px 0 8px;">Por dia</h4>
            ${noPeriodo.map(d => { const rs = historicoDados[d].rotas || []; const tp = rs.reduce((a,r)=>a+(r.total||0),0), te = rs.reduce((a,r)=>a+(r.entregues||0),0), tf = rs.reduce((a,r)=>a+(r.falhas||0),0); return `<div class="rota-item" style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;"><strong>${d.split('-').reverse().join('/')}</strong><span>${rs.length} rota(s) · ${te}/${tp} entregues (${tp?Math.round(te/tp*100):0}%) · <span style="color:#dc2626;">${tf} falha(s)</span></span></div>`; }).join('')}
            ${tabela('Por motorista', porMotorista)}
            ${tabela('Por cidade', porCidade)}
            <h4 style="margin:16px 0 8px;">Resumo do último dia (${dias[0].split('-').reverse().join('/')})</h4>
            ${resumoDia}`;
    }



    window.setDesempenhoPeriodo = function(d) { historicoPeriodo = d; renderDesempenho(); };

    // Ritmo de uma rota a partir dos retratos do rastreio: entregas na ultima hora
    function ritmoDosPontos(pontos, agora) {
        let entregasHora = 0, ultimaEntrega = null, primeiraEntrega = null;
        const ord = [...pontos].sort((a,b) => String(a.t).localeCompare(String(b.t)));
        for (let i = 1; i < ord.length; i++) {
            const dif = (ord[i].entregues || 0) - (ord[i-1].entregues || 0);
            if (dif > 0) {
                if (!primeiraEntrega) primeiraEntrega = ord[i].t;
                ultimaEntrega = ord[i].t;
                if (agora - new Date(ord[i].t).getTime() <= 3600000) entregasHora += dif;
            }
        }
        // Sem entrega na ultima hora mas com historico no dia: ritmo medio do dia
        let ritmoMedio = 0;
        if (primeiraEntrega && ultimaEntrega && ultimaEntrega !== primeiraEntrega) {
            const horas = (new Date(ultimaEntrega) - new Date(primeiraEntrega)) / 3600000;
            const totalEnt = Math.max(...ord.map(x => x.entregues || 0));
            if (horas > 0.25) ritmoMedio = totalEnt / horas;
        }
        return { ritmo: entregasHora || Math.round(ritmoMedio), ultimaEntrega };
    }
    function fmtTempoRestante(horas) {
        if (!isFinite(horas) || horas < 0) return '—';
        const min = Math.round(horas * 60);
        if (min < 60) return min + ' min';
        return Math.floor(min / 60) + 'h' + String(min % 60).padStart(2, '0');
    }
    function fmtHora(ts) { return new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }

    async function renderDesempenho() {
        const lista = document.getElementById('rotasLista');
        if (!lista) return;
        lista.innerHTML = '<div class="empty-state"><i class="fas fa-trophy"></i><p>Carregando desempenho...</p></div>';
        const hojeStr = new Date().toLocaleDateString('en-CA');
        const limiteStr = new Date(Date.now() - (historicoPeriodo - 1) * 86400000).toLocaleDateString('en-CA');
        let historico = {}, rastreio = {};
        try {
            const snap = await get(query(ref(db, `cps/${cpIdAtualLocal}/rotas_historico`), orderByKey(), startAt(limiteStr), endAt(hojeStr)));
            historico = snap.val() || {};
        } catch (e) { console.error(e); }
        try {
            const snap = await get(ref(db, `cps/${cpIdAtualLocal}/rotas_rastreio/${hojeStr}`));
            rastreio = snap.val() || {};
        } catch (e) { console.error(e); }
        const agora = Date.now();
        const rotasHoje = rotasFiltradas();

        // --- Tempo pra concluir cada rota de hoje ---
        const previsoes = rotasHoje.map(r => {
            const pontos = Object.values(rastreio[r.id] || {});
            const { ritmo, ultimaEntrega } = ritmoDosPontos(pontos, agora);
            const faltam = Number(r.faltam) || 0;
            const horas = (faltam > 0 && ritmo > 0) ? faltam / ritmo : null;
            const fim = horas !== null ? agora + horas * 3600000 : null;
            const paradoMin = ultimaEntrega ? Math.round((agora - new Date(ultimaEntrega).getTime()) / 60000) : null;
            return { r, ritmo, faltam, horas, fim, ultimaEntrega, paradoMin };
        }).sort((a,b) => (a.fim ?? Infinity) - (b.fim ?? Infinity));
        const emAndamento = previsoes.filter(x => x.faltam > 0);
        const ritmoGeral = previsoes.reduce((s,x) => s + x.ritmo, 0);
        const faltamGeral = previsoes.reduce((s,x) => s + x.faltam, 0);
        const fimGeral = emAndamento.reduce((m,x) => x.fim && x.fim > m ? x.fim : m, 0);
        const paradas = emAndamento.filter(x => x.paradoMin !== null && x.paradoMin >= 45);

        const cardTempo = (x) => `<div class="metric-card rota-card-clicavel" style="border-left-color:#16a34a;">
            <div class="metric-label">${escapeHtml(x.r.cidade)} · ${escapeHtml(x.r.motorista || '')}</div>
            <div class="metric-value">${x.faltam === 0 ? 'Concluída 🎉' : (x.horas !== null ? fmtTempoRestante(x.horas) : 'começando agora')}</div>
            <div class="rota-detalhe">faltam ${x.faltam} · entregou ${x.ritmo} na última hora${x.fim ? ` · deve terminar umas <strong>${fmtHora(x.fim)}</strong>` : ''}</div>
            <div class="rota-detalhe">${escapeHtml(x.r.status || '')}${x.ultimaEntrega ? ` · última entrega por volta das ${fmtHora(x.ultimaEntrega)}` : ''}</div>
            ${x.paradoMin !== null && x.paradoMin >= 45 && x.faltam > 0 ? `<div class="rota-falha">⚠️ sem entregar há ${x.paradoMin} min</div>` : ''}
        </div>`;

        // --- Desempenho dos motoristas no periodo ---
        const porMotorista = {}, porCidade = {}, motivos = {};
        let totPed = 0, totEnt = 0, totFal = 0;
        Object.keys(historico).filter(d => d < hojeStr).forEach(d => {
            (historico[d].rotas || []).forEach(r => {
                const nome = (r.motorista || 'Sem motorista').trim();
                const m = porMotorista[nome] = porMotorista[nome] || { rotas: 0, total: 0, entregues: 0, falhas: 0, dias: new Set() };
                m.rotas++; m.total += r.total || 0; m.entregues += r.entregues || 0; m.falhas += r.falhas || 0; m.dias.add(d);
                const c = porCidade[r.cidade] = porCidade[r.cidade] || { rotas: 0, total: 0, entregues: 0, falhas: 0 };
                c.rotas++; c.total += r.total || 0; c.entregues += r.entregues || 0; c.falhas += r.falhas || 0;
                (r.falhasDetalhe || []).forEach(f => { const k = (f.status || 'Sem motivo').trim(); motivos[k] = (motivos[k] || 0) + 1; });
                totPed += r.total || 0; totEnt += r.entregues || 0; totFal += r.falhas || 0;
            });
        });
        const hojeMot = {};
        previsoes.forEach(x => {
            const nome = (x.r.motorista || 'Sem motorista').trim();
            const h = hojeMot[nome] = hojeMot[nome] || { faltam: 0, ritmo: 0, fim: 0 };
            h.faltam += x.faltam; h.ritmo += x.ritmo; if (x.fim && x.fim > h.fim) h.fim = x.fim;
        });
        const ranking = Object.entries(porMotorista)
            .map(([nome, m]) => ({ nome, ...m, pct: m.total ? Math.round(m.entregues / m.total * 100) : 0 }))
            .sort((a,b) => b.pct - a.pct || b.entregues - a.entregues);
        const medalha = ['🥇','🥈','🥉'];
        const cardMotorista = (m, i) => {
            const h = hojeMot[m.nome];
            return `<div class="metric-card" style="border-left-color:#16a34a;">
            <div class="metric-label">${medalha[i] || '🚚'} ${escapeHtml(m.nome)}</div>
            <div class="metric-value">${m.pct}% entregue</div>
            <div class="progress-bar" style="margin:8px 0;"><div class="progress-fill" style="width:${m.pct}%;"></div></div>
            <div class="rota-detalhe">${m.entregues}/${m.total} pedidos · ${m.rotas} rota(s) em ${m.dias.size} dia(s) · média ${m.rotas ? Math.round(m.total / m.rotas) : 0} pedidos/rota</div>
            <div class="rota-detalhe">${m.falhas ? `<span class="rota-falha">${m.falhas} falha(s)</span>` : 'sem falhas 🎉'}${h ? ` · hoje: faltam ${h.faltam} · entregou ${h.ritmo} na última hora${h.fim ? ` · deve terminar umas <strong>${fmtHora(h.fim)}</strong>` : ''}` : ''}</div>
        </div>`; };
        const topCidades = Object.entries(porCidade).filter(([,c]) => c.falhas > 0)
            .sort((a,b) => b[1].falhas - a[1].falhas).slice(0, 5);
        const topMotivos = Object.entries(motivos).sort((a,b) => b[1] - a[1]).slice(0, 5);
        const pctGeral = totPed ? Math.round(totEnt / totPed * 100) : 0;

        lista.innerHTML = `
            <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
                <button class="filter-btn ${historicoPeriodo === 7 ? 'active' : ''}" onclick="window.setDesempenhoPeriodo(7)">7 DIAS</button>
                <button class="filter-btn ${historicoPeriodo === 30 ? 'active' : ''}" onclick="window.setDesempenhoPeriodo(30)">30 DIAS</button>
            </div>
            <div class="rotas-resumo">
                <div class="metric-card"><div class="metric-label">FALTAM HOJE</div><div class="metric-value">${faltamGeral}</div></div>
                <div class="metric-card"><div class="metric-label">ENTREGAS NA ÚLTIMA HORA</div><div class="metric-value">${ritmoGeral}</div></div>
                <div class="metric-card"><div class="metric-label">TODAS TERMINAM ~</div><div class="metric-value">${faltamGeral === 0 ? '🎉' : (fimGeral ? fmtHora(fimGeral) : '—')}</div></div>
                <div class="metric-card"><div class="metric-label">ROTAS PARADAS</div><div class="metric-value">${paradas.length}</div></div>
                <div class="metric-card"><div class="metric-label">% ENTREGUE (${historicoPeriodo}D)</div><div class="metric-value">${pctGeral}%</div></div>
                <div class="metric-card"><div class="metric-label">FALHAS (${historicoPeriodo}D)</div><div class="metric-value">${totFal}</div></div>
            </div>
            <div class="rota-dia">⏱️ Tempo pra concluir cada rota (hoje)</div>
            <div class="rotas-motoristas">${previsoes.map(cardTempo).join('') || '<p class="rota-detalhe">Nenhuma rota hoje ainda.</p>'}</div>
            <div class="rota-dia">🏆 Desempenho dos motoristas (${historicoPeriodo} dias)</div>
            <div class="rotas-motoristas">${ranking.map(cardMotorista).join('') || '<p class="rota-detalhe">Sem histórico ainda — começa a contar a partir das sincronizações.</p>'}</div>
            ${topCidades.length ? `<div class="rota-dia">📍 Cidades com mais falhas (${historicoPeriodo} dias)</div>` +
                topCidades.map(([nome, c]) => `<div class="rota-item"><strong>${escapeHtml(nome)}</strong><span><span class="rota-falha">${c.falhas} falha(s)</span> · ${c.entregues}/${c.total} entregues (${c.total ? Math.round(c.entregues / c.total * 100) : 0}%) · ${c.rotas} rota(s)</span></div>`).join('') : ''}
            ${topMotivos.length ? `<div class="rota-dia">⚠️ Motivos de falha (${historicoPeriodo} dias)</div>` +
                topMotivos.map(([motivo, n]) => `<div class="rota-item"><strong>${escapeHtml(motivo)}</strong><span>${n}x</span></div>`).join('') : ''}`;
    }

    async function renderRastreio(rotas) {
        const box = document.getElementById('rastreioMotoristas');
        if (!box) return;
        const hoje = new Date().toLocaleDateString('en-CA');
        let rastreio = {};
        try { const snap = await get(ref(db, `cps/${cpIdAtualLocal}/rotas_rastreio/${hoje}`)); rastreio = snap.val() || {}; } catch (e) { console.error(e); }
        const porMotorista = {};
        for (const r of rotas) {
            const nome = (r.motorista || 'Sem motorista').trim();
            porMotorista[nome] = porMotorista[nome] || { faltam: 0, pontos: [] };
            porMotorista[nome].faltam += Number(r.faltam) || 0;
            const pontos = Object.values(rastreio[r.id] || {}).sort((a,b) => a.t.localeCompare(b.t));
            porMotorista[nome].rotasPontos = porMotorista[nome].rotasPontos || [];
            porMotorista[nome].rotasPontos.push(pontos);
        }
        const agora = Date.now();
        box.innerHTML = Object.entries(porMotorista).map(([nome, m]) => {
            // ritmo e ultima entrega POR ROTA (nao misturar retratos de rotas diferentes)
            let entregasHora = 0, ultimaEntrega = null;
            for (const pontos of (m.rotasPontos || [])) {
                for (let i = 1; i < pontos.length; i++) {
                    const dif = (pontos[i].entregues || 0) - (pontos[i-1].entregues || 0);
                    if (dif > 0) {
                        if (!ultimaEntrega || pontos[i].t > ultimaEntrega) ultimaEntrega = pontos[i].t;
                        if (agora - new Date(pontos[i].t).getTime() <= 3600000) entregasHora += dif;
                    }
                }
            }
            const ritmo = entregasHora; // entregas/hora na ultima hora
            let previsao = '—';
            if (m.faltam === 0) previsao = 'concluído 🎉';
            else if (ritmo > 0) {
                const fim = new Date(agora + (m.faltam / ritmo) * 3600000);
                previsao = fim.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            }
            const paradoMin = ultimaEntrega ? Math.round((agora - new Date(ultimaEntrega).getTime()) / 60000) : null;
            const alerta = (m.faltam > 0 && paradoMin !== null && paradoMin >= 45)
                ? `<span style="color:#dc2626;font-weight:700;">⚠️ sem entregar há ${paradoMin} min</span>` : '';
            return `<div class="rota-item" style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                <strong>${escapeHtml(nome)}</strong>
                <span>entregou <strong>${ritmo} na última hora</strong> · faltam ${m.faltam} · deve terminar umas <strong>${previsao}</strong>${ultimaEntrega ? ` · última entrega por volta das ${new Date(ultimaEntrega).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}` : ''} ${alerta}</span>
            </div>`;
        }).join('') || '<p style="color:#64748b;font-size:.85rem;">Rastreio começa a partir da próxima sincronização.</p>';
    }

    function renderRotasLista() {
        const lista = document.getElementById('rotasLista');
        if (!lista) return;
        const rotas = rotasFiltradas();
        if (!rotas.length) {
            lista.innerHTML = '<div class="empty-state"><i class="fas fa-route"></i><p>Nenhuma rota hoje ainda</p></div>';
            return;
        }
        const soma = (campo) => rotas.reduce((s, r) => s + (Number(r[campo]) || 0), 0);
        const total = soma('total'), entregues = soma('entregues'), faltam = soma('faltam'), falhas = soma('falhas');
        const perc = total ? Math.round(entregues / total * 100) : 0;
        const cartoes = [
            ['ROTAS', rotas.length, '#4f46e5'], ['PEDIDOS', total, '#0891b2'], ['ENTREGUES', entregues, '#16a34a'],
            ['FALTAM', faltam, '#f59e0b'], ['FALHAS', falhas, '#dc2626'], ['% ENTREGUE', perc + '%', '#7c3aed']
        ];
        let html = `<div class="rotas-resumo">${cartoes.map(([rotulo, valor, cor]) =>
            `<div class="metric-card" style="border-left-color:${cor};"><div class="metric-label">${rotulo}</div><div class="metric-value">${valor}</div></div>`).join('')}</div>`;
        html += `<div class="rota-dia">Como cada motorista está indo</div><div id="rastreioMotoristas"><p style="color:#64748b;font-size:.85rem;">Carregando...</p></div>`;
        setTimeout(() => renderRastreio(rotas), 0);
        // Dash por motorista (rotas do dia)
        const porMotorista = {};
        for (const r of rotas) {
            const nome = (r.motorista || 'Sem motorista').trim();
            if (!porMotorista[nome]) porMotorista[nome] = { rotas: 0, cidades: [], total: 0, entregues: 0, faltam: 0, falhas: 0 };
            const m = porMotorista[nome];
            m.rotas++; m.cidades.push(r.cidade);
            m.total += Number(r.total) || 0; m.entregues += Number(r.entregues) || 0;
            m.faltam += Number(r.faltam) || 0; m.falhas += Number(r.falhas) || 0;
        }
        html += `<div class="rota-dia">Rotas de hoje</div><div class="rotas-motoristas">` +
            Object.entries(porMotorista).map(([nome, m]) => {
                const percM = m.total ? Math.round(m.entregues / m.total * 100) : 0;
                const chaveM = 'motorista-' + nome;
                const abertaM = rotasAbertas.has(chaveM);
                const faltamM = rotas.filter(r => (r.motorista || 'Sem motorista').trim() === nome).flatMap(r => (r.faltamDetalhe || []).map(i => ({ ...i, cliente: `${i.cliente || 'Cliente'} (${r.cidade})` })));
                const falhasM = rotas.filter(r => (r.motorista || 'Sem motorista').trim() === nome).flatMap(r => (r.falhasDetalhe || []).map(i => ({ ...i, cliente: `${i.cliente || 'Cliente'} (${r.cidade})` })));
                return `<div class="metric-card rota-card-clicavel" style="border-left-color:#4f46e5;" onclick="window.toggleRotaCard('${chaveM.replace(/'/g, "\\'")}')">
                    <div class="metric-label">${escapeHtml(nome)}</div>
                    <div class="metric-value">${percM}%</div>
                    <div class="rota-detalhe">${m.rotas} rota(s) · ${escapeHtml(m.cidades.join(', '))}</div>
                    <div class="rota-detalhe"><b>${m.entregues}/${m.total}</b> entregues · faltam <b>${m.faltam}</b>${m.falhas ? ` · <span class="rota-falha">${m.falhas} falha(s)</span>` : ''}</div>
                    <div class="progress-bar" style="margin-top:8px;"><div class="progress-fill" style="width:${percM}%;background:#16a34a;"></div></div>
                    <div class="rota-detalhe" style="margin-top:6px;">${abertaM ? '▲ fechar' : '▼ ver as falhas'}</div>
                    ${abertaM ? (detalhePedidosHtml('Falhas', falhasM, '#b91c1c') || '<div class="rota-detalhe" style="margin-top:8px;">Sem falhas 🎉</div>') : ''}
                </div>`;
            }).join('') + `</div><div class="rota-dia">Rotas de hoje</div>`;
        html += '<div class="rotas-grade">';
        for (const r of rotas) {
            const percRota = r.total ? Math.round((Number(r.entregues) || 0) / r.total * 100) : 0;
            const chaveR = 'rota-' + (r.id || r.cidade);
            const abertaR = rotasAbertas.has(chaveR);
            const statusR = (r.status || '').toUpperCase();
            const classeRota = statusR.includes('COM SUCESSO') ? 'rota-sucesso' : (statusR.includes('PEND') || statusR.includes('FALHA') || r.falhas > 0 && statusR.includes('CONCLU')) ? 'rota-falha-card' : '';
            html += `<div class="rota-item rota-card-clicavel ${classeRota}" onclick="window.toggleRotaCard('${chaveR}')">
                <div style="flex:1;min-width:220px;">
                    <span class="rota-cidade">${escapeHtml(r.cidade)}</span>
                    <div class="rota-detalhe">${escapeHtml(r.motorista || '')}${r.id ? ` · Rota ${escapeHtml(r.id)}` : ''}</div>
                    ${r.status ? `<span class="rota-status" style="${corStatusRota(r.status)}">${escapeHtml(r.status)}</span>` : ''}
                    <div class="progress-bar" style="margin-top:10px;"><div class="progress-fill" style="width:${percRota}%;background:#16a34a;"></div></div>
                </div>
                <div class="rota-numeros">
                    ${Number(r.entregues) || 0}/${Number(r.total) || 0} entregues (${percRota}%)
                    <div style="color:#b45309;">Faltam ${Number(r.faltam) || 0}</div>
                    ${r.falhas ? `<div class="rota-falha">${r.falhas} falha(s)</div>` : ''}
                    <div class="rota-detalhe">${abertaR ? '▲ fechar' : '▼ ver as falhas'}</div>
                </div>
                ${abertaR ? `<div style="flex-basis:100%;">${detalhePedidosHtml('Falhas', r.falhasDetalhe, '#b91c1c')}${!(r.falhasDetalhe || []).length ? '<div class="rota-detalhe" style="margin-top:8px;">Sem falhas 🎉</div>' : ''}</div>` : ''}
            </div>`;
        }
        html += '</div>';
        lista.innerHTML = html;
    }

    function atualizarUI() {
        const mainContent = document.getElementById('mainContent');
        
        if (modoAtual === 'COMPARE') {
            if (unidadesConfig.length < 2) {
                modoAtual = unidadesConfig[0]?.id || null;
                if (modoAtual) { atualizarUI(); return; }
                mainContent.innerHTML = `<div class="empty-state"><i class="fas fa-chart-line"></i><h3 class="text-xl font-bold mb-2">Nenhuma unidade configurada</h3><button onclick="window.openConfigModal()" class="btn-primary mt-4"><i class="fas fa-plus mr-2"></i> ADICIONAR UNIDADE</button></div>`;
                return;
            }
            
            mainContent.innerHTML = `
                <div class="grid-compare" id="compareMetrics"></div>
                <div class="grid-charts">
                    <div class="card"><div class="card-header"><i class="fas fa-chart-pie mr-1"></i> COMPARAÇÃO POR UNIDADE</div><div class="p-2"><canvas id="chartPizza" style="max-height: 130px;"></canvas><div id="pizzaLegend" class="chart-legend"></div></div></div>
                    <div class="card"><div class="card-header"><i class="fas fa-trophy mr-1"></i> PÓDIO GERAL</div><div id="podiumContainer" class="podium"></div></div>
                    <div class="card"><div class="card-header"><i class="fas fa-gauge-high mr-1"></i> EFICIÊNCIA (min/ped)</div><div class="p-2"><canvas id="chartTempo" style="max-height: 130px;"></canvas><div id="tempoLegend" class="chart-legend"></div></div></div>
                </div>
                <div class="grid-performance">
                    <div class="card"><div class="card-header"><i class="fas fa-medal mr-1"></i> RANKING GERAL</div><div class="scroll-area"><table class="ranking-table"><thead><tr><th>#</th><th>COLABORADOR</th><th class="text-center">PED</th><th class="text-center">ITENS</th><th class="text-center">MÉDIA</th><th class="text-center">MIN/PED</th><th class="text-center">STATUS</th></tr></thead><tbody id="rankingBody"></tbody></table></div></div>
                    <div id="stockCard" class="card"></div>
                </div>
            `;
            renderizarComparativo();
        } else {
            const unidade = unidadesConfig.find(u => u.id === modoAtual);
            if (!unidade) { modoAtual = 'COMPARE'; atualizarUI(); return; }
            const dados = dadosUnidades[modoAtual] || [];
            const avisoAguardando = (!unidade.sheetId || !unidade.aba)
                ? `<div class="empty-state" style="margin-bottom:12px;"><i class="fas fa-hourglass-half"></i><h3 class="text-xl font-bold mb-2">🏪 ${unidade.nome} — unidade principal</h3><p class="text-slate-400 mb-4">Aguardando as informações: link da planilha e nome da aba.</p><button onclick="window.openConfigModal()" class="btn-primary"><i class="fas fa-cog mr-2"></i> INFORMAR LINK DA PLANILHA</button></div>`
                : '';
            mainContent.innerHTML = avisoAguardando + `
                <div id="individualMetrics" class="grid-metrics"></div>
                <div class="grid-charts">
                    <div class="card"><div class="card-header"><i class="fas fa-chart-pie mr-1"></i> PARTICIPAÇÃO</div><div class="p-2"><canvas id="chartPizza" style="max-height: 130px;"></canvas><div id="pizzaLegend" class="chart-legend"></div></div></div>
                    <div class="card"><div class="card-header"><i class="fas fa-trophy mr-1"></i> PÓDIO</div><div id="podiumContainer" class="podium"></div></div>
                    <div class="card"><div class="card-header"><i class="fas fa-gauge-high mr-1"></i> EFICIÊNCIA (min/ped)</div><div class="p-2"><canvas id="chartTempo" style="max-height: 130px;"></canvas><div id="tempoLegend" class="chart-legend"></div></div></div>
                </div>
                <div class="grid-performance">
                    <div class="card"><div class="card-header"><i class="fas fa-medal mr-1"></i> RANKING</div><div class="scroll-area"><table class="ranking-table"><thead><tr><th>#</th><th>COLABORADOR</th><th class="text-center">PED</th><th class="text-center">ITENS</th><th class="text-center">MÉDIA</th><th class="text-center">MIN/PED</th><th class="text-center">PROD</th><th class="text-center">STATUS</th></tr></thead><tbody id="rankingBody"></tbody></table></div></div>
                    <div id="stockCard" class="card"></div>
                </div>
            `;
            renderizarIndividual(dados, unidade);
        }
        renderizarPodiumGlobal();
        renderizarStock();
    }
    
    function renderizarComparativo() {
        const compareDiv = document.getElementById('compareMetrics');
        if (!compareDiv) return;
        
        let html = '';
        for (const unidade of unidadesConfig) {
            const dados = filtrarPeriodo(dadosUnidades[unidade.id] || []);
            const proc = processarDados(dados);
            const mediaTempo = proc.totalPedidos && proc.totalTempo ? (proc.totalTempo / proc.totalPedidos).toFixed(1) : '0';
            const cor = unidade.cor || coresDisponiveis[0];
            html += `<div class="compare-card"><div class="compare-title" style="color: ${cor}"><i class="fas fa-store"></i> ${unidade.nome}</div><div class="compare-stats"><div><div class="compare-stat-value" style="color: ${cor}">${proc.totalPedidos}</div><div class="compare-stat-label">PEDIDOS</div></div><div><div class="compare-stat-value text-orange-500">${proc.totalItens}</div><div class="compare-stat-label">ITENS</div></div><div><div class="compare-stat-value text-emerald-500">${proc.mediaEquipe}</div><div class="compare-stat-label">MÉDIA EQUIPE</div></div><div><div class="compare-stat-value text-purple-500">${mediaTempo}m</div><div class="compare-stat-label">MIN/PEDIDO</div></div></div></div>`;
        }
        compareDiv.innerHTML = html;
        
        const labels = unidadesConfig.map(u => u.nome.split(' ')[0] || u.nome.substring(0, 8));
        const pedidosData = unidadesConfig.map(u => { const dados = filtrarPeriodo(dadosUnidades[u.id] || []); return processarDados(dados).totalPedidos; });
        const coresUnidades = unidadesConfig.map((u, i) => u.cor || coresDisponiveis[i % coresDisponiveis.length]);
        
        if (chartPizza) chartPizza.destroy();
        const ctxPizza = document.getElementById('chartPizza');
        if (ctxPizza) {
            chartPizza = new Chart(ctxPizza, { type: 'bar', data: { labels, datasets: [{ label: 'PEDIDOS', data: pedidosData, backgroundColor: coresUnidades, borderRadius: 4 }] }, options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { display: false } } } });
        }
        
        const pizzaLegend = document.getElementById('pizzaLegend');
        if (pizzaLegend) pizzaLegend.innerHTML = unidadesConfig.map((u, i) => `<div class="legend-item"><div class="legend-color" style="background: ${coresUnidades[i]}"></div><span>${u.nome} (${pedidosData[i]})</span></div>`).join('');
        
        if (chartTempo) chartTempo.destroy();
        const ctxTempo = document.getElementById('chartTempo');
        if (ctxTempo) {
            chartTempo = new Chart(ctxTempo, { type: 'bar', data: { labels, datasets: [{ label: 'MIN/PED', data: unidadesConfig.map(u => { const d = filtrarPeriodo(dadosUnidades[u.id] || []); const p = processarDados(d); return p.totalPedidos && p.totalTempo ? (p.totalTempo / p.totalPedidos).toFixed(1) : 0; }), backgroundColor: '#a855f7', borderRadius: 4 }] }, options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { display: false } } } });
        }
        
        const tempoLegend = document.getElementById('tempoLegend');
        if (tempoLegend) tempoLegend.innerHTML = `<div class="legend-item"><div class="legend-color" style="background: #a855f7"></div><span>Minutos por Pedido por unidade</span></div>`;
        
        const todosColaboradores = new Map();
        for (const unidade of unidadesConfig) {
            const dados = filtrarPeriodo(dadosUnidades[unidade.id] || []);
            const { ranking } = processarDados(dados);
            ranking.forEach(r => {
                if (todosColaboradores.has(r.nome)) {
                    const existing = todosColaboradores.get(r.nome);
                    existing.total_ped += r.qtd;
                    existing.total_itens += r.itens;
                    existing.total_tempo += (parseFloat(r.tempoMedio) * r.qtd);
                    existing.total_qtd += r.qtd;
                } else {
                    todosColaboradores.set(r.nome, { nome: r.nome, total_ped: r.qtd, total_itens: r.itens, total_tempo: (parseFloat(r.tempoMedio) * r.qtd), total_qtd: r.qtd });
                }
            });
        }
        
        const rankingCombinado = Array.from(todosColaboradores.values()).map(c => ({ ...c, tempo_medio: c.total_qtd > 0 ? (c.total_tempo / c.total_qtd) : 0, media_itens: c.total_qtd > 0 ? (c.total_itens / c.total_qtd).toFixed(1) : '0' })).sort((a, b) => b.total_ped - a.total_ped).slice(0, 12);
        
        const tbody = document.getElementById('rankingBody');
        if (tbody) {
            tbody.innerHTML = rankingCombinado.map((r, i) => {
                const foto = fotos[r.nome.replace(/\s/g,'_')] || `https://ui-avatars.com/api/?name=${encodeURIComponent(r.nome)}&background=1e293b&color=fff&size=32&bold=true`;
                let rowClass = i === 0 ? 'rank-1' : (i === 1 ? 'rank-2' : (i === 2 ? 'rank-3' : ''));
                return `<tr class="${rowClass}"><td class="font-black text-slate-400">#${i+1}</td><td class="flex items-center gap-1"><div class="avatar-small" onclick="window.uploadFoto('${r.nome}')"><img src="${foto}"></div><span class="font-bold text-xs">${r.nome.length > 15 ? r.nome.substring(0,15)+'..' : r.nome}</span></td><td class="text-center font-black text-blue-500">${r.total_ped}</td><td class="text-center text-orange-500">${r.total_itens}</td><td class="text-center text-purple-500">${r.media_itens}</td><td class="text-center">${r.tempo_medio > 0 ? r.tempo_medio.toFixed(1)+'m' : '-'}</td><td class="text-center"><span class="px-1 py-0.5 rounded-full bg-blue-500/20 text-blue-500 text-[8px] font-bold">COMP</span></td></tr>`;
            }).join('');
        }
    }
    
    function renderizarIndividual(dados, unidade) {
        const filtrados = filtrarPeriodo(dados);
        const { ranking, totalPedidos, totalItens, totalTempo, mediaEquipe } = processarDados(filtrados);
        const mediaTempo = totalPedidos && totalTempo ? (totalTempo / totalPedidos).toFixed(1) : '0';
        const melhor = ranking[0]?.nome?.split(' ')[0] || '-';
        const pior = ranking[ranking.length - 1]?.nome?.split(' ')[0] || '-';
        
        const metricsDiv = document.getElementById('individualMetrics');
        if (metricsDiv) {
            metricsDiv.innerHTML = `<div class="metric-card border-l-blue-500"><div class="metric-label">PEDIDOS</div><div class="metric-value">${totalPedidos}</div></div><div class="metric-card border-l-orange-500"><div class="metric-label">ITENS</div><div class="metric-value">${totalItens}</div></div><div class="metric-card border-l-emerald-500"><div class="metric-label">MÉDIA EQUIPE</div><div class="metric-value">${mediaEquipe}</div></div><div class="metric-card border-l-purple-500"><div class="metric-label">MIN/PED</div><div class="metric-value">${mediaTempo}m</div></div><div class="metric-card border-l-yellow-500"><div class="metric-label">MELHOR</div><div class="metric-value text-sm truncate">${melhor}</div></div><div class="metric-card border-l-rose-500"><div class="metric-label">PIOR</div><div class="metric-value text-sm truncate">${pior}</div></div>`;
        }
        
        const labels = ranking.slice(0, 5).map(r => r.nome.split(' ')[0]);
        const valores = ranking.slice(0, 5).map(r => r.qtd);
        const tempos = ranking.slice(0, 5).map(r => parseFloat(r.tempoMedio));
        const coresUsadas = coresDisponiveis.slice(0, labels.length);
        
        if (chartPizza) chartPizza.destroy();
        const ctxPizza = document.getElementById('chartPizza');
        if (ctxPizza) {
            chartPizza = new Chart(ctxPizza, { type: 'doughnut', data: { labels, datasets: [{ data: valores, backgroundColor: coresUsadas, borderWidth: 0 }] }, options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { display: false } } } });
        }
        
        const pizzaLegend = document.getElementById('pizzaLegend');
        if (pizzaLegend) pizzaLegend.innerHTML = labels.map((label, idx) => `<div class="legend-item"><div class="legend-color" style="background: ${coresUsadas[idx]}"></div><span>${label} (${valores[idx]})</span></div>`).join('');
        
        if (chartTempo) chartTempo.destroy();
        const ctxTempo = document.getElementById('chartTempo');
        if (ctxTempo) {
            chartTempo = new Chart(ctxTempo, { type: 'bar', data: { labels, datasets: [{ data: tempos, backgroundColor: '#a855f7', borderRadius: 4 }] }, options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.05)' } } } } });
        }
        
        const tempoLegend = document.getElementById('tempoLegend');
        if (tempoLegend) tempoLegend.innerHTML = `<div class="legend-item"><div class="legend-color" style="background: #a855f7"></div><span>Minutos por Pedido</span></div>`;
        
        const tbody = document.getElementById('rankingBody');
        if (tbody) {
            tbody.innerHTML = ranking.slice(0, 12).map((r, i) => {
                const foto = fotos[r.nome.replace(/\s/g,'_')] || `https://ui-avatars.com/api/?name=${encodeURIComponent(r.nome)}&background=1e293b&color=fff&size=32&bold=true`;
                let rowClass = i === 0 ? 'rank-1' : (i === 1 ? 'rank-2' : (i === 2 ? 'rank-3' : ''));
                return `<tr class="${rowClass}"><td class="font-black text-slate-400">#${i+1}</td><td class="flex items-center gap-1"><div class="avatar-small" onclick="window.uploadFoto('${r.nome}')"><img src="${foto}"></div><span class="font-bold text-xs">${r.nome.length > 15 ? r.nome.substring(0,15)+'..' : r.nome}</span></td><td class="text-center font-black text-blue-500">${r.qtd}</td><td class="text-center text-orange-500">${r.itens}</td><td class="text-center text-purple-500">${r.mediaItens}</td><td class="text-center">${r.tempoMedio > 0 ? r.tempoMedio+'m' : '-'}</td><td class="text-center text-emerald-500 font-black">${r.produtividade > 0 ? r.produtividade : '-'}</td><td class="text-center"><span class="px-1 py-0.5 rounded-full text-[8px] font-bold ${r.qtd >= mediaEquipe ? 'bg-emerald-500/20 text-emerald-500' : 'bg-rose-500/20 text-rose-500'}">${r.qtd >= mediaEquipe ? 'META' : '↓'}</span><tr></tr>`;
            }).join('');
        }
    }
    
    function renderizarPodiumGlobal() {
        let todos = [];
        if (modoAtual === 'COMPARE') {
            for (const unidade of unidadesConfig) todos = [...todos, ...(dadosUnidades[unidade.id] || [])];
        } else {
            todos = dadosUnidades[modoAtual] || [];
        }
        
        const filtrados = filtrarPeriodo(todos);
        const { ranking } = processarDados(filtrados);
        const podium = ranking.slice(0, 3);
        
        const container = document.getElementById('podiumContainer');
        if (!container) return;
        if (!podium.length) { container.innerHTML = '<div class="text-center text-slate-500 w-full">Sem dados</div>'; return; }
        
        const items = [];
        if (podium[1]) items.push({ ...podium[1], class: 'avatar-lg', medal: '🥈' });
        if (podium[0]) items.push({ ...podium[0], class: 'avatar-xl', medal: '🥇' });
        if (podium[2]) items.push({ ...podium[2], class: 'avatar-md', medal: '🥉' });
        
        container.innerHTML = items.map(item => {
            const foto = fotos[item.nome.replace(/\s/g,'_')] || `https://ui-avatars.com/api/?name=${encodeURIComponent(item.nome)}&background=1e293b&color=fff&size=100&bold=true`;
            return `<div class="podium-item"><div class="${item.class}"><img src="${foto}"></div><div class="podium-name">${item.nome.length > 15 ? item.nome.substring(0,12)+'..' : item.nome}</div><div class="podium-value">${item.qtd}</div><div>${item.medal}</div></div>`;
        }).join('');
    }
    
    let produtosBase = [];
    function temEndereco(produto) {
        const invalido = (v) => ["", "-", "null", "0", "sem"].includes(String(v || "").trim().toLowerCase());
        return !invalido(produto.RUA) && !invalido(produto.RCK);
    }
    async function carregarProdutosBase() {
        try { produtosBase = await carregarBaseProdutos(db, cpIdAtualLocal); }
        catch (e) { produtosBase = []; }
        renderizarStock();
    }
    function renderizarStock() {
        const container = document.getElementById('stockCard');
        if (!container) return;
        const produtosFisico = produtosBase.filter(p => parseFloat(String(p.FIS).replace(',', '.')) > 0);
        const total = produtosFisico.length;
        const comEndereco = produtosFisico.filter(temEndereco).length;
        const semEndereco = total - comEndereco;
        const perc = total ? Math.round((comEndereco / total) * 100) : 0;
        container.innerHTML = `<div class="card-header"><i class="fas fa-boxes mr-1"></i> PRODUTOS NO ESTOQUE</div><div class="p-2"><div class="stock-card"><div class="text-2xl font-black" style="color:#4f46e5">${total}</div><div class="text-[8px]">produtos no físico</div><div class="flex justify-between mt-2 text-[9px]"><span>📍 Endereçados: <b>${comEndereco}</b></span><span>${perc}%</span></div><div class="flex justify-between mt-1 text-[9px]"><span>⚠️ Sem endereço: <b>${semEndereco}</b></span><span>${total ? 100 - perc : 0}%</span></div><div class="progress-bar mt-1"><div class="progress-fill" style="width:${perc}%; background:#4f46e5"></div></div><button onclick="window.verSemEndereco()" class="w-full mt-2 text-[8px] text-rose-400">🔍 Ver sem endereço</button></div></div>`;
    }
    
    window.verSemEndereco = () => {
        const sem = produtosBase.filter(p => parseFloat(String(p.FIS).replace(',', '.')) > 0 && !temEndereco(p));
        const tbody = document.getElementById('modalTableBody');
        tbody.innerHTML = sem.slice(0, 50).map(i => `<tr><td class="text-blue-500 font-mono text-xs">${i.COD}</td><td class="text-xs">${String(i.NOM || '').substring(0, 40)}</td><td class="text-right text-rose-500 font-bold">${i.EST}</td></tr>`).join('') || '<tr><td colspan="3" class="text-center text-emerald-500 py-4">✅ Todos têm endereço!</td></tr>';
        document.getElementById('modalEndereco').classList.add('active');
    };
    
    window.closeModal = () => document.getElementById('modalEndereco').classList.remove('active');
    
    window.uploadFoto = (nome) => {
        const input = document.getElementById('fileInput');
        input.onchange = async e => {
            const file = e.target.files[0];
            if (!file) return;
            const fd = new FormData();
            fd.append('image', file);
            try {
                const res = await fetch('https://api.imgbb.com/1/upload?key=' + IMGBB_API_KEY + '', { method: 'POST', body: fd });
                const r = await res.json();
                if (r.success && db) set(ref(db, `fotos_separadores/${cpIdAtualLocal}/${nome.replace(/\s/g, '_')}`), r.data.url);
                notificar("📸 Foto enviada!");
            } catch (err) { notificar("Erro ao enviar foto", true); }
        };
        input.click();
    };
    
    window.setFilter = function(tipo) {
        filtroAtual = tipo;
        document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
        const btnMap = { 'hoje': 'btnHoje', 'semana': 'btnSemana', 'mes': 'btnMes' };
        const btn = document.getElementById(btnMap[tipo]);
        if (btn) btn.classList.add('active');
        atualizarUI();
        tempoProgresso = 0;
    };
    
    window.voltarParaHome = function() { window.location.href = '../index.html'; };
    
    window.fazerLogout = async function() {
        if (true) {
            await signOut(auth);
            window.location.href = '../index.html';
        }
    };
    
    setInterval(() => {
        if (carregamentoConcluido && unidadesConfig.length > 0) {
            tempoProgresso += 0.5;
            const bar = document.getElementById('timelineBar');
            if (bar) bar.style.width = tempoProgresso + '%';
            if (tempoProgresso >= 100) {
                const ciclos = ['hoje', 'semana', 'mes'];
                const next = ciclos[(ciclos.indexOf(filtroAtual) + 1) % 3];
                window.setFilter(next);
                tempoProgresso = 0;
            }
        }
    }, 150);
    
    document.getElementById('unidadeSelect').addEventListener('change', (e) => { modoAtual = e.target.value; atualizarUI(); tempoProgresso = 0; });
    
    // Authentication
    onAuthStateChanged(auth, async (user) => {
        if (!user) { window.location.href = '../index.html'; return; }
        
        cpIdAtualLocal = sessionStorage.getItem('cpId') || '44_TESTS';
        cpNomeAtualLocal = sessionStorage.getItem('cpNome');
        userRoleAtualLocal = sessionStorage.getItem('userRole');
        
        
        
        atualizarRoleDisplayLocal();
        await importarSincronizacaoRotas(); window.addEventListener('hashchange', importarSincronizacaoRotas); let tentImp=0; const vigiaImp=setInterval(()=>{importarSincronizacaoRotas(); if(++tentImp>15) clearInterval(vigiaImp);},2000);
        
        // Carrega leve primeiro; base de produtos/fotos so quando abrir Pedidos e separacao
        document.getElementById('dashboardContent').style.display = 'block';
        esconderLoading();
        carregarConfiguracoes();
        
        document.getElementById('dashboardContent').style.display = 'block';
        if (location.hash === '#acompanhamento') window.escolherModoOperacao('rotas');
    });
