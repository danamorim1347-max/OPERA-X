// OPERA X — Monitor de Performance
    // TODO(segurança): a chave antiga do imgbb foi removida do código. Gere uma chave nova
    // e avalie migrar as fotos para o Firebase Storage com regras de login.
    const IMGBB_API_KEY = '';
// ============================================================
    // CONFIGURAÇÃO
    // ============================================================
    
    const SHEET_VITORIA = "1NDBWaQrauw3V-dg6Qk9ZQ6ysCpYEedtz2HtYTydOBhw";
    const SHEET_PINHEIRO = "1yVyIxhLpjUv0RmEgAgo7GrE0ax0azFG28nFW7pKupLw";
    
    const ABA_VITORIA = "SEPARAÇÃO MAIO/26";
    const ABA_PINHEIRO = "SEPARAÇÃO ABR/26";
    
    const FIREBASE_CONFIG = {
        apiKey: "AIzaSyDlp5p7c3xpc42cRa1un_-zd3HNwqnGuQU",
        authDomain: "petisco-a5880.firebaseapp.com",
        databaseURL: "https://petisco-a5880-default-rtdb.firebaseio.com",
        projectId: "petisco-a5880",
        storageBucket: "petisco-a5880.firebasestorage.app",
        messagingSenderId: "211799950005",
        appId: "1:211799950005:web:836bb02c084bc906bdf4fc"
    };
    firebase.initializeApp(FIREBASE_CONFIG);
    const db = firebase.database();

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
        firebase.auth().onAuthStateChanged(user => { overlay.style.display = user ? 'none' : 'flex'; });
        overlay.querySelector('#opera-login-form').addEventListener('submit', async e => {
            e.preventDefault();
            const erro = overlay.querySelector('#opera-login-erro');
            erro.style.display = 'none';
            try {
                await firebase.auth().signInWithEmailAndPassword(
                    overlay.querySelector('#opera-login-email').value.trim(),
                    overlay.querySelector('#opera-login-senha').value);
                location.reload();
            } catch (err) {
                erro.textContent = 'Não foi possível entrar. Confira e-mail e senha.';
                erro.style.display = 'block';
            }
        });
    })();


    let dadosVitoria = [], dadosPinheiro = [];
    let estoqueVitoria = [], estoquePinheiro = [];
    let fotos = {};
    let filtroAtual = 'mes';
    let modoAtual = 'COMPARE';
    let tempoProgresso = 0;
    let chartPizza = null, chartTempo = null;

    function notificar(msg, erro = false) {
        const toast = document.getElementById('toast');
        document.getElementById('toastMsg').innerHTML = msg;
        toast.classList.remove('hidden');
        toast.style.borderColor = erro ? '#ef4444' : '#3b82f6';
        setTimeout(() => toast.classList.add('hidden'), 3000);
    }

    function mostrarLoading(show) {
        const div = document.getElementById('loadingRanking');
        if(div) div.style.display = show ? 'flex' : 'none';
    }

    // FUNÇÃO CORRIGIDA PARA PARSE DE HORA - SUPORTA MÚLTIPLOS FORMATOS
    function parseHoraCompleta(valor) {
        if (!valor || valor === 'null' || valor === '') return null;
        
        // Se for número (minutos desde meia-noite)
        if (typeof valor === 'number') {
            if (valor > 0 && valor < 1440) return valor;
            return null;
        }
        
        const str = String(valor).trim();
        
        // Formato: "08:30" ou "8:30"
        const matchSimples = str.match(/^(\d{1,2}):(\d{2})$/);
        if (matchSimples) {
            return parseInt(matchSimples[1]) * 60 + parseInt(matchSimples[2]);
        }
        
        // Formato: "08:30:00"
        const matchCompleto = str.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
        if (matchCompleto) {
            return parseInt(matchCompleto[1]) * 60 + parseInt(matchCompleto[2]);
        }
        
        // Formato: "8:30 AM" ou "08:30 AM"
        const matchAmPm = str.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
        if (matchAmPm) {
            let hora = parseInt(matchAmPm[1]);
            const minuto = parseInt(matchAmPm[2]);
            const ampm = matchAmPm[3].toUpperCase();
            if (ampm === 'PM' && hora !== 12) hora += 12;
            if (ampm === 'AM' && hora === 12) hora = 0;
            return hora * 60 + minuto;
        }
        
        // Tentar converter data completa
        const dataTeste = new Date(str);
        if (!isNaN(dataTeste.getTime()) && dataTeste.getHours() > 0) {
            return dataTeste.getHours() * 60 + dataTeste.getMinutes();
        }
        
        return null;
    }

    function carregarPlanilha(sheetId, abaNome, callbackNome, resolve) {
        const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=responseHandler:${callbackNome}&sheet=${encodeURIComponent(abaNome)}`;
        
        window[callbackNome] = function(resposta) {
            delete window[callbackNome];
            if (!resposta || !resposta.table || !resposta.table.rows) {
                resolve([]);
                return;
            }
            
            const dados = [];
            console.log(`Processando ${abaNome}...`);
            
            for (const row of resposta.table.rows) {
                if (!row.c || row.c.length < 4) continue;
                
                const nome = row.c[2]?.v;
                if (!nome || String(nome).toUpperCase().includes('TOTAL')) continue;
                
                // Data
                let data = null;
                const dataRaw = row.c[0]?.v || row.c[0]?.f;
                if (dataRaw && dataRaw.toString().includes('Date')) {
                    const m = dataRaw.toString().match(/Date\((\d+),(\d+),(\d+)\)/);
                    if (m) data = new Date(parseInt(m[1]), parseInt(m[2]), parseInt(m[3]));
                } else if (row.c[0]?.f) {
                    const parts = row.c[0].f.split('/');
                    if (parts.length === 3) data = new Date(parts[2], parts[1]-1, parts[0]);
                } else if (typeof dataRaw === 'string') {
                    const parts = dataRaw.split('/');
                    if (parts.length === 3) data = new Date(parts[2], parts[1]-1, parts[0]);
                }
                
                const qtd = parseInt(row.c[3]?.v) || 0;
                const itens = parseInt(row.c[4]?.v) || 0;
                
                // Horários - CORRIGIDO
                const inicioRaw = row.c[5]?.v || row.c[5]?.f || '';
                const fimRaw = row.c[6]?.v || row.c[6]?.f || '';
                
                const inicio = parseHoraCompleta(inicioRaw);
                const fim = parseHoraCompleta(fimRaw);
                
                let tempo = 0;
                if (inicio !== null && fim !== null && inicio > 0 && fim > 0) {
                    tempo = fim - inicio;
                    if (tempo < 0) tempo += 1440;
                    if (tempo > 480) tempo = 0;
                }
                
                if (data && qtd > 0) {
                    dados.push({
                        data: data,
                        nome: String(nome).trim().toUpperCase(),
                        qtd: qtd,
                        itens: itens,
                        tempo: tempo
                    });
                }
            }
            
            console.log(`📊 ${abaNome}: ${dados.length} registros processados`);
            resolve(dados);
        };
        
        const script = document.createElement('script');
        script.src = url;
        document.body.appendChild(script);
        
        setTimeout(() => {
            if (window[callbackNome]) {
                delete window[callbackNome];
                resolve([]);
            }
        }, 15000);
    }

    async function carregarTudo() {
        mostrarLoading(true);
        notificar("Carregando dados...");
        
        const vitoriaPromise = new Promise((resolve) => {
            carregarPlanilha(SHEET_VITORIA, ABA_VITORIA, "callback_vitoria_" + Date.now(), resolve);
        });
        
        const pinheiroPromise = new Promise((resolve) => {
            carregarPlanilha(SHEET_PINHEIRO, ABA_PINHEIRO, "callback_pinheiro_" + Date.now(), resolve);
        });
        
        const [vitoria, pinheiro] = await Promise.all([vitoriaPromise, pinheiroPromise]);
        
        dadosVitoria = vitoria;
        dadosPinheiro = pinheiro;
        
        console.log(`✅ VITÓRIA: ${dadosVitoria.length} registros`);
        console.log(`✅ PINHEIRO: ${dadosPinheiro.length} registros`);
        
        if (dadosVitoria.length === 0) {
            notificar(`❌ VD VITÓRIA: Nenhum dado na aba "${ABA_VITORIA}"`, true);
        } else {
            notificar(`✅ VD VITÓRIA: ${dadosVitoria.length} pedidos`);
        }
        
        if (dadosPinheiro.length === 0) {
            notificar(`❌ VD PINHEIRO: Nenhum dado na aba "${ABA_PINHEIRO}"`, true);
        } else {
            notificar(`✅ VD PINHEIRO: ${dadosPinheiro.length} pedidos`);
        }
        
        db.ref('estoque_vitoria').on('value', snap => { estoqueVitoria = snap.val() || []; atualizarUI(); });
        db.ref('estoque_pinheiro').on('value', snap => { estoquePinheiro = snap.val() || []; atualizarUI(); });
        db.ref('fotos_separadores').on('value', snap => { fotos = snap.val() || {}; atualizarUI(); });
        
        mostrarLoading(false);
        atualizarUI();
    }

    function filtrarPeriodo(dados) {
        const hoje = new Date(); 
        hoje.setHours(0,0,0,0);
        return dados.filter(item => {
            if(!item.data) return false;
            const diff = (hoje - item.data) / 86400000;
            if(filtroAtual === 'hoje') return item.data.toDateString() === hoje.toDateString();
            if(filtroAtual === 'semana') return diff >= 0 && diff <= 7;
            return item.data.getMonth() === hoje.getMonth() && item.data.getFullYear() === hoje.getFullYear();
        });
    }

    function processarDados(dados) {
        const grupo = {};
        let totalTempo = 0, totalPedidos = 0, totalItens = 0;
        
        dados.forEach(d => {
            if(!grupo[d.nome]) grupo[d.nome] = { qtd:0, tempo:0, itens:0 };
            grupo[d.nome].qtd += d.qtd;
            grupo[d.nome].tempo += d.tempo;
            grupo[d.nome].itens += d.itens;
            totalTempo += d.tempo;
            totalPedidos += d.qtd;
            totalItens += d.itens;
        });
        
        const ranking = Object.entries(grupo).map(([nome, v]) => ({
            nome, 
            qtd: v.qtd, 
            itens: v.itens, 
            tempoTotal: v.tempo,
            tempoMedio: v.qtd > 0 && v.tempo > 0 ? (v.tempo / v.qtd).toFixed(1) : 0,
            mediaItens: v.qtd > 0 ? (v.itens / v.qtd).toFixed(1) : 0,
            produtividade: (v.qtd > 0 && v.tempo > 0) ? (v.itens / (v.tempo / 60)).toFixed(1) : 0
        })).sort((a,b) => b.qtd - a.qtd);
        
        const mediaEquipe = ranking.length ? Math.round(totalPedidos / ranking.length) : 0;
        const tempoMedioGeral = totalPedidos > 0 ? (totalTempo / totalPedidos).toFixed(1) : 0;
        
        return { ranking, totalPedidos, totalItens, totalTempo, mediaEquipe, tempoMedioGeral };
    }

    function atualizarUI() {
        if(modoAtual === 'COMPARE') {
            renderizarComparativo();
        } else {
            const dados = modoAtual === 'VITORIA' ? dadosVitoria : dadosPinheiro;
            const nome = modoAtual === 'VITORIA' ? 'VD VITÓRIA' : 'VD PINHEIRO';
            renderizarIndividual(dados, nome);
        }
        renderizarPodiumGlobal();
        renderizarStock();
    }

    function renderizarComparativo() {
        document.getElementById('individualMetrics').style.display = 'none';
        document.getElementById('compareMetrics').style.display = 'grid';
        
        const filtV = filtrarPeriodo(dadosVitoria);
        const filtP = filtrarPeriodo(dadosPinheiro);
        const procV = processarDados(filtV);
        const procP = processarDados(filtP);
        
        document.getElementById('compareMetrics').innerHTML = `
            <div class="compare-card">
                <div class="compare-title"><i class="fas fa-store text-blue-500"></i> VD VITÓRIA</div>
                <div class="compare-stats">
                    <div class="compare-stat"><div class="compare-stat-value text-blue-500">${procV.totalPedidos}</div><div class="compare-stat-label">PEDIDOS</div></div>
                    <div class="compare-stat"><div class="compare-stat-value text-orange-500">${procV.totalItens}</div><div class="compare-stat-label">ITENS</div></div>
                    <div class="compare-stat"><div class="compare-stat-value text-emerald-500">${procV.mediaEquipe}</div><div class="compare-stat-label">MÉDIA EQUIPE</div></div>
                    <div class="compare-stat"><div class="compare-stat-value text-purple-500">${procV.tempoMedioGeral}m</div><div class="compare-stat-label">MIN/PEDIDO</div></div>
                </div>
            </div>
            <div class="compare-card">
                <div class="compare-title"><i class="fas fa-store text-yellow-500"></i> VD PINHEIRO</div>
                <div class="compare-stats">
                    <div class="compare-stat"><div class="compare-stat-value text-yellow-500">${procP.totalPedidos}</div><div class="compare-stat-label">PEDIDOS</div></div>
                    <div class="compare-stat"><div class="compare-stat-value text-orange-500">${procP.totalItens}</div><div class="compare-stat-label">ITENS</div></div>
                    <div class="compare-stat"><div class="compare-stat-value text-emerald-500">${procP.mediaEquipe}</div><div class="compare-stat-label">MÉDIA EQUIPE</div></div>
                    <div class="compare-stat"><div class="compare-stat-value text-purple-500">${procP.tempoMedioGeral}m</div><div class="compare-stat-label">MIN/PEDIDO</div></div>
                </div>
            </div>
        `;
        
        const topV = procV.ranking.slice(0,5);
        const topP = procP.ranking.slice(0,5);
        const labels = [...new Set([...topV.map(r=>r.nome.split(' ')[0]), ...topP.map(r=>r.nome.split(' ')[0])])].slice(0,6);
        
        if(chartPizza) chartPizza.destroy();
        chartPizza = new Chart(document.getElementById('chartPizza'), {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    { label: 'VD VITÓRIA', data: labels.map(l => topV.find(r=>r.nome.split(' ')[0]===l)?.qtd || 0), backgroundColor: '#3b82f6', borderRadius: 6 },
                    { label: 'VD PINHEIRO', data: labels.map(l => topP.find(r=>r.nome.split(' ')[0]===l)?.qtd || 0), backgroundColor: '#f59e0b', borderRadius: 6 }
                ]
            },
            options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { position: 'top', labels: { color: '#8b9dc3', font: { size: 10 } } } } }
        });
        
        if(chartTempo) chartTempo.destroy();
        chartTempo = new Chart(document.getElementById('chartTempo'), {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    { label: 'VD VITÓRIA', data: labels.map(l => topV.find(r=>r.nome.split(' ')[0]===l)?.tempoMedio || 0), backgroundColor: '#3b82f6', borderRadius: 6 },
                    { label: 'VD PINHEIRO', data: labels.map(l => topP.find(r=>r.nome.split(' ')[0]===l)?.tempoMedio || 0), backgroundColor: '#f59e0b', borderRadius: 6 }
                ]
            },
            options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { position: 'top', labels: { color: '#8b9dc3', font: { size: 10 } } } } }
        });
        
        const todosNomes = [...new Set([...procV.ranking.map(r=>r.nome), ...procP.ranking.map(r=>r.nome)])];
        const combinado = todosNomes.map(nome => ({
            nome,
            vitoria: procV.ranking.find(r=>r.nome===nome)?.qtd || 0,
            pinheiro: procP.ranking.find(r=>r.nome===nome)?.qtd || 0,
            total: (procV.ranking.find(r=>r.nome===nome)?.qtd || 0) + (procP.ranking.find(r=>r.nome===nome)?.qtd || 0)
        })).sort((a,b) => b.total - a.total).slice(0,15);
        
        const tbody = document.getElementById('rankingBody');
        tbody.innerHTML = combinado.map((r,i) => {
            const foto = fotos[r.nome.replace(/\s/g,'_')] || `https://ui-avatars.com/api/?name=${encodeURIComponent(r.nome)}&background=1e293b&color=fff&size=32&bold=true`;
            let rowClass = i===0 ? 'rank-1' : (i===1 ? 'rank-2' : (i===2 ? 'rank-3' : ''));
            return `<tr class="${rowClass}">
                <td class="font-black text-slate-400">#${i+1}</td>
                <td class="flex items-center gap-2"><div class="avatar-small"><img src="${foto}"></div><span class="font-bold text-xs">${r.nome.length > 18 ? r.nome.substring(0,18)+'...' : r.nome}</span></td>
                <td class="text-center"><span class="text-blue-500">${r.vitoria}</span> | <span class="text-yellow-500">${r.pinheiro}</span></td>
                <td class="text-center font-bold text-emerald-500">${r.total}</td>
                <td class="text-center">-</td><td class="text-center">-</td><td class="text-center">-</td>
                <td class="text-center"><span class="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-500 text-[9px] font-bold">COMPARE</span></td>
            </tr>`;
        }).join('');
    }

    function renderizarIndividual(dados, nomeUnidade) {
        document.getElementById('individualMetrics').style.display = 'grid';
        document.getElementById('compareMetrics').style.display = 'none';
        
        const filtrados = filtrarPeriodo(dados);
        const { ranking, totalPedidos, totalItens, totalTempo, mediaEquipe, tempoMedioGeral } = processarDados(filtrados);
        const melhor = ranking[0]?.nome || '-';
        const pior = ranking[ranking.length-1]?.nome || '-';
        
        document.getElementById('individualMetrics').innerHTML = `
            <div class="metric-card border-l-blue-500"><div class="metric-label">TOTAL PEDIDOS</div><div class="metric-value">${totalPedidos}</div></div>
            <div class="metric-card border-l-orange-500"><div class="metric-label">TOTAL ITENS</div><div class="metric-value">${totalItens}</div></div>
            <div class="metric-card border-l-emerald-500"><div class="metric-label">MÉDIA EQUIPE</div><div class="metric-value">${mediaEquipe}</div></div>
            <div class="metric-card border-l-purple-500"><div class="metric-label">MIN/PEDIDO</div><div class="metric-value">${tempoMedioGeral}m</div></div>
            <div class="metric-card border-l-yellow-500"><div class="metric-label">MELHOR</div><div class="metric-value text-sm truncate">${melhor}</div></div>
            <div class="metric-card border-l-rose-500"><div class="metric-label">PIOR</div><div class="metric-value text-sm truncate">${pior}</div></div>
        `;
        
        const labels = ranking.slice(0,5).map(r=>r.nome.split(' ')[0]);
        const valores = ranking.slice(0,5).map(r=>r.qtd);
        const tempos = ranking.slice(0,5).map(r=>parseFloat(r.tempoMedio));
        
        if(chartPizza) chartPizza.destroy();
        chartPizza = new Chart(document.getElementById('chartPizza'), {
            type: 'doughnut',
            data: { labels, datasets: [{ data: valores, backgroundColor: ['#3b82f6','#ef4444','#10b981','#f59e0b','#8b5cf6'], borderWidth: 0 }] },
            options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { position: 'bottom', labels: { color: '#8b9dc3', font: { size: 9 } } } } }
        });
        
        if(chartTempo) chartTempo.destroy();
        chartTempo = new Chart(document.getElementById('chartTempo'), {
            type: 'bar',
            data: { labels, datasets: [{ data: tempos, backgroundColor: '#a855f7', borderRadius: 6 }] },
            options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.05)' }, title: { display: true, text: 'minutos/pedido', color: '#8b9dc3', font: { size: 9 } } } } }
        });
        
        const tbody = document.getElementById('rankingBody');
        tbody.innerHTML = ranking.slice(0,15).map((r,i) => {
            const foto = fotos[r.nome.replace(/\s/g,'_')] || `https://ui-avatars.com/api/?name=${encodeURIComponent(r.nome)}&background=1e293b&color=fff&size=32&bold=true`;
            let rowClass = i===0 ? 'rank-1' : (i===1 ? 'rank-2' : (i===2 ? 'rank-3' : ''));
            return `<tr class="${rowClass}">
                <td class="font-black text-slate-400">#${i+1}</td>
                <td class="flex items-center gap-2 cursor-pointer" onclick="uploadFoto('${r.nome}')"><div class="avatar-small"><img src="${foto}"></div><span class="font-bold text-xs">${r.nome.length > 18 ? r.nome.substring(0,18)+'...' : r.nome}</span></td>
                <td class="text-center font-black text-blue-500">${r.qtd}</td>
                <td class="text-center text-orange-500">${r.itens}</td>
                <td class="text-center text-purple-500">${r.mediaItens}</td>
                <td class="text-center font-black ${r.tempoMedio > 0 ? 'text-emerald-500' : 'text-slate-500'}">${r.tempoMedio > 0 ? r.tempoMedio+'m' : '-'}</td>
                <td class="text-center font-black text-amber-500">${r.produtividade}</td>
                <td class="text-center"><span class="px-2 py-0.5 rounded-full text-[9px] font-bold ${r.qtd >= mediaEquipe ? 'bg-emerald-500/20 text-emerald-500' : 'bg-rose-500/20 text-rose-500'}">${r.qtd >= mediaEquipe ? 'META' : '↓'}</span></td>
            </tr>`;
        }).join('');
    }

    function renderizarPodiumGlobal() {
        const todos = modoAtual === 'COMPARE' ? [...dadosVitoria, ...dadosPinheiro] : (modoAtual === 'VITORIA' ? dadosVitoria : dadosPinheiro);
        const filtrados = filtrarPeriodo(todos);
        const { ranking } = processarDados(filtrados);
        const podium = ranking.slice(0,3);
        
        const container = document.getElementById('podiumContainer');
        if(!podium.length) {
            container.innerHTML = '<div class="text-center text-slate-500 w-full">Sem dados no período</div>';
            return;
        }
        
        const items = [];
        if(podium[1]) items.push({ ...podium[1], class: 'avatar-lg', medal: '🥈' });
        if(podium[0]) items.push({ ...podium[0], class: 'avatar-xl', medal: '🥇' });
        if(podium[2]) items.push({ ...podium[2], class: 'avatar-md', medal: '🥉' });
        
        container.innerHTML = items.map(item => {
            const foto = fotos[item.nome.replace(/\s/g,'_')] || `https://ui-avatars.com/api/?name=${encodeURIComponent(item.nome)}&background=1e293b&color=fff&size=100&bold=true`;
            return `<div class="podium-item">
                <div class="${item.class}"><img src="${foto}"></div>
                <div class="text-xs font-bold mt-1">${item.nome.split(' ')[0]}</div>
                <div class="text-lg font-black text-blue-500">${item.qtd}</div>
                <div class="text-sm">${item.medal}</div>
            </div>`;
        }).join('');
    }

    function renderizarStock() {
        const container = document.getElementById('stockCard');
        
        const totalV = estoqueVitoria.length;
        const comV = estoqueVitoria.filter(i => i.endereco && !["", "null", "0", "sem"].includes(String(i.endereco).trim().toLowerCase())).length;
        const semV = totalV - comV;
        const percV = totalV ? Math.round((comV / totalV) * 100) : 0;
        
        const totalP = estoquePinheiro.length;
        const comP = estoquePinheiro.filter(i => i.endereco && !["", "null", "0", "sem"].includes(String(i.endereco).trim().toLowerCase())).length;
        const semP = totalP - comP;
        const percP = totalP ? Math.round((comP / totalP) * 100) : 0;
        
        if (modoAtual === 'COMPARE') {
            container.innerHTML = `
                <div class="card-header"><i class="fas fa-boxes mr-2"></i> ESTOQUE</div>
                <div class="p-3">
                    <div class="grid-compare" style="gap:12px">
                        <div class="stock-card">
                            <div class="stat-number text-blue-500">${totalV}</div>
                            <div class="stat-label">TOTAL DE ITENS</div>
                            <div class="progress-bar mt-2"><div class="progress-fill bg-blue-500" style="width:${percV}%"></div></div>
                            <div class="stat-group mt-2">
                                <div><span class="text-emerald text-lg font-black">${comV}</span><br><span class="text-[9px] text-slate-500">Endereçados</span></div>
                                <div><span class="text-rose text-lg font-black">${semV}</span><br><span class="text-[9px] text-slate-500">Sem endereço</span></div>
                                <div><span class="text-blue text-lg font-black">${percV}%</span><br><span class="text-[9px] text-slate-500">Ocupação</span></div>
                            </div>
                            <button onclick="uploadEstoque('VITORIA')" class="btn-upload w-full mt-3">📤 UPLOAD</button>
                        </div>
                        <div class="stock-card">
                            <div class="stat-number text-yellow-500">${totalP}</div>
                            <div class="stat-label">TOTAL DE ITENS</div>
                            <div class="progress-bar mt-2"><div class="progress-fill bg-yellow-500" style="width:${percP}%"></div></div>
                            <div class="stat-group mt-2">
                                <div><span class="text-emerald text-lg font-black">${comP}</span><br><span class="text-[9px] text-slate-500">Endereçados</span></div>
                                <div><span class="text-rose text-lg font-black">${semP}</span><br><span class="text-[9px] text-slate-500">Sem endereço</span></div>
                                <div><span class="text-yellow text-lg font-black">${percP}%</span><br><span class="text-[9px] text-slate-500">Ocupação</span></div>
                            </div>
                            <button onclick="uploadEstoque('PINHEIRO')" class="btn-upload w-full mt-3">📤 UPLOAD</button>
                        </div>
                    </div>
                </div>
            `;
        } else if (modoAtual === 'VITORIA') {
            container.innerHTML = `
                <div class="card-header"><i class="fas fa-boxes mr-2"></i> ESTOQUE VD VITÓRIA</div>
                <div class="p-3">
                    <div class="stock-card">
                        <div class="stat-number text-blue-500">${totalV}</div>
                        <div class="stat-label">TOTAL DE ITENS</div>
                        <div class="progress-bar mt-2"><div class="progress-fill bg-blue-500" style="width:${percV}%"></div></div>
                        <div class="stat-group mt-3">
                            <div><span class="text-emerald text-xl font-black">${comV}</span><br><span class="text-[9px] text-slate-500">Endereçados</span></div>
                            <div><span class="text-rose text-xl font-black">${semV}</span><br><span class="text-[9px] text-slate-500">Sem endereço</span></div>
                            <div><span class="text-blue text-xl font-black">${percV}%</span><br><span class="text-[9px] text-slate-500">Ocupação</span></div>
                        </div>
                        <button onclick="uploadEstoque('VITORIA')" class="btn-upload w-full mt-4">📤 UPLOAD PLANILHA</button>
                        <button onclick="verSemEndereco('VITORIA')" class="w-full mt-2 text-[10px] text-rose-400 hover:text-rose-300">🔍 Ver itens sem localização</button>
                    </div>
                </div>
            `;
        } else {
            container.innerHTML = `
                <div class="card-header"><i class="fas fa-boxes mr-2"></i> ESTOQUE VD PINHEIRO</div>
                <div class="p-3">
                    <div class="stock-card">
                        <div class="stat-number text-yellow-500">${totalP}</div>
                        <div class="stat-label">TOTAL DE ITENS</div>
                        <div class="progress-bar mt-2"><div class="progress-fill bg-yellow-500" style="width:${percP}%"></div></div>
                        <div class="stat-group mt-3">
                            <div><span class="text-emerald text-xl font-black">${comP}</span><br><span class="text-[9px] text-slate-500">Endereçados</span></div>
                            <div><span class="text-rose text-xl font-black">${semP}</span><br><span class="text-[9px] text-slate-500">Sem endereço</span></div>
                            <div><span class="text-yellow text-xl font-black">${percP}%</span><br><span class="text-[9px] text-slate-500">Ocupação</span></div>
                        </div>
                        <button onclick="uploadEstoque('PINHEIRO')" class="btn-upload w-full mt-4">📤 UPLOAD PLANILHA</button>
                        <button onclick="verSemEndereco('PINHEIRO')" class="w-full mt-2 text-[10px] text-rose-400 hover:text-rose-300">🔍 Ver itens sem localização</button>
                    </div>
                </div>
            `;
        }
    }

    window.uploadEstoque = (unidadeKey) => {
        const input = document.getElementById('fileInput');
        input.onchange = async e => {
            const file = e.target.files[0];
            if (!file) return notificar("Selecione um arquivo", true);
            const path = unidadeKey === 'VITORIA' ? 'estoque_vitoria' : 'estoque_pinheiro';
            const nome = unidadeKey === 'VITORIA' ? 'VD VITÓRIA' : 'VD PINHEIRO';
            notificar(`Enviando estoque para ${nome}...`);
            const reader = new FileReader();
            reader.onload = (ev) => {
                const data = new Uint8Array(ev.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });
                const processed = rows.slice(1).map(row => ({
                    codigo: String(row[0] || "").trim().toUpperCase(),
                    descricao: String(row[1] || "SEM DESCRIÇÃO").trim().toUpperCase(),
                    endereco: String(row[4] || "").trim().toLowerCase(),
                    disponivel: parseFloat(row[10]) || 0
                })).filter(x => x.codigo);
                db.ref(path).set(processed).then(() => notificar(`✅ ${nome}: ${processed.length} itens`));
            };
            reader.readAsArrayBuffer(file);
        };
        input.click();
    };

    window.verSemEndereco = (unidadeKey) => {
        const estoque = unidadeKey === 'VITORIA' ? estoqueVitoria : estoquePinheiro;
        const sem = estoque.filter(i => ["", "null", "0", "sem"].includes(String(i.endereco).trim().toLowerCase()));
        const tbody = document.getElementById('modalTableBody');
        tbody.innerHTML = sem.slice(0, 50).map(i => `<tr><td class="text-blue-500 font-mono text-xs">${i.codigo}</td><td class="text-xs">${i.descricao?.substring(0, 50) || '-'}</td><td class="text-right text-rose-500 font-bold">${i.disponivel}</td></td>`).join('') || '<tr><td colspan="3" class="text-center text-emerald-500 py-4">✅ Todos os itens têm endereço!</td></tr>';
        document.getElementById('modalEndereco').classList.remove('hidden');
    };

    window.closeModal = () => document.getElementById('modalEndereco').classList.add('hidden');
    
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
                if (r.success) db.ref('fotos_separadores/' + nome.replace(/\s/g, '_')).set(r.data.url);
                notificar("📸 Foto enviada!");
            } catch (err) { notificar("Erro ao enviar foto", true); }
        };
        input.click();
    };

    function setFilter(tipo) {
        filtroAtual = tipo;
        document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
        const btnMap = { hoje: 'btnHoje', semana: 'btnSemana', mes: 'btnMes' };
        const btn = document.getElementById(btnMap[tipo]);
        if (btn) btn.classList.add('active');
        atualizarUI();
        tempoProgresso = 0;
    }

    setInterval(() => {
        if ((dadosVitoria.length || dadosPinheiro.length) && filtroAtual !== 'personalizado') {
            tempoProgresso += 0.5;
            document.getElementById('timelineBar').style.width = tempoProgresso + '%';
            if (tempoProgresso >= 100) {
                const ciclos = ['hoje', 'semana', 'mes'];
                const next = ciclos[(ciclos.indexOf(filtroAtual) + 1) % 3];
                setFilter(next);
                tempoProgresso = 0;
            }
        }
    }, 150);

    document.getElementById('unidadeSelect').addEventListener('change', (e) => {
        modoAtual = e.target.value;
        atualizarUI();
    });

    carregarTudo();
