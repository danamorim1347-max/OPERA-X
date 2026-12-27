// OPERA X — Gestão de Validades
import { initializeApp } from "firebase/app";
    import { getDatabase, ref, get, set, update, remove, onValue, push, query, orderByChild, equalTo } from "firebase/database";
    import { getAuth, onAuthStateChanged, signOut } from "firebase/auth";
import { firebaseConfig } from "../js/firebase-config.js";
import { produtosDasLinhas, salvarBaseProdutos, carregarBaseProdutos, carregarResumoBase } from "../js/produtos.js?v=20261223linha";
    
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
    let disponiveis = null;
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
        const parts = [estacao, rack, linha, coluna].map(v => String(v || '').trim()).filter(v => v && v !== '-' && v.toLowerCase() !== 'null');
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
        get(ref(db, `cps/${cpIdAtual}/disponiveis`)).then(sn => {
            disponiveis = sn.exists() ? sn.val() : {};
            atualizarStatus(); renderizarLista();
        }).catch(e => console.error(e));
        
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

    // Correcao 23/12/2026: itens salvos com linha 2232 (Cod Linha Separacao)
    // recebem a Linha prod alocado da planilha MaterialLinhaSeparacao.
    const LINHA_CORRETA = {"90513":"2","01302":"2","58978":"3","53921":"3","19734":"1","71500":"3","70669":"2","44414":"1","75756":"4","82238":"4","45968":"6","45973":"6","76700":"2","77133":"3","77143":"2","77147":"1","82536":"5","82537":"2","74192":"4","92730":"2","92219":"2","79459":"6","77270":"2","75742":"4","75767":"4","76824":"1","82061":"1","82064":"4","82086":"4","45984":"1","82948":"1","93548":"3","84216":"1","46378":"6","83756":"1","45551":"6","83768":"3","01062":"3","47618":"5","47619":"5","83684":"3","83060":"3","83059":"3","77685":"3","46643":"6","93047":"1","01641":"1","05231":"4","83961":"3","83844":"4","77517":"3","77988":"3","07066":"3","48987":"4","82685":"3","07234":"4","47640":"1","75082":"1","49218":"3","49264":"4","48485":"6","49025":"3","47168":"2","49265":"2","47729":"6","82688":"3","82689":"2","82690":"2","47630":"2","48143":"2","36637":"4","37159":"3","37699":"2","48783":"1","74438":"1","47818":"5","84224":"3","30199":"1","30302":"3","30203":"4","48060":"2","74055":"2","74096":"2","74103":"2","81108":"3","49543":"3","48141":"3","48280":"3","48664":"1","49812":"1","04510":"2","48145":"2","47176":"1","47401":"4","49063":"4","49570":"3","51552":"6","94113":"2","04522":"1","47378":"1","47407":"4","05009":"1","05546":"5","46898":"4","77989":"3","48734":"2","51508":"2","51452":"4","48685":"4","51213":"2","51504":"1","01806":"5","01861":"5","01863":"6","82540":"6","82544":"6","82553":"4","53013":"4","84260":"3","51745":"3","52344":"3","51432":"3","51500":"2","52107":"4","52628":"1","53036":"2","52296":"5","53436":"1","53438":"4","50756":"5","52638":"3","81756":"3","53406":"6","53519":"3","53912":"6","74043":"1","54001":"4","48976":"4","53499":"1","53505":"1","30010":"2","54028":"3","52044":"1","81849":"1","52213":"4","49925":"6","52204":"2","82845":"1","83699":"4","52279":"2","53954":"1","50705":"3","52037":"5","52746":"4","53430":"2","53433":"2","53428":"1","52860":"3","49765":"2","50112":"4","53521":"4","49545":"6","94109":"2","54229":"3","54483":"4","51387":"1","51395":"3","53415":"2","49900":"6","49899":"3","50525":"1","52171":"4","94051":"1","94052":"4","94053":"4","47596":"2","53628":"1","52030":"1","54755":"3","55958":"2","53357":"3","53358":"2","53094":"4","53095":"1","51088":"2","53186":"3","54073":"1","50022":"2","50267":"2","51467":"6","51782":"2","54095":"3","50211":"3","57210":"1","49890":"1","50215":"5","52018":"3","52019":"4","53518":"3","50662":"3","55984":"5","49680":"3","51805":"4","51806":"6","52021":"6","52023":"4","51242":"2","55106":"1","53511":"3","51239":"1","51236":"3","51147":"4","51123":"3","49878":"2","49946":"1","52898":"4","56055":"2","56209":"1","59466":"4","53138":"4","53142":"1","59403":"1","53298":"1","53312":"6","53319":"3","53303":"5","55803":"2","55802":"2","53144":"2","53295":"1","53294":"1","53321":"1","53311":"3","53307":"5","53297":"5","53302":"6","56805":"2","56402":"3","58406":"2","53322":"3","56738":"4","55889":"3","55887":"2","55891":"2","55472":"3","55893":"3","53919":"1","58216":"1","56675":"2","54514":"2","56711":"6","56459":"5","57475":"4","55474":"3","53353":"3","55805":"2","56585":"2","55437":"3","58633":"4","53346":"2","53936":"3","53847":"4","84391":"3","84388":"3","56385":"1","55222":"2","54101":"1","84390":"3","84392":"1","57791":"1","54231":"1","59467":"1","49250":"3","59517":"6","55588":"1","87330":"3","54658":"3","56931":"2","57829":"3","56930":"1","55444":"2","56690":"2","59493":"4","59024":"5","56687":"1","56880":"2","56901":"5","56879":"3","56903":"5","56902":"5","57550":"4","59555":"1","55403":"2","58132":"2","52943":"1","58135":"4","85667":"6","57801":"4","85606":"4","59318":"1","55488":"3","57850":"1","55502":"5","87049":"2","87048":"5","50677":"1","58733":"1","58731":"1","58735":"2","85328":"1","85399":"2","58307":"2","58308":"4","58312":"2","86869":"1","58933":"1","86084":"4","85828":"1","85826":"1","58643":"1","59417":"5","59411":"2","86663":"2","86973":"5","87600":"4","58120":"4","58121":"4","87595":"6","87773":"2","86895":"3","87135":"3","88015":"1","58813":"5","86166":"3","59877":"7","85306":"4","85313":"3","85955":"4","85712":"2","86954":"2","88203":"1","88077":"1","87363":"1","87315":"1","88022":"1","85920":"4","88563":"3","59682":"1","58644":"3","86990":"4","59875":"1","87380":"2","87081":"2","87453":"3","86902":"4","86983":"2","71286":"2","89991":"5","56462":"4","56463":"2","84967":"1","87031":"1","87759":"2","87765":"1","88666":"2","59834":"7","58506":"2","87761":"4","56601":"1","52136":"2","52140":"4","59043":"3","89268":"3","52507":"1","87896":"4","58372":"2","85919":"2","89258":"1","85052":"4","89422":"1","89420":"4","89816":"3","86259":"2","89782":"4","58373":"3","48296":"2","48303":"1","48310":"3","48313":"3","87013":"1","89483":"3","87017":"4","88689":"2","87517":"1","87518":"1","87292":"2","87328":"2","87300":"2","89701":"1","87821":"3","87822":"5","49244":"4","85054":"1","55083":"3","87558":"3","87559":"3","49193":"1","90704":"4","49245":"4","94199":"4","49247":"3","49252":"1","81330":"2","49249":"3","90995":"3","94616":"3","85165":"4","94610":"2","89331":"1","87988":"3","85672":"4","89261":"4","88694":"4","86799":"1","86713":"1","88823":"2","94967":"1","90117":"1","95020":"3","90654":"2","90709":"2","90710":"4","90711":"1","90712":"2","90713":"4","90715":"4","90716":"5","90717":"3","90718":"5","90719":"5","90720":"4","90721":"6","90722":"6","90724":"6","90726":"4","90727":"5","90728":"5","90729":"1","90731":"6","90653":"5","90655":"2","90656":"5","90657":"4","90658":"4","90659":"1","90660":"3","90661":"1","90662":"1","90664":"4","90665":"5","90666":"2","90667":"1","90668":"1","90669":"1","90670":"6","90671":"4","90672":"4","90673":"1","90674":"2","94682":"4","89180":"4","88822":"3","94400":"2","89641":"1","86058":"2","86059":"2","86061":"1","89485":"3","89459":"4","90507":"3","90381":"5","85653":"2","89645":"3","89637":"4","91009":"2","91000":"2","94886":"3","88304":"1","88918":"1","86397":"1","94969":"2","88508":"4","88507":"3","89694":"2","90141":"2","89767":"2","88895":"2","95419":"3","89878":"1","87823":"2","95920":"4","96397":"1","94851":"1","89790":"4","89642":"2","96743":"4","89715":"5","88295":"3","86706":"2","90647":"2","90649":"6","90650":"2","95354":"3","95355":"4","91721":"3","59689":"4","88506":"4","88509":"2","95532":"1","95830":"4","97436":"4","84974":"3","87972":"4","95802":"5","89518":"3","89654":"4","95801":"6","85956":"1","88045":"2","95093":"1","95094":"3","95383":"2","94983":"4","94663":"1","94661":"1","94662":"1","94664":"2","94670":"1","94669":"1","94660":"1","94136":"1","94148":"1","94140":"1","94139":"1","94134":"1","94977":"2","94144":"1","94145":"1","94576":"1","97718":"1","94157":"1","94665":"2","94158":"1","97384":"3","97381":"2","94816":"1","94815":"2","94821":"4","94820":"2","88415":"3","90806":"1","94142":"1","94138":"4","87532":"4","96294":"3","88510":"4","96398":"3","96399":"1","96373":"1","90061":"3","90220":"1","90633":"1","94285":"3","94766":"4","94320":"2","94307":"1","94309":"1","94308":"3","90499":"1","90066":"2","90186":"3","94479":"2","98208":"3","95166":"2","98296":"1","98306":"3","89704":"4","88757":"2","88754":"4","90201":"3","97745":"4","95561":"1","95562":"3","95563":"3","95565":"4","95566":"1","95564":"1","96421":"2","96727":"4","97371":"4"};
    window.sincronizarDaBase = async () => {
        const produtos = await carregarBaseProdutos(db, cpIdAtual);
        if (!produtos.length) { mostrarToast('Nenhum produto salvo ainda. Suba a planilha na tela inicial.', 'error'); return; }
        const correcoes = {};
        produtos.forEach(p => {
            if (p.COD === '89368' && String(p.LIN).trim() === '2232') { p.LIN = '-'; correcoes[p.COD + '/LIN'] = '-'; }
            else if (String(p.LIN).trim() === '2232' && LINHA_CORRETA[p.COD]) {
                p.LIN = LINHA_CORRETA[p.COD];
                correcoes[p.COD + '/LIN'] = p.LIN;
            }
        });
        if (Object.keys(correcoes).length) {
            try { await update(ref(db, `cps/${cpIdAtual}/produtos`), correcoes); } catch (e) { console.error(e); }
        }
        const rows = [['Cod Material','Desc Material','','','Estacao','Rack','Linha Prod Alocado','Coluna Prod Alocado','Total Físico','','Disponível'],
            ...produtos.map(p => [p.COD, p.NOM, '', '', p.RUA, p.RCK, p.LIN, p.COL, p.FIS, '', p.EST])];
        await processarPlanilhaEstoque(rows);
    };

    async function mostrarStatusBase() {
        const el = document.getElementById('baseSalvaStatus');
        if (!el || !cpIdAtual) return;
        try {
            const resumo = await carregarResumoBase(db, cpIdAtual);
            el.innerHTML = resumo
                ? `✅ <b>${resumo.totalFisico} produtos com físico salvos</b> na base única — não precisa subir planilha aqui.`
                : '✅ Base única salva — não precisa subir planilha aqui.';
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
                let detalhes = `📊 +${novos} novos | ${atualizados} ajustados | ${preservados} preservados | 🗂️ Base única: ${resumoBase.totalFisico} produtos com físico salvos`;
                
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
        if (tPend > 0) { html += `<div style="font-weight:600;margin-top:15px;">📦 Validar quantidade:</div><div style="margin:5px 0;"><label style="font-weight:600;">Quantidade (disp: ${Math.round(tPend)} un):</label><input type="number" id="inputQuantidade" class="modal-input" min="1" max="${Math.round(tPend)}" value="${Math.round(tPend)}"></div><div style="margin:5px 0;"><label style="font-weight:600;">📅 Data (MM/AAAA):</label><input type="text" id="inputMesAno" class="modal-input" placeholder="MM/AAAA" maxlength="7"></div><button class="btn-salvar" data-permissao="gestao.editar" onclick="window.salvarValidade()">✅ ADICIONAR VALIDADE</button><button class="btn-sem-vencimento" data-permissao="gestao.editar" onclick="window.salvarSemVencimento()">♾️ SEM VENCIMENTO</button><div style="margin:10px 0;padding:10px;background:var(--inconsistencia-bg);border-radius:12px;border:1px dashed var(--inconsistencia);"><p style="font-size:0.8rem;text-align:center;color:var(--inconsistencia);margin-bottom:8px;font-weight:600;">⚠️ Quantidade do sistema não confere com o físico?</p><button class="btn-inconsistencia" data-permissao="gestao.editar" onclick="window.marcarInconsistencia()" style="margin:0;" ${incAt?'disabled':''}><i class="fas fa-exclamation-triangle"></i> ${incAt?'JÁ EXISTE INCONSISTÊNCIA':'MARCAR COMO INCONSISTENTE'}</button>${incAt?'<p style="font-size:0.7rem;text-align:center;color:var(--warning);margin-top:5px;">Edite ou apague acima</p>':''}</div>`; } else { html += `<div style="text-align:center;padding:15px;background:var(--bg-primary);border-radius:12px;margin-top:15px;"><i class="fas fa-check-circle" style="color:var(--success);"></i> Todos os lotes já possuem validade!</div>`; }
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
        const lt=Object.values(inventario).filter(l=>!disponiveis || Number(disponiveis[l.codigo])>0); 
        document.getElementById('stat-lotes').innerText=lt.length; 
        document.getElementById('stat-pendentes').innerText=lt.filter(l=>!l.done&&!l.semVencimento).length; 
        document.getElementById('stat-inconsistencias').innerText=Object.values(inconsistencias).filter(inc=>!inc.resolvido).length; 
    }
    
    window.renderizarLista = () => {
        const ct=document.getElementById('lista-estoque'), od=document.getElementById('ordenarPor').value;
        if(filtroAtual==='inconsistente'){const incs=Object.entries(inconsistencias).filter(([_,inc])=>inc&&inc.resolvido!==true).map(([id,inc])=>({id,...inc})).sort((a,b)=>(b.qtdeSistema||0)-(a.qtdeSistema||0));document.getElementById('result-count').innerText=`${incs.length} itens`;if(incs.length===0){ct.innerHTML='<div class="empty-state"><i class="fas fa-check-circle" style="color:var(--success);"></i><p>✅ Nenhuma inconsistência!</p></div>';return;}ct.innerHTML=incs.map(inc=>{const df=Math.abs((inc.qtdeSistema||0)-(inc.qtdeFisico||0));const tp=inc.tipoInconsistencia==='ausente_no_sistema'?'Ausente no sistema':'Quantidade divergente';return`<div class="produto-item inconsistente" onclick="document.getElementById('manualCode').value='${inc.codigo}';window.buscarManual();"><div class="produto-header"><span class="produto-codigo">📦 ${inc.codigo} <span class="badge-inconsistente">⚠️</span></span><span class="produto-status status-inconsistente">⚠️ Inconsist.</span></div><div class="produto-desc">${(inc.desc||'Sem descrição').substring(0,60)}</div><div class="produto-detalhes"><span><i class="fas fa-database"></i> Sistema: ${inc.qtdeSistema||0} un</span><span><i class="fas fa-box"></i> Físico: ${inc.qtdeFisico||0} un</span><span style="color:var(--inconsistencia);font-weight:700;">Dif: ${df} un</span></div><div style="font-size:0.65rem;color:var(--text-secondary);margin-top:5px;">${tp} • ${new Date(inc.dataRegistro).toLocaleDateString('pt-BR')}</div></div>`;}).join('');return;}
        const gr=new Map(); Object.values(inventario).forEach(it=>{if(!gr.has(it.codigo))gr.set(it.codigo,{...it,lotes:[it],qtde:it.qtde||0});else{const ex=gr.get(it.codigo);ex.lotes.push(it);ex.qtde+=it.qtde||0;}}); let pr=Array.from(gr.values()); if(disponiveis) pr=pr.filter(p=>Number(disponiveis[p.codigo])>0); pr.forEach(p=>{p.temPendente=p.lotes.some(l=>!l.done&&!l.semVencimento);p.temConcluido=p.lotes.some(l=>l.done&&!l.semVencimento);p.temSemVencimento=p.lotes.some(l=>l.semVencimento===true);p.ehNovo=p.dataCriacao&&p.dataCriacao>=ultimaImportacao&&ultimaImportacao>0&&p.temPendente;}); if(filtroAtual!=='todos'){pr=pr.filter(p=>{if(filtroAtual==='pendente')return p.temPendente&&!p.temConcluido&&!p.temSemVencimento;if(filtroAtual==='concluido')return p.temConcluido&&!p.temPendente&&!p.temSemVencimento;if(filtroAtual==='sem-vencimento')return p.temSemVencimento&&!p.temPendente;if(filtroAtual==='novos')return p.ehNovo;return true;});} pr.sort((a,b)=>{switch(od){case'quantidade':return(b.qtde||0)-(a.qtde||0);case'quantidade-menor':return(a.qtde||0)-(b.qtde||0);case'codigo':return(a.codigo||'').localeCompare(b.codigo||'');case'nome':return(a.desc||'').localeCompare(b.desc||'');case'data':return(b.dataCriacao||0)-(a.dataCriacao||0);default:return(b.qtde||0)-(a.qtde||0);}}); document.getElementById('result-count').innerText=`${pr.length} itens disponíveis`; if(pr.length===0){ct.innerHTML='<div class="empty-state"><i class="fas fa-box-open"></i><p>Nenhum produto</p></div>';return;} const limiteGestao=window.__gestaoLimite||50; ct.innerHTML=pr.slice(0,limiteGestao).map(p=>{let s='pendente',st='Pendente',sc='status-pendente';if(p.ehNovo){s='novo';st='🆕 Novo';sc='status-novo';}else if(p.temSemVencimento&&!p.temPendente){s='sem-vencimento';st='♾️ Sem Venc.';sc='status-sem-vencimento';}else if(p.temConcluido&&!p.temPendente&&!p.temSemVencimento){s='concluido';st='Concluído';sc='status-concluido';} const bn=p.ehNovo?'<span class="badge-novo">🆕</span>':''; return`<div class="produto-item ${s}" onclick="document.getElementById('manualCode').value='${p.codigo}';window.buscarManual();"><div class="produto-header"><span class="produto-codigo">📦 ${p.codigo} ${bn}</span><span class="produto-status ${sc}">${st}</span></div><div class="produto-desc">${(p.desc||'Sem descrição').substring(0,60)}</div><div class="produto-detalhes"><span><i class="fas fa-box"></i> ${Math.round(p.qtde)} un</span></div>${p.endereco&&p.endereco!=='S/E'?`<div class="produto-endereco"><i class="fas fa-map-marker-alt"></i> ${p.endereco}</div>`:''}</div>`;}).join('')+(pr.length>limiteGestao?`<button onclick="window.__gestaoLimite=(window.__gestaoLimite||50)+50;window.renderizarLista()" style="width:100%;padding:14px;margin:10px 0;border:none;border-radius:12px;background:#16a34a;color:#fff;font-weight:700;cursor:pointer">Mostrar mais (${limiteGestao} de ${pr.length})</button>`:'');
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
    });
