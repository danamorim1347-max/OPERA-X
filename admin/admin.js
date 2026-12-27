// OPERA X — Admin — Gestão de CPs e Usuários
import { initializeApp, deleteApp } from "firebase/app";
    import { getDatabase, ref, get, set, update, remove, onValue } from "firebase/database";
    import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, createUserWithEmailAndPassword } from "firebase/auth";
import { firebaseConfig } from "../js/firebase-config.js";
import { CATALOGO_PERMISSOES } from "../js/permissoes.js?v=20261227perm";
    
    // Firebase configuration
        
    const app = initializeApp(firebaseConfig);
    const db = getDatabase(app);
    const auth = getAuth(app);

    // Cria a conta numa instância separada: usar a instância principal
    // trocaria a sessão do Super Admin pela do usuário recém-criado e as
    // gravações seguintes (vincular ao CP, criar o CP) seriam negadas
    // pelas regras, que só permitem admin/super_admin nesses nós.
    async function criarUsuarioSemTrocarSessao(email, senha) {
        const appTemporario = initializeApp(firebaseConfig, 'criar-usuario-' + Date.now());
        try {
            const authTemporario = getAuth(appTemporario);
            const userCred = await createUserWithEmailAndPassword(authTemporario, email, senha);
            const uid = userCred.user.uid;
            await signOut(authTemporario);
            return uid;
        } finally {
            await deleteApp(appTemporario).catch(() => {});
        }
    }
    
    // Helper functions
    function mostrarToastAdmin(msg, tipo = "info") {
        const toast = document.getElementById('toast');
        toast.innerHTML = `<i class="fas ${tipo === 'success' ? 'fa-check-circle' : (tipo === 'error' ? 'fa-exclamation-circle' : 'fa-info-circle')}" style="margin-right: 8px;"></i> ${msg}`;
        toast.style.borderLeftColor = tipo === 'success' ? '#10b981' : (tipo === 'error' ? '#ef4444' : '#4f46e5');
        toast.style.background = 'var(--bg-secondary)';
        toast.style.color = 'var(--text-primary)';
        toast.style.borderLeft = '4px solid';
        toast.style.borderRadius = '12px';
        toast.style.padding = '15px 20px';
        toast.style.boxShadow = '0 4px 12px rgba(0,0,0,0.15)';
        toast.style.display = 'block';
        setTimeout(() => { toast.style.display = 'none'; }, 4000);
    }
    
    function voltarParaHome() {
        window.location.href = '../index.html';
    }
    
    function toggleDarkMode() {
        document.body.classList.toggle('dark-mode');
        localStorage.setItem('darkMode', document.body.classList.contains('dark-mode'));
        const btn = document.getElementById('btnDarkMode');
        if (btn) btn.innerHTML = document.body.classList.contains('dark-mode') ? '<i class="fas fa-sun"></i> Claro' : '<i class="fas fa-moon"></i> Escuro';
    }
    
    if (localStorage.getItem('darkMode') === 'true') {
        document.body.classList.add('dark-mode');
    }
    
    document.getElementById('btnDarkMode')?.addEventListener('click', toggleDarkMode);
    document.getElementById('btnVoltarHome')?.addEventListener('click', voltarParaHome);
    
    function escapeHtml(str) {
        if (!str) return '';
        return String(str).replace(/[&<>]/g, function(m) {
            if (m === '&') return '&amp;';
            if (m === '<') return '&lt;';
            if (m === '>') return '&gt;';
            return m;
        });
    }
    
    let usuarioAdmin = null;
    let cpsData = {};
    let usuariosData = {};
    let cpIdAtual = null;
    let cpParaExcluir = null;
    
    // Função para contar dados do CP antes de excluir
    async function contarDadosCP(cpId) {
        try {
            const [estoqueSnap, inconsistenciasSnap, inventorySnap, produtosSnap, usuariosSnap] = await Promise.all([
                get(ref(db, `cps/${cpId}/estoque`)),
                get(ref(db, `cps/${cpId}/inconsistencias`)),
                get(ref(db, `cps/${cpId}/inventory`)),
                get(ref(db, `cps/${cpId}/produtos`)),
                get(ref(db, 'usuarios'))
            ]);
            
            let usuariosVinculados = 0;
            usuariosSnap.forEach((snap) => {
                const userData = snap.val();
                if (userData.cps && userData.cps[cpId]) {
                    usuariosVinculados++;
                }
            });
            
            const estoqueCount = estoqueSnap.exists() ? Object.keys(estoqueSnap.val()).length : 0;
            const inconsistenciasCount = inconsistenciasSnap.exists() ? Object.keys(inconsistenciasSnap.val()).length : 0;
            const inventoryCount = inventorySnap.exists() ? Object.keys(inventorySnap.val()).length : 0;
            const produtosCount = produtosSnap.exists() ? Object.keys(produtosSnap.val()).length : 0;

            return { estoqueCount, inconsistenciasCount, inventoryCount, produtosCount, usuariosVinculados };
        } catch (error) {
            console.error('Erro ao contar dados:', error);
            return { estoqueCount: 0, inconsistenciasCount: 0, inventoryCount: 0, produtosCount: 0, usuariosVinculados: 0 };
        }
    }
    
    // Função para excluir CP completamente
    async function excluirCP(cpId) {
        const cp = cpsData[cpId];
        const nome = cp?.info?.nome || cpId;
        
        mostrarToastAdmin(`🗑️ Excluindo CP "${nome}"... Aguarde`, "info");
        
        try {
            // 1. Remover usuários do CP
            const usuariosSnap = await get(ref(db, 'usuarios'));
            const updates = {};
            
            usuariosSnap.forEach((snap) => {
                const userData = snap.val();
                if (userData.cps && userData.cps[cpId]) {
                    const userCps = { ...userData.cps };
                    delete userCps[cpId];
                    updates[`usuarios/${snap.key}/cps`] = userCps;
                    
                    if (Object.keys(userCps).length === 0) {
                        updates[`usuarios/${snap.key}/active`] = false;
                    }
                }
            });
            
            if (Object.keys(updates).length > 0) {
                await update(ref(db), updates);
                console.log(`✅ Removidos ${Object.keys(updates).length} usuários do CP`);
            }
            
            // 2. Remover auth_mappings
            const authMappingSnap = await get(ref(db, 'auth_mapping'));
            const mappingUpdates = {};
            authMappingSnap.forEach((snap) => {
                const mapping = snap.val();
                if (mapping.cpId === cpId) {
                    mappingUpdates[`auth_mapping/${snap.key}`] = null;
                }
            });
            
            if (Object.keys(mappingUpdates).length > 0) {
                await update(ref(db), mappingUpdates);
                console.log(`✅ Removidos ${Object.keys(mappingUpdates).length} auth_mappings`);
            }
            
            // 3. Remover dados opcionais
            const optionalPaths = [
                `fotos_separadores/${cpId}`,
                `config_planilhas/${cpId}`,
                `${cpId}/print_queue`,
                `${cpId}/picking_queue`,
                `${cpId}/inventory`,
                `${cpId}/spreadsheet_config`
            ];
            
            for (const path of optionalPaths) {
                try {
                    await remove(ref(db, path));
                    console.log(`✅ Removido: ${path}`);
                } catch (err) {
                    console.warn(`⚠️ Não foi possível remover ${path}: ${err.message}`);
                }
            }
            
            // 4. Remover estoque_unidades
            try {
                const estoqueUnidadesSnap = await get(ref(db, 'estoque_unidades'));
                for (const [unidadeId, unidadeData] of Object.entries(estoqueUnidadesSnap.val() || {})) {
                    if (unidadeData && unidadeData[cpId]) {
                        try {
                            await remove(ref(db, `estoque_unidades/${unidadeId}/${cpId}`));
                            console.log(`✅ Removido estoque_unidades/${unidadeId}/${cpId}`);
                        } catch (err) {
                            console.warn(`⚠️ Erro ao remover estoque_unidades/${unidadeId}/${cpId}: ${err.message}`);
                        }
                    }
                }
            } catch (err) {
                console.warn(`⚠️ Erro ao processar estoque_unidades: ${err.message}`);
            }
            
            // 5. Remover o CP por completo
            await remove(ref(db, `cps/${cpId}`));
            console.log(`✅ CP "${cpId}" removido com sucesso!`);
            
            mostrarToastAdmin(`✅ CP "${nome}" excluído com sucesso!`, "success");
            await carregarCPs();
            return true;
            
        } catch (error) {
            console.error('Erro ao excluir CP:', error);
            try {
                await remove(ref(db, `cps/${cpId}`));
                mostrarToastAdmin(`⚠️ CP "${nome}" removido parcialmente.`, "warning");
                await carregarCPs();
                return true;
            } catch (fallbackError) {
                mostrarToastAdmin(`❌ Erro ao excluir: ${error.message}`, "error");
                return false;
            }
        }
    }
    
    function renderizarLista() {
        const container = document.getElementById('cpsList');
        if (Object.keys(cpsData).length === 0) {
            container.innerHTML = '<div class="empty-state"><i class="fas fa-building"></i><p>Nenhum CP cadastrado</p><p style="font-size: 0.7rem;">Clique em "Novo Centro de Distribuição" para começar</p></div>';
            return;
        }
        
        let html = '';
        for (const [cpId, cp] of Object.entries(cpsData)) {
            const info = cp.info || {};
            const status = info.status || 'active';
            const statusText = status === 'active' ? 'ATIVO' : 'PAUSADO';
            const statusClass = status === 'active' ? 'active' : 'paused';
            
            let userCount = 0;
            Object.values(usuariosData).forEach(u => { if (u && u.cps && u.cps[cpId]) userCount++; });
            if (cp.usuarios) userCount = Math.max(userCount, Object.keys(cp.usuarios).length);
            
            html += `
                <div class="cp-card">
                    <div class="cp-card-header">
                        <h3><i class="fas fa-building"></i> ${escapeHtml(info.nome || cpId)}</h3>
                        <span class="cp-status ${statusClass}">${statusText}</span>
                    </div>
                    <div class="cp-info">
                        <p><i class="fas fa-id-card"></i> <strong>ID:</strong> ${cpId}</p>
                        <p><i class="fas fa-envelope"></i> <strong>Email:</strong> ${info.email || 'Não definido'}</p>
                        <p><i class="fas fa-calendar"></i> <strong>Criado:</strong> ${info.criadoEm ? new Date(info.criadoEm).toLocaleDateString('pt-BR') : 'N/A'}</p>
                        <p><i class="fas fa-users"></i> <strong>Usuários:</strong> ${userCount}</p>
                    </div>
                    <div class="cp-actions">
                        <button class="btn btn-warning" onclick="window.editarCP('${cpId}')"><i class="fas fa-edit"></i> Editar</button>
                        <button class="btn ${status === 'active' ? 'btn-danger' : 'btn-success'}" onclick="window.pausarCP('${cpId}')">
                            <i class="fas ${status === 'active' ? 'fa-pause' : 'fa-play'}"></i> 
                            ${status === 'active' ? 'PAUSAR' : 'ATIVAR'}
                        </button>
                        <button class="btn btn-primary" onclick="window.gerenciarUsuarios('${cpId}')">
                            <i class="fas fa-users"></i> Usuários
                        </button>
                        <button class="btn btn-danger" onclick="window.confirmarExclusao('${cpId}')">
                            <i class="fas fa-trash"></i> Excluir
                        </button>
                    </div>
                </div>
            `;
        }
        container.innerHTML = html;
    }
    
    async function carregarCPs() {
        try {
            const token = await auth.currentUser.getIdToken();
            const resp = await fetch('https://opera-x-694a5-default-rtdb.firebaseio.com/cps.json?shallow=true&auth=' + token);
            const chaves = await resp.json();
            const ids = chaves && typeof chaves === 'object' ? Object.keys(chaves) : [];
            cpsData = {};
            await Promise.all(ids.map(async cpId => {
                const infoSnap = await get(ref(db, `cps/${cpId}/info`));
                cpsData[cpId] = { info: infoSnap.val() || {} };
            }));
        } catch (e) {
            const snap = await get(ref(db, 'cps'));
            cpsData = snap.val() || {};
        }
        document.getElementById('totalCPs').innerText = Object.keys(cpsData).length;
        renderizarLista();
        onValue(ref(db, 'usuarios'), (snapshot) => {
            usuariosData = snapshot.val() || {};
            renderizarLista();
        });
    }
    
    window.confirmarExclusao = async (cpId) => {
        const cp = cpsData[cpId];
        const nome = cp?.info?.nome || cpId;
        cpParaExcluir = cpId;
        
        const stats = await contarDadosCP(cpId);
        const modalMensagem = document.getElementById('modalMensagemExcluir');
        const deleteStatsDiv = document.getElementById('deleteStats');
        
        modalMensagem.innerHTML = `Tem certeza que deseja excluir o CP <strong>${escapeHtml(nome)}</strong>?`;
        
        if (stats.estoqueCount > 0 || stats.inconsistenciasCount > 0 || stats.inventoryCount > 0 || stats.produtosCount > 0 || stats.usuariosVinculados > 0) {
            deleteStatsDiv.style.display = 'block';
            deleteStatsDiv.innerHTML = `
                <strong><i class="fas fa-database"></i> Dados que serão excluídos:</strong><br>
                📦 Produtos em estoque: ${stats.estoqueCount}<br>
                ⚠️ Inconsistências: ${stats.inconsistenciasCount}<br>
                📋 Itens no inventário: ${stats.inventoryCount}<br>
                🗂️ Produtos na base única: ${stats.produtosCount}<br>
                👥 Usuários vinculados: ${stats.usuariosVinculados}<br>
                <hr>
                <span style="color: var(--danger);">🗑️ Todos estes dados serão permanentemente removidos!</span>
            `;
        } else {
            deleteStatsDiv.style.display = 'none';
        }
        
        document.getElementById('modalConfirmExcluir').classList.add('active');
    };
    
    async function executarExclusao() {
        if (cpParaExcluir) {
            document.getElementById('modalConfirmExcluir').classList.remove('active');
            await excluirCP(cpParaExcluir);
            cpParaExcluir = null;
        }
    }
    
    window.pausarCP = async (cpId) => {
        const cp = cpsData[cpId];
        const nome = cp?.info?.nome || cpId;
        const statusAtual = cp?.info?.status || 'active';
        const novoStatus = statusAtual === 'active' ? 'paused' : 'active';
        const acao = novoStatus === 'active' ? 'ATIVAR' : 'PAUSAR';
        
        if (!confirm(`${acao} CP "${nome}"?\n\n${novoStatus === 'paused' ? '⚠️ Ao pausar, TODOS os usuários terão o acesso bloqueado.' : '✅ Ao ativar, os usuários poderão acessar novamente.'}`)) {
            return;
        }
        
        try {
            await set(ref(db, `cps/${cpId}/info/status`), novoStatus);
            mostrarToastAdmin(`✅ CP "${nome}" foi ${acao}DO!`, "success");
            if (cpsData[cpId] && cpsData[cpId].info) cpsData[cpId].info.status = novoStatus;
            renderizarLista();
        } catch (error) {
            mostrarToastAdmin("Erro ao alterar status: " + error.message, "error");
        }
    };
    
    window.gerenciarUsuarios = async (cpId) => {
        cpIdAtual = cpId;
        const cp = cpsData[cpId];
        const nomeCP = cp?.info?.nome || cpId;
        
        document.getElementById('cpInfoHeader').innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                <div><strong><i class="fas fa-building"></i> ${escapeHtml(nomeCP)}</strong><br><small style="color: var(--text-secondary);">ID: ${cpId}</small></div>
                <span class="stats-badge"><i class="fas fa-users"></i> Usuários vinculados</span>
            </div>
        `;
        
        const usuariosSnap = await get(ref(db, 'usuarios'));
        const usuarios = [];
        
        usuariosSnap.forEach((snap) => {
            const userData = snap.val();
            if (userData.cps && userData.cps[cpId]) {
                usuarios.push({
                    uid: snap.key,
                    email: userData.email || snap.key,
                    nome: userData.nome || '',
                    role: userData.cps[cpId].role,
                    active: userData.cps[cpId].active !== false
                });
            }
        });
        
        let html = `<div class="user-list">`;
        
        if (usuarios.length === 0) {
            html += '<div class="empty-state" style="padding: 30px;"><i class="fas fa-user-slash"></i><p>Nenhum usuário vinculado a este CP</p></div>';
        } else {
            usuarios.forEach(user => {
                const roleNames = {
                    'operator': '🔧 Operador',
                    'viewer': '👀 Visualizador'
                };
                html += `
                    <div class="user-item">
                        <div class="user-item-email">
                            <i class="fas fa-user-circle"></i> ${escapeHtml(user.email)}
                            <span class="user-role-badge">${roleNames[user.role] || user.role}</span>
                        </div>
                        <button class="btn-remove-user" style="background:#fdf6e0;color:#8a6d1f;border:1px solid #e5c558" onclick="window.abrirPermissoes('${cpId}','${user.uid}','${escapeHtml(user.email)}')"><i class="fas fa-key"></i> Permissões</button>
                        <button class="btn-remove-user" onclick="window.removerUsuario('${cpId}','${user.uid}')">
                            <i class="fas fa-trash"></i> Remover
                        </button>
                    </div>
                `;
            });
        }
        html += `</div>`;
        
        document.getElementById('usuariosList').innerHTML = html;
        document.getElementById('novoUserEmail').value = '';
        document.getElementById('novoUserSenha').value = '';
        document.getElementById('novoUserConfirmarSenha').value = '';
        document.getElementById('novoUserRole').value = 'operator';
        document.getElementById('permNovoUsuario').innerHTML = CATALOGO_PERMISSOES.map(g => `<div style="margin-bottom:10px"><strong>${g.rotulo}</strong>${g.funcoes.map(f => `<label style="display:flex;justify-content:space-between;padding:7px 10px;border:1px solid var(--border);border-radius:9px;margin-top:5px;cursor:pointer"><span>${f.rotulo}</span><input type="checkbox" class="perm-novo" value="${f.id}" checked style="width:20px;height:20px;accent-color:#b8860b"></label>`).join('')}</div>`).join('');
        try { const tSnap = await get(ref(db, `cps/${cpId}/permissoes_tentativas`)); const tent = tSnap.val() ? Object.values(tSnap.val()).sort((a,b)=>b.quando-a.quando).slice(0,5) : [];
          document.getElementById('tentativasBox').innerHTML = tent.length ? `<div style="background:#fdf6e0;border:1px solid #e5c558;border-radius:12px;padding:12px"><strong>⚠️ Tentativas de acesso bloqueado</strong>${tent.map(x=>`<div style="font-size:.85rem;margin-top:5px">${escapeHtml(x.email||x.uid)} tentou abrir <strong>${escapeHtml(x.funcao)}</strong> em ${new Date(x.quando).toLocaleString('pt-BR')}</div>`).join('')}</div>` : '';
        } catch(e) {}
        document.getElementById('modalUsuarios').style.display = 'flex';
    };
    
    window.adicionarUsuario = async () => {
        const email = document.getElementById('novoUserEmail').value.trim();
        const senha = document.getElementById('novoUserSenha').value;
        const confirmarSenha = document.getElementById('novoUserConfirmarSenha').value;
        const role = document.getElementById('novoUserRole').value;
        
        if (!email) { mostrarToastAdmin("Digite o email do usuário", "error"); return; }
        if (!senha || senha.length < 6) { mostrarToastAdmin("Senha: mínimo 6 caracteres", "error"); return; }
        if (senha !== confirmarSenha) { mostrarToastAdmin("Senhas não coincidem", "error"); return; }
        
        try {
            let uid = null;
            
            try {
                uid = await criarUsuarioSemTrocarSessao(email, senha);
            } catch (er) {
                if (er.code === 'auth/email-already-in-use') {
                    const userSnap = await get(ref(db, 'usuarios'));
                    let foundUid = null;
                    userSnap.forEach((snap) => {
                        const userData = snap.val();
                        if (userData.email === email) {
                            foundUid = snap.key;
                        }
                    });
                    if (foundUid) {
                        uid = foundUid;
                    } else {
                        mostrarToastAdmin("Email já cadastrado. Faça login com ele primeiro ou use outro email.", "warning");
                        return;
                    }
                } else {
                    throw er;
                }
            }
            
            if (!uid) return;
            
            const userRef = ref(db, `usuarios/${uid}`);
            const userSnap = await get(userRef);
            
            if (userSnap.exists()) {
                const currentData = userSnap.val();
                const currentCps = currentData.cps || {};
                currentCps[cpIdAtual] = { role: role, active: true, joinedAt: Date.now() };
                await update(userRef, { cps: currentCps, active: true });
            } else {
                await set(userRef, {
                    uid: uid, email: email, nome: email.split('@')[0],
                    globalRole: 'user', active: true, createdAt: Date.now(),
                    cps: { [cpIdAtual]: { role: role, active: true, joinedAt: Date.now() } }
                });
            }
            
            await set(ref(db, `auth_mapping/${uid}`), { email: email, cpId: cpIdAtual, ultimoAcesso: Date.now() });
            const negNovo = {}; document.querySelectorAll('.perm-novo').forEach(c => { if (!c.checked) negNovo[c.value.replace(/\./g,'__')] = false; });
            if (Object.keys(negNovo).length) await set(ref(db, `cps/${cpIdAtual}/permissoes/${uid}`), negNovo);
            mostrarToastAdmin(`✅ Usuário ${email} vinculado ao CP com perfil ${role}!`, "success");
            window.gerenciarUsuarios(cpIdAtual);
            
        } catch (er) {
            console.error(er);
            mostrarToastAdmin("Erro: " + er.message, "error");
        }
    };
    
    window.removerUsuario = async (cpId, uid) => {
        if (!confirm(`Remover este usuário do CP "${cpId}"?\n\nO usuário NÃO será deletado, apenas removido deste CP.`)) return;
        
        try {
            const userRef = ref(db, `usuarios/${uid}`);
            const userSnap = await get(userRef);
            
            if (userSnap.exists()) {
                const userData = userSnap.val();
                const currentCps = userData.cps || {};
                
                if (currentCps[cpId]) {
                    delete currentCps[cpId];
                    await update(userRef, { cps: currentCps });
                    if (Object.keys(currentCps).length === 0) await update(userRef, { active: false });
                }
                
                const mappingSnap = await get(ref(db, `auth_mapping/${uid}`));
                if (mappingSnap.exists() && mappingSnap.val().cpId === cpId) {
                    await remove(ref(db, `auth_mapping/${uid}`));
                }
            }
            
            mostrarToastAdmin(`✅ Usuário removido do CP!`, "success");
            window.gerenciarUsuarios(cpId);
        } catch (error) {
            mostrarToastAdmin("Erro ao remover usuário: " + error.message, "error");
        }
    };
    
    window.abrirModalNovoCP = () => {
        document.getElementById('modalTitulo').innerHTML = '<i class="fas fa-plus"></i> Novo Centro de Distribuição';
        document.getElementById('cpNome').value = '';
        document.getElementById('cpId').value = '';
        document.getElementById('cpId').disabled = false;
        document.getElementById('cpEmail').value = '';
        document.getElementById('cpEmail').disabled = false;
        document.getElementById('cpSenha').value = '';
        document.getElementById('cpSenha').disabled = false;
        document.getElementById('editandoCPId').value = '';
        document.getElementById('modalCP').style.display = 'flex';
    };
    
    window.fecharModal = () => { document.getElementById('modalCP').style.display = 'none'; };
    window.fecharModalUsuarios = () => { document.getElementById('modalUsuarios').style.display = 'none'; };
    
    window.editarCP = async (cpId) => {
        const cpSnap = await get(ref(db, `cps/${cpId}/info`));
        const cp = cpSnap.val() || {};
        document.getElementById('modalTitulo').innerHTML = '<i class="fas fa-edit"></i> Editar CP';
        document.getElementById('cpNome').value = cp.nome || '';
        document.getElementById('cpId').value = cpId;
        document.getElementById('cpId').disabled = true;
        document.getElementById('cpEmail').value = cp.email || '';
        document.getElementById('cpEmail').disabled = true;
        document.getElementById('cpSenha').disabled = true;
        document.getElementById('cpSenha').placeholder = '*** não editável ***';
        document.getElementById('editandoCPId').value = cpId;
        document.getElementById('modalCP').style.display = 'flex';
    };
    
    window.salvarCP = async () => {
        const nome = document.getElementById('cpNome').value.trim();
        let cpId = document.getElementById('cpId').value.trim().toUpperCase();
        const email = document.getElementById('cpEmail').value.trim();
        const senha = document.getElementById('cpSenha').value;
        const editandoId = document.getElementById('editandoCPId').value;
        
        if (!nome) { mostrarToastAdmin("Digite o nome do CP", "error"); return; }
        if (!cpId) { mostrarToastAdmin("Digite o ID do CP", "error"); return; }
        if (!/^[A-Z0-9_]+$/.test(cpId)) { mostrarToastAdmin("ID do CP deve conter apenas letras maiúsculas, números e underline", "error"); return; }
        
        if (!editandoId && !email) { mostrarToastAdmin("Digite o email do administrador do CP", "error"); return; }
        if (!editandoId && (!senha || senha.length < 6)) { mostrarToastAdmin("Senha do administrador: mínimo 6 caracteres", "error"); return; }
        
        try {
            if (editandoId) {
                await update(ref(db, `cps/${editandoId}/info`), { nome });
                mostrarToastAdmin(`✅ CP atualizado!`, "success");
                window.fecharModal();
            } else {
                // Verificar se CP já existe
                const cpExistente = await get(ref(db, `cps/${cpId}`));
                if (cpExistente.exists()) { 
                    mostrarToastAdmin(`❌ ID "${cpId}" já existe!`, "error"); 
                    return;
                }
                
                mostrarToastAdmin(`📝 Criando CP "${nome}"...`, "info");
                
                // Criar usuário admin do CP
                let adminUid;
                try {
                    adminUid = await criarUsuarioSemTrocarSessao(email, senha);
                    mostrarToastAdmin(`✅ Usuário admin ${email} criado!`, "success");
                } catch (createError) {
                    if (createError.code === 'auth/email-already-in-use') {
                        const userSnap = await get(ref(db, 'usuarios'));
                        let foundUid = null;
                        userSnap.forEach((snap) => {
                            const userData = snap.val();
                            if (userData.email === email) {
                                foundUid = snap.key;
                            }
                        });
                        if (foundUid) {
                            adminUid = foundUid;
                            mostrarToastAdmin(`✅ Usuário ${email} já existe, vinculando ao CP...`, "info");
                        } else {
                            throw new Error('Email já existe mas não foi encontrado');
                        }
                    } else {
                        throw createError;
                    }
                }
                
                const now = Date.now();
                
                // Criar estrutura do CP
                await set(ref(db, `cps/${cpId}/info`), {
                    nome: nome,
                    email: email,
                    status: 'active',
                    criadoEm: now,
                    criadoPor: auth.currentUser?.uid || 'admin'
                });
                
                // Criar estruturas vazias necessárias
                await set(ref(db, `cps/${cpId}/estoque`), {});
                await set(ref(db, `cps/${cpId}/inconsistencias`), {});
                await set(ref(db, `cps/${cpId}/inventory`), {});
                await set(ref(db, `cps/${cpId}/print_queue`), {});
                await set(ref(db, `cps/${cpId}/picking_queue`), {});
                
                // Vincular admin ao CP
                const userRef = ref(db, `usuarios/${adminUid}`);
                const userSnap = await get(userRef);
                
                if (userSnap.exists()) {
                    const userData = userSnap.val();
                    const currentCps = userData.cps || {};
                    currentCps[cpId] = {
                        role: 'operator',
                        active: true,
                        joinedAt: now
                    };
                    await update(userRef, { cps: currentCps, active: true });
                } else {
                    await set(userRef, {
                        uid: adminUid,
                        email: email,
                        nome: nome.split(' ')[0] || 'Admin',
                        globalRole: 'user',
                        active: true,
                        createdAt: now,
                        cps: {
                            [cpId]: {
                                role: 'operator',
                                active: true,
                                joinedAt: now
                            }
                        }
                    });
                }
                
                // Auth mapping
                await set(ref(db, `auth_mapping/${adminUid}`), {
                    cpId: cpId,
                    email: email,
                    ultimoAcesso: now
                });
                
                mostrarToastAdmin(`✅ CP "${nome}" criado com sucesso!`, "success");
                window.fecharModal();
                await carregarCPs();
            }
        } catch (er) {
            console.error('Erro detalhado:', er);
            mostrarToastAdmin("Erro: " + er.message, "error");
        }
    };
    
    window.fazerLogin = async () => {
        const email = document.getElementById('loginEmail').value;
        const senha = document.getElementById('loginSenha').value;
        const errorDiv = document.getElementById('loginError');
        if (!email || !senha) { errorDiv.innerText = 'Preencha email e senha'; return; }
        try { await signInWithEmailAndPassword(auth, email, senha); } 
        catch (er) { errorDiv.innerText = 'Email ou senha incorretos'; }
    };
    
    window.fazerLogout = async () => { await signOut(auth); window.location.reload(); };
    
    // Event listeners
    document.getElementById('btnLogin')?.addEventListener('click', window.fazerLogin);
    document.getElementById('btnLogout')?.addEventListener('click', window.fazerLogout);
    document.getElementById('btnNovoCP')?.addEventListener('click', window.abrirModalNovoCP);
    document.getElementById('btnSalvarCP')?.addEventListener('click', window.salvarCP);
    document.getElementById('fecharModal')?.addEventListener('click', window.fecharModal);
    document.getElementById('btnCancelarCP')?.addEventListener('click', window.fecharModal);
    document.getElementById('fecharModalUsuarios')?.addEventListener('click', window.fecharModalUsuarios);
    document.getElementById('btnAddUsuario')?.addEventListener('click', window.adicionarUsuario);
    document.getElementById('loginSenha')?.addEventListener('keypress', (e) => { if (e.key === 'Enter') window.fazerLogin(); });
    
    // Modal de exclusão
    document.getElementById('btnCancelarExcluir')?.addEventListener('click', () => {
        document.getElementById('modalConfirmExcluir').classList.remove('active');
        cpParaExcluir = null;
    });
    document.getElementById('btnConfirmarExcluir')?.addEventListener('click', executarExclusao);
    document.getElementById('modalConfirmExcluir')?.addEventListener('click', (e) => {
        if (e.target === document.getElementById('modalConfirmExcluir')) {
            document.getElementById('modalConfirmExcluir').classList.remove('active');
            cpParaExcluir = null;
        }
    });
    
    // Authentication
    onAuthStateChanged(auth, async (user) => {
        if (user) {
            try {
                const userSnap = await get(ref(db, `usuarios/${user.uid}`));
                const userData = userSnap.val();
                
                const adminSnap = await get(ref(db, `admins/${user.uid}`));
                const isSuperAdminLegacy = adminSnap.exists() && adminSnap.val() === true;
                
                if ((userData && userData.globalRole === 'super_admin') || isSuperAdminLegacy) {
                    usuarioAdmin = user;
                    document.getElementById('loginOverlay').classList.add('hidden');
                    document.getElementById('adminContent').style.display = 'block';
                    document.getElementById('adminEmail').innerHTML = `<i class="fas fa-crown"></i> ${user.email}`;
                    carregarCPs();
                    mostrarToastAdmin(`✅ Bem-vindo, Super Administrador!`, "success");
                } else {
                    mostrarToastAdmin("Acesso negado. Apenas Super Administradores Globais podem acessar este painel.", "error");
                    setTimeout(() => { window.location.href = '../index.html'; }, 2000);
                }
            } catch (err) {
                console.error(err);
                mostrarToastAdmin("Erro ao verificar permissões.", "error");
            }
        } else {
            document.getElementById('loginOverlay').classList.remove('hidden');
            document.getElementById('adminContent').style.display = 'none';
            document.getElementById('loginEmail').value = '';
            document.getElementById('loginSenha').value = '';
            document.getElementById('loginError').innerText = '';
        }
    });

    // ===== Permissões por usuário (Super Admin) =====
    let permCtx = null;
    window.abrirPermissoes = async (cpId, uid, email) => {
        permCtx = { cpId, uid };
        document.getElementById('permUsuario').innerHTML = `<strong>${escapeHtml(email)}</strong>`;
        const snap = await get(ref(db, `cps/${cpId}/permissoes/${uid}`));
        const negadasBrutas = snap.val() || {}; const negadas = {}; Object.keys(negadasBrutas).forEach(k => { negadas[k.replace(/__/g, '.')] = negadasBrutas[k]; });
        document.getElementById('permLista').innerHTML = CATALOGO_PERMISSOES.map(grupo => `
            <div style="margin-bottom:16px">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                <strong>${grupo.rotulo}</strong>
                <button type="button" class="btn btn-outline" style="padding:4px 10px;font-size:.75rem" onclick="window.permGrupo('${grupo.modulo}',true)">Liberar tudo</button>
                <button type="button" class="btn btn-outline" style="padding:4px 10px;font-size:.75rem" onclick="window.permGrupo('${grupo.modulo}',false)">Bloquear tudo</button>
              </div>
              ${grupo.funcoes.map(f => `
                <label style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px 12px;border:1px solid var(--border);border-radius:10px;margin-bottom:6px;cursor:pointer">
                  <span>${f.rotulo}</span>
                  <input type="checkbox" class="perm-check" data-modulo="${grupo.modulo}" value="${f.id}" ${negadas[f.id] === false ? '' : 'checked'} style="width:22px;height:22px;accent-color:#b8860b">
                </label>`).join('')}
            </div>`).join('');
        document.getElementById('modalPermissoes').style.display = 'flex';
    };
    window.permGrupo = (modulo, liberar) => {
        document.querySelectorAll(`.perm-check[data-modulo="${modulo}"]`).forEach(c => { c.checked = liberar; });
    };
    document.getElementById('btnSalvarPermissoes').addEventListener('click', async () => {
        if (!permCtx) return;
        const negadas = {};
        document.querySelectorAll('.perm-check').forEach(c => { if (!c.checked) negadas[c.value.replace(/\./g, '__')] = false; });
        try {
            await set(ref(db, `cps/${permCtx.cpId}/permissoes/${permCtx.uid}`), Object.keys(negadas).length ? negadas : null);
            document.getElementById('modalPermissoes').style.display = 'none';
            mostrarToastAdmin('Permissões salvas ✅', 'success');
        } catch (e) { mostrarToastAdmin('Erro ao salvar permissões: ' + e.message, 'error'); }
    });
