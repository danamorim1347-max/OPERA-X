// OPERA X — Gestão de Validades
import { initializeApp } from "firebase/app";
    import { getDatabase, ref, get, set, update, remove, onValue, push, query, orderByChild, equalTo } from "firebase/database";
    import { getAuth, onAuthStateChanged, signOut } from "firebase/auth";
import { firebaseConfig } from "../js/firebase-config.js";
import { produtosDasLinhas, salvarBaseProdutos, carregarBaseProdutos } from "../js/produtos.js";
    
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
    
    // Global variables
    let estoqueRef = null;
    let inconsistenciasRef = null;
    let inventario = {};
    let inconsistencias = {};
    let codigoAtual = null;
    let filtroAtual = 'todos';
    let grafico = null;
    let ultimaImportacao = 0;
    let cpIdAtual = null;
    let cpNomeAtual = null;
    let userRoleAtual = null;
    let usuarioAtual = null;
    
    function formatarEndereco(estacao, rack, linha, coluna) {
        const parts = [];
        if (estacao && estacao !== '' && estacao !== '-') parts.push(estacao);
        if (rack && rack !== '' && rack !== '-') parts.push(rack);
        if (linha && linha !== '' && linha !== '-') parts.push(linha);
        if (coluna && coluna !== '' && coluna !== '-') parts.push(coluna);
        return parts.length > 0 ? parts.join(' - ') : 'S/E';
    }
    
    function gerarIdValido(b, t, r) { 
        let i = `${b}_${t}_${r}`; 
        return i.replace(/[\.\$#\[\]\/\s]/g, '_'); 
    }
    
    function obterInconsistenciaAtiva(cod) { 
        const en = Object.entries(inconsistencias).find(([_, inc]) => inc && inc.codigo === cod && inc.resolvido !== true); 
        return en ? { id: en[0], ...en[1] } : null; 
    }
    
    function carregarDados() { 
        if (!estoqueRef) return; 
        
        onValue(estoqueRef, (sn) => { 
            const d = sn.val() || {}; 
            inventario = {}; 
            Object.entries(d).forEach(([id, it]) => { 
                if (it && it.qtde && it.qtde > 0) inventario[id] = it; 
            }); 
            atualizarStatus(); 
            renderizarLista(); 
        }); 
        
        onValue(inconsistenciasRef, (sn) => { 
            inconsistencias = sn.val() || {}; 
            atualizarStatus(); 
        }); 
    }
    
    // File upload
    document.getElementById('estoqueInput')?.addEventListener('change', async (ev) => {
        const file = ev.target.files[0];
        if (!file) return;
        try {
            const data = await file.arrayBuffer();
            const wb = XLSX.read(data);
            const ws = wb.Sheets[wb.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
            await processarPlanilhaEstoque(rows);
        } catch (er) { mostrarToast('Erro: ' + er.message, 'error'); }
        ev.target.value = '';
    });

    window.sincronizarDaBase = async () => {
        const produtos = await carregarBaseProdutos(db, cpIdAtual);
        if (!produtos.length) { mostrarToast('Nenhum produto salvo ainda. Suba a planilha na tela inicial.', 'error'); return; }
        const rows = [['Cod Material','Desc Material','','','Estacao','Rack','Linha Prod Alocado','Coluna Prod Alocado','Total Físico','','Disponível'],
            ...produtos.map(p => [p.COD, p.NOM, '', '', p.RUA, p.RCK, p.LIN, p.COL, p.FIS, '', p.EST])];
        await processarPlanilhaEstoque(rows);
    };

    async function mostrarStatusBase() {
        const el = document.getElementById('baseSalvaStatus');
        if (!el || !cpIdAtual) return;
        try {
            const produtos = await carregarBaseProdutos(db, cpIdAtual);
            el.innerHTML = produtos.length
                ? `✅ <b>${produtos.length} produtos salvos</b> na base única — não precisa subir planilha aqui.`
                : '⚠️ Nenhum produto salvo ainda. Suba a planilha na tela inicial (Atualizar Planilha).';
        } catch (e) { el.textContent = ''; }
    }

    async function processarPlanilhaEstoque(rows) {
        if (!estoqueRef) { mostrarToast('CP não identificado', 'error'); return; }
        const sd = document.getElementById('uploadStatus'), dd = document.getElementById('uploadDetalhes');
        sd.innerHTML = '<span class="loading-spinner"></span> Processando...';
        sd.className = 'upload-status info';
        dd.innerHTML = '';
        try {
            if (!rows || rows.length < 2) throw new Error('Planilha vazia');
            
            const headers = rows[0].map(h => String(h || '').toLowerCase().trim());
            
            let cCod = -1, cDesc = -1, cQtd = -1, cEstacao = -1, cRack = -1, cLinha = -1, cColuna = -1;
            for (let i = 0; i < headers.length; i++) { 
                const h = headers[i]; 
                if (h === 'cod material' || h.includes('cod material')) cCod = i; 
                else if (h === 'desc material' || h.includes('desc material')) cDesc = i; 
                else if (h === 'total físico' || h.includes('total físico')) cQtd = i; 
                else if (h === 'estacao' || h === 'estação' || h.includes('estacao')) cEstacao = i;
                else if (h === 'rack' || h.includes('rack')) cRack = i; 
                else if (h === 'linha prod alocado' || h.includes('linha prod')) cLinha = i; 
                else if (h === 'coluna prod alocado' || h.includes('coluna prod')) cColuna = i;
            }
            
            if (cCod === -1) cCod = 0;
            if (cDesc === -1) cDesc = 1;
            if (cQtd === -1) cQtd = 8;
            if (cEstacao === -1) cEstacao = 4;
            if (cRack === -1) cRack = 5;
            if (cLinha === -1) cLinha = 6;
            if (cColuna === -1) cColuna = 7;
            
            const inconsistenciasSnap = await get(inconsistenciasRef);
            const inconsistenciasAtivas = inconsistenciasSnap.val() || {};
            const codigosComInconsistencia = new Set();
            
            for (const [id, inc] of Object.entries(inconsistenciasAtivas)) {
                if (inc && inc.resolvido !== true && inc.codigo) {
                    codigosComInconsistencia.add(inc.codigo);
                }
            }
            
            const planilhaMap = new Map();
            let ignoradosPorInconsistencia = 0;
            
            for (let i = 1; i < rows.length; i++) {
                const row = rows[i]; 
                if (!row || row.length === 0) continue;
                
                let codigo = String(row[cCod] || '').trim();
                if (!codigo || codigo === '' || codigo === 'undefined') continue;
                codigo = codigo.replace(/[^\w\-\/]/g, '');
                if (codigo === '') continue;
                
                if (codigosComInconsistencia.has(codigo)) {
                    ignoradosPorInconsistencia++;
                    continue;
                }
                
                let desc = cDesc < row.length ? String(row[cDesc] || '').trim() : codigo;
                if (desc === '' || desc === 'undefined') desc = codigo;
                
                let qtde = 0;
                if (cQtd < row.length) { 
                    const v = String(row[cQtd] || '0').replace(',', '.').replace(/[^\d.-]/g, ''); 
                    qtde = parseFloat(v); 
                    if (isNaN(qtde)) qtde = 0; 
                }
                if (qtde <= 0) continue;

                let estacao = (cEstacao !== -1 && cEstacao < row.length && row[cEstacao]) ? String(row[cEstacao]).trim() : '';
                let rack = (cRack !== -1 && cRack < row.length && row[cRack]) ? String(row[cRack]).trim() : '';
                let linha = (cLinha !== -1 && cLinha < row.length && row[cLinha]) ? String(row[cLinha]).trim() : '';
                let coluna = (cColuna !== -1 && cColuna < row.length && row[cColuna]) ? String(row[cColuna]).trim() : '';
                let endereco = formatarEndereco(estacao, rack, linha, coluna);
                
                if (planilhaMap.has(codigo)) {
                    const existing = planilhaMap.get(codigo);
                    existing.qtde += qtde;
                } else {
                    planilhaMap.set(codigo, {
                        codigo, desc: desc.substring(0, 100), qtde, endereco,
                        estacao, rack, linha, coluna
                    });
                }
            }
            
            if (planilhaMap.size === 0 && ignoradosPorInconsistencia === 0) {
                throw new Error('Nenhum produto com quantidade > 0');
            }
            
            const snap = await get(estoqueRef);
            const bancoAtual = snap.val() || {};
            
            const bancoPorCodigo = new Map();
            for (const [id, item] of Object.entries(bancoAtual)) {
                const codigo = item.codigo;
                
                if (codigosComInconsistencia.has(codigo)) {
                    if (!bancoPorCodigo.has(codigo)) {
                        bancoPorCodigo.set(codigo, {
                            codigo: codigo,
                            lotes: [],
                            totalPendente: 0,
                            totalConcluido: 0,
                            totalSemVencimento: 0,
                            preservar: true
                        });
                    }
                    const prod = bancoPorCodigo.get(codigo);
                    prod.lotes.push({ id, ...item });
                    if (item.semVencimento === true) {
                        prod.totalSemVencimento += (item.qtde || 0);
                    } else if (item.done === true && item.validade && item.validade !== '') {
                        prod.totalConcluido += (item.qtde || 0);
                    } else {
                        prod.totalPendente += (item.qtde || 0);
                    }
                    continue;
                }
                
                if (!bancoPorCodigo.has(codigo)) {
                    bancoPorCodigo.set(codigo, {
                        codigo: codigo,
                        lotes: [],
                        totalPendente: 0,
                        totalConcluido: 0,
                        totalSemVencimento: 0,
                        preservar: false
                    });
                }
                const prod = bancoPorCodigo.get(codigo);
                prod.lotes.push({ id, ...item });
                if (item.semVencimento === true) {
                    prod.totalSemVencimento += (item.qtde || 0);
                } else if (item.done === true && item.validade && item.validade !== '') {
                    prod.totalConcluido += (item.qtde || 0);
                } else {
                    prod.totalPendente += (item.qtde || 0);
                }
            }
            
            const now = Date.now();
            const updates = {};
            let novos = 0;
            let atualizados = 0;
            let preservados = 0;
            
            for (const [codigo, plan] of planilhaMap) {
                const banco = bancoPorCodigo.get(codigo);
                const qtdePlanilha = Math.round(plan.qtde);
                
                if (banco && !banco.preservar) {
                    const totalBanco = banco.totalPendente + banco.totalConcluido + banco.totalSemVencimento;
                    
                    if (qtdePlanilha !== totalBanco) {
                        const qtdeDiferenca = qtdePlanilha - (banco.totalConcluido + banco.totalSemVencimento);
                        
                        if (qtdeDiferenca > 0) {
                            for (const lote of banco.lotes) {
                                if (!lote.done && !lote.semVencimento) {
                                    updates[lote.id] = null;
                                }
                            }
                            const nid = gerarIdValido(`PEND_${codigo}`, now, Math.random().toString(36).substring(2, 8));
                            updates[nid] = {
                                codigo: plan.codigo,
                                desc: plan.desc,
                                qtde: qtdeDiferenca,
                                endereco: plan.endereco,
                                origem: 'estoque',
                                done: false,
                                validade: '',
                                semVencimento: false,
                                dataCriacao: now,
                                historico: [{ data: now, tipo: 'importacao', quantidade: qtdeDiferenca, origem: 'planilha' }],
                                estacao: plan.estacao,
                                rack: plan.rack,
                                linha: plan.linha,
                                coluna: plan.coluna
                            };
                            atualizados++;
                        } else if (qtdeDiferenca < 0) {
                            for (const lote of banco.lotes) {
                                if (!lote.done && !lote.semVencimento) {
                                    updates[lote.id] = null;
                                }
                            }
                            atualizados++;
                        }
                    } else {
                        preservados++;
                    }
                    
                    for (const lote of banco.lotes) {
                        if (lote.desc !== plan.desc || lote.endereco !== plan.endereco) {
                            updates[lote.id] = {
                                ...lote,
                                desc: plan.desc,
                                endereco: plan.endereco,
                                estacao: plan.estacao,
                                rack: plan.rack,
                                linha: plan.linha,
                                coluna: plan.coluna
                            };
                        }
                    }
                    
                } else if (!banco) {
                    const nid = gerarIdValido(`PEND_${codigo}`, now, Math.random().toString(36).substring(2, 8));
                    updates[nid] = {
                        codigo: plan.codigo,
                        desc: plan.desc,
                        qtde: qtdePlanilha,
                        endereco: plan.endereco,
                        origem: 'estoque',
                        done: false,
                        validade: '',
                        semVencimento: false,
                        dataCriacao: now,
                        historico: [{ data: now, tipo: 'importacao', quantidade: qtdePlanilha, origem: 'planilha' }],
                        estacao: plan.estacao,
                        rack: plan.rack,
                        linha: plan.linha,
                        coluna: plan.coluna
                    };
                    novos++;
                }
            }
            
            for (const [codigo, banco] of bancoPorCodigo) {
                if (!planilhaMap.has(codigo) && !banco.preservar) {
                    for (const lote of banco.lotes) {
                        if (updates[lote.id] === undefined) {
                            updates[lote.id] = lote;
                            preservados++;
                        }
                    }
                }
            }
            
            const resumoBase = await salvarBaseProdutos(db, cpIdAtual, produtosDasLinhas(rows));
            if (Object.keys(updates).length > 0) {
                await update(estoqueRef, updates);
                ultimaImportacao = now;
                localStorage.setItem(`ultimaImportacao_${cpIdAtual}`, ultimaImportacao);
                
                let msg = `✅ Concluído!`;
                let detalhes = `📊 +${novos} novos | ${atualizados} ajustados | ${preservados} preservados | 🗂️ Base única: ${resumoBase.total} produtos salvos`;
                
                if (ignoradosPorInconsistencia > 0) {
                    detalhes += ` | ⚠️ ${ignoradosPorInconsistencia} ignorados (inconsistências)`;
                }
                
                sd.innerHTML = msg; 
                sd.className = 'upload-status success';
                dd.innerHTML = detalhes;
                mostrarToast(`Estoque sincronizado: +${novos} novos, ${atualizados} ajustados`, 'success');
                
                if (ignoradosPorInconsistencia > 0) {
                    mostrarToast(`⚠️ ${ignoradosPorInconsistencia} produtos com inconsistência foram ignorados`, 'warning');
                }
                
            } else { 
                let msg = `⚠️ Nenhuma alteração`;
                let detalhes = `✅ Estoque já está sincronizado`;
                
                if (ignoradosPorInconsistencia > 0) {
                    detalhes += ` | ⚠️ ${ignoradosPorInconsistencia} ignorados (inconsistências)`;
                }
                
                sd.innerHTML = msg; 
                sd.className = 'upload-status warning'; 
                dd.innerHTML = detalhes; 
                mostrarToast('Estoque já está atualizado', 'info'); 
            }
            
        } catch (er) { 
            console.error(er); 
            sd.innerHTML = `❌ Erro: ${er.message}`; 
            sd.className = 'upload-status error'; 
            mostrarToast('Erro: ' + er.message, 'error'); 
        }
        mostrarStatusBase();
    }
    
    window.buscarManual = () => { 
        const t = document.getElementById('manualCode').value.trim(); 
        if (!t) { 
            mostrarToast('Digite um código', 'warning'); 
            return; 
        } 
        const lt = Object.values(inventario).filter(i => i.codigo === t); 
        if (lt.length > 0) { 
            mostrarTelaProdutoEncontrado(t, lt); 
        } else { 
            const inc = obterInconsistenciaAtiva(t); 
            if (inc) mostrarTelaInconsistenciaExistente(t, inc); 
            else mostrarTelaInconsistencia(t); 
        } 
    };
    
    document.getElementById('manualCode')?.addEventListener('keypress', (ev) => { 
        if (ev.key === 'Enter') window.buscarManual(); 
    });
    
    window.abrirModalInconsistenciaManual = () => { 
        mostrarTelaInconsistencia(''); 
    };
    
    function mostrarTelaProdutoEncontrado(codigo, lotes) {
        codigoAtual = codigo; 
        const pl = lotes[0];
        document.getElementById('prodNome').innerHTML = `📦 ${pl.desc || 'Sem descrição'} - ${cpNomeAtual}`;
        const pend = lotes.filter(l => !l.done && !l.semVencimento), tPend = pend.reduce((a, l) => a + (l.qtde || 0), 0);
        const tVendas = lotes.flatMap(l => l.historico || []).filter(h => h && h.tipo === 'venda');
        const uVenda = tVendas.length > 0 ? Math.max(...tVendas.map(v => v.data)) : null;
        const dSemV = uVenda ? Math.floor((Date.now() - uVenda) / 86400000) : 999;
        const v30d = tVendas.filter(v => (Date.now() - v.data) < 30 * 86400000).reduce((a, v) => a + Math.abs(v.quantidade), 0);
        const cVal = lotes.filter(l => l.done && l.validade && !l.semVencimento), cSem = lotes.filter(l => l.semVencimento === true);
        const lpv = new Map(); 
        cVal.forEach(l => { const k = l.validade; if (!lpv.has(k)) lpv.set(k, { validade: k, qtde: 0, ids: [], semVencimento: false }); const g = lpv.get(k); g.qtde += l.qtde || 0; g.ids.push(Object.keys(inventario).find(kk => inventario[kk] === l)); });
        cSem.forEach(l => { const k = "SEM VENCIMENTO"; if (!lpv.has(k)) lpv.set(k, { validade: "♾️ SEM VENCIMENTO", qtde: 0, ids: [], semVencimento: true }); const g = lpv.get(k); g.qtde += l.qtde || 0; g.ids.push(Object.keys(inventario).find(kk => inventario[kk] === l)); });
        const tHist = lotes.flatMap(l => (l.historico || []).map(h => ({ ...h, desc: l.desc }))).sort((a, b) => b.data - a.data).slice(0, 15);
        const incAt = obterInconsistenciaAtiva(codigo); 
        let blInc = '';
        if (incAt) { const df = Math.abs((incAt.qtdeSistema || 0) - (incAt.qtdeFisico || 0)); blInc = `<div class="inconsistencia-existente-box"><div class="inc-header"><strong style="color:var(--inconsistencia);">⚠️ INCONSISTÊNCIA ATIVA</strong><span style="font-size:0.7rem;color:var(--text-secondary);">${new Date(incAt.dataRegistro).toLocaleDateString('pt-BR')}</span></div><div class="inc-dados"><p><strong>Sistema:</strong> ${incAt.qtdeSistema||0} un</p><p><strong>Físico:</strong> ${incAt.qtdeFisico||0} un</p><p><strong>Diferença:</strong> ${df} un</p><p><strong>Tipo:</strong> ${incAt.tipoInconsistencia==='ausente_no_sistema'?'Ausente no sistema':'Quantidade divergente'}</p></div><div class="inc-actions"><button class="btn-editar-inc" onclick="window.editarInconsistencia('${incAt.id}','${codigo}',${incAt.qtdeSistema||0},${incAt.qtdeFisico||0})"><i class="fas fa-edit"></i> Editar</button><button class="btn-apagar-inc" onclick="window.apagarInconsistencia('${incAt.id}','${codigo}')"><i class="fas fa-trash"></i> Apagar</button></div></div>`; }
        let html = `${blInc}<div class="modal-info"><p><strong>Código:</strong> ${codigo}</p><p><strong>Endereço:</strong> ${pl.endereco || 'S/E'}</p><p><strong>Total no sistema:</strong> <span style="color:var(--accent);font-weight:700;">${lotes.reduce((a,l)=>a+(l.qtde||0),0)} un</span></p><p><strong>Última venda:</strong> ${uVenda?new Date(uVenda).toLocaleDateString('pt-BR'):'Nunca'}</p><p><strong>Dias sem vender:</strong> ${dSemV>=999?'Nunca':dSemV+' dias'}</p><p><strong>Vendas (30d):</strong> ${v30d} un</p></div><div class="chart-container"><canvas id="graficoVendas"></canvas><div class="grafico-legend"><div class="legend-item"><div class="legend-color" style="background:#ef4444;"></div><span>Vendas</span></div><div class="legend-item"><div class="legend-color" style="background:#10b981;"></div><span>Reposições</span></div></div></div><div style="font-weight:600;margin-bottom:8px;">📦 Lotes com validade:</div><div id="lotesList" class="lotes-list">${lpv.size>0?Array.from(lpv.values()).map(g=>`<div class="lote-item"><div class="lote-info"><div class="lote-validade ${g.semVencimento?'sem-vencimento':''}">${g.validade}</div><div class="lote-qtd">${Math.round(g.qtde)} un</div></div><button class="btn-remover" onclick="window.removerLotes('${g.ids.join(',')}')">✕</button></div>`).join(''):'<div style="text-align:center;padding:15px;">Nenhum lote</div>'}</div><div style="font-weight:600;margin:15px 0 8px;">📊 Histórico:</div><div id="historicoList" class="historico-list">${tHist.length>0?tHist.map(h=>{const d=new Date(h.data).toLocaleDateString('pt-BR');const tp=h.tipo==='venda'?'Venda':(h.tipo==='reposicao'?'Reposição':(h.tipo==='validade_atribuida'?'Validade':(h.tipo==='inconsistencia'?'⚠️ Inconsist.':'Importação')));const si=h.tipo==='venda'?'▼':(h.tipo==='reposicao'?'▲':(h.tipo==='inconsistencia'?'⚠️':'•'));const cl=h.tipo==='venda'?'negativo':(h.tipo==='reposicao'?'positivo':(h.tipo==='inconsistencia'?'negativo':''));return`<div class="historico-item"><span class="historico-data">${d}</span><span>${tp}</span><span class="historico-qtd ${cl}">${si} ${Math.abs(Math.round(h.quantidade||0))} un</span></div>`;}).join(''):'<div style="text-align:center;padding:15px;">Sem histórico</div>'}</div>`;
        if (tPend > 0) { html += `<div style="font-weight:600;margin-top:15px;">📦 Validar quantidade:</div><div style="margin:5px 0;"><label style="font-weight:600;">Quantidade (disp: ${Math.round(tPend)} un):</label><input type="number" id="inputQuantidade" class="modal-input" min="1" max="${Math.round(tPend)}" value="${Math.round(tPend)}"></div><div style="margin:5px 0;"><label style="font-weight:600;">📅 Data (MM/AAAA):</label><input type="text" id="inputMesAno" class="modal-input" placeholder="MM/AAAA" maxlength="7"></div><button class="btn-salvar" onclick="window.salvarValidade()">✅ ADICIONAR VALIDADE</button><button class="btn-sem-vencimento" onclick="window.salvarSemVencimento()">♾️ SEM VENCIMENTO</button><div style="margin:10px 0;padding:10px;background:var(--inconsistencia-bg);border-radius:12px;border:1px dashed var(--inconsistencia);"><p style="font-size:0.8rem;text-align:center;color:var(--inconsistencia);margin-bottom:8px;font-weight:600;">⚠️ Quantidade do sistema não confere com o físico?</p><button class="btn-inconsistencia" onclick="window.marcarInconsistencia()" style="margin:0;" ${incAt?'disabled':''}><i class="fas fa-exclamation-triangle"></i> ${incAt?'JÁ EXISTE INCONSISTÊNCIA':'MARCAR COMO INCONSISTENTE'}</button>${incAt?'<p style="font-size:0.7rem;text-align:center;color:var(--warning);margin-top:5px;">Edite ou apague acima</p>':''}</div>`; } else { html += `<div style="text-align:center;padding:15px;background:var(--bg-primary);border-radius:12px;margin-top:15px;"><i class="fas fa-check-circle" style="color:var(--success);"></i> Todos os lotes já possuem validade!</div>`; }
        document.getElementById('modalDynamicContent').innerHTML = html; 
        document.getElementById('modalData').style.display = 'flex';
        setTimeout(() => { renderizarGrafico(lotes.flatMap(l => l.historico || [])); const inp = document.getElementById('inputMesAno'); if (inp) { inp.addEventListener('input', function(ev) { let v = ev.target.value.replace(/\D/g, ""); if (v.length >= 2) v = v.substring(0,2) + "/" + v.substring(2,6); ev.target.value = v; }); } }, 200);
    }
    
    window.editarInconsistencia = (iid, cod, qs, qf) => { 
        document.getElementById('prodNome').innerHTML = `✏️ Editar: ${cod}`; 
        document.getElementById('modalDynamicContent').innerHTML = `<div class="inconsistencia-box" style="padding:15px;"><i class="fas fa-edit" style="font-size:2rem;"></i><h3>Editar Inconsistência</h3><div class="codigo-grande">📦 ${cod}</div></div><div style="margin:10px 0;"><label style="font-weight:600;">📦 Sistema:</label><input type="number" id="editQtdeSistema" class="modal-input" min="0" value="${qs||0}"></div><div style="margin:10px 0;"><label style="font-weight:600;">📦 Físico:</label><input type="number" id="editQtdeFisico" class="modal-input" min="0" value="${qf||0}"></div><button class="btn-editar-inc" onclick="window.salvarEdicaoInconsistencia('${iid}','${cod}')" style="width:100%;padding:14px;font-size:1rem;"><i class="fas fa-save"></i> SALVAR</button><button class="btn-cancelar" onclick="window.fecharModal();document.getElementById('manualCode').value='${cod}';window.buscarManual();" style="margin-top:10px;">CANCELAR</button>`; 
        document.getElementById('modalData').style.display = 'flex'; 
    };
    
    window.salvarEdicaoInconsistencia = async (iid, cod) => { 
        const qs = parseInt(document.getElementById('editQtdeSistema')?.value) || 0, qf = parseInt(document.getElementById('editQtdeFisico')?.value) || 0; 
        if (!confirm(`Salvar?\nSistema: ${qs} un\nFísico: ${qf} un`)) return; 
        await update(ref(db, `cps/${cpIdAtual}/inconsistencias/${iid}`), { qtdeSistema: qs, qtdeFisico: qf }); 
        mostrarToast(`✅ ${cod} atualizada!`, 'success'); 
        window.fecharModal(); 
        document.getElementById('manualCode').value = cod; 
        window.buscarManual(); 
    };
    
    window.apagarInconsistencia = async (iid, cod) => { 
        if (!confirm(`⚠️ APAGAR inconsistência de ${cod}?`)) return; 
        if (!confirm('Confirme:')) return; 
        await remove(ref(db, `cps/${cpIdAtual}/inconsistencias/${iid}`)); 
        mostrarToast(`🗑️ ${cod} removida!`, 'warning'); 
        window.fecharModal(); 
        document.getElementById('manualCode').value = cod; 
        window.buscarManual(); 
    };
    
    function mostrarTelaInconsistenciaExistente(cod, inc) { 
        codigoAtual = cod; 
        const df = Math.abs((inc.qtdeSistema||0)-(inc.qtdeFisico||0)); 
        document.getElementById('prodNome').innerHTML = `⚠️ ${cod} - Inconsistência`; 
        document.getElementById('modalDynamicContent').innerHTML = `<div class="duplicado-alerta"><i class="fas fa-exclamation-circle"></i> Já possui inconsistência!</div><div class="inconsistencia-existente-box"><div class="inc-header"><strong style="color:var(--inconsistencia);">⚠️ INCONSISTÊNCIA ATIVA</strong><span style="font-size:0.7rem;">${new Date(inc.dataRegistro).toLocaleDateString('pt-BR')}</span></div><div class="inc-dados"><p><strong>Código:</strong> ${inc.codigo}</p><p><strong>Desc:</strong> ${inc.desc||'N/I'}</p><p><strong>Sistema:</strong> ${inc.qtdeSistema||0} un</p><p><strong>Físico:</strong> ${inc.qtdeFisico||0} un</p><p><strong>Dif:</strong> ${df} un</p></div><div class="inc-actions"><button class="btn-editar-inc" onclick="window.editarInconsistencia('${inc.id}','${cod}',${inc.qtdeSistema||0},${inc.qtdeFisico||0})"><i class="fas fa-edit"></i> Editar</button><button class="btn-apagar-inc" onclick="window.apagarInconsistencia('${inc.id}','${cod}')"><i class="fas fa-trash"></i> Apagar</button></div></div>`; 
        document.getElementById('modalData').style.display = 'flex'; 
    }
    
    function mostrarTelaInconsistencia(cod) { 
        codigoAtual = cod || ''; 
        if (cod) { 
            const inc = obterInconsistenciaAtiva(cod); 
            if (inc) { 
                mostrarTelaInconsistenciaExistente(cod, inc); 
                return; 
            } 
        } 
        document.getElementById('prodNome').innerHTML = cod ? `⚠️ ${cod} - Não Encontrado` : `⚠️ Registrar Inconsistência`; 
        document.getElementById('modalDynamicContent').innerHTML = `<div class="inconsistencia-box"><i class="fas fa-exclamation-triangle"></i><h3>PRODUTO NÃO ENCONTRADO</h3>${cod?`<div class="codigo-grande">📦 ${cod}</div>`:''}</div><div style="margin:10px 0;"><label style="font-weight:600;">📦 Código:</label><input type="text" id="inputCodigoInconsistencia" class="modal-input" value="${cod}"></div><div style="margin:10px 0;"><label style="font-weight:600;">Descrição:</label><input type="text" id="inputDescInconsistencia" class="modal-input" placeholder="Ex: Parafuso M8..."></div><div style="margin:10px 0;"><label style="font-weight:600;">📦 Qtd física:</label><input type="number" id="inputQtdeInconsistencia" class="modal-input" min="1" value="1"></div><button class="btn-inconsistencia" onclick="window.registrarInconsistencia()"><i class="fas fa-save"></i> REGISTRAR</button>`; 
        document.getElementById('modalData').style.display = 'flex'; 
        setTimeout(() => { if (cod) document.getElementById('inputDescInconsistencia')?.focus(); else document.getElementById('inputCodigoInconsistencia')?.focus(); }, 200); 
    }
    
    window.registrarInconsistencia = async () => { 
        const cod = document.getElementById('inputCodigoInconsistencia')?.value.trim() || codigoAtual; 
        const desc = document.getElementById('inputDescInconsistencia')?.value.trim(); 
        const qt = parseInt(document.getElementById('inputQtdeInconsistencia')?.value); 
        if (!cod) { mostrarToast('Digite o código', 'warning'); return; } 
        if (!qt || qt <= 0) { mostrarToast('Quantidade inválida', 'warning'); return; } 
        const inc = obterInconsistenciaAtiva(cod); 
        if (inc) { mostrarToast(`❌ ${cod} já possui inconsistência!`, 'error'); mostrarTelaInconsistenciaExistente(cod, inc); return; } 
        const now = Date.now(), id = gerarIdValido(`INC_${cod}`, now, Math.random().toString(36).substring(2, 8)); 
        await set(ref(db, `cps/${cpIdAtual}/inconsistencias/${id}`), { 
            codigo: cod, desc: desc || `Produto ${cod}`, 
            qtdeSistema: 0, qtdeFisico: qt, 
            dataRegistro: now, resolvido: false, 
            tipoInconsistencia: 'ausente_no_sistema' 
        }); 
        mostrarToast(`⚠️ Inconsistência registrada: ${cod}`, 'inconsistencia'); 
        window.fecharModal(); 
    };
    
    window.marcarInconsistencia = async () => { 
        const inc = obterInconsistenciaAtiva(codigoAtual); 
        if (inc) { mostrarToast(`❌ Já existe inconsistência!`, 'error'); return; } 
        const qt = parseInt(document.getElementById('inputQuantidade')?.value); 
        if (!qt && qt !== 0) { mostrarToast('Digite a quantidade física', 'warning'); return; } 
        if (qt < 0) { mostrarToast('Inválida', 'warning'); return; } 
        const itPen = Object.entries(inventario).filter(([_, it]) => it.codigo === codigoAtual && !it.done && !it.semVencimento && it.qtde > 0).sort((a,b)=>(a[1].dataCriacao||0)-(b[1].dataCriacao||0)); 
        if (itPen.length === 0) { mostrarToast('Sem itens pendentes', 'info'); return; } 
        const tSis = itPen.reduce((a,[_,it])=>a+(it.qtde||0),0); 
        if (!confirm(`⚠️ Confirmar?\nSistema: ${Math.round(tSis)} un\nFísico: ${qt} un\n\nO item será REMOVIDO dos pendentes.`)) return; 
        let up = {}; 
        const now = Date.now(), iid = gerarIdValido(`INC_${codigoAtual}`, now, Math.random().toString(36).substring(2, 8)); 
        up[`INC_${iid}`] = { 
            codigo: codigoAtual, desc: itPen[0][1].desc || `Produto ${codigoAtual}`, 
            qtdeSistema: Math.round(tSis), qtdeFisico: qt, 
            dataRegistro: now, resolvido: false, 
            tipoInconsistencia: 'quantidade_divergente' 
        }; 
        for (let [id] of itPen) up[id] = null; 
        const eu = {}, iu = {}; 
        Object.entries(up).forEach(([k,v])=>{if(k.startsWith('INC_'))iu[k.replace('INC_','')]=v;else eu[k]=v;}); 
        if (Object.keys(eu).length>0) await update(estoqueRef, eu); 
        if (Object.keys(iu).length>0) await update(inconsistenciasRef, iu); 
        mostrarToast(`⚠️ Inconsistência registrada! Item removido dos pendentes.`, 'inconsistencia'); 
        window.fecharModal(); 
        document.getElementById('manualCode').value=''; 
        document.getElementById('manualCode').focus(); 
    };
    
    window.salvarValidade = async () => { 
        const qt = parseInt(document.getElementById('inputQuantidade')?.value); 
        const dt = document.getElementById('inputMesAno')?.value; 
        if (!qt||qt<=0){mostrarToast('Inválida','warning');return;} 
        if (!dt||!/^\d{2}\/\d{4}$/.test(dt)){mostrarToast('MM/AAAA','warning');return;} 
        const dSal = "01/"+dt; 
        const itPen=Object.entries(inventario).filter(([_,it])=>it.codigo===codigoAtual&&!it.done&&!it.semVencimento&&it.qtde>0).sort((a,b)=>(a[1].dataCriacao||0)-(b[1].dataCriacao||0)); 
        if(itPen.length===0){mostrarToast('Sem pendentes','info');window.fecharModal();return;} 
        const tP=itPen.reduce((a,[_,it])=>a+(it.qtde||0),0); 
        if(qt>tP){mostrarToast(`Máx:${Math.round(tP)}`,'warning');return;} 
        let up={},qr=qt; 
        const now=Date.now(),pr=itPen[0][1],nid=gerarIdValido(`${codigoAtual}_VAL`,now,Math.random().toString(36).substring(2,8)); 
        up[nid]={codigo:codigoAtual,desc:pr.desc,qtde:qt,endereco:pr.endereco,origem:'estoque',done:true,validade:dSal,semVencimento:false,dataCriacao:pr.dataCriacao||now,historico:[...(pr.historico||[]),{data:now,tipo:'validade_atribuida',quantidade:qt,validade:dSal}], estacao:pr.estacao, rack:pr.rack, linha:pr.linha, coluna:pr.coluna}; 
        for(let[id,it]of itPen){if(qr<=0)break;const q=it.qtde||0;if(q<=qr){up[id]=null;qr-=q;}else{up[id]={...it,qtde:q-qr};qr=0;}} 
        await update(estoqueRef, up); 
        mostrarToast(`${qt} un validade ${dt}!`,'success'); 
        window.fecharModal(); 
    };
    
    window.salvarSemVencimento = async () => { 
        const qt=parseInt(document.getElementById('inputQuantidade')?.value); 
        if(!qt||qt<=0){mostrarToast('Inválida','warning');return;} 
        const itPen=Object.entries(inventario).filter(([_,it])=>it.codigo===codigoAtual&&!it.done&&!it.semVencimento&&it.qtde>0).sort((a,b)=>(a[1].dataCriacao||0)-(b[1].dataCriacao||0)); 
        if(itPen.length===0){mostrarToast('Sem pendentes','info');window.fecharModal();return;} 
        const tP=itPen.reduce((a,[_,it])=>a+(it.qtde||0),0); 
        if(qt>tP){mostrarToast(`Máx:${Math.round(tP)}`,'warning');return;} 
        let up={},qr=qt; 
        const now=Date.now(),pr=itPen[0][1],nid=gerarIdValido(`${codigoAtual}_SEM_VAL`,now,Math.random().toString(36).substring(2,8)); 
        up[nid]={codigo:codigoAtual,desc:pr.desc,qtde:qt,endereco:pr.endereco,origem:'estoque',done:true,validade:'SEM VENCIMENTO',semVencimento:true,dataCriacao:pr.dataCriacao||now,historico:[...(pr.historico||[]),{data:now,tipo:'validade_atribuida',quantidade:qt,validade:'SEM VENCIMENTO'}], estacao:pr.estacao, rack:pr.rack, linha:pr.linha, coluna:pr.coluna}; 
        for(let[id,it]of itPen){if(qr<=0)break;const q=it.qtde||0;if(q<=qr){up[id]=null;qr-=q;}else{up[id]={...it,qtde:q-qr};qr=0;}} 
        await update(estoqueRef, up); 
        mostrarToast(`${qt} un SEM VENCIMENTO!`,'success'); 
        window.fecharModal(); 
    };
    
    window.removerLotes = async (ids) => { 
        if(!confirm('Remover?'))return; 
        const ida=ids.split(','); 
        let up={}; 
        ida.forEach(id=>{up[id]=null;}); 
        await update(estoqueRef, up); 
        mostrarToast(`${ida.length} lote(s) removidos`,'success'); 
        window.fecharModal(); 
    };
    
    window.fecharModal = () => { 
        document.getElementById('modalData').style.display='none'; 
        if(grafico){grafico.destroy();grafico=null;} 
        codigoAtual=null; 
        document.getElementById('manualCode').value=''; 
        document.getElementById('manualCode').focus(); 
    };
    
    function renderizarGrafico(hist) { 
        const cv=document.getElementById('graficoVendas'); 
        if(!cv)return; 
        const ctx=cv.getContext('2d'); 
        const u6=[]; 
        const hj=new Date(); 
        for(let i=5;i>=0;i--){const d=new Date(hj.getFullYear(),hj.getMonth()-i,1);u6.push({mes:d.toLocaleDateString('pt-BR',{month:'short'}).replace('.',''),vendas:0,reposicoes:0});} 
        hist.forEach(h=>{if(!h)return;const dh=new Date(h.data);const dm=(hj.getFullYear()-dh.getFullYear())*12+(hj.getMonth()-dh.getMonth());if(dm>=0&&dm<6){const idx=5-dm;if(h.tipo==='venda')u6[idx].vendas+=Math.abs(h.quantidade||0);else if(h.tipo==='reposicao')u6[idx].reposicoes+=h.quantidade||0;}}); 
        if(grafico)grafico.destroy(); 
        grafico=new Chart(ctx,{type:'bar',data:{labels:u6.map(m=>m.mes),datasets:[{label:'Vendas',data:u6.map(m=>m.vendas),backgroundColor:'#ef4444',borderRadius:4},{label:'Reposições',data:u6.map(m=>m.reposicoes),backgroundColor:'#10b981',borderRadius:4}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{y:{beginAtZero:true}}}}); 
    }
    
    window.aplicarFiltro = (f) => { 
        filtroAtual=f; 
        document.querySelectorAll('.filtro-btn').forEach(b=>b.classList.remove('active')); 
        const ba=document.querySelector(`.filtro-btn[data-filtro="${f}"]`); 
        if(ba)ba.classList.add('active'); 
        const tx={todos:'TODOS',pendente:'PENDENTES',concluido:'CONCLUÍDOS','sem-vencimento':'SEM VENCIMENTO',novos:'🆕 NOVOS',inconsistente:'⚠️ INCONSISTÊNCIAS'}; 
        document.getElementById('filterText').innerHTML=`Mostrando: ${tx[f]||'TODOS'}`; 
        renderizarLista(); 
    };
    
    function atualizarStatus() { 
        const lt=Object.values(inventario); 
        document.getElementById('stat-lotes').innerText=lt.length; 
        document.getElementById('stat-pendentes').innerText=lt.filter(l=>!l.done&&!l.semVencimento).length; 
        document.getElementById('stat-inconsistencias').innerText=Object.values(inconsistencias).filter(inc=>!inc.resolvido).length; 
    }
    
    window.renderizarLista = () => {
        const ct=document.getElementById('lista-estoque'), od=document.getElementById('ordenarPor').value;
        if(filtroAtual==='inconsistente'){const incs=Object.entries(inconsistencias).filter(([_,inc])=>inc&&inc.resolvido!==true).map(([id,inc])=>({id,...inc})).sort((a,b)=>(b.qtdeSistema||0)-(a.qtdeSistema||0));document.getElementById('result-count').innerText=`${incs.length} itens`;if(incs.length===0){ct.innerHTML='<div class="empty-state"><i class="fas fa-check-circle" style="color:var(--success);"></i><p>✅ Nenhuma inconsistência!</p></div>';return;}ct.innerHTML=incs.map(inc=>{const df=Math.abs((inc.qtdeSistema||0)-(inc.qtdeFisico||0));const tp=inc.tipoInconsistencia==='ausente_no_sistema'?'Ausente no sistema':'Quantidade divergente';return`<div class="produto-item inconsistente" onclick="document.getElementById('manualCode').value='${inc.codigo}';window.buscarManual();"><div class="produto-header"><span class="produto-codigo">📦 ${inc.codigo} <span class="badge-inconsistente">⚠️</span></span><span class="produto-status status-inconsistente">⚠️ Inconsist.</span></div><div class="produto-desc">${(inc.desc||'Sem descrição').substring(0,60)}</div><div class="produto-detalhes"><span><i class="fas fa-database"></i> Sistema: ${inc.qtdeSistema||0} un</span><span><i class="fas fa-box"></i> Físico: ${inc.qtdeFisico||0} un</span><span style="color:var(--inconsistencia);font-weight:700;">Dif: ${df} un</span></div><div style="font-size:0.65rem;color:var(--text-secondary);margin-top:5px;">${tp} • ${new Date(inc.dataRegistro).toLocaleDateString('pt-BR')}</div></div>`;}).join('');return;}
        const gr=new Map(); Object.values(inventario).forEach(it=>{if(!gr.has(it.codigo))gr.set(it.codigo,{...it,lotes:[it],qtde:it.qtde||0});else{const ex=gr.get(it.codigo);ex.lotes.push(it);ex.qtde+=it.qtde||0;}}); let pr=Array.from(gr.values()); pr.forEach(p=>{p.temPendente=p.lotes.some(l=>!l.done&&!l.semVencimento);p.temConcluido=p.lotes.some(l=>l.done&&!l.semVencimento);p.temSemVencimento=p.lotes.some(l=>l.semVencimento===true);p.ehNovo=p.dataCriacao&&p.dataCriacao>=ultimaImportacao&&ultimaImportacao>0&&p.temPendente;}); if(filtroAtual!=='todos'){pr=pr.filter(p=>{if(filtroAtual==='pendente')return p.temPendente&&!p.temConcluido&&!p.temSemVencimento;if(filtroAtual==='concluido')return p.temConcluido&&!p.temPendente&&!p.temSemVencimento;if(filtroAtual==='sem-vencimento')return p.temSemVencimento&&!p.temPendente;if(filtroAtual==='novos')return p.ehNovo;return true;});} pr.sort((a,b)=>{switch(od){case'quantidade':return(b.qtde||0)-(a.qtde||0);case'quantidade-menor':return(a.qtde||0)-(b.qtde||0);case'codigo':return(a.codigo||'').localeCompare(b.codigo||'');case'nome':return(a.desc||'').localeCompare(b.desc||'');case'data':return(b.dataCriacao||0)-(a.dataCriacao||0);default:return(b.qtde||0)-(a.qtde||0);}}); document.getElementById('result-count').innerText=`${pr.length} itens`; if(pr.length===0){ct.innerHTML='<div class="empty-state"><i class="fas fa-box-open"></i><p>Nenhum produto</p></div>';return;} ct.innerHTML=pr.map(p=>{let s='pendente',st='Pendente',sc='status-pendente';if(p.ehNovo){s='novo';st='🆕 Novo';sc='status-novo';}else if(p.temSemVencimento&&!p.temPendente){s='sem-vencimento';st='♾️ Sem Venc.';sc='status-sem-vencimento';}else if(p.temConcluido&&!p.temPendente&&!p.temSemVencimento){s='concluido';st='Concluído';sc='status-concluido';} const bn=p.ehNovo?'<span class="badge-novo">🆕</span>':''; return`<div class="produto-item ${s}" onclick="document.getElementById('manualCode').value='${p.codigo}';window.buscarManual();"><div class="produto-header"><span class="produto-codigo">📦 ${p.codigo} ${bn}</span><span class="produto-status ${sc}">${st}</span></div><div class="produto-desc">${(p.desc||'Sem descrição').substring(0,60)}</div><div class="produto-detalhes"><span><i class="fas fa-box"></i> ${Math.round(p.qtde)} un</span></div>${p.endereco&&p.endereco!=='S/E'?`<div class="produto-endereco"><i class="fas fa-map-marker-alt"></i> ${p.endereco}</div>`:''}</div>`;}).join('');
    };
    
    window.exportarRelatorio = () => { 
        const gr=new Map(); 
        Object.values(inventario).forEach(it=>{if(!gr.has(it.codigo))gr.set(it.codigo,{...it,quantidade:it.qtde||0});else gr.get(it.codigo).quantidade+=it.qtde||0;}); 
        let csv="Código;Descrição;Endereço;Quantidade;Status;Validade;NovoItem;CP\n"; 
        Array.from(gr.values()).forEach(p=>{let s='Pendente',v='',ni='Não';if(p.semVencimento){s='Sem Vencimento';v='SEM VENCIMENTO';}else if(p.done&&p.validade){s='Concluído';v=p.validade;} if(p.dataCriacao&&p.dataCriacao>=ultimaImportacao&&ultimaImportacao>0&&!p.done&&!p.semVencimento)ni='Sim';csv+=`${p.codigo};${p.desc||''};${p.endereco||'S/E'};${Math.round(p.quantidade)};${s};${v};${ni};${cpNomeAtual}\n`;}); 
        const incAt=Object.values(inconsistencias).filter(inc=>!inc.resolvido); 
        if(incAt.length>0){csv+="\n--- INCONSISTÊNCIAS ---\nCódigo;Descrição;Qtde Sistema;Qtde Físico;Data;Tipo;CP\n";incAt.forEach(inc=>csv+=`${inc.codigo};${inc.desc||''};${inc.qtdeSistema||0};${inc.qtdeFisico||0};${new Date(inc.dataRegistro).toLocaleDateString('pt-BR')};${inc.tipoInconsistencia||'N/I'};${cpNomeAtual}\n`);} 
        const bl=new Blob(["\uFEFF"+csv],{type:'text/csv;charset=utf-8;'}); 
        const lk=document.createElement('a'); 
        lk.href=URL.createObjectURL(bl); 
        lk.download=`produtos_${cpIdAtual}_${new Date().toISOString().slice(0,19).replace(/:/g,'-')}.csv`; 
        lk.click(); 
        URL.revokeObjectURL(lk.href); 
        mostrarToast('Exportado!','success'); 
    };
    
    window.mostrarGridInconsistencias = () => { 
        const incs = Object.entries(inconsistencias).filter(([_, inc]) => inc && inc.resolvido !== true).map(([id, inc]) => ({ id, ...inc })).sort((a, b) => (b.qtdeSistema || 0) - (a.qtdeSistema || 0)); 
        const body = document.getElementById('incGridBody'); 
        if (incs.length === 0) { 
            body.innerHTML = '<div class="empty-state"><i class="fas fa-check-circle" style="color:var(--success);"></i><p>✅ Nenhuma inconsistência!</p></div>'; 
        } else { 
            body.innerHTML = incs.map(inc => { 
                const df = Math.abs((inc.qtdeSistema || 0) - (inc.qtdeFisico || 0)); 
                const tp = inc.tipoInconsistencia === 'ausente_no_sistema' ? 'Ausente no sistema' : 'Quantidade divergente'; 
                return `<div class="inc-grid-item" onclick="window.abrirInconsistenciaDoGrid('${inc.codigo}')"><div class="inc-grid-info"><h4>📦 ${inc.codigo} - ${inc.desc || 'Sem descrição'}</h4><p>${tp} • Sistema: ${inc.qtdeSistema || 0} un • Físico: ${inc.qtdeFisico || 0} un • ${new Date(inc.dataRegistro).toLocaleDateString('pt-BR')}</p></div><div class="inc-grid-value">⚠️ ${df} un</div></div>`; 
            }).join(''); 
        } 
        document.getElementById('modalIncGrid').style.display = 'flex'; 
    };
    
    window.abrirInconsistenciaDoGrid = (cod) => { 
        window.fecharModalIncGrid(); 
        document.getElementById('manualCode').value = cod; 
        window.buscarManual(); 
    };
    
    window.fecharModalIncGrid = () => { 
        document.getElementById('modalIncGrid').style.display = 'none'; 
    };
    
    window.fazerLogout = async () => {
        if (confirm('Deseja sair do sistema?')) {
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
        document.getElementById('cpBadge').innerHTML = `<i class="fas fa-building"></i> ${cpNomeAtual}`;
        document.getElementById('cpHeaderNome').innerHTML = cpNomeAtual || cpIdAtual;
        
        const roleNames = {
            'super_admin': '👑 SUPER ADMIN',
            'operator': '🔧 OPERADOR',
            'viewer': '👀 VISUALIZADOR'
        };
        document.getElementById('userRoleBadge').innerHTML = roleNames[userRoleAtual] || userRoleAtual || 'USUÁRIO';
        document.getElementById('userRoleBadge').className = `role-badge ${userRoleAtual === 'super_admin' ? 'super-admin' : (userRoleAtual === 'operator' ? 'operator' : 'viewer')}`;
        
        // Check permission
        if (userRoleAtual === 'viewer') {
            document.getElementById('appContainer').innerHTML = `
                <div class="permission-denied">
                    <i class="fas fa-lock"></i>
                    <h2>Acesso Negado</h2>
                    <p>Você não tem permissão para acessar o módulo de Gestão de Validades.</p>
                    <button onclick="window.location.href='../index.html'" class="btn-search" style="margin-top: 20px;">Voltar ao Início</button>
                </div>
            `;
            return;
        }
        
        // Initialize references
        estoqueRef = ref(db, `cps/${cpIdAtual}/estoque`);
        inconsistenciasRef = ref(db, `cps/${cpIdAtual}/inconsistencias`);
        
        const savedImport = localStorage.getItem(`ultimaImportacao_${cpIdAtual}`);
        ultimaImportacao = savedImport ? parseInt(savedImport) : 0;
        
        document.getElementById('appContainer').style.display = 'block';
        carregarDados();
        mostrarStatusBase();
        mostrarStatusBase();
    });
