// OPERA X — Ferramentas
// TODO(segurança): chave antiga do imgbb removida do código público.
// Gere uma chave nova e avalie migrar as fotos para o Firebase Storage.
const IMGBB_API_KEY = '';
    import { initializeApp } from "firebase/app";
    import { getDatabase, ref, get, set, update, remove, onValue, push, query, orderByChild, equalTo } from "firebase/database";
    import { getAuth, onAuthStateChanged, signOut } from "firebase/auth";
import { firebaseConfig } from "../js/firebase-config.js";
import { produtosDasLinhas, salvarBaseProdutos, carregarBaseProdutos } from "../js/produtos.js?v=20261223linha";
    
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
    let cpIdAtual = null;
    let cpNomeAtual = null;
    let userRoleAtual = null;
    let inventory = [];
    let fotos = {};
    let moduloAtual = 'localizar';
    let labelSubMode = 'single';
    let printQueueListener = null;
    let pickingQueueListener = null;
    let reposicaoData = [];
    let reposicaoPendingCount = 0;
    let colaboradorSelecionado = null;
    
    let spreadsheetConfig = { ID: '', ABA: '' };
    let configLoaded = false;
    
    function voltarParaIndex() {
        window.location.href = '../index.html';
    }
    
    window.voltarParaIndex = voltarParaIndex;
    
    function abrirPlanilhaOnline() {
        if (spreadsheetConfig && spreadsheetConfig.ID) {
            const url = `https://docs.google.com/spreadsheets/d/${spreadsheetConfig.ID}/edit`;
            window.open(url, '_blank');
            mostrarToast('Abrindo planilha online...', 'info');
        } else {
            mostrarToast('Configure o ID da planilha primeiro!', 'error');
            window.openConfigModal();
        }
    }
    
    window.abrirPlanilhaOnline = abrirPlanilhaOnline;
    
    async function carregarConfigPlanilha() {
        if (!cpIdAtual) return;
        
        try {
            const configSnap = await get(ref(db, `${cpIdAtual}/spreadsheet_config`));
            if (configSnap.exists()) {
                const savedConfig = configSnap.val();
                spreadsheetConfig.ID = savedConfig.ID || '';
                spreadsheetConfig.ABA = savedConfig.ABA || '';
                console.log(`📋 Config carregada para CP ${cpIdAtual}:`, spreadsheetConfig);
                configLoaded = true;
            } else {
                spreadsheetConfig = { ID: '', ABA: '' };
                configLoaded = false;
                console.log(`⚠️ CP ${cpIdAtual} sem configuração de planilha. Configure!`);
            }
        } catch (error) {
            console.error('Erro ao carregar config:', error);
            spreadsheetConfig = { ID: '', ABA: '' };
            configLoaded = false;
        }
    }
    
    async function carregarFotosLocal() {
        if (!db || !cpIdAtual) return;
        
        try {
            const fotosSnap = await get(ref(db, `fotos_separadores/${cpIdAtual}`));
            fotos = fotosSnap.val() || {};
            console.log(`📸 Fotos carregadas: ${Object.keys(fotos).length}`);
        } catch(e) {
            console.warn('Erro ao carregar fotos:', e);
            fotos = {};
        }
    }
    
    window.salvarConfigPlanilha = async () => {
        const newId = document.getElementById('configSheetId').value.trim();
        const newAba = document.getElementById('configSheetTab').value.trim();
        
        if (!newId || !newAba) {
            mostrarToast('Preencha ambos os campos!', 'error');
            return;
        }
        
        const loadingOverlay = document.getElementById('loadingOverlay');
        loadingOverlay.classList.add('active');
        try {
            await set(ref(db, `${cpIdAtual}/spreadsheet_config`), {
                ID: newId,
                ABA: newAba,
                updatedAt: Date.now(),
                updatedBy: auth.currentUser?.email || 'unknown'
            });
            
            spreadsheetConfig.ID = newId;
            spreadsheetConfig.ABA = newAba;
            configLoaded = true;
            
            mostrarToast('✅ Configuração salva exclusivamente para este CP!', 'success');
            window.closeConfigModal();
            
            if (moduloAtual === 'reposicao') {
                await checkPendingCount();
                renderPendingList();
            }
        } catch (error) {
            mostrarToast('Erro ao salvar: ' + error.message, 'error');
        } finally {
            loadingOverlay.classList.remove('active');
        }
    };
    
    window.openConfigModal = () => {
        const container = document.getElementById('configModal');
        const warningDiv = document.getElementById('emptyConfigWarning');
        
        document.getElementById('configSheetId').value = spreadsheetConfig.ID;
        document.getElementById('configSheetTab').value = spreadsheetConfig.ABA;
        
        if (!spreadsheetConfig.ID || !spreadsheetConfig.ABA) {
            if (warningDiv) warningDiv.style.display = 'block';
        } else {
            if (warningDiv) warningDiv.style.display = 'none';
        }
        
        document.getElementById('configPreview').innerHTML = `
            <p><strong>📋 Configuração atual deste CP (${cpNomeAtual || cpIdAtual}):</strong></p>
            ${spreadsheetConfig.ID ? `<p>🔗 Planilha ID: <code>${spreadsheetConfig.ID}</code></p><p>📄 Aba: <strong>${spreadsheetConfig.ABA}</strong></p><p><i class="fas fa-globe"></i> <a href="#" onclick="window.abrirPlanilhaOnline(); return false;" style="color: var(--accent);">Abrir planilha</a></p>` : '<p style="color: var(--warning);">⚠️ Nenhuma planilha configurada para este CP. Configure abaixo!</p>'}
            <hr>
            <p style="font-size: 0.6rem; color: var(--text-secondary);">✅ Cada CP tem sua própria configuração de planilha, totalmente isolada.</p>
        `;
        container.style.display = 'flex';
    };
    
    window.closeConfigModal = () => {
        document.getElementById('configModal').style.display = 'none';
    };
    
    function showLoading(show) {
        document.getElementById('loadingOverlay').classList.toggle('active', show);
    }
    
    const utils = {
        cleanId: (c) => {
            const str = String(c || '').replace(/\D/g, '');
            if (str.length === 13) {
                return str.substring(7, 12);
            }
            return str;
        },
        formatCoord: (v) => String(v || '').replace(/^(rua|rack|rck|r|estacao)\s*/gi, '').trim(),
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
    
    let inventarioPromise = null;
    function garantirInventario() {
        if (!inventarioPromise) {
            inventarioPromise = carregarBaseProdutos(db, cpIdAtual)
                .then(lista => { inventory = lista; return lista; })
                .catch(error => { console.error('Erro ao carregar inventário:', error); inventory = []; inventarioPromise = null; return inventory; });
        }
        return inventarioPromise;
    }
    async function carregarInventario() { inventarioPromise = null; await garantirInventario(); }
    let fotosPromise = null;
    function garantirFotos() {
        if (!fotosPromise) fotosPromise = carregarFotosLocal();
        return fotosPromise;
    }
    
    async function checkPendingCount() {
        if (!spreadsheetConfig || !spreadsheetConfig.ID || !spreadsheetConfig.ABA) {
            console.warn(`⚠️ CP ${cpIdAtual} não tem planilha configurada`);
            reposicaoData = [];
            reposicaoPendingCount = 0;
            renderEmptyConfigMessage();
            return;
        }
        
        try {
            const url = `https://opensheet.elk.sh/${spreadsheetConfig.ID}/${encodeURIComponent(spreadsheetConfig.ABA)}`;
            console.log(`📊 Lendo planilha: ${spreadsheetConfig.ID} / ${spreadsheetConfig.ABA}`);
            
            const response = await fetch(url);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            
            const data = await response.json();
            if (!Array.isArray(data)) throw new Error('Dados inválidos');
            
            const pendingItems = data.filter(row => {
                const keys = Object.keys(row);
                const codKey = keys.find(k => /cód|cod|part/i.test(k));
                const statusKey = keys.find(k => /situa|separa|status|ok/i.test(k));
                const codValue = codKey ? String(row[codKey] || '').trim() : '';
                const statusValue = statusKey ? String(row[statusKey] || '').trim() : '';
                return codValue !== '' && statusValue === '';
            });
            
            reposicaoPendingCount = pendingItems.length;
            reposicaoData = pendingItems;
            
            console.log(`✅ ${data.length} linhas, ${pendingItems.length} pendências`);
            
            if (pendingItems.length > 0) {
                mostrarToast(`⚠️ ${pendingItems.length} pendência(s) na planilha!`, 'warning');
            } else {
                mostrarToast(`✅ Nenhuma pendência na planilha`, 'success');
            }
        } catch (error) { 
            console.error('Erro ao ler planilha:', error);
            mostrarToast(`Erro ao ler planilha. Verifique ID e Aba nas configurações.`, 'error');
            reposicaoData = [];
            reposicaoPendingCount = 0;
        }
    }
    
    function renderEmptyConfigMessage() {
        const container = document.getElementById('pendingList');
        if (container) {
            container.innerHTML = `
                <div class="empty-state" style="padding: 30px;">
                    <i class="fas fa-cog fa-3x" style="margin-bottom: 16px; color: var(--warning);"></i>
                    <h3>⚠️ Nenhuma planilha configurada</h3>
                    <p style="margin: 10px 0;">Este CP (${cpNomeAtual}) ainda não tem uma planilha de reposição configurada.</p>
                    <button onclick="window.openConfigModal()" class="btn-primary" style="width: auto; margin-top: 10px;">
                        <i class="fas fa-cog"></i> Configurar Planilha
                    </button>
                </div>
            `;
        }
    }
    
    window.openUploadModal = () => {
        document.getElementById('uploadFile').value = '';
        document.getElementById('uploadProgress').classList.remove('show');
        document.getElementById('uploadModal').style.display = 'flex';
    };
    
    window.closeUploadModal = () => { 
        document.getElementById('uploadModal').style.display = 'none'; 
    };
    
    window.uploadBase = async () => {
        const fileInput = document.getElementById('uploadFile');
        const file = fileInput.files[0];
        if (!file) { mostrarToast('Selecione um arquivo', 'error'); return; }
        const progressDiv = document.getElementById('uploadProgress');
        const statusSpan = document.getElementById('uploadStatus');
        const progressFill = document.getElementById('progressFill');
        progressDiv.classList.add('show');
        statusSpan.innerText = 'Lendo arquivo...';
        progressFill.style.width = '30%';
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                statusSpan.innerText = 'Processando dados...';
                progressFill.style.width = '60%';
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
                const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });
                if (!rows || rows.length < 2) throw new Error('Arquivo vazio ou formato inválido');
                
                const produtos = produtosDasLinhas(rows);
                const count = Object.keys(produtos).length;
                if (count === 0) throw new Error('Nenhum produto válido encontrado');
                
                statusSpan.innerText = `Salvando ${count} produtos na base única...`;
                progressFill.style.width = '90%';
                const resumo = await salvarBaseProdutos(db, cpIdAtual, produtos);
                progressFill.style.width = '100%';
                statusSpan.innerText = 'Concluído!';
                mostrarToast(`Base atualizada: ${resumo.novos} novos, ${resumo.atualizados} atualizados (${resumo.totalFisico} produtos com físico salvos)`, 'success');
                setTimeout(() => { window.closeUploadModal(); carregarInventario(); }, 1500);
            } catch (error) {
                mostrarToast('Erro ao processar arquivo: ' + error.message, 'error');
                console.error(error);
                progressDiv.classList.remove('show');
            }
        };
        reader.onerror = () => { mostrarToast('Erro ao ler arquivo', 'error'); progressDiv.classList.remove('show'); };
        reader.readAsArrayBuffer(file);
    };
    
    window.importarBaseDoLink = async () => {
        const link = document.getElementById('uploadLink')?.value.trim();
        if (!link) { mostrarToast('Cole o link da planilha online', 'error'); return; }
        const progressDiv = document.getElementById('uploadProgress');
        const statusSpan = document.getElementById('uploadStatus');
        const progressFill = document.getElementById('progressFill');
        progressDiv.classList.add('show');
        statusSpan.innerText = 'Baixando planilha do link...';
        progressFill.style.width = '30%';
        try {
            let url = link;
            const publicado = link.match(/\/spreadsheets\/d\/e\/(2PACX-[a-zA-Z0-9-_]+)/);
            const normal = link.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
            if (publicado) url = `https://docs.google.com/spreadsheets/d/e/${publicado[1]}/pub?output=csv`;
            else if (normal) url = `https://docs.google.com/spreadsheets/d/${normal[1]}/export?format=xlsx`;
            const response = await fetch(url);
            if (!response.ok) throw new Error('Não consegui baixar. A planilha está compartilhada/publicada?');
            const data = new Uint8Array(await response.arrayBuffer());
            const workbook = XLSX.read(data, { type: 'array' });
            const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });
            const produtos = produtosDasLinhas(rows);
            const count = Object.keys(produtos).length;
            if (count === 0) throw new Error('Nenhum produto válido encontrado no link');
            statusSpan.innerText = `Salvando ${count} produtos na base única...`;
            progressFill.style.width = '90%';
            const resumo = await salvarBaseProdutos(db, cpIdAtual, produtos);
            progressFill.style.width = '100%';
            statusSpan.innerText = 'Concluído!';
            mostrarToast(`Base atualizada: ${resumo.novos} novos, ${resumo.atualizados} atualizados (${resumo.totalFisico} produtos com físico salvos)`, 'success');
            setTimeout(() => { window.closeUploadModal(); carregarInventario(); }, 1500);
        } catch (error) {
            mostrarToast('Erro ao importar do link: ' + error.message, 'error');
            progressDiv.classList.remove('show');
        }
    };

    window.openFotoModal = (nome) => {
        colaboradorSelecionado = nome;
        const fotoUrl = fotos[nome.replace(/\s/g, '_')];
        const previewImg = document.getElementById('fotoPreviewImg');
        if (fotoUrl) {
            previewImg.src = fotoUrl;
        } else {
            previewImg.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(nome)}&background=4f46e5&color=fff&size=150&bold=true`;
        }
        document.getElementById('fotoUpload').value = '';
        document.getElementById('fotoModal').style.display = 'flex';
    };
    
    window.closeFotoModal = () => {
        document.getElementById('fotoModal').style.display = 'none';
        colaboradorSelecionado = null;
    };
    
    window.uploadFotoSalvar = async () => {
        const fileInput = document.getElementById('fotoUpload');
        const file = fileInput.files[0];
        if (!file || !colaboradorSelecionado) {
            mostrarToast('Selecione uma foto primeiro!', 'error');
            return;
        }
        
        mostrarToast('📸 Enviando foto...');
        const fd = new FormData();
        fd.append('image', file);
        
        try {
            const res = await fetch('https://api.imgbb.com/1/upload?key=' + IMGBB_API_KEY + '', { method: 'POST', body: fd });
            const r = await res.json();
            
            if (r.success) {
                const nomeKey = colaboradorSelecionado.replace(/\s/g, '_');
                await set(ref(db, `fotos_separadores/${cpIdAtual}/${nomeKey}`), r.data.url);
                fotos[nomeKey] = r.data.url;
                mostrarToast('✅ Foto salva com sucesso!', 'success');
                window.closeFotoModal();
                
                if (moduloAtual === 'etiquetas') {
                    loadPrintQueue();
                }
            } else {
                mostrarToast('Erro ao enviar foto', 'error');
            }
        } catch (err) {
            console.error(err);
            mostrarToast('Erro ao enviar foto', 'error');
        }
    };
    
    // MÓDULO LOCALIZAR
    function renderLocalizar() {
        return `
            <div class="card">
                <div class="card-title"><i class="fas fa-search"></i> Localizar Produto</div>
                <input type="text" id="searchCode" inputmode="none" placeholder="Digite ou escaneie o código" style="font-size: 1.2rem; text-align: center; font-family: monospace;">
                <div id="searchResult" style="margin-top: 24px;"></div>
                <div class="virtual-keyboard" id="keyboard"></div>
            </div>
        `;
    }
    
    function initKeyboard() {
        const kb = document.getElementById('keyboard');
        if (!kb) return;
        kb.innerHTML = '';
        [1,2,3,4,5,6,7,8,9,'⌫',0,'CLR'].forEach(k => {
            const btn = document.createElement('div');
            btn.className = 'key';
            btn.innerText = k;
            btn.onclick = () => {
                const input = document.getElementById('searchCode');
                if (k === '⌫') input.value = input.value.slice(0, -1);
                else if (k === 'CLR') input.value = '';
                else input.value += k;
                searchProduct(input.value);
            };
            kb.appendChild(btn);
        });
    }
    
    async function searchProduct(code) {
        if (code && code.length >= 3 && !inventory.length) await garantirInventario();
        if (!code || code.length < 3) {
            const resultDiv = document.getElementById('searchResult');
            if (resultDiv) resultDiv.innerHTML = '';
            return;
        }
        const cleanCode = utils.cleanId(code);
        const product = inventory.find(p => utils.cleanId(p.COD) === cleanCode);
        const resultDiv = document.getElementById('searchResult');
        if (resultDiv) {
            if (product) {
                resultDiv.innerHTML = `
                    <div style="background: linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%); border-radius: 20px; padding: 20px; color: #000;">
                        <h3 style="font-size: 1.1rem; font-weight: 800; margin-bottom: 16px;">${utils.escapeHtml(product.NOM)}</h3>
                        <div class="loc-grid">
                            <div class="loc-card"><div class="loc-label">ESTAÇÃO</div><div class="loc-value">${utils.formatCoord(product.RUA)}</div></div>
                            <div class="loc-card"><div class="loc-label">RACK</div><div class="loc-value">${utils.formatCoord(product.RCK)}</div></div>
                            <div class="loc-card"><div class="loc-label">LINHA</div><div class="loc-value">${product.LIN || '-'}</div></div>
                            <div class="loc-card"><div class="loc-label">COLUNA</div><div class="loc-value">${product.COL || '-'}</div></div>
                        </div>
                        <p style="margin-top: 16px; font-weight: 600;">Físico: ${product.FIS || 0} | Disponível: ${product.EST || 0}</p>
                    </div>
                `;
            } else {
                resultDiv.innerHTML = `
                    <div style="background: var(--danger); border-radius: 20px; padding: 20px; text-align: center; color: white;">
                        <i class="fas fa-circle-exclamation fa-2x"></i>
                        <p style="margin-top: 8px;">Produto não encontrado</p>
                    </div>
                `;
            }
        }
    }
    
    // MÓDULO ETIQUETAS
    function renderEtiquetas() {
        return `
            <div class="grid-2cols">
                <div class="card">
                    <div class="card-title"><i class="fas fa-tag"></i> Gerar Etiquetas</div>
                    <div style="display: flex; gap: 8px; margin-bottom: 20px;">
                        <button onclick="window.setLabelMode('single')" id="btnSingle" class="btn-secondary" style="flex: 1;">Individual</button>
                        <button onclick="window.setLabelMode('batch')" id="btnBatch" class="btn-secondary" style="flex: 1;">Lote</button>
                    </div>
                    <div id="labelForm"></div>
                    <div style="margin-top: 20px;">
                        <button onclick="window.copyZPL2()" class="btn-primary" style="margin-bottom: 8px;">Copiar ZPL (2 colunas)</button>
                        <button onclick="window.copyZPL4()" class="btn-secondary" style="width: 100%;">Copiar ZPL (4 produtos)</button>
                        <button onclick="window.printLabelsA4()" class="btn-print" style="width: 100%; margin-top: 8px;"><i class="fas fa-print"></i> Imprimir A4 (impressora normal)</button>
                        <button onclick="window.clearQueue('print')" class="btn-secondary" style="width: 100%; margin-top: 8px; background: var(--danger); color: white;">Limpar Fila</button>
                    </div>
                </div>
                <div class="card">
                    <div class="card-title"><i class="fas fa-list"></i> Fila de Etiquetas</div>
                    <div id="printQueueList"></div>
                </div>
            </div>
        `;
    }
    
    function renderLabelForm() {
        const container = document.getElementById('labelForm');
        if (!container) return;
        if (labelSubMode === 'single') {
            container.innerHTML = `
                <div class="input-group"><label>Código do Produto</label><input type="text" id="productCode" placeholder="Digite o código"></div>
                <div id="productName" class="badge badge-info" style="margin-bottom: 16px; display: block;"></div>
                <div class="input-group"><label>Cópias</label><input type="number" id="copies" value="1" min="1"></div>
                <div class="input-group"><label>Qtd Itens (opcional)</label><input type="text" id="itemQty" placeholder="Ex: 10"></div>
                <div class="input-group"><label>Validade (opcional)</label><input type="date" id="itemValidade"></div>
                <button onclick="window.addToPrintQueue()" class="btn-primary">Adicionar à Fila</button>
            `;
            const codeInput = document.getElementById('productCode');
            if (codeInput) {
                codeInput.oninput = (e) => {
                    const clean = utils.cleanId(e.target.value);
                    const prod = inventory.find(p => utils.cleanId(p.COD) === clean);
                    const nameDiv = document.getElementById('productName');
                    if (nameDiv) {
                        nameDiv.innerHTML = prod ? `<i class="fas fa-check-circle"></i> ${utils.escapeHtml(prod.NOM)}` : '';
                    }
                };
            }
        } else {
            container.innerHTML = `
                <div class="input-group"><label>Códigos (Código Quantidade Validade)</label><textarea id="batchCodes" rows="6" placeholder="789123 2 31/12/2026&#10;456789 1&#10;789456 3 15/01/2027"></textarea></div>
                <button onclick="window.addBatchToQueue()" class="btn-primary">Gerar Lote</button>
            `;
        }
    }
    
    window.setLabelMode = (mode) => { 
        labelSubMode = mode; 
        renderLabelForm(); 
    };
    

    function formatarValidade(valor) {
        if (!valor) return '';
        const texto = String(valor).trim();
        const iso = texto.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
        const br = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        if (br) return texto;
        return texto;
    }

    window.addToPrintQueue = async () => {
        await garantirInventario();
        const code = document.getElementById('productCode')?.value;
        if (!code) { mostrarToast('Informe o código', 'error'); return; }
        const clean = utils.cleanId(code);
        const product = inventory.find(p => utils.cleanId(p.COD) === clean) || { NOM: 'AVULSO', RUA: '-', RCK: '-', LIN: '-', COL: '-' };
        const copies = parseInt(document.getElementById('copies')?.value || 1);
        const itemQty = document.getElementById('itemQty')?.value || '';
        const validade = formatarValidade(document.getElementById('itemValidade')?.value || '');
        for (let i = 0; i < copies; i++) {
            await push(ref(db, `${cpIdAtual}/print_queue`), {
                codigo: code, nome: product.NOM, rua: utils.formatCoord(product.RUA), rck: utils.formatCoord(product.RCK),
                lin: product.LIN, col: product.COL, qtyItems: itemQty, validade: validade, timestamp: Date.now()
            });
        }
        mostrarToast(`${copies} etiqueta(s) adicionada(s)`, 'success');
        const codeInput = document.getElementById('productCode');
        if (codeInput) codeInput.value = '';
        const nameDiv = document.getElementById('productName');
        if (nameDiv) nameDiv.innerHTML = '';
        const validadeInput = document.getElementById('itemValidade');
        if (validadeInput) validadeInput.value = '';
    };
    
    window.addBatchToQueue = async () => {
        await garantirInventario();
        const text = document.getElementById('batchCodes')?.value;
        if (!text) return;
        const lines = text.split('\n').filter(l => l.trim());
        for (const line of lines) {
            const parts = line.trim().split(/\s+/);
            const code = parts[0];
            const copies = parseInt(parts[1]) || 1;
            const validade = formatarValidade(parts[2] || '');
            const clean = utils.cleanId(code);
            const product = inventory.find(p => utils.cleanId(p.COD) === clean) || { NOM: 'AVULSO', RUA: '-', RCK: '-', LIN: '-', COL: '-' };
            for (let i = 0; i < copies; i++) {
                await push(ref(db, `${cpIdAtual}/print_queue`), {
                    codigo: code, nome: product.NOM, rua: utils.formatCoord(product.RUA), rck: utils.formatCoord(product.RCK),
                    lin: product.LIN, col: product.COL, validade: validade, timestamp: Date.now()
                });
            }
        }
        mostrarToast('Lote adicionado!', 'success');
        const batchInput = document.getElementById('batchCodes');
        if (batchInput) batchInput.value = '';
    };
    
    function loadPrintQueue() {
        const printQueueRef = ref(db, `${cpIdAtual}/print_queue`);
        if (printQueueListener) onValue(printQueueRef, null);
        printQueueListener = onValue(printQueueRef, (snap) => {
            const items = snap.exists() ? Object.entries(snap.val()).map(([id, val]) => ({ id, ...val })) : [];
            const container = document.getElementById('printQueueList');
            if (!container) return;
            if (items.length === 0) { container.innerHTML = '<div class="empty-state"><i class="fas fa-inbox fa-2x"></i><p>Fila vazia</p></div>'; return; }
            container.innerHTML = items.map(item => {
                const nomeKey = item.nome?.replace(/\s/g, '_') || '';
                const fotoUrl = fotos[nomeKey];
                return `
                    <div class="queue-item">
                        <div style="display: flex; align-items: center; gap: 10px;">
                            <div class="avatar-small" onclick="window.openFotoModal('${utils.escapeHtml(item.nome)}')">
                                ${fotoUrl ? `<img src="${fotoUrl}" onerror="this.src='https://ui-avatars.com/api/?name=${encodeURIComponent(item.nome)}&background=4f46e5&color=fff&size=32&bold=true'">` : `<span style="font-size: 14px;">${(item.nome?.charAt(0) || '?').toUpperCase()}</span>`}
                            </div>
                            <div><div style="font-weight: 700;">${utils.escapeHtml(item.codigo)}</div><div style="font-size: 0.7rem;">${utils.escapeHtml(item.nome?.substring(0, 30) || '-')}</div><div style="font-size: 0.65rem;">${utils.formatCoord(item.rua)}.${utils.formatCoord(item.rck)}.${item.lin}/${item.col}</div></div>
                        </div>
                        <div style="display: flex; gap: 8px;">${item.validade ? `<span class="badge">VAL: ${utils.escapeHtml(item.validade)}</span>` : ''}<span class="badge">${item.qtyItems ? 'Q:'+item.qtyItems : '1x'}</span><button onclick="window.removeFromQueue('print', '${item.id}')" class="btn-secondary" style="padding: 4px 8px; background: var(--danger); color: white;">🗑️</button></div>
                    </div>
                `;
            }).join('');
        });
    }
    
    window.copyZPL2 = () => {
        const printQueueRef = ref(db, `${cpIdAtual}/print_queue`);
        get(printQueueRef).then((snap) => {
            const items = snap.exists() ? Object.values(snap.val()) : [];
            if (items.length === 0) { mostrarToast('Fila vazia', 'error'); return; }
            let zpl = '';
            for (let i = 0; i < items.length; i += 2) {
                zpl += '^XA^CI28^PW812^LL1218\n';
                [0, 600].forEach(offset => {
                    const it = items[i + (offset === 0 ? 0 : 1)];
                    if (!it) return;
                    const addr = `RUA: ${utils.sanitizeText(it.rua)} RCK: ${utils.sanitizeText(it.rck)} ${it.lin}/${it.col}`;
                    zpl += `^FO20,${offset+20}^A0N,110,100^FD${utils.cleanId(it.codigo)}^FS\n^FO20,${offset+150}^A0N,60,60^FB770,2,0,L,0^FD${utils.sanitizeText(it.nome)}^FS\n^FO20,${offset+320}^A0N,45,45^FD${addr}^FS\n`;
                    if (it.validade) zpl += `^FO20,${offset+272}^A0N,40,40^FDVAL: ${utils.sanitizeText(it.validade)}^FS\n`;
                    if (it.qtyItems) zpl += `^FO580,${offset+320}^A0N,80,80^FDQ:${it.qtyItems}^FS\n`;
                    zpl += `^BY3,3,180^FO60,${offset+380}^BCN,180,Y,N,N^FD${it.codigo}^FS\n`;
                });
                zpl += '^XZ\n';
            }
            navigator.clipboard.writeText(zpl);
            mostrarToast('ZPL copiado!', 'success');
        });
    };
    
    window.copyZPL4 = () => {
        const printQueueRef = ref(db, `${cpIdAtual}/print_queue`);
        get(printQueueRef).then((snap) => {
            const items = snap.exists() ? Object.values(snap.val()) : [];
            if (items.length === 0) { mostrarToast('Fila vazia', 'error'); return; }
            let zpl = '';
            const yOffsets = [20, 300, 580, 860];
            for (let i = 0; i < items.length; i += 4) {
                zpl += '^XA^CI28^PW812^LL1218\n';
                yOffsets.forEach((y, idx) => {
                    const it = items[i + idx];
                    if (!it) return;
                    const addr = `${utils.sanitizeText(it.rua)}.${utils.sanitizeText(it.rck)}.${it.lin}/${it.col}`;
                    zpl += `^FO20,${y}^A0N,60,50^FD${utils.cleanId(it.codigo)}^FS\n`;
                    if (it.qtyItems) zpl += `^FO480,${y}^A0N,55,50^FDQ:${it.qtyItems}^FS\n`;
                    zpl += `^FO20,${y+65}^A0N,30,30^FB750,2,0,L,0^FD${utils.sanitizeText(it.nome)}^FS\n^FO20,${y+130}^A0N,28,28^FD${addr}^FS\n`;
                    if (it.validade) zpl += `^FO320,${y+130}^A0N,28,28^FDVAL: ${utils.sanitizeText(it.validade)}^FS\n`;
                    zpl += `^BY2,3,80^FO60,${y+170}^BCN,80,Y,N,N^FD${it.codigo}^FS\n^FO10,${y+275}^GB790,1,1^FS\n`;
                });
                zpl += '^XZ\n';
            }
            navigator.clipboard.writeText(zpl);
            mostrarToast('ZPL copiado!', 'success');
        });
    };
    
    // Impressão das etiquetas em papel A4 (impressora normal), 10 por folha
    window.printLabelsA4 = () => {
        const printQueueRef = ref(db, `${cpIdAtual}/print_queue`);
        get(printQueueRef).then((snap) => {
            const items = snap.exists() ? Object.values(snap.val()) : [];
            if (items.length === 0) { mostrarToast('Fila vazia', 'error'); return; }
            const etiquetas = items.map((it, idx) => {
                const addr = `RUA: ${utils.formatCoord(it.rua)} RCK: ${utils.formatCoord(it.rck)} ${it.lin || '-'}/${it.col || '-'}`;
                return `<div class="etiqueta">
                    <div class="codigo">${utils.escapeHtml(utils.cleanId(it.codigo))}</div>
                    <div class="nome">${utils.escapeHtml(it.nome || '-')}</div>
                    <div class="linha"><span>${utils.escapeHtml(addr)}</span>${it.qtyItems ? `<span class="qtd">Q:${utils.escapeHtml(it.qtyItems)}</span>` : ''}</div>
                    ${it.validade ? `<div class="validade">VAL: ${utils.escapeHtml(it.validade)}</div>` : ''}
                    <svg class="barcode" id="barcode_${idx}"></svg>
                </div>`;
            }).join('');
            const codigos = JSON.stringify(items.map(it => String(it.codigo || '')));
            const printWindow = window.open('', '_blank');
            printWindow.document.write(`
                <html>
                <head>
                    <title>Etiquetas A4 - ${cpNomeAtual}</title>
                    <script src="https://cdnjs.cloudflare.com/ajax/libs/jsbarcode/3.11.6/JsBarcode.all.min.js"><\/script>
                    <style>
                        * { margin: 0; padding: 0; box-sizing: border-box; }
                        body { font-family: Arial, Helvetica, sans-serif; background: white; color: #000; }
                        .toolbar { padding: 12px; text-align: center; }
                        .toolbar button { padding: 10px 22px; font-size: 14px; font-weight: bold; cursor: pointer; }
                        .folha { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; padding: 5mm; }
                        .etiqueta { border: 1px dashed #999; border-radius: 3mm; padding: 4mm 5mm; height: 52mm; overflow: hidden; page-break-inside: avoid; display: flex; flex-direction: column; }
                        .codigo { font-size: 26pt; font-weight: 900; line-height: 1.05; }
                        .nome { font-size: 12pt; font-weight: bold; text-transform: uppercase; margin-top: 1mm; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
                        .linha { display: flex; justify-content: space-between; align-items: center; font-size: 11pt; margin-top: 1.5mm; }
                        .qtd { font-size: 16pt; font-weight: 900; }
                        .validade { font-size: 12pt; font-weight: 900; margin-top: 1mm; }
                        .barcode { width: 100%; height: 16mm; margin-top: auto; }
                        @page { size: A4; margin: 8mm; }
                        @media print { .toolbar { display: none; } .folha { padding: 0; } }
                    </style>
                </head>
                <body>
                    <div class="toolbar"><button onclick="window.print()">🖨️ Imprimir etiquetas (${items.length})</button></div>
                    <div class="folha">${etiquetas}</div>
                    <script>
                        var codigos = ${codigos};
                        window.onload = function() {
                            codigos.forEach(function(codigo, idx) {
                                try { JsBarcode('#barcode_' + idx, codigo, { format: 'CODE128', displayValue: true, fontSize: 14, height: 45, margin: 0 }); } catch (e) {}
                            });
                            setTimeout(function() { window.print(); }, 400);
                        };
                    <\/script>
                </body>
                </html>
            `);
            printWindow.document.close();
        });
    };

    // MÓDULO REPOSIÇÃO
    function renderReposicao() {
        const configInfo = (spreadsheetConfig && spreadsheetConfig.ABA) ? ` (${spreadsheetConfig.ABA})` : ' (não configurada)';
        const hasConfig = spreadsheetConfig && spreadsheetConfig.ID && spreadsheetConfig.ABA;
        
        return `
            <div class="grid-2cols">
                <div class="card">
                    <div class="card-title"><i class="fas fa-plus-circle"></i> Nova Reposição Manual</div>
                    <div class="input-group"><label>Código e Quantidade (um por linha)</label><textarea id="pickingList" rows="6" placeholder="Exemplos:&#10;789123 5&#10;456789 2&#10;789456 10"></textarea></div>
                    <button onclick="window.addPickingList()" class="btn-primary" style="margin-bottom: 8px;"><i class="fas fa-cart-plus"></i> Adicionar à Lista</button>
                    <button onclick="window.clearQueue('picking')" class="btn-secondary" style="width: 100%; background: var(--danger); color: white;"><i class="fas fa-trash-alt"></i> Limpar Lista</button>
                    <button onclick="window.printPickingList()" class="btn-print" style="margin-top: 8px; width: 100%;"><i class="fas fa-print"></i> Imprimir Lista</button>
                </div>
                <div class="card">
                    <div class="card-title">
                        <i class="fas fa-table"></i> Pendências da Planilha${configInfo}
                        <div>
                            <button onclick="window.abrirPlanilhaOnline()" class="btn-spreadsheet" style="margin-right: 8px;"><i class="fas fa-edit"></i> Editar</button>
                            ${hasConfig ? `<button onclick="window.printPickingList()" class="btn-print"><i class="fas fa-print"></i> Imprimir</button>` : ''}
                        </div>
                    </div>
                    <div id="pendingList"></div>
                    <div style="margin-top: 20px;">
                        <div class="card-title"><i class="fas fa-list-check"></i> Minha Lista de Reposição</div>
                        <div id="pickingQueueList"></div>
                    </div>
                </div>
            </div>
        `;
    }
    
    function renderPendingList() {
        const container = document.getElementById('pendingList');
        if (!container) return;
        
        if (!spreadsheetConfig || !spreadsheetConfig.ID || !spreadsheetConfig.ABA) {
            container.innerHTML = `
                <div class="empty-state" style="padding: 20px;">
                    <i class="fas fa-cog fa-2x" style="margin-bottom: 12px; color: var(--warning);"></i>
                    <p><strong>⚠️ Planilha não configurada para este CP</strong></p>
                    <p style="font-size: 0.7rem; margin-top: 8px;">Clique em "Config" e configure o ID da planilha e o nome da aba.</p>
                    <button onclick="window.openConfigModal()" class="btn-primary" style="margin-top: 12px; width: auto; padding: 8px 16px;">
                        <i class="fas fa-cog"></i> Configurar Agora
                    </button>
                </div>
            `;
            return;
        }
        
        if (!reposicaoData || reposicaoData.length === 0) {
            container.innerHTML = `<div class="empty-state">✅ Nenhuma pendência na planilha "${spreadsheetConfig.ABA}"</div>`;
            return;
        }
        
        const displayItems = reposicaoData.slice(0, 5);
        container.innerHTML = `
            <div style="margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center;">
                <span class="badge badge-danger">${reposicaoData.length} pendente(s)</span>
                <button onclick="window.openPendingModal()" class="btn-secondary" style="padding: 6px 12px;">Ver todas</button>
            </div>
            ${displayItems.map(item => {
                const keys = Object.keys(item);
                const codKey = keys.find(k => /cód|cod|part/i.test(k));
                const descKey = keys.find(k => /desc/i.test(k));
                const qtdKey = keys.find(k => /qtd|quant/i.test(k));
                const cod = codKey ? item[codKey] : Object.values(item)[2] || '-';
                const desc = descKey ? item[descKey] : Object.values(item)[3] || '-';
                const qtd = qtdKey ? item[qtdKey] : Object.values(item)[4] || '0';
                const product = inventory.find(p => utils.cleanId(p.COD) === utils.cleanId(cod));
                return `
                    <div class="pending-item" onclick="window.addPendingToManual('${utils.escapeHtml(cod)}', '${qtd}')">
                        <div><div style="font-weight: 700;">${utils.escapeHtml(cod)}</div><div style="font-size: 0.7rem;">${product ? utils.escapeHtml(product.NOM) : (desc ? utils.escapeHtml(desc.substring(0,30)) : 'Produto não cadastrado')}</div></div>
                        <div style="display: flex; gap: 8px;"><span class="badge badge-warning">${qtd}x</span><i class="fas fa-arrow-right"></i></div>
                    </div>
                `;
            }).join('')
        }`;
        if (reposicaoData.length > 5) {
            container.innerHTML += `<div style="text-align: center; margin-top: 8px;"><button onclick="window.openPendingModal()" class="btn-secondary">+ ${reposicaoData.length - 5} pendências</button></div>`;
        }
    }
    
    window.addPickingList = async () => {
        await garantirInventario();
        const text = document.getElementById('pickingList')?.value;
        if (!text) { mostrarToast('Digite os códigos e quantidades', 'warning'); return; }
        const lines = text.split('\n').filter(l => l.trim());
        let added = 0;
        for (const line of lines) {
            const parts = line.trim().split(/\s+/);
            const code = parts[0];
            const qty = parts[1] || 1;
            if (!code) continue;
            const clean = utils.cleanId(code);
            const product = inventory.find(p => utils.cleanId(p.COD) === clean) || { NOM: 'N/E', RUA: '-', RCK: '-', LIN: '-', COL: '-', FIS: '0', EST: '0' };
            await push(ref(db, `${cpIdAtual}/picking_queue`), {
                codigo: code, nome: product.NOM, qty: qty, rua: utils.formatCoord(product.RUA), rck: utils.formatCoord(product.RCK),
                lin: product.LIN, col: product.COL, fisico: product.FIS, disponivel: product.EST, timestamp: Date.now()
            });
            added++;
        }
        mostrarToast(`${added} item(ns) adicionado(s) à lista!`, 'success');
        const pickingInput = document.getElementById('pickingList');
        if (pickingInput) pickingInput.value = '';
    };
    
    window.addPendingToManual = async (codigo, qtd) => {
        await garantirInventario();
        const clean = utils.cleanId(codigo);
        const product = inventory.find(p => utils.cleanId(p.COD) === clean) || { NOM: 'PENDENTE', RUA: '-', RCK: '-', LIN: '-', COL: '-', FIS: '0', EST: '0' };
        await push(ref(db, `${cpIdAtual}/picking_queue`), {
            codigo: codigo,
            nome: product.NOM,
            qty: qtd,
            rua: utils.formatCoord(product.RUA),
            rck: utils.formatCoord(product.RCK),
            lin: product.LIN,
            col: product.COL,
            fisico: product.FIS,
            disponivel: product.EST,
            fromSheet: true,
            timestamp: Date.now()
        });
        mostrarToast(`✅ ${codigo} adicionado à lista!`, 'success');
        window.closePendingModal();
    };
    
    function loadPickingQueue() {
        const pickingQueueRef = ref(db, `${cpIdAtual}/picking_queue`);
        if (pickingQueueListener) onValue(pickingQueueRef, null);
        pickingQueueListener = onValue(pickingQueueRef, (snap) => {
            const items = snap.exists() ? Object.entries(snap.val()).map(([id, val]) => ({ id, ...val })) : [];
            const container = document.getElementById('pickingQueueList');
            if (!container) return;
            if (items.length === 0) { container.innerHTML = '<div class="empty-state"><i class="fas fa-clipboard-list fa-2x"></i><p>Nenhum item na lista</p><p style="font-size: 0.7rem;">Adicione manualmente ou pelas pendências</p></div>'; return; }
            container.innerHTML = items.map(item => {
                const nomeKey = item.nome?.replace(/\s/g, '_') || '';
                const fotoUrl = fotos[nomeKey];
                return `
                    <div class="queue-item">
                        <div style="display: flex; align-items: center; gap: 10px;">
                            <div class="avatar-small" onclick="window.openFotoModal('${utils.escapeHtml(item.nome)}')">
                                ${fotoUrl ? `<img src="${fotoUrl}" onerror="this.src='https://ui-avatars.com/api/?name=${encodeURIComponent(item.nome)}&background=4f46e5&color=fff&size=32&bold=true'">` : `<span style="font-size: 14px;">${(item.nome?.charAt(0) || '?').toUpperCase()}</span>`}
                            </div>
                            <div><div style="font-weight: 700;">${utils.escapeHtml(item.codigo)}</div><div style="font-size: 0.7rem;">${utils.escapeHtml(item.nome?.substring(0, 30) || '-')}</div><div style="font-size: 0.65rem;">${utils.formatCoord(item.rua)}.${utils.formatCoord(item.rck)}.${item.lin}/${item.col} | Físico: ${item.fisico || 0} | Disp: ${item.disponivel || 0}</div></div>
                        </div>
                        <div style="display: flex; gap: 8px;"><span class="badge badge-warning">${item.qty}x</span><button onclick="window.removeFromQueue('picking', '${item.id}')" class="btn-secondary" style="padding: 4px 8px; background: var(--danger); color: white;"><i class="fas fa-trash"></i></button></div>
                    </div>
                `;
            }).join('');
        });
    }
    
    window.printPickingList = () => {
        const pickingQueueRef = ref(db, `${cpIdAtual}/picking_queue`);
        get(pickingQueueRef).then((snap) => {
            const items = snap.exists() ? Object.values(snap.val()) : [];
            if (items.length === 0) { 
                mostrarToast('Nenhum item na lista para imprimir', 'error'); 
                return; 
            }
            
            items.sort((a, b) => {
                const locA = `${a.rua || ''}${a.rck || ''}${a.lin || ''}${a.col || ''}`;
                const locB = `${b.rua || ''}${b.rck || ''}${b.lin || ''}${b.col || ''}`;
                return locA.localeCompare(locB);
            });
            
            const printWindow = window.open('', '_blank');
            printWindow.document.write(`
                <html>
                <head>
                    <title>Lista de Reposição - ${cpNomeAtual}</title>
                    <style>
                        * { margin: 0; padding: 0; box-sizing: border-box; }
                        body { font-family: 'Courier New', 'Segoe UI', Arial, sans-serif; margin: 20px; background: white; font-size: 12px; }
                        h1 { text-align: center; color: #4f46e5; font-size: 18px; margin-bottom: 5px; }
                        h2 { text-align: center; font-size: 11px; color: #666; margin-bottom: 20px; font-weight: normal; }
                        table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 11px; }
                        th, td { border: 1px solid #ccc; padding: 8px 6px; text-align: left; vertical-align: top; }
                        th { background: #4f46e5; color: white; font-weight: bold; font-size: 10px; text-transform: uppercase; }
                        .footer { text-align: center; margin-top: 25px; font-size: 9px; color: #999; border-top: 1px solid #eee; padding-top: 15px; }
                        @media print { body { margin: 0; padding: 10px; } th { background: #4f46e5; color: white; } .no-break { page-break-inside: avoid; } }
                    </style>
                </head>
                <body>
                    <h1>📦 LISTA DE REPOSIÇÃO</h1>
                    <h2>${cpNomeAtual} | ${new Date().toLocaleString('pt-BR')}</h2>
                    <table>
                        <thead>
                            <tr><th>Código</th><th>Descrição</th><th>Localização</th><th>Físico</th><th>Disponível</th><th>Qtd</th></tr>
                        </thead>
                        <tbody>
                            ${items.map(item => {
                                const fisico = item.fisico !== undefined && item.fisico !== null ? item.fisico : '0';
                                const disponivel = item.disponivel !== undefined && item.disponivel !== null ? item.disponivel : '0';
                                const localizacao = `${utils.formatCoord(item.rua || '-')}.${utils.formatCoord(item.rck || '-')}.${item.lin || '-'}/${item.col || '-'}`;
                                return `<tr class="no-break"><td style="font-weight: bold;">${utils.escapeHtml(item.codigo || '-')}</td><td>${utils.escapeHtml((item.nome || '-').substring(0, 50))}</td><td>${localizacao}</td><td style="text-align: center;">${fisico}</td><td style="text-align: center;">${disponivel}</td><td style="text-align: center; font-weight: bold; color: #f59e0b;">${item.qty || '1'}</td></tr>`;
                            }).join('')}
                        </tbody>
                    </table>
                    <div class="footer"><p>Total de itens: ${items.length} | OPERA X - Sistema de Gestão</p></div>
                    <script>window.onload = function() { window.print(); setTimeout(function() { window.close(); }, 1000); };<\/script>
                </body>
                </html>
            `);
            printWindow.document.close();
        });
    };
    
    window.removeFromQueue = async (type, id) => {
        const path = type === 'print' ? 'print_queue' : 'picking_queue';
        await remove(ref(db, `${cpIdAtual}/${path}/${id}`));
        mostrarToast('Item removido', 'success');
    };
    
    window.clearQueue = async (type) => {
        if (!confirm('Limpar toda a fila?')) return;
        const path = type === 'print' ? 'print_queue' : 'picking_queue';
        await set(ref(db, `${cpIdAtual}/${path}`), {});
        mostrarToast('Fila limpa', 'success');
    };
    
    window.fazerLogout = async () => {
        if (true) {
            await signOut(auth);
            voltarParaIndex();
        }
    };
    
    window.openPendingModal = () => {
        const container = document.getElementById('pendingModalList');
        if (!reposicaoData.length) {
            container.innerHTML = '<div class="empty-state">✅ Nenhuma pendência encontrada</div>';
        } else {
            container.innerHTML = `
                <table class="pending-table">
                    <thead>
                        <tr><th>Código</th><th>Descrição</th><th>Qtd</th><th>Ação</th></tr>
                    </thead>
                    <tbody>
                        ${reposicaoData.map(item => {
                            const keys = Object.keys(item);
                            const codKey = keys.find(k => /cód|cod|part/i.test(k));
                            const descKey = keys.find(k => /desc/i.test(k));
                            const qtdKey = keys.find(k => /qtd|quant/i.test(k));
                            const cod = codKey ? item[codKey] : Object.values(item)[2] || '-';
                            const desc = descKey ? item[descKey] : Object.values(item)[3] || '-';
                            const qtd = qtdKey ? item[qtdKey] : Object.values(item)[4] || '0';
                            return `<tr><td style="font-weight: 700;">${utils.escapeHtml(cod)}</td><td>${utils.escapeHtml(desc)}</td><td><span class="badge badge-warning">${qtd}</span></td><td><button onclick="window.addPendingToManual('${utils.escapeHtml(cod)}', '${qtd}')" class="btn-primary" style="padding: 6px 12px; font-size: 0.7rem;">Adicionar</button></td></tr>`;
                        }).join('')}
                    </tbody>
                </table>
            `;
        }
        document.getElementById('pendingModal').style.display = 'flex';
    };
    
    window.closePendingModal = () => {
        document.getElementById('pendingModal').style.display = 'none';
    };
    
    window.copyAllPending = () => {
        if (!reposicaoData.length) {
            mostrarToast('Nenhuma pendência', 'error');
            return;
        }
        const text = reposicaoData.map(item => {
            const keys = Object.keys(item);
            const codKey = keys.find(k => /cód|cod|part/i.test(k));
            const qtdKey = keys.find(k => /qtd|quant/i.test(k));
            const cod = codKey ? item[codKey] : Object.values(item)[2] || '-';
            const qtd = qtdKey ? item[qtdKey] : Object.values(item)[4] || '0';
            return `${cod} ${qtd}`;
        }).join('\n');
        navigator.clipboard.writeText(text);
        mostrarToast(`${reposicaoData.length} itens copiados!`, 'success');
    };
    
    window.addAllPending = async () => {
        if (!reposicaoData.length) {
            mostrarToast('Nenhuma pendência para adicionar', 'error');
            return;
        }
        
        if (!confirm(`Adicionar TODOS os ${reposicaoData.length} itens pendentes à sua lista de reposição?`)) {
            return;
        }
        
        let added = 0;
        let errors = 0;
        
        for (const item of reposicaoData) {
            const keys = Object.keys(item);
            const codKey = keys.find(k => /cód|cod|part/i.test(k));
            const qtdKey = keys.find(k => /qtd|quant/i.test(k));
            const cod = codKey ? item[codKey] : Object.values(item)[2] || '-';
            const qtd = qtdKey ? item[qtdKey] : Object.values(item)[4] || '1';
            
            if (cod && cod !== '-') {
                const clean = utils.cleanId(cod);
                const product = inventory.find(p => utils.cleanId(p.COD) === clean) || { 
                    NOM: 'PENDENTE', RUA: '-', RCK: '-', LIN: '-', COL: '-', FIS: '0', EST: '0' 
                };
                
                await push(ref(db, `${cpIdAtual}/picking_queue`), {
                    codigo: cod,
                    nome: product.NOM,
                    qty: qtd,
                    rua: utils.formatCoord(product.RUA),
                    rck: utils.formatCoord(product.RCK),
                    lin: product.LIN,
                    col: product.COL,
                    fisico: product.FIS,
                    disponivel: product.EST,
                    fromSheet: true,
                    timestamp: Date.now()
                });
                added++;
            } else {
                errors++;
            }
        }
        
        mostrarToast(`✅ ${added} itens adicionados à lista!${errors > 0 ? ` (${errors} ignorados)` : ''}`, 'success');
        window.closePendingModal();
    };
    
    // MÓDULO EXTRAIR PEDIDOS (romaneio em PDF)
    let pedidosExtraidos = [];
    let pedidosSelecionados = new Set();
    let pedidosFiltro = { busca: '', rota: '', cidade: '', multiplos: false };
    let pdfJsPromise = null;

    function normalizarTextoPedido(txt) {
        return String(txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
    }
    function idPedidoExtraido(p) { return `${p.rota}|${p.pedido || p.nf}`; }

    function carregarPdfJs() {
        if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
        if (!pdfJsPromise) {
            pdfJsPromise = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
                script.onload = () => {
                    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
                    resolve(window.pdfjsLib);
                };
                script.onerror = () => reject(new Error('Não consegui carregar o leitor de PDF'));
                document.head.appendChild(script);
            });
        }
        return pdfJsPromise;
    }

    // Lê um romaneio da Plataforma Logística: colunas NF/CEP/Nome/Pedido/Bairro/Cidade/Endereço
    async function extrairPedidosDoPdf(file) {
        const pdfjsLib = await carregarPdfJs();
        const dados = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: dados }).promise;
        const pedidos = [];
        let rota = '', motorista = '';
        for (let pagina = 1; pagina <= pdf.numPages; pagina++) {
            const page = await pdf.getPage(pagina);
            const conteudo = await page.getTextContent();
            const palavras = [];
            for (const item of conteudo.items) {
                const texto = item.str || '';
                const x = item.transform[4], y = -item.transform[5];
                const largura = item.width || 0;
                for (const m of texto.matchAll(/\S+/g)) {
                    palavras.push({ t: m[0], x: x + (texto.length ? largura * (m.index / texto.length) : 0), y });
                }
            }
            const achar = (rotulo) => { const w = palavras.find(p => p.t === rotulo); return w ? w.x : null; };
            for (const w of palavras) {
                if (w.t === 'Rota:') {
                    const cand = palavras.filter(v => Math.abs(v.y - w.y) < 3 && v.x > w.x && /^\d+$/.test(v.t));
                    if (cand.length) rota = cand[0].t;
                }
                if (w.t.startsWith('Motorista:')) {
                    const linha = palavras.filter(v => Math.abs(v.y - w.y) < 3 && v.x >= w.x).sort((a, b) => a.x - b.x);
                    motorista = linha.map(v => v.t).join(' ').replace(/^Motorista:\s*/, '').split('Assinatura:')[0].trim();
                }
            }
            const colunas = [['nf', achar('NF')], ['cep', achar('CEP')], ['nome', achar('Nome')], ['pedido', achar('Pedido')], ['bairro', achar('Bairro')], ['cidade', achar('Cidade/UF')], ['endereco', achar('Endereço')]];
            if (colunas.some(([, x]) => x === null)) continue;
            const colunaDe = (x) => { let nome = null; for (const [n, cx] of colunas) if (x >= cx - 3) nome = n; return nome; };
            const headerY = Math.min(...palavras.filter(p => p.t === 'NF').map(p => p.y));
            const linhas = [];
            for (const w of [...palavras].sort((a, b) => a.y - b.y || a.x - b.x)) {
                if (linhas.length && Math.abs(w.y - linhas[linhas.length - 1][0]) <= 3) linhas[linhas.length - 1][1].push(w);
                else linhas.push([w.y, [w]]);
            }
            let atual = null;
            for (const [y, ws] of linhas) {
                if (y <= headerY + 3) continue;
                const celulas = {};
                for (const w of [...ws].sort((a, b) => a.x - b.x)) {
                    const c = colunaDe(w.x);
                    if (c) (celulas[c] = celulas[c] || []).push(w.t);
                }
                const nf = (celulas.nf || []).join(' ');
                if (/^\d{4,}$/.test(nf)) {
                    atual = { rota, motorista, nf, cep: '', nome: '', pedido: '', bairro: '', cidade: '', endereco: '', arquivo: file.name };
                    pedidos.push(atual);
                }
                if (!atual) continue;
                for (const c of ['cep', 'nome', 'pedido', 'bairro', 'cidade', 'endereco']) {
                    if (celulas[c]) atual[c] = (atual[c] + ' ' + celulas[c].join(' ')).trim();
                }
            }
        }
        // Cidade colada no bairro (ex.: "BRANCACURURUPU/MA"): usa a cidade mais comum do arquivo
        const contagemCidade = {};
        pedidos.forEach(p => { if (p.cidade) contagemCidade[p.cidade] = (contagemCidade[p.cidade] || 0) + 1; });
        const cidadeComum = Object.entries(contagemCidade).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
        for (const p of pedidos) {
            if (cidadeComum && p.cidade.length > cidadeComum.length && p.cidade.endsWith(cidadeComum)) {
                p.bairro = (p.bairro + ' ' + p.cidade.slice(0, -cidadeComum.length)).trim();
                p.cidade = cidadeComum;
            }
            p.bairro = p.bairro.replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim();
            p.nome = p.nome.replace(/\s+/g, ' ').trim();
            p.endereco = p.endereco.replace(/\s+/g, ' ').trim();
        }
        return pedidos.filter(p => p.pedido || p.nome);
    }

    window.processarPdfsPedidos = async (input) => {
        const arquivos = Array.from(input.files || []);
        if (!arquivos.length) return;
        let novos = 0, duplicados = 0;
        const erros = [];
        for (const arquivo of arquivos) {
            try {
                const extraidos = await extrairPedidosDoPdf(arquivo);
                if (!extraidos.length) { erros.push(arquivo.name); continue; }
                for (const p of extraidos) {
                    if (pedidosExtraidos.some(e => idPedidoExtraido(e) === idPedidoExtraido(p))) duplicados++;
                    else { pedidosExtraidos.push(p); novos++; }
                }
            } catch (err) {
                console.error(err);
                erros.push(arquivo.name);
            }
        }
        input.value = '';
        renderPedidosLista();
        let msg = `${novos} pedido(s) extraído(s) de ${arquivos.length} arquivo(s)`;
        if (duplicados) msg += ` · ${duplicados} já estavam na lista`;
        if (erros.length) msg += ` · não consegui ler: ${erros.join(', ')}`;
        mostrarToast(msg, erros.length && !novos ? 'error' : 'success');
    };

    function contagemPorCliente() {
        const mapa = {};
        pedidosExtraidos.forEach(p => { const k = normalizarTextoPedido(p.nome); mapa[k] = (mapa[k] || 0) + 1; });
        return mapa;
    }

    function pedidosFiltrados() {
        const contagem = contagemPorCliente();
        const busca = normalizarTextoPedido(pedidosFiltro.busca);
        return pedidosExtraidos
            .filter(p => !pedidosFiltro.rota || p.rota === pedidosFiltro.rota)
            .filter(p => !pedidosFiltro.cidade || p.cidade === pedidosFiltro.cidade)
            .filter(p => !pedidosFiltro.multiplos || contagem[normalizarTextoPedido(p.nome)] > 1)
            .filter(p => !busca || normalizarTextoPedido(`${p.nome} ${p.pedido} ${p.nf} ${p.rota} ${p.cidade} ${p.bairro} ${p.motorista}`).includes(busca))
            .sort((a, b) => normalizarTextoPedido(a.nome).localeCompare(normalizarTextoPedido(b.nome)) || String(a.rota).localeCompare(String(b.rota)) || String(a.pedido).localeCompare(String(b.pedido)));
    }

    function renderPedidos() {
        return `
            <div class="card">
                <div class="card-title"><i class="fas fa-file-pdf"></i> Extrair Pedidos do Romaneio</div>
                <div class="input-group">
                    <label>Romaneios em PDF (pode subir vários de uma vez)</label>
                    <input type="file" id="pedidosPdfInput" accept=".pdf,application/pdf" multiple onchange="window.processarPdfsPedidos(this)">
                    <p style="font-size: 0.7rem; color: var(--text-secondary); margin-top: 6px;">
                        <i class="fas fa-info-circle"></i> Suba de novo para juntar mais rotas na mesma lista. Pedidos do mesmo cliente ficam um depois do outro. Nada é salvo no banco de dados — fica só nesta tela.
                    </p>
                </div>
                <div class="pedidos-filtros">
                    <input type="text" id="pedidosBusca" placeholder="Filtrar por cliente, pedido, NF, bairro..." value="${utils.escapeHtml(pedidosFiltro.busca)}" oninput="window.filtrarPedidos('busca', this.value)">
                    <select id="pedidosFiltroRota" onchange="window.filtrarPedidos('rota', this.value)"><option value="">Todas as rotas</option></select>
                    <select id="pedidosFiltroCidade" onchange="window.filtrarPedidos('cidade', this.value)"><option value="">Todas as cidades</option></select>
                </div>
                <label style="display: flex; align-items: center; gap: 8px; font-weight: 600; margin-bottom: 14px; cursor: pointer;">
                    <input type="checkbox" id="pedidosSoMultiplos" style="width: 20px; height: 20px; accent-color: var(--accent);" ${pedidosFiltro.multiplos ? 'checked' : ''} onchange="window.filtrarPedidos('multiplos', this.checked)">
                    Só clientes com mais de um pedido
                </label>
                <div class="pedidos-acoes">
                    <button class="btn-secondary" onclick="window.selecionarPedidosFiltrados()"><i class="fas fa-check-double"></i> Selecionar filtrados</button>
                    <button class="btn-secondary" onclick="window.limparSelecaoPedidos()">Limpar seleção</button>
                    <button class="btn-secondary" onclick="window.copiarPedidosSelecionados()"><i class="fas fa-copy"></i> Copiar selecionados</button>
                    <button class="btn-secondary" onclick="window.copiarTodosPedidos()"><i class="fas fa-copy"></i> Copiar tudo</button>
                    <button class="btn-secondary" onclick="window.baixarPlanilhaPedidos()"><i class="fas fa-file-excel"></i> Baixar planilha</button>
                    <button class="btn-secondary" onclick="window.imprimirPedidosSelecionados()"><i class="fas fa-print"></i> Imprimir selecionados</button>
                    <button class="btn-secondary" style="background: var(--danger); color: white;" onclick="window.limparPedidosExtraidos()">Limpar lista</button>
                </div>
                <div class="pedidos-resumo" id="pedidosResumo"></div>
                <div id="pedidosLista"></div>
            </div>
        `;
    }

    window.filtrarPedidos = (campo, valor) => { pedidosFiltro[campo] = valor; renderPedidosLista(); };

    function atualizarResumoPedidos(filtrados) {
        const resumo = document.getElementById('pedidosResumo');
        if (!resumo) return;
        const clientes = new Set(filtrados.map(p => normalizarTextoPedido(p.nome))).size;
        resumo.textContent = pedidosExtraidos.length
            ? `${filtrados.length} pedido(s) · ${clientes} cliente(s) · ${pedidosSelecionados.size} selecionado(s)`
            : '';
    }

    function renderPedidosLista() {
        const lista = document.getElementById('pedidosLista');
        if (!lista) return;
        const selectRota = document.getElementById('pedidosFiltroRota');
        const selectCidade = document.getElementById('pedidosFiltroCidade');
        if (selectRota) {
            const rotas = [...new Set(pedidosExtraidos.map(p => p.rota).filter(Boolean))].sort();
            selectRota.innerHTML = '<option value="">Todas as rotas</option>' + rotas.map(r => `<option value="${utils.escapeHtml(r)}" ${r === pedidosFiltro.rota ? 'selected' : ''}>Rota ${utils.escapeHtml(r)}</option>`).join('');
        }
        if (selectCidade) {
            const cidades = [...new Set(pedidosExtraidos.map(p => p.cidade).filter(Boolean))].sort();
            selectCidade.innerHTML = '<option value="">Todas as cidades</option>' + cidades.map(c => `<option value="${utils.escapeHtml(c)}" ${c === pedidosFiltro.cidade ? 'selected' : ''}>${utils.escapeHtml(c)}</option>`).join('');
        }
        const filtrados = pedidosFiltrados();
        atualizarResumoPedidos(filtrados);
        if (!pedidosExtraidos.length) {
            lista.innerHTML = '<div class="empty-state"><i class="fas fa-file-pdf fa-2x"></i><p style="margin-top: 8px;">Nenhum romaneio subido ainda</p></div>';
            return;
        }
        if (!filtrados.length) {
            lista.innerHTML = '<div class="empty-state"><p>Nenhum pedido com esse filtro</p></div>';
            return;
        }
        const contagem = contagemPorCliente();
        let html = '';
        let clienteAtual = null;
        for (const p of filtrados) {
            const chave = normalizarTextoPedido(p.nome);
            if (chave !== clienteAtual) {
                if (clienteAtual !== null) html += '</div>';
                clienteAtual = chave;
                const total = contagem[chave] || 1;
                html += `<div class="pedido-grupo ${total > 1 ? 'multiplo' : ''}">
                    <div class="pedido-grupo-cabecalho">
                        <input type="checkbox" title="Selecionar os pedidos deste cliente" onchange="window.selecionarClientePedidos('${utils.escapeHtml(chave)}', this.checked)">
                        <span>${utils.escapeHtml(p.nome || 'Sem nome')}</span>
                        ${total > 1 ? `<span class="badge badge-warning">${total} pedidos</span>` : ''}
                    </div>`;
            }
            const id = idPedidoExtraido(p);
            html += `<div class="pedido-item">
                <input type="checkbox" ${pedidosSelecionados.has(id) ? 'checked' : ''} onchange="window.togglePedidoSelecionado('${utils.escapeHtml(id)}', this.checked)">
                <div>
                    <span class="pedido-numero">${utils.escapeHtml(p.pedido)}</span>
                    <span class="badge badge-info">NF ${utils.escapeHtml(p.nf)}</span>
                    ${p.rota ? `<span class="badge badge-success">Rota ${utils.escapeHtml(p.rota)}</span>` : ''}
                    <div class="pedido-detalhe">${utils.escapeHtml([p.bairro, p.cidade].filter(Boolean).join(' · '))}<br>${utils.escapeHtml(p.endereco)}${p.motorista ? `<br>Motorista: ${utils.escapeHtml(p.motorista)}` : ''}</div>
                </div>
            </div>`;
        }
        if (clienteAtual !== null) html += '</div>';
        lista.innerHTML = html;
    }

    window.togglePedidoSelecionado = (id, marcado) => {
        if (marcado) pedidosSelecionados.add(id); else pedidosSelecionados.delete(id);
        atualizarResumoPedidos(pedidosFiltrados());
    };
    window.selecionarClientePedidos = (chave, marcado) => {
        pedidosFiltrados().filter(p => normalizarTextoPedido(p.nome) === chave)
            .forEach(p => marcado ? pedidosSelecionados.add(idPedidoExtraido(p)) : pedidosSelecionados.delete(idPedidoExtraido(p)));
        renderPedidosLista();
    };
    window.selecionarPedidosFiltrados = () => {
        pedidosFiltrados().forEach(p => pedidosSelecionados.add(idPedidoExtraido(p)));
        renderPedidosLista();
    };
    window.limparSelecaoPedidos = () => { pedidosSelecionados.clear(); renderPedidosLista(); };
    window.limparPedidosExtraidos = () => {
        pedidosExtraidos = []; pedidosSelecionados.clear();
        pedidosFiltro = { busca: '', rota: '', cidade: '', multiplos: false };
        const busca = document.getElementById('pedidosBusca'); if (busca) busca.value = '';
        const multiplos = document.getElementById('pedidosSoMultiplos'); if (multiplos) multiplos.checked = false;
        renderPedidosLista();
    };

    function pedidosParaExportar() {
        const selecionados = pedidosFiltrados().filter(p => pedidosSelecionados.has(idPedidoExtraido(p)));
        if (!selecionados.length) mostrarToast('Selecione pelo menos um pedido', 'error');
        return selecionados;
    }

    window.copiarPedidosSelecionados = async () => {
        const selecionados = pedidosParaExportar();
        if (!selecionados.length) return;
        // Só os números dos pedidos, separados por ; (formato de colar no VD+)
        await navigator.clipboard.writeText(selecionados.map(p => p.pedido).join(';'));
        mostrarToast(`${selecionados.length} pedido(s) copiado(s)!`, 'success');
    };

    window.copiarTodosPedidos = async () => {
        const todos = pedidosFiltrados();
        if (!todos.length) { mostrarToast('Nenhum pedido na lista para copiar', 'error'); return; }
        await navigator.clipboard.writeText(todos.map(p => p.pedido).join(';'));
        mostrarToast(`${todos.length} pedido(s) copiado(s)!`, 'success');
    };

    window.baixarPlanilhaPedidos = () => {
        const selecionados = pedidosParaExportar();
        if (!selecionados.length) return;
        const linhas = selecionados.map(p => ({
            Cliente: p.nome, Pedido: p.pedido, NF: p.nf, Rota: p.rota, Motorista: p.motorista,
            Bairro: p.bairro, Cidade: p.cidade, CEP: p.cep, Endereço: p.endereco, Arquivo: p.arquivo
        }));
        if (window.XLSX) {
            const planilha = XLSX.utils.json_to_sheet(linhas);
            const livro = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(livro, planilha, 'Pedidos');
            XLSX.writeFile(livro, 'pedidos-extraidos.xlsx');
        } else {
            mostrarToast('Planilha indisponível agora, usa o Copiar selecionados', 'error');
            return;
        }
        mostrarToast(`Planilha com ${selecionados.length} pedido(s) baixada!`, 'success');
    };

    window.imprimirPedidosSelecionados = () => {
        const selecionados = pedidosParaExportar();
        if (!selecionados.length) return;
        let linhas = '', clienteAtual = null;
        for (const p of selecionados) {
            const chave = normalizarTextoPedido(p.nome);
            if (chave !== clienteAtual) {
                clienteAtual = chave;
                linhas += `<tr class="cliente"><td colspan="5">${utils.escapeHtml(p.nome)}</td></tr>`;
            }
            linhas += `<tr><td>☐</td><td>${utils.escapeHtml(p.pedido)}</td><td>${utils.escapeHtml(p.nf)}</td><td>${utils.escapeHtml(p.rota)}</td><td>${utils.escapeHtml([p.bairro, p.cidade].filter(Boolean).join(' · '))}<br><small>${utils.escapeHtml(p.endereco)}</small></td></tr>`;
        }
        const janela = window.open('', '_blank');
        janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Pedidos selecionados</title>
            <style>body{font-family:Arial,sans-serif;padding:16px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ccc;padding:6px;text-align:left;font-size:13px}.cliente td{background:#eee;font-weight:bold}</style></head>
            <body><h2>Pedidos selecionados (${selecionados.length})</h2>
            <table><tr><th></th><th>Pedido</th><th>NF</th><th>Rota</th><th>Bairro/Cidade · Endereço</th></tr>${linhas}</table>
            <script>window.print()<\/script></body></html>`);
        janela.document.close();
    };

    // CONTROLE DE MÓDULOS
    window.setModulo = async (modulo) => {
        moduloAtual = modulo;
        document.querySelectorAll('.tool-card').forEach(btn => btn.classList.toggle('active', btn.dataset.modulo === modulo));
        const container = document.getElementById('conteudoModulo');
        if (modulo === 'localizar') {
            container.innerHTML = renderLocalizar();
            initKeyboard();
            garantirInventario();
            // Sem foco automático: o Localizar já tem teclado próprio na tela
        } else if (modulo === 'etiquetas') {
            container.innerHTML = renderEtiquetas();
            renderLabelForm();
            loadPrintQueue();
        } else if (modulo === 'pedidos') {
            container.innerHTML = renderPedidos();
            renderPedidosLista();
        } else if (modulo === 'reposicao') {
            container.innerHTML = renderReposicao();
            await Promise.all([garantirInventario(), garantirFotos(), carregarConfigPlanilha()]);
            await checkPendingCount();
            renderPendingList();
            loadPickingQueue();
        }
    };
    
    // Authentication
    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            voltarParaIndex();
            return;
        }
        
        console.log('✅ Usuário autenticado:', user.email);
        
        document.getElementById('userEmail').innerHTML = user.email;
        
        cpIdAtual = sessionStorage.getItem('cpId');
        cpNomeAtual = sessionStorage.getItem('cpNome');
        userRoleAtual = sessionStorage.getItem('userRole');
        
        if (!cpIdAtual) {
            mostrarToast('Erro ao carregar CP. Faça login novamente.', 'error');
            voltarParaIndex();
            return;
        }
        
        document.getElementById('cpDisplay').innerHTML = `<i class="fas fa-building mr-1"></i> ${cpNomeAtual || cpIdAtual}`;
        
        const roleNames = {
            'super_admin': '👑 SUPER ADMIN',
            'cp_admin': '🏢 ADMIN CP',
            'manager': '📋 GERENTE',
            'operator': '🔧 OPERADOR',
            'viewer': '👀 VISUALIZADOR'
        };
        document.getElementById('userRoleBadge').innerHTML = roleNames[userRoleAtual] || userRoleAtual || 'USUÁRIO';
        
        console.log(`✅ CP logado: ${cpIdAtual} - ${cpNomeAtual} | Role: ${userRoleAtual}`);
        
        if (userRoleAtual === 'viewer') {
            document.getElementById('conteudoModulo').innerHTML = `
                <div class="card" style="text-align: center; padding: 60px;">
                    <i class="fas fa-lock" style="font-size: 4rem; color: var(--danger); margin-bottom: 20px;"></i>
                    <h2>Acesso Negado</h2>
                    <p>Você não tem permissão para acessar o módulo de Utilidades do estoque.</p>
                    <button onclick="window.location.href='../index.html'" class="btn-primary" style="margin-top: 20px; width: auto; padding: 12px 24px;">Voltar ao Início</button>
                </div>
            `;
            document.getElementById('loadingOverlay').classList.remove('active');
            return;
        }
        
        window.setModulo(moduloAtual);
        document.getElementById('loadingOverlay').classList.remove('active');
    });
