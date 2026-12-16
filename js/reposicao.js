// OPERA X — Reposição
const firebaseConfig = {
            apiKey: "AIzaSyCiy4DOVPYYr_UtglmnVWUdZ8SqM26Neo8",
            authDomain: "zpl47-f751d.firebaseapp.com",
            projectId: "zpl47-f751d",
            databaseURL: "https://zpl47-f751d-default-rtdb.firebaseio.com"
        };
        firebase.initializeApp(firebaseConfig);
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


        const SPREADSHEET_CONFIG = {
            ID: '1pQD4qViThkVjxsbFj8yrG7p2wdW0vuo_197hKVtvTRY',
            ABA: 'REPOSIÇÃO ABRIL26'
        };

        const Utils = {
            cleanId: (c) => String(c || '').replace(/\D/g, '').length === 13 ? String(c).substring(7, 12) : String(c).replace(/\D/g, ''),
            formatCoord: (v) => String(v || '').replace(/^(rua|rack|rck|r|niv|col)\s*/gi, '').trim(),
            sanitizeText: (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase(),
            escapeHtml: (str) => {
                if (!str) return '';
                return String(str).replace(/[&<>]/g, function(m) {
                    if (m === '&') return '&amp;';
                    if (m === '<') return '&lt;';
                    if (m === '>') return '&gt;';
                    return m;
                });
            }
        };

        const Notifications = {
            show(msg, type = 'info') {
                const container = document.getElementById('notification-container');
                const n = document.createElement('div');
                n.className = `notification ${type}`;
                n.innerHTML = `<div class="notification-content font-bold text-slate-800">${msg}</div>`;
                container.appendChild(n);
                setTimeout(() => n.classList.add('show'), 10);
                setTimeout(() => { n.classList.remove('show'); setTimeout(() => n.remove(), 300); }, 3000);
            }
        };

        window.App = {
            state: { 
                mode: 'picking', 
                inventory: [], 
                activeListener: null, 
                reposicaoData: [], 
                reposicaoPendingCount: 0,
                showReposicaoER: false
            },

            ui: {
                setMode(mode) {
                    App.state.mode = mode;
                    App.state.showReposicaoER = false;
                    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
                    document.getElementById(`btn-${mode}`)?.classList.add('active');
                    this.renderPicking();
                    this.syncQueues();
                },

                updateDash() {
                    const total = App.state.inventory.length;
                    if (total === 0) return;
                    const addr = App.state.inventory.filter(p => p.RUA && p.RUA !== '-' && p.RCK && p.RCK !== '-').length;
                    const perc = ((addr / total) * 100).toFixed(1);
                    document.getElementById('dash-fill').style.width = `${perc}%`;
                    document.getElementById('dash-perc').innerText = `${perc}%`;
                },

                showReposicaoER() {
                    App.state.showReposicaoER = true;
                    this.renderPicking();
                },

                hideReposicaoER() {
                    App.state.showReposicaoER = false;
                    this.renderPicking();
                },

                renderPicking() {
                    if (App.state.showReposicaoER) {
                        document.getElementById('main-view').innerHTML = `
                            <div class="reposicao-er-dashboard">
                                <div class="reposicao-er-header">
                                    <h3><i class="fa-solid fa-clipboard-list"></i> REPOSIÇÃO ER - LISTA DE PENDÊNCIAS</h3>
                                    <button id="btnVoltarReposicao" class="btn-voltar">
                                        <i class="fa-solid fa-arrow-left"></i> VOLTAR PARA REPOSIÇÃO
                                    </button>
                                </div>
                                
                                <div class="bg-white">
                                    <button id="copyReposicaoBtn" class="btn-copiar-er">
                                        <i class="fa-regular fa-copy"></i> COPIAR LISTA (CÓDIGO QUANTIDADE)
                                    </button>
                                    
                                    <div id="reposicao-table-wrapper" class="overflow-x-auto">
                                        <div id="reposicao-loader" class="reposicao-er-loader">
                                            <i class="fa-solid fa-spinner fa-spin"></i> Carregando lista de reposição...
                                        </div>
                                        <table id="reposicao-table" class="reposicao-er-table" style="display: none;">
                                            <thead>
                                                <tr>
                                                    <th>Data</th>
                                                    <th>Solicitante</th>
                                                    <th>Código</th>
                                                    <th>Descrição Completa</th>
                                                    <th style="text-align: center">Qtd</th>
                                                    <th>Status</th>
                                                </tr>
                                            </thead>
                                            <tbody id="reposicao-tbody"></tbody>
                                        </table>
                                        <div id="reposicao-empty" class="reposicao-er-loader" style="display: none;">
                                            <i class="fa-solid fa-check-circle text-green-500"></i> Tudo pronto! Nenhuma pendência encontrada.
                                        </div>
                                    </div>
                                </div>
                            </div>
                        `;
                        
                        this.loadReposicaoData();
                        
                        document.getElementById('copyReposicaoBtn')?.addEventListener('click', () => {
                            this.copyReposicaoList();
                        });
                        
                        document.getElementById('btnVoltarReposicao')?.addEventListener('click', () => {
                            this.hideReposicaoER();
                        });
                        
                    } else {
                        document.getElementById('main-view').innerHTML = `
                            <button id="btnVerListaER" class="btn-ver-lista">
                                <i class="fa-solid fa-table-list"></i> REPOSIÇÃO ER - VER LISTA DE PENDÊNCIAS
                                <span id="pendingCountBadge" class="pending-badge-header" style="display: none;">0</span>
                            </button>

                            <div class="grid grid-cols-1 lg:grid-cols-12 gap-8">
                                <div class="lg:col-span-5 glass p-8 space-y-4 h-fit">
                                    <h3 class="text-emerald-500 font-black uppercase text-xs">Nova Reposição</h3>
                                    <textarea id="pick-text" class="input-pro w-full h-64 p-4 text-left text-sm" placeholder="Código Qtd (Ex: 87064 10)"></textarea>
                                    <button onclick="App.logic.addPicking()" class="w-full bg-emerald-600 text-white py-5 rounded-2xl font-black uppercase shadow-xl">Processar</button>
                                    <button onclick="App.logic.cleanQueue('active_separation')" class="w-full bg-rose-600/20 text-rose-500 py-3 rounded-xl font-bold uppercase text-[10px]">Limpar</button>
                                </div>
                                <div class="lg:col-span-7 glass p-8">
                                    <div class="flex justify-between items-center mb-4">
                                        <h3 class="text-xs font-black uppercase text-slate-400">Itens na Lista</h3>
                                        <button onclick="App.logic.printPickingList()" class="bg-blue-600 text-white px-4 py-2 rounded-lg text-[10px] font-black uppercase">Imprimir Lista</button>
                                    </div>
                                    <div id="queue-box"></div>
                                </div>
                            </div>
                        `;
                        
                        document.getElementById('btnVerListaER')?.addEventListener('click', () => {
                            this.showReposicaoER();
                        });
                        
                        this.checkPendingCount();
                    }
                },

                async checkPendingCount() {
                    try {
                        const url = `https://opensheet.elk.sh/${SPREADSHEET_CONFIG.ID}/${encodeURIComponent(SPREADSHEET_CONFIG.ABA)}`;
                        const response = await fetch(url);
                        
                        if (!response.ok) return;
                        
                        const data = await response.json();
                        
                        if (!Array.isArray(data)) return;
                        
                        const pendingItems = data.filter(row => {
                            const keys = Object.keys(row);
                            const codKey = keys.find(k => /cód|cod|part/i.test(k));
                            const statusKey = keys.find(k => /situa|separa|status|ok/i.test(k));
                            
                            const codValue = codKey ? String(row[codKey] || '').trim() : '';
                            const statusValue = statusKey ? String(row[statusKey] || '').trim() : '';
                            
                            return codValue !== '' && statusValue === '';
                        });
                        
                        App.state.reposicaoPendingCount = pendingItems.length;
                        App.state.reposicaoData = pendingItems;
                        
                        const badge = document.getElementById('pendingCountBadge');
                        if (badge) {
                            if (pendingItems.length > 0) {
                                badge.style.display = 'inline-block';
                                badge.innerText = pendingItems.length;
                                Notifications.show(`⚠️ ${pendingItems.length} item(ns) pendente(s) na planilha! Clique em "VER LISTA" para visualizar.`, 'warning');
                            } else {
                                badge.style.display = 'none';
                            }
                        }
                    } catch (error) {
                        console.error('Erro ao verificar pendências:', error);
                    }
                },

                async loadReposicaoData() {
                    const loader = document.getElementById('reposicao-loader');
                    const table = document.getElementById('reposicao-table');
                    const empty = document.getElementById('reposicao-empty');
                    
                    try {
                        const url = `https://opensheet.elk.sh/${SPREADSHEET_CONFIG.ID}/${encodeURIComponent(SPREADSHEET_CONFIG.ABA)}`;
                        const response = await fetch(url);
                        
                        if (!response.ok) {
                            throw new Error(`Erro ${response.status}`);
                        }
                        
                        const data = await response.json();
                        
                        if (!Array.isArray(data)) {
                            throw new Error("Dados inválidos");
                        }
                        
                        const pendingItems = data.filter(row => {
                            const keys = Object.keys(row);
                            const codKey = keys.find(k => /cód|cod|part/i.test(k));
                            const statusKey = keys.find(k => /situa|separa|status|ok/i.test(k));
                            
                            const codValue = codKey ? String(row[codKey] || '').trim() : '';
                            const statusValue = statusKey ? String(row[statusKey] || '').trim() : '';
                            
                            return codValue !== '' && statusValue === '';
                        });
                        
                        App.state.reposicaoData = pendingItems;
                        App.state.reposicaoPendingCount = pendingItems.length;
                        
                        loader.style.display = 'none';
                        
                        if (pendingItems.length > 0) {
                            this.renderReposicaoTable(pendingItems);
                            table.style.display = 'table';
                            empty.style.display = 'none';
                        } else {
                            table.style.display = 'none';
                            empty.style.display = 'block';
                        }
                        
                    } catch (error) {
                        console.error('Erro:', error);
                        loader.innerHTML = `<i class="fa-solid fa-exclamation-triangle text-red-500"></i> Erro ao conectar com a planilha. Verifique o ID e o nome da aba.`;
                    }
                },

                renderReposicaoTable(data) {
                    const tbody = document.getElementById('reposicao-tbody');
                    if (!tbody) return;
                    
                    tbody.innerHTML = data.map((row, idx) => {
                        const keys = Object.keys(row);
                        
                        const dataOriginal = String(Object.values(row)[0] || '');
                        const dataFormatada = dataOriginal.includes('/') ? dataOriginal.split(' ')[0].substring(0, 5) : dataOriginal;
                        
                        const solicitante = Object.values(row)[5] || '---';
                        
                        const codKey = keys.find(k => /cód|cod|part/i.test(k));
                        const cod = codKey ? row[codKey] : Object.values(row)[2] || '-';
                        
                        const descKey = keys.find(k => /desc/i.test(k));
                        const desc = descKey ? row[descKey] : Object.values(row)[3] || '-';
                        
                        const qtdKey = keys.find(k => /qtd|quant/i.test(k));
                        const qtd = qtdKey ? row[qtdKey] : Object.values(row)[4] || '0';
                        
                        return `
                            <tr style="animation: fadeIn 0.3s ease-out ${idx * 0.05}s forwards; opacity: 0;">
                                <td class="font-semibold text-blue-600">${Utils.escapeHtml(dataFormatada)}</td>
                                <td class="text-gray-500">${Utils.escapeHtml(solicitante)}</td>
                                <td class="font-bold text-blue-600">${Utils.escapeHtml(cod)}</td>
                                <td class="whitespace-normal break-words">${Utils.escapeHtml(desc)}</td>
                                <td class="text-center font-bold text-red-500">${Utils.escapeHtml(qtd)}</td>
                                <td><span class="badge-pendente"><i class="fa-regular fa-clock mr-1"></i>ABERTO</span></td>
                            </tr>
                        `;
                    }).join('');
                },

                copyReposicaoList() {
                    if (!App.state.reposicaoData.length) {
                        Notifications.show('Nenhum item pendente para copiar', 'info');
                        return;
                    }
                    
                    const text = App.state.reposicaoData.map(row => {
                        const keys = Object.keys(row);
                        const codKey = keys.find(k => /cód|cod|part/i.test(k));
                        const qtdKey = keys.find(k => /qtd|quant/i.test(k));
                        
                        const cod = codKey ? row[codKey] : Object.values(row)[2] || '-';
                        const qtd = qtdKey ? row[qtdKey] : Object.values(row)[4] || '0';
                        
                        return `${cod} ${qtd}`;
                    }).join('\n');
                    
                    navigator.clipboard.writeText(text).then(() => {
                        const btn = document.getElementById('copyReposicaoBtn');
                        const original = btn.innerHTML;
                        btn.innerHTML = '<i class="fa-regular fa-check-circle"></i> COPIADO!';
                        btn.classList.add('success');
                        setTimeout(() => {
                            btn.innerHTML = original;
                            btn.classList.remove('success');
                        }, 2000);
                        Notifications.show(`${App.state.reposicaoData.length} itens copiados!`, 'success');
                    });
                },

                syncQueues() {
                    if (App.state.activeListener) App.state.activeListener();
                    App.state.activeListener = db.ref('active_separation').on('value', (s) => this.renderQueueList(s.val()));
                },

                renderQueueList(data) {
                    const box = document.getElementById('queue-box');
                    if (!box) return;
                    if (!data) { box.innerHTML = '<p class="text-center text-slate-500 py-20 font-bold uppercase text-xs">Vazio</p>'; return; }
                    const items = Object.entries(data).map(([id, val]) => ({ id, ...val }));
                    items.sort((a,b) => String(a.rua + a.rck).localeCompare(String(b.rua + b.rck)));

                    box.innerHTML = items.map(i => `
                        <div class="simple-list-item">
                            <div>
                                <div class="simple-list-code">${i.codigo}</div>
                                <div class="text-[9px] text-slate-400 font-bold uppercase">${Utils.formatCoord(i.rua)}.${Utils.formatCoord(i.rck)}.${i.lin}/${i.col}</div>
                                <div class="text-[10px] text-slate-500 truncate w-40">${i.nome}</div>
                                <div class="text-[9px] text-slate-400">Físico: ${i.fisico || 0} | Disp: ${i.disponivel || 0}</div>
                            </div>
                            <div class="flex items-center gap-3">
                                <div class="simple-list-qty">${i.qty}</div>
                                <button onclick="App.logic.deleteItem('${i.id}')" class="text-rose-500 p-2"><i class="fa-solid fa-trash"></i></button>
                            </div>
                        </div>`).join('');
                }
            },

            logic: {
                async addPicking() {
                    const pickText = document.getElementById('pick-text');
                    if (!pickText) return;
                    const lines = pickText.value.split('\n').filter(l => l.trim());
                    for (let line of lines) {
                        const parts = line.trim().split(/\s+/);
                        const code = parts[0], qty = parts[1] || 1, search = Utils.cleanId(code);
                        const p = App.state.inventory.find(i => Utils.cleanId(i.COD) === search) || { NOM: 'N/E' };
                        await db.ref('active_separation').push({ 
                            codigo: code, nome: p.NOM, qty: qty, 
                            rua: p.RUA || '-', rck: p.RCK || '-', lin: p.LIN || '-', col: p.COL || '-',
                            fisico: p.FIS || '0', disponivel: p.EST || '0'
                        });
                    }
                    pickText.value = '';
                    Notifications.show('Lista gerada', 'success');
                },

                async deleteItem(id) {
                    await db.ref(`active_separation/${id}`).remove();
                },

                async cleanQueue(path) {
                    if (confirm('Limpar lista inteira?')) await db.ref(path).remove();
                },

                printPickingList() {
                    db.ref('active_separation').once('value', (snap) => {
                        const items = snap.exists() ? Object.values(snap.val()) : [];
                        items.sort((a,b) => String(a.rua + a.rck).localeCompare(String(b.rua + b.rck)));
                        
                        const printWindow = window.open('', '_blank');
                        printWindow.document.write(`
                            <html>
                            <head>
                                <title>Lista de Reposição - OPERA X</title>
                                <style>
                                    body { font-family: Arial, sans-serif; margin: 20px; }
                                    h1 { text-align: center; border-bottom: 2px solid black; padding-bottom: 10px; }
                                    .date { text-align: right; margin-top: 5px; font-weight: bold; }
                                    table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                                    th, td { border: 1px solid black; padding: 8px; text-align: left; }
                                    th { background: #f0f0f0; }
                                </style>
                            </head>
                            <body>
                                <h1>LISTA DE REPOSIÇÃO - OPERA X</h1>
                                <div class="date">${new Date().toLocaleString('pt-BR')}</div>
                                <table>
                                    <thead>
                                        <tr><th>Localização</th><th>Código</th><th>Descrição</th><th>Físico</th><th>Disponível</th><th>Qtd</th></tr>
                                    </thead>
                                    <tbody>
                                        ${items.map(i => `
                                            <tr>
                                                <td>${Utils.formatCoord(i.rua)}.${Utils.formatCoord(i.rck)}.${i.lin}/${i.col}</td>
                                                <td>${i.codigo}</td>
                                                <td>${i.nome}</td>
                                                <td>${i.fisico || 0}</td>
                                                <td>${i.disponivel || 0}</td>
                                                <td>${i.qty}</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </body>
                            </html>
                        `);
                        printWindow.document.close();
                        printWindow.print();
                    });
                },

                fileHandler: {
                    handleUpload(input) {
                        const file = input.files[0]; if (!file) return;
                        const reader = new FileReader();
                        document.getElementById('loader').classList.remove('hidden');
                        reader.onload = async (e) => {
                            const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                            const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
                            const data = {};
                            for (let i = 1; i < rows.length; i++) {
                                const r = rows[i];
                                if (r[0]) {
                                    data[r[0]] = { 
                                        COD: r[0], NOM: r[1], RUA: Utils.formatCoord(r[4]), 
                                        RCK: Utils.formatCoord(r[5]), LIN: r[6], COL: r[7], 
                                        FIS: r[8],
                                        EST: r[10]
                                    };
                                }
                            }
                            await db.ref('master_products').set(data);
                            document.getElementById('loader').classList.add('hidden');
                            Notifications.show('Banco Atualizado!', 'success');
                        };
                        reader.readAsArrayBuffer(file);
                    }
                }
            }
        };

        window.addEventListener('DOMContentLoaded', () => {
            db.ref('master_products').on('value', (snap) => {
                App.state.inventory = snap.exists() ? Object.values(snap.val()) : [];
                App.ui.updateDash();
            });
            App.ui.setMode('picking');
        });
    