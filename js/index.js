// OPERA X — Sistema Integrado de Gestão
import { initializeApp } from "firebase/app";
    import { getDatabase, ref, onValue, update, get, child, set, push, remove } from "firebase/database";
    import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, setPersistence, browserLocalPersistence } from "firebase/auth";
import { firebaseConfig } from "./firebase-config.js";
import { produtosDasLinhas, salvarBaseProdutos, carregarBaseProdutos } from "./produtos.js";

    // Firebase configuration
    
    // Initialize Firebase
    const app = initializeApp(firebaseConfig);
    const database = getDatabase(app);
    const auth = getAuth(app);
    
    // Set persistence
    setPersistence(auth, browserLocalPersistence);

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
        const icon = document.querySelector('.icon-btn i');
        if (icon) {
            if (document.body.classList.contains('dark-mode')) icon.classList.replace('fa-moon', 'fa-sun');
            else icon.classList.replace('fa-sun', 'fa-moon');
        }
    }

    window.toggleDarkMode = toggleDarkMode;

    if (localStorage.getItem('darkMode') === 'true') {
        document.body.classList.add('dark-mode');
    }



    let produtosBuscaCache = null;
    async function carregarCardsInicial() {
        if (!cpIdAtual) return;
        try {
            const snap = await get(ref(database, `cps/${cpIdAtual}/rotas_acompanhamento`));
            const rotas = (snap.val() || {}).rotas || [];
            const total = rotas.reduce((s,r)=>s+(r.total||0),0), ent = rotas.reduce((s,r)=>s+(r.entregues||0),0);
            const falhas = rotas.reduce((s,r)=>s+(r.falhas||0),0), faltam = rotas.reduce((s,r)=>s+(r.faltam||0),0);
            document.getElementById('resumoDiaTexto').textContent = total ? `${Math.round(ent/total*100)}% entregue · ${ent}/${total} · ${falhas} falha(s) · faltam ${faltam}` : 'Sem rotas hoje';
        } catch(e) { document.getElementById('resumoDiaTexto').textContent = '—'; }
        try {
            const snap = await get(ref(database, `cps/${cpIdAtual}/resumo_validade`));
            const r = snap.val();
            document.getElementById('resumoValidadeTexto').textContent = r ? `${r.vencendo30||0} vencendo em 30 dias · ${r.vencidos||0} vencido(s)` : '— (abra o Dashboard para atualizar)';
        } catch(e) {}
    }
    document.addEventListener('input', async (ev) => {
        if (ev.target.id !== 'buscaGlobal') return;
        const termo = ev.target.value.trim().toLowerCase();
        const box = document.getElementById('buscaGlobalResultados');
        if (termo.length < 2 || !cpIdAtual) { box.innerHTML=''; return; }
        box.innerHTML = 'Buscando...';
        const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
        const t = norm(termo); const achados = [];
        try {
            const snap = await get(ref(database, `cps/${cpIdAtual}/rotas_acompanhamento`));
            let todasRotas = ((snap.val()||{}).rotas||[]);
            for (let i=1;i<=7;i++){ const d=new Date(); d.setDate(d.getDate()+i); const ds=d.toISOString().slice(0,10);
              const sh=await get(ref(database, `cps/${cpIdAtual}/rotas_historico/${ds}`)); todasRotas=todasRotas.concat(((sh.val()||{}).rotas||[])); }
            todasRotas.filter(r=>norm(r.cidade+' '+r.id+' '+r.motorista).includes(t)).slice(0,5)
              .forEach(r=>achados.push(`🚚 ${r.cidade} · rota ${r.id} · ${r.motorista||''} · ${r.data||''} · ${r.entregues}/${r.total}`));
            if (!produtosBuscaCache) produtosBuscaCache = await carregarBaseProdutos(database, cpIdAtual);
            produtosBuscaCache.filter(p=>norm(p.COD+' '+p.NOM).includes(t)).slice(0,5)
              .forEach(p=>achados.push(`📦 ${p.COD} · ${p.NOM} · físico ${p.FIS} · RUA ${p.RUA} Rack ${p.RCK} linha ${p.LIN}`));
        } catch(e) { console.error(e); }
        box.innerHTML = achados.length ? achados.map(a=>`<div style="padding:4px 0;border-bottom:1px solid #e2e8f0;">${a}</div>`).join('') : 'Nada encontrado.';
    });
    // Local central: subir a planilha uma vez atualiza todas as opções
    window.abrirAtualizarPlanilha = () => {
        if (!cpIdAtual) { mostrarToast('Selecione um CP primeiro', 'error'); return; }
        document.getElementById('atualizarPlanilhaModal').style.display = 'flex';
    };
    window.fecharAtualizarPlanilha = () => {
        document.getElementById('atualizarPlanilhaModal').style.display = 'none';
    };
    window.enviarPlanilhaCentral = async () => {
        const status = document.getElementById('planilhaCentralStatus');
        const file = document.getElementById('planilhaCentralFile').files[0];
        const link = document.getElementById('planilhaCentralLink').value.trim();
        if (!file && !link) { status.textContent = '⚠️ Escolha o arquivo ou cole o link.'; return; }
        status.textContent = '⏳ Lendo a planilha...';
        try {
            let data;
            if (file) {
                data = new Uint8Array(await file.arrayBuffer());
            } else {
                let url = link;
                const publicado = link.match(/\/spreadsheets\/d\/e\/(2PACX-[a-zA-Z0-9-_]+)/);
                const normal = link.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
                if (publicado) url = `https://docs.google.com/spreadsheets/d/e/${publicado[1]}/pub?output=csv`;
                else if (normal) url = `https://docs.google.com/spreadsheets/d/${normal[1]}/export?format=xlsx`;
                const response = await fetch(url);
                if (!response.ok) throw new Error('Não consegui baixar. A planilha está compartilhada/publicada?');
                data = new Uint8Array(await response.arrayBuffer());
            }
            const workbook = XLSX.read(data, { type: 'array' });
            const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });
            const produtos = produtosDasLinhas(rows);
            if (Object.keys(produtos).length === 0) throw new Error('Nenhum produto válido encontrado');
            status.textContent = '⏳ Salvando e atualizando as opções...';
            const resumo = await salvarBaseProdutos(database, cpIdAtual, produtos);
            status.textContent = `✅ Pronto! ${resumo.novos} novos, ${resumo.atualizados} atualizados — ${resumo.totalFisico} produtos com físico salvos para todas as opções.`;
            mostrarToast('Planilha atualizada em todas as opções!', 'success');
        } catch (error) {
            status.textContent = '❌ ' + error.message;
            mostrarToast('Erro: ' + error.message, 'error');
        }
    };

    // Sincronização via extensão do Chrome: recebe a exportação do SGI
    window.addEventListener('message', async (ev) => {
        if (!ev.data || ev.data.fonte !== 'opera-x-extensao' || !Array.isArray(ev.data.linhas)) return;
        if (!cpIdAtual) { mostrarToast('Selecione um CP para sincronizar com o SGI', 'error'); return; }
        try {
            mostrarToast('Sincronizando com o SGI...', 'success');
            const produtos = produtosDasLinhas(ev.data.linhas);
            if (Object.keys(produtos).length === 0) throw new Error('Nenhum produto válido na exportação do SGI');
            const resumo = await salvarBaseProdutos(database, cpIdAtual, produtos);
            mostrarToast(`SGI sincronizado! ${resumo.novos} novos, ${resumo.atualizados} atualizados — ${resumo.total} produtos.`, 'success');
        } catch (error) {
            mostrarToast('Erro na sincronização com o SGI: ' + error.message, 'error');
        }
    });

    let usuarioAtual = null;
    let cpIdAtual = null;
    let cpNomeAtual = null;
    let userRoleAtual = null;
    let globalRoleAtual = null;
    let cpStatusAtual = 'active';

    const PERMISSOES = {
        'super_admin': ['gestao', 'dashboard', 'ferramentas', 'operacao', 'geracao', 'admin'],
        'operator': ['gestao', 'dashboard', 'ferramentas', 'operacao', 'geracao'],
        'viewer': ['dashboard', 'operacao']
    };

    const ROLE_NAMES = {
        'super_admin': '👑 SUPER ADMIN',
        'operator': '🔧 OPERADOR',
        'viewer': '👀 VISUALIZADOR'
    };

    const ROLE_STYLES = {
        'super_admin': 'super-admin',
        'operator': 'operator',
        'viewer': 'viewer'
    };

    function atualizarStatusBadge() {
        const badge = document.getElementById('cpStatusBadge');
        if (!badge) return;
        
        if (cpStatusAtual === 'paused') {
            badge.innerHTML = '<span class="status-badge paused"><i class="fas fa-pause-circle"></i> PAUSADO</span>';
        } else {
            badge.innerHTML = '<span class="status-badge active"><i class="fas fa-check-circle"></i> ATIVO</span>';
        }
    }
    
    function atualizarRoleBadge() {
        const roleBadge = document.getElementById('roleBadge');
        const roleSpan = document.getElementById('userRole');
        if (!roleBadge || !roleSpan) return;
        
        roleSpan.innerHTML = ROLE_NAMES[userRoleAtual] || userRoleAtual || 'USUÁRIO';
        const styleClass = ROLE_STYLES[userRoleAtual] || 'operator';
        roleBadge.className = `role-badge ${styleClass}`;
    }

    function atualizarPermissoesInterface() {
        const modules = document.querySelectorAll('.module-card[data-modulo]');
        const allowedModules = PERMISSOES[userRoleAtual] || ['dashboard'];
        
        modules.forEach(module => {
            const modulo = module.getAttribute('data-modulo');
            const isAllowed = allowedModules.includes(modulo);
            
            if (!isAllowed) {
                module.classList.add('disabled');
                module.style.opacity = '0.5';
                module.style.cursor = 'not-allowed';
                
                if (!module.querySelector('.badge-blocked')) {
                    const bloqueadoSpan = document.createElement('span');
                    bloqueadoSpan.className = 'badge-blocked';
                    bloqueadoSpan.innerHTML = '🔒 BLOQUEADO';
                    module.querySelector('h3')?.appendChild(bloqueadoSpan);
                }
            } else {
                module.classList.remove('disabled');
                module.style.opacity = '1';
                module.style.cursor = 'pointer';
                const blockedBadge = module.querySelector('.badge-blocked');
                if (blockedBadge) blockedBadge.remove();
            }
        });
        
        const adminCard = document.getElementById('adminCard');
        if (adminCard) {
            const hasAdminAccess = PERMISSOES[userRoleAtual]?.includes('admin') || false;
            adminCard.style.display = hasAdminAccess ? 'block' : 'none';
        }
    }

    function createElementFromHTML(htmlString) {
        const div = document.createElement('div');
        div.innerHTML = htmlString.trim();
        return div.firstChild;
    }

    function bloquearAcesso(mensagem) {
        const loadingOverlay = document.getElementById('loadingOverlay');
        const loginOverlay = document.getElementById('loginOverlay');
        const mainApp = document.getElementById('mainApp');
        const blockedContainer = document.getElementById('blockedContainer');
        
        loadingOverlay.classList.add('hidden');
        loginOverlay.classList.remove('active');
        mainApp.style.display = 'none';
        blockedContainer.classList.add('active');
        document.getElementById('blockedMessage').innerHTML = mensagem;
    }

    window.fazerLogin = async () => {
        const email = document.getElementById('loginEmail').value.trim();
        const senha = document.getElementById('loginSenha').value;
        const errorDiv = document.getElementById('loginError');
        const errorMsg = document.getElementById('loginErrorMsg');
        const loginBtn = document.querySelector('.btn-login');

        errorDiv.classList.remove('show');
        
        if (!email) { 
            errorMsg.innerText = 'Digite seu email.'; 
            errorDiv.classList.add('show'); 
            return; 
        }
        
        if (!senha) { 
            errorMsg.innerText = 'Digite sua senha.'; 
            errorDiv.classList.add('show'); 
            return; 
        }

        const originalText = loginBtn.innerText;
        loginBtn.innerText = 'Entrando...';
        loginBtn.disabled = true;

        try {
            await signInWithEmailAndPassword(auth, email, senha);
        } catch (er) {
            let msg = 'Erro ao fazer login.';
            if (er.code === 'auth/user-not-found' || er.code === 'auth/wrong-password' || er.code === 'auth/invalid-credential') {
                msg = 'Email ou senha incorretos.';
            } else if (er.code === 'auth/too-many-requests') {
                msg = 'Muitas tentativas. Tente novamente mais tarde.';
            }
            errorMsg.innerText = msg;
            errorDiv.classList.add('show');
        } finally {
            loginBtn.innerText = originalText;
            loginBtn.disabled = false;
        }
    };

    window.fazerLogout = async () => {
        if (true) {
            await signOut(auth);
            sessionStorage.clear();
            document.getElementById('blockedContainer').classList.remove('active');
            mostrarToast('Logout realizado com sucesso!', 'info');
        }
    };

    window.abrirModulo = (modulo) => {
        if (cpStatusAtual === 'paused' && userRoleAtual !== 'super_admin') {
            mostrarToast(`⚠️ CP "${cpNomeAtual}" está pausado. Acesso bloqueado.`, 'error');
            return;
        }
        
        const allowedModules = PERMISSOES[userRoleAtual] || ['dashboard'];
        
        if (!allowedModules.includes(modulo)) {
            mostrarToast(`⚠️ Você não tem permissão para acessar este módulo.`, 'warning');
            return;
        }
        
        const urls = {
            gestao: 'gestao/',
            dashboard: 'dashboard/',
            ferramentas: 'operax/',
            operacao: 'performance/',
            geracao: 'geracao/',
            admin: 'admin/'
        };

        if (urls[modulo]) {
            window.location.href = urls[modulo];
        }
    };

    document.getElementById('loginSenha')?.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') fazerLogin();
    });

    document.querySelectorAll('.module-card[data-modulo]').forEach(card => {
        card.addEventListener('click', () => {
            const modulo = card.getAttribute('data-modulo');
            if (!card.classList.contains('disabled')) {
                window.abrirModulo(modulo);
            }
        });
    });

    // Authentication

    // Lista leve de CPs: so as chaves (shallow) + info de cada um, sem baixar produtos/historico
    async function listarCPsLeve() {
        try {
            const token = await auth.currentUser.getIdToken();
            const resp = await fetch('https://opera-x-694a5-default-rtdb.firebaseio.com/cps.json?shallow=true&auth=' + token);
            const chaves = await resp.json();
            const ids = chaves && typeof chaves === 'object' ? Object.keys(chaves) : [];
            return await Promise.all(ids.map(async cpId => {
                const infoSnap = await get(ref(database, `cps/${cpId}/info/nome`));
                return { id: cpId, nome: infoSnap.val() || cpId, role: 'super_admin' };
            }));
        } catch (e) {
            const snap = await get(ref(database, 'cps'));
            const todos = snap.val() || {};
            return Object.keys(todos).map(cpId => ({ id: cpId, nome: todos[cpId]?.info?.nome || cpId, role: 'super_admin' }));
        }
    }
    onAuthStateChanged(auth, async (user) => {
        const loadingOverlay = document.getElementById('loadingOverlay');
        const loginOverlay = document.getElementById('loginOverlay');
        const mainApp = document.getElementById('mainApp');
        const blockedContainer = document.getElementById('blockedContainer');

        if (user) {
            usuarioAtual = user;
            document.getElementById('userEmail').innerText = user.email;
            
            try {
                const userSnap = await get(ref(database, `usuarios/${user.uid}`));
                let userData = userSnap.val();
                
                let availableCPs = [];
                let selectedCPId = null;
                let isSuperAdmin = false;
                
                if (userData && userData.globalRole === 'super_admin') {
                    isSuperAdmin = true;
                    globalRoleAtual = 'super_admin';
                    userRoleAtual = 'super_admin';
                    
                    availableCPs = await listarCPsLeve();
                    
                    const storedCP = sessionStorage.getItem('selectedCP');
                    if (storedCP && availableCPs.find(c => c.id === storedCP)) {
                        selectedCPId = storedCP;
                    } else if (availableCPs.length > 0) {
                        selectedCPId = availableCPs[0].id;
                    }
                    
                } else {
                    const adminSnap = await get(ref(database, `admins/${user.uid}`));
                    if (adminSnap.exists() && adminSnap.val() === true) {
                        isSuperAdmin = true;
                        globalRoleAtual = 'super_admin';
                        userRoleAtual = 'super_admin';
                        
                        availableCPs = await listarCPsLeve();
                        
                        const storedCP = sessionStorage.getItem('selectedCP');
                        if (storedCP && availableCPs.find(c => c.id === storedCP)) {
                            selectedCPId = storedCP;
                        } else if (availableCPs.length > 0) {
                            selectedCPId = availableCPs[0].id;
                        }
                    }
                }
                
                if (!isSuperAdmin) {
                    if (!userData) {
                        mostrarToast('Usuário não encontrado no banco de dados.', 'error');
                        await signOut(auth);
                        return;
                    }
                    
                    if (userData.active === false) {
                        loadingOverlay.classList.add('hidden');
                        mostrarToast('Seu acesso está desativado.', 'error');
                        await signOut(auth);
                        return;
                    }
                    
                    if (userData.cps && typeof userData.cps === 'object') {
                        const userCPs = userData.cps;
                        availableCPs = Object.keys(userCPs).map(cpId => ({
                            id: cpId,
                            nome: `Carregando...`,
                            role: userCPs[cpId].role,
                            active: userCPs[cpId].active
                        })).filter(cp => cp.active !== false);
                        
                        for (let cp of availableCPs) {
                            const cpInfoSnap = await get(ref(database, `cps/${cp.id}/info/nome`));
                            cp.nome = cpInfoSnap.val() || cp.id;
                        }
                        
                    } else if (userData.cpId) {
                        const cpInfoSnap = await get(ref(database, `cps/${userData.cpId}/info`));
                        const cpInfo = cpInfoSnap.val() || {};
                        availableCPs = [{
                            id: userData.cpId,
                            nome: cpInfo.nome || userData.cpId,
                            role: userData.role || 'viewer'
                        }];
                    }
                    
                    if (availableCPs.length === 0) {
                        loadingOverlay.classList.add('hidden');
                        mostrarToast('Você não possui acesso a nenhum Centro de Distribuição.', 'error');
                        await signOut(auth);
                        return;
                    }
                    
                    const storedCP = sessionStorage.getItem('selectedCP');
                    if (storedCP && availableCPs.find(c => c.id === storedCP)) {
                        selectedCPId = storedCP;
                    } else {
                        selectedCPId = availableCPs[0].id;
                    }
                    
                    const selectedCPData = availableCPs.find(c => c.id === selectedCPId);
                    userRoleAtual = selectedCPData.role;
                    globalRoleAtual = 'user';
                }
                
                if (!selectedCPId && availableCPs.length > 0) {
                    selectedCPId = availableCPs[0].id;
                }
                
                if (!selectedCPId) {
                    loadingOverlay.classList.add('hidden');
                    mostrarToast('Nenhum CP disponível para acesso.', 'error');
                    await signOut(auth);
                    return;
                }
                
                cpIdAtual = selectedCPId;
                const selectedCPNome = availableCPs.find(c => c.id === selectedCPId)?.nome || selectedCPId;
                cpNomeAtual = selectedCPNome;
                
                const cpInfoSnap = await get(ref(database, `cps/${cpIdAtual}/info`));
                const cpInfo = cpInfoSnap.val() || {};
                cpStatusAtual = cpInfo.status || 'active';
                
                if (cpStatusAtual === 'paused' && userRoleAtual !== 'super_admin') {
                    bloquearAcesso(`O CP "${cpNomeAtual}" está temporariamente bloqueado. Entre em contato com o administrador.`);
                    return;
                }
                
                let cpSelector = document.getElementById('cpSelector');
                if (!cpSelector && availableCPs.length > 1) {
                    const userSection = document.querySelector('.user-section');
                    const cpBadge = document.querySelector('.cp-badge');
                    const selectorHTML = `
                        <div class="cp-selector">
                            <select id="cpSelector" class="cp-select">
                                ${availableCPs.map(cp => `<option value="${cp.id}" ${cp.id === cpIdAtual ? 'selected' : ''}>🏪 ${cp.nome} ${cp.role === 'super_admin' ? '👑' : (cp.role === 'operator' ? '🔧' : '👀')}</option>`).join('')}
                            </select>
                        </div>
                    `;
                    userSection.insertBefore(createElementFromHTML(selectorHTML), cpBadge);
                    cpSelector = document.getElementById('cpSelector');
                    cpSelector.addEventListener('change', async (e) => {
                        const newCPId = e.target.value;
                        const newCPData = availableCPs.find(c => c.id === newCPId);
                        if (newCPData) {
                            sessionStorage.setItem('selectedCP', newCPId);
                            sessionStorage.setItem('userRole', newCPData.role);
                            sessionStorage.setItem('cpId', newCPId);
                            sessionStorage.setItem('cpNome', newCPData.nome);
                            mostrarToast(`🔄 Trocando para ${newCPData.nome}...`, 'info');
                            setTimeout(() => window.location.reload(), 500);
                        }
                    });
                } else if (cpSelector) {
                    cpSelector.innerHTML = availableCPs.map(cp => `<option value="${cp.id}" ${cp.id === cpIdAtual ? 'selected' : ''}>🏪 ${cp.nome} ${cp.role === 'super_admin' ? '👑' : (cp.role === 'operator' ? '🔧' : '👀')}</option>`).join('');
                }
                
                sessionStorage.setItem('usuarioLogado', 'true');
                sessionStorage.setItem('cpId', cpIdAtual);
                sessionStorage.setItem('cpNome', cpNomeAtual);
                sessionStorage.setItem('userUid', user.uid);
                sessionStorage.setItem('userEmail', user.email);
                sessionStorage.setItem('userRole', userRoleAtual);
                sessionStorage.setItem('globalRole', globalRoleAtual);
                sessionStorage.setItem('cpStatus', cpStatusAtual);
                
                document.getElementById('cpNome').innerHTML = cpNomeAtual;
                atualizarRoleBadge();
                atualizarStatusBadge();
                atualizarPermissoesInterface();
                
                loadingOverlay.classList.add('hidden');
                blockedContainer.classList.remove('active');
                loginOverlay.classList.remove('active');
                mainApp.style.display = 'block'; carregarCardsInicial();
                mostrarToast(`✅ Bem-vindo, ${user.email} (${cpNomeAtual} - ${ROLE_NAMES[userRoleAtual]})`, 'success');
                
            } catch (error) {
                console.error('Erro ao carregar dados do usuário:', error);
                loadingOverlay.classList.add('hidden');
                mostrarToast('Erro ao carregar permissões. Tente novamente.', 'error');
                await signOut(auth);
            }
            
        } else {
            loadingOverlay.classList.add('hidden');
            blockedContainer.classList.remove('active');
            mainApp.style.display = 'none';
            loginOverlay.classList.add('active');
            
            document.getElementById('loginEmail').value = '';
            document.getElementById('loginSenha').value = '';
            document.getElementById('loginError').classList.remove('show');
            
            sessionStorage.clear();
        }
    });
