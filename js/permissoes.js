// OPERA X — permissões por usuário (Super Admin libera/bloqueia função por função)
// Gravado em cps/<cp>/permissoes/<uid> = { "modulo.funcao": false } (só bloqueios).
// Sem registro = liberado conforme o perfil. Super Admin sempre tem tudo.
import { initializeApp, getApps, getApp } from "firebase/app";
import { getDatabase, ref, get, push } from "firebase/database";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { firebaseConfig } from "./firebase-config.js";

export const CATALOGO_PERMISSOES = [
  { modulo:'gestao', rotulo:'📦 Gestão de Validades', funcoes:[
    { id:'gestao.acessar', rotulo:'Acessar a Gestão' },
    { id:'gestao.editar', rotulo:'Editar validades e produtos' } ] },
  { modulo:'dashboard', rotulo:'📊 Dashboard', funcoes:[
    { id:'dashboard.acessar', rotulo:'Acessar o Dashboard' } ] },
  { modulo:'ferramentas', rotulo:'🛠️ Utilidades do estoque', funcoes:[
    { id:'ferramentas.localizar', rotulo:'Localizar produto' },
    { id:'ferramentas.etiquetas', rotulo:'Etiquetas' },
    { id:'ferramentas.reposicao', rotulo:'Reposição' },
    { id:'ferramentas.extrair', rotulo:'Extrair pedidos do romaneio' } ] },
  { modulo:'operacao', rotulo:'📈 Rotas e Operação', funcoes:[
    { id:'operacao.pedidos', rotulo:'Pedidos e separação' },
    { id:'operacao.acompanhamento', rotulo:'Acompanhamento de rotas' },
    { id:'operacao.desempenho', rotulo:'Desempenho dos motoristas' },
    { id:'operacao.historico', rotulo:'Histórico de rotas' } ] },
  { modulo:'geracao', rotulo:'🚚 Geração de rotas e pedidos', funcoes:[
    { id:'geracao.gerar_pedidos', rotulo:'Gerar pedidos (VD+)' },
    { id:'geracao.gerar_rotas', rotulo:'Gerar rotas (Plataforma)' },
    { id:'geracao.adicionar_pendentes', rotulo:'Adicionar pedidos nas rotas' },
    { id:'geracao.enviar_motoristas', rotulo:'Enviar rotas aos motoristas' },
    { id:'geracao.ver_rotas', rotulo:'Ver rotas em preparação' },
    { id:'geracao.conferencia', rotulo:'Conferência' } ] },
  { modulo:'planilha', rotulo:'🔄 Planilha de produtos', funcoes:[
    { id:'planilha.atualizar', rotulo:'Atualizar planilha' } ] },
];
export const MODULO_DA_PAGINA = { gestao:'gestao', dashboard:'dashboard', operax:'ferramentas', performance:'operacao', geracao:'geracao' };

let negadas = new Set(JSON.parse(sessionStorage.getItem('permissoesNegadas') || '[]'));
export function temPermissao(id){
  if (sessionStorage.getItem('globalRole') === 'super_admin') return true;
  return !negadas.has(id);
}
function moduloLiberado(modulo){
  if (sessionStorage.getItem('globalRole') === 'super_admin') return true;
  const grupo = CATALOGO_PERMISSOES.find(g => g.modulo === modulo);
  if (!grupo) return true;
  return grupo.funcoes.some(f => temPermissao(f.id));
}
let observando=false;
function aplicarNaTela(){
  if(!observando && document.body){ observando=true; new MutationObserver(()=>aplicarNaTela()).observe(document.body,{childList:true,subtree:true}); }
  document.querySelectorAll('[data-permissao]').forEach(el => {
    if (!temPermissao(el.getAttribute('data-permissao'))) el.style.display = 'none';
  });
  document.querySelectorAll('[data-permissao-modulo]').forEach(el => {
    if (!moduloLiberado(el.getAttribute('data-permissao-modulo'))) el.style.display = 'none';
  });
  const mapaNav = { gestao:'gestao', dashboard:'dashboard', operax:'ferramentas', performance:'operacao', geracao:'geracao' };
  document.querySelectorAll('.opera-nav a').forEach(a => {
    const trecho = (a.getAttribute('href') || '').replace(/\.\.\//g,'').replace(/\//g,'');
    if (mapaNav[trecho] && !moduloLiberado(mapaNav[trecho])) a.style.display = 'none';
  });
}
function bloquearPagina(){
  const div = document.createElement('div');
  div.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fdfaf2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;font-family:inherit';
  div.innerHTML = '<div style="font-size:3rem">🔒</div><h2 style="margin:0">Sem permissão</h2><p style="color:#6b6450;max-width:340px">O Super Admin não liberou esta função pra você. Fala com ele se precisar do acesso.</p><button onclick="window.location.href=\'../\'" style="background:linear-gradient(135deg,#e5c558,#b8860b);border:0;border-radius:12px;padding:14px 26px;font-weight:700;cursor:pointer">Voltar ao início</button>';
  document.body.appendChild(div);
}
function botaoTema(){
  if (document.getElementById('btnTemaEscuro')) return;
  if (localStorage.getItem('operaTema') === 'escuro') document.documentElement.classList.add('escuro');
  const b = document.createElement('button'); b.id='btnTemaEscuro'; b.title='Modo escuro dourado';
  b.textContent = document.documentElement.classList.contains('escuro') ? '☀️' : '🌙';
  b.onclick = () => { const esc = document.documentElement.classList.toggle('escuro'); localStorage.setItem('operaTema', esc ? 'escuro' : 'claro'); b.textContent = esc ? '☀️' : '🌙'; };
  document.body.appendChild(b);
}
export async function aplicarPermissoes(){
  botaoTema();
  aplicarNaTela();
  if (sessionStorage.getItem('globalRole') === 'super_admin') return;
  try {
    const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    const auth = getAuth(app);
    const user = await new Promise(res => { const off = onAuthStateChanged(auth, u => { off(); res(u); }); setTimeout(() => res(auth.currentUser), 4000); });
    if (!user) return;
    const cpId = sessionStorage.getItem('cpId') || '44_TESTS';
    const snap = await get(ref(getDatabase(app), `cps/${cpId}/permissoes/${user.uid}`));
    const dados = snap.val() || {};
    negadas = new Set(Object.keys(dados).filter(k => dados[k] === false).map(k => k.replace(/__/g, '.')));
    sessionStorage.setItem('permissoesNegadas', JSON.stringify([...negadas]));
    aplicarNaTela();
    const pagina = location.pathname.split('/').filter(Boolean).pop();
    const modulo = MODULO_DA_PAGINA[pagina];
    if (modulo && !moduloLiberado(modulo)) {
      bloquearPagina();
      try { await push(ref(getDatabase(app), `cps/${cpId}/permissoes_tentativas`), { uid: user.uid, email: user.email || '', funcao: modulo, quando: Date.now() }); } catch(e) {}
    }
  } catch (e) { /* sem rede/permissão de leitura: mantém o padrão do perfil */ }
}
