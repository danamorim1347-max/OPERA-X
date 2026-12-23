import { initializeApp } from "firebase/app";
import { getDatabase, ref, push, onValue, get, set } from "firebase/database";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { firebaseConfig } from "../js/firebase-config.js";

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const auth = getAuth(app);
const cpId = sessionStorage.getItem('cpId') || '44_TESTS';

const CIDADES = ['Alcântara','Apicum-Açu','Bacuri','Bacurituba','Bequimão','Cedral','Central do Maranhão','Cururupu','Guimarães','Mirinzal','Palmeirândia','Pedro do Rosário','Peri-Mirim','Pinheiro','Porto Rico do Maranhão','Presidente Sarney','Santa Helena','São Bento','Serrano do Maranhão','Turiaçu','Turilândia'];
const ROTULOS = { gerar_pedidos:'Gerar pedidos (VD+)', gerar_rotas:'Gerar rotas (Plataforma)', adicionar_pendentes:'Adicionar pendentes', conferencia:'Conferência', enviar_motoristas:'Enviar aos motoristas' };

const MOTORISTAS = ['Brenna Miranda','Marcos','Welton'];
// Cronograma semanal: dia da semana (0=domingo) -> cidade -> motorista
const CRONOGRAMA = {
  1:{'Pinheiro':'Brenna Miranda','Santa Helena':'Brenna Miranda','Turiaçu':'Marcos','Turilândia':'Marcos','Pedro do Rosário':'Welton','Presidente Sarney':'Welton'},
  2:{'Guimarães':'Brenna Miranda','Central do Maranhão':'Brenna Miranda','Cururupu':'Marcos','Bacuri':'Marcos','Apicum-Açu':'Welton','Serrano do Maranhão':'Welton'},
  3:{'Bequimão':'Brenna Miranda','Mirinzal':'Marcos','Cedral':'Welton','Porto Rico do Maranhão':'Welton'},
  4:{'Pinheiro':'Brenna Miranda','São Bento':'Brenna Miranda','Bacurituba':'Brenna Miranda','Turiaçu':'Marcos','Turilândia':'Marcos','Pedro do Rosário':'Welton','Presidente Sarney':'Welton'},
  5:{'Mirinzal':'Brenna Miranda','Bacuri':'Brenna Miranda','Bequimão':'Marcos','Alcântara':'Marcos','Palmeirândia':'Welton','Peri-Mirim':'Welton'}
};
function motoristaDoCronograma(cidade, dataStr) {
  if (!dataStr) return '';
  const dia = new Date(dataStr + 'T12:00:00').getDay();
  return (CRONOGRAMA[dia] || {})[cidade] || '';
}
let acaoEscolhida = null;
const boxCidades = document.getElementById('cidades');
boxCidades.innerHTML = CIDADES.map(c => `<div class="cidade-linha"><label><input type="checkbox" class="cidade" value="${c}"> ${c}</label><select class="motorista" data-cidade="${c}"><option value="">Motorista...</option>${MOTORISTAS.map(m => `<option>${m}</option>`).join('')}</select></div>`).join('');
function preSelecionarMotoristas() {
  const data = document.getElementById('dataRota').value;
  document.querySelectorAll('.motorista').forEach(sel => {
    const padrao = motoristaDoCronograma(sel.dataset.cidade, data);
    if (padrao) sel.value = padrao;
  });
  // Cidades do cronograma do dia ja marcadas
  document.querySelectorAll('.cidade').forEach(chk => {
    chk.checked = acaoEscolhida === 'adicionar_pendentes' ? false : !!motoristaDoCronograma(chk.value, data);
  });
}
const buscaCid = document.getElementById('buscaCidade');
if (buscaCid) buscaCid.addEventListener('input', () => { const q = buscaCid.value.toLowerCase(); document.querySelectorAll('.cidade-linha').forEach(l => { l.style.display = l.querySelector('.cidade').value.toLowerCase().includes(q) ? '' : 'none'; }); });
document.getElementById('btnTodas').onclick = () => document.querySelectorAll('.cidade').forEach(i => i.checked = true);
document.getElementById('btnNenhuma').onclick = () => document.querySelectorAll('.cidade').forEach(i => i.checked = false);
const amanha = new Date(); amanha.setDate(amanha.getDate() + 1);
document.getElementById('dataRota').value = amanha.toISOString().slice(0,10);
preSelecionarMotoristas();
document.getElementById('dataRota').addEventListener('change', () => { preSelecionarMotoristas(); carregarRotasExistentes(); });


let rotasExistentesCache = [];
async function carregarRotasExistentes() {
  const data = document.getElementById('dataRota').value;
  const box = document.getElementById('rotasExistentes');
  let dados = {};
  try {
    const hoje = new Date().toISOString().slice(0,10);
    const caminho = data === hoje ? `cps/${cpId}/rotas_acompanhamento` : `cps/${cpId}/rotas_historico/${data}`;
    const snap = await get(ref(db, caminho));
    dados = snap.val() || {};
  } catch (e) { console.error(e); }
  const dataBR = data.split('-').reverse().join('/');
  rotasExistentesCache = (dados.rotas || []).filter(r => !r.data || r.data === dataBR || r.data === data);
  // selo em cada cidade que ja tem rota
  document.querySelectorAll('.cidade-linha').forEach(linha => {
    const chk = linha.querySelector('.cidade');
    const rota = rotasExistentesCache.find(r => r.cidade === chk.value);
    let selo = linha.querySelector('.selo-rota');
    if (rota) {
      if (!selo) { selo = document.createElement('span'); selo.className = 'selo-rota'; linha.appendChild(selo); }
      selo.textContent = `rota ${rota.id} · ${rota.status || ''} · ${rota.total} pacotes`;
      const selMot = linha.querySelector('.motorista'); if (selMot && rota.motorista) selMot.value = rota.motorista;
      if (acaoEscolhida === 'gerar_rotas') chk.checked = false; // nao criar outra por cima
      // Adicionar so em rota em preparacao: em transito/enviada nunca vem marcada
      if (acaoEscolhida === 'adicionar_pendentes') chk.checked = /prepara|processamento|sequenciamento/i.test(rota.status || '');
    } else if (selo) selo.remove();
  });
  if (!rotasExistentesCache.length) { box.innerHTML = ''; return; }
  const titulo = acaoEscolhida === 'adicionar_pendentes' ? 'Rotas dessa data (adicionar só nas em preparação)' : 'Já existem rotas nessa data';
  box.innerHTML = `<div class="existentes"><strong>${titulo}</strong>` + rotasExistentesCache.map(r =>
    `<div>${r.cidade} · rota ${r.id} · ${r.motorista || ''} · ${r.status || ''} · ${r.entregues}/${r.total}</div>`).join('') + '</div>';
}

let usuario = null;
document.querySelectorAll('.acao-grande').forEach(btn => btn.onclick = () => {
  acaoEscolhida = btn.dataset.acao;
  const dPadrao = new Date();
  if (acaoEscolhida === 'gerar_pedidos' || acaoEscolhida === 'gerar_rotas' || acaoEscolhida === 'adicionar_pendentes') dPadrao.setDate(dPadrao.getDate() + 1);
  document.getElementById('dataRota').value = dPadrao.toISOString().slice(0,10);
  document.getElementById('tituloAcao').textContent = ROTULOS[acaoEscolhida];
  document.getElementById('telaAcoes').style.display = 'none';
  document.getElementById('telaCidades').style.display = '';
  document.getElementById('msg').textContent = '';
  preSelecionarMotoristas();
  carregarRotasExistentes();
});
let modoRotas = 'ver';
window.atualizarContConf = () => { const el=document.getElementById('contConf'); if(el) el.textContent = document.querySelectorAll('.rota-conf:checked').length + ' de ' + document.querySelectorAll('.rota-conf').length + ' selecionadas'; };
function abrirTelaRotas(modo) {
  modoRotas = modo;
  document.getElementById('tituloRotas').textContent = modo === 'conferencia' ? 'Conferência das rotas' : 'Rotas em preparação';
  document.getElementById('telaAcoes').style.display = 'none';
  document.getElementById('telaRotas').style.display = '';
  ouvirRotas();
}
document.getElementById('btnConferencia').onclick = () => abrirTelaRotas('conferencia');
document.getElementById('btnVerRotas').onclick = () => abrirTelaRotas('ver');
if (false) {
  document.getElementById('telaAcoes').style.display = 'none';
  document.getElementById('telaRotas').style.display = '';
  ouvirRotas();
};
let rotasOuvindo = false;
function ouvirRotas() {
  const campoData = document.getElementById('dataVerRotas');
  { const d = new Date(); d.setDate(d.getDate() + 1); campoData.value = d.toISOString().slice(0,10); }
  campoData.onchange = campoData.oninput = () => carregarRotasData(campoData.value);
  carregarRotasData(campoData.value);
}
async function carregarRotasData(dataStr) {
  const hoje = new Date().toISOString().slice(0,10);
  const lista = document.getElementById('listaRotas');
  lista.innerHTML = '<p class="vazio">Carregando...</p>';
  let dados = {};
  try {
    const snapH = await get(ref(db, `cps/${cpId}/rotas_historico/${dataStr}`));
    dados = snapH.val() || {};
    if (!(dados.rotas || []).length) {
      const snapA = await get(ref(db, `cps/${cpId}/rotas_acompanhamento`));
      dados = snapA.val() || {};
    }
  } catch (e) { console.error(e); }
  {
    const dataBR = dataStr.split('-').reverse().join('/');
    const rotas = (dados.rotas || []).filter(r => !r.data || r.data === dataBR || r.data === dataStr);
    const lista = document.getElementById('listaRotas');
    if (!rotas.length) { lista.innerHTML = '<p class="vazio">Nenhuma rota registrada nessa data.</p>'; return; }
    const emExec = rotas.filter(r => !/conclu|finaliz/i.test(r.status || ''));
    const outras = rotas.filter(r => /conclu|finaliz/i.test(r.status || ''));
    const cardRota = r => `
      <div class="pedido rota-flex">
        <div class="topo"><strong>${modoRotas === 'conferencia' ? `<label class="chk-rota"><input type="checkbox" class="rota-conf" value="${r.cidade}" data-motorista="${r.motorista || ''}" onchange="atualizarContConf()"> ${r.cidade} · Rota ${r.id}</label>` : `${r.cidade} · Rota ${r.id}`}</strong><span class="status st-executando">${r.status || ''}</span></div>
        <div>${r.motorista || ''} · ${r.entregues}/${r.total} entregues · faltam ${r.faltam ?? Math.max(0,(r.total||0)-(r.entregues||0)-(r.falhas||0))} · ${r.falhas} falha(s)</div>
        <div class="acoes-rota">
          ${!/prepara|processamento|sequenciamento/i.test(r.status || '') ? '' : `<button class="btn-add" onclick="location.hash='adicionar=${encodeURIComponent(r.cidade)}&data=${dataStr}';location.reload()">➕ Adicionar pedidos</button>`}
          <a class="btn-rota" href="https://plataformalogistica.grupoboticario.com.br/rotas/gerenciar-rotas?rota=${r.id}" target="_blank" rel="noopener">Abrir na Plataforma</a>
        </div>
      </div>`;
    lista.innerHTML =
      (emExec.length ? `<h3 class="grupo-rotas">🛠️ Em preparação (${emExec.length})</h3>` + emExec.map(cardRota).join('') : '') +
      (outras.length ? `<h3 class="grupo-rotas">Concluídas (${outras.length})</h3>` + outras.map(cardRota).join('') : '') +
      (dados.atualizadoEm ? `<small>Atualizado em ${new Date(dados.atualizadoEm).toLocaleString('pt-BR')}</small>` : '');
    const rodape = document.getElementById('rodapeRotas');
    if (modoRotas === 'conferencia') {
      rodape.innerHTML = `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><button type="button" class="btn-rota" onclick="document.querySelectorAll('.rota-conf').forEach(i=>i.checked=true);atualizarContConf()">Marcar todas</button><button type="button" class="btn-rota" onclick="document.querySelectorAll('.rota-conf').forEach(i=>i.checked=false);atualizarContConf()">Desmarcar</button><strong id="contConf"></strong></div><textarea id="obsConf" rows="2" placeholder="Observação (opcional)"></textarea>
        <button class="btn-enviar" id="btnEnviarConf"><i class="fas fa-magnifying-glass"></i> Enviar conferência pra Ferramenta</button>
        <p id="msgConf" class="msg"></p>`;
      window.atualizarContConf();
      document.getElementById('btnEnviarConf').onclick = async () => {
        const marcadas = [...document.querySelectorAll('.rota-conf:checked')];
        const msg = document.getElementById('msgConf');
        if (!marcadas.length) { msg.textContent = '⚠️ Marque pelo menos uma rota.'; return; }
        const cidades = marcadas.map(i => i.value);
        if (!confirm('Conferir ' + cidades.length + ' rota(s): ' + cidades.join(', ') + '?')) return;
        const data = document.getElementById('dataVerRotas').value;
        try {
          await push(ref(db, `cps/${cpId}/solicitacoes_geracao`), {
            criadoEm: new Date().toISOString(), data, acoes: ['conferencia'], cidades,
            motoristas: Object.fromEntries(marcadas.map(i => [i.value, i.dataset.motorista || ''])),
            obs: document.getElementById('obsConf').value.trim(),
            status: 'pendente', solicitadoPor: usuario?.email || ''
          });
          const assunto = encodeURIComponent('Pedido OPERA X - ' + data.split('-').reverse().join('/'));
          const corpo = encodeURIComponent('Ferramenta, executa meu pedido do OPERA X:\nData: ' + data.split('-').reverse().join('/') + '\nAções: Conferência\nRotas: ' + cidades.join(', ') + '\nO pedido completo está na área Geração de rotas e pedidos, status PENDENTE.');
          msg.innerHTML = '✅ Conferência gravada! Pra eu começar na hora: <a href="mailto:ferramenta@muse.ai?subject=' + assunto + '&body=' + corpo + '">📧 Acionar a Ferramenta agora</a>. Sem isso, pego na conferência de 15 em 15.';
        } catch (e) { console.error(e); msg.textContent = '❌ Não consegui enviar. Tenta de novo.'; }
      };
    } else rodape.innerHTML = '';
  }
}
document.getElementById('btnVoltar').onclick = () => {
  if (document.getElementById('telaCidades').style.display !== 'none' || document.getElementById('telaRotas').style.display !== 'none') {
    document.getElementById('telaCidades').style.display = 'none';
    document.getElementById('telaRotas').style.display = 'none';
    document.getElementById('telaAcoes').style.display = '';
  } else location.href = '../';
};
let semeando = false;
async function processarSemeadura() {
  if (semeando || !usuario) return;
  const mSem = location.hash.match(/^#semear-preparacao=(.+)$/);
  if (!mSem) return;
  semeando = true;
  try {
    const dadosSem = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(mSem[1])))));
    const dataSem = (dadosSem.rotas?.[0]?.data || '').split('/').reverse().join('-');
    if (dataSem) await set(ref(db, `cps/${cpId}/rotas_historico/${dataSem}`), dadosSem);
    history.replaceState(null, '', location.pathname);
  } catch (e) { console.error(e); }
  semeando = false;
}

onAuthStateChanged(auth, async (user) => {
  if (!user) { location.href = '../'; return; }
  usuario = user;
  ouvirPedidos();
  processarSemeadura();
  window.addEventListener('hashchange', processarSemeadura);
  let tentativasSem = 0;
  const vigiaSem = setInterval(() => { processarSemeadura(); if (++tentativasSem > 15) clearInterval(vigiaSem); }, 2000);
  const mAd = location.hash.match(/^#adicionar=([^&]+)(?:&data=(\d{4}-\d{2}-\d{2}))?$/);
  if (mAd) {
    const cidadeAlvo = decodeURIComponent(mAd[1]);
    const btn = document.querySelector('[data-acao="adicionar_pendentes"]');
    if (btn) btn.click();
    if (mAd[2]) {
      // A data tem que ser a da rota em preparacao, nao a de hoje
      document.getElementById('dataRota').value = mAd[2];
      preSelecionarMotoristas();
      carregarRotasExistentes();
    }
    setTimeout(() => {
      document.querySelectorAll('.cidade').forEach(chk => { chk.checked = chk.value === cidadeAlvo; });
    }, 1200);
  }
});

document.getElementById('btnEnviar').onclick = async () => {
  const msg = document.getElementById('msg');
  const acoes = acaoEscolhida ? [acaoEscolhida] : [];
  const cidades = [...document.querySelectorAll('.cidade:checked')].map(i => i.value);
  const data = document.getElementById('dataRota').value;
  if (!acoes.length) { msg.textContent = '⚠️ Escolha o que fazer.'; return; }
  if (!cidades.length) { msg.textContent = '⚠️ Marque pelo menos uma cidade.'; return; }
  if (acoes.includes('adicionar_pendentes')) {
    const bloqueada = cidades.find(c => {
      const rota = rotasExistentesCache.find(r => r.cidade === c);
      return rota && !/prepara|processamento|sequenciamento/i.test(rota.status || '');
    });
    if (bloqueada) { msg.textContent = `⚠️ ${bloqueada} não está em preparação (em trânsito ou já enviada). Não dá pra adicionar pedido nela.`; return; }
  }
  if (!data) { msg.textContent = '⚠️ Escolha a data da rota.'; return; }
  try {
    await push(ref(db, `cps/${cpId}/solicitacoes_geracao`), {
      criadoEm: new Date().toISOString(), data, acoes, cidades,
      motoristas: Object.fromEntries(cidades.map(c => [c, document.querySelector(`.motorista[data-cidade="${c}"]`)?.value || motoristaDoCronograma(c, data) || ''])),
      obs: document.getElementById('obs').value.trim(),
      status: 'pendente', solicitadoPor: usuario?.email || ''
    });
    const assunto = encodeURIComponent('Pedido OPERA X - ' + data.split('-').reverse().join('/'));
    const corpo = encodeURIComponent('Ferramenta, executa meu pedido do OPERA X:\nData: ' + data.split('-').reverse().join('/') + '\nAções: ' + acoes.map(a => ROTULOS[a] || a).join(', ') + '\nCidades: ' + cidades.join(', ') + '\nO pedido completo está na área Geração de rotas e pedidos, status PENDENTE.');
    msg.innerHTML = '✅ Pedido gravado! Pra eu começar na hora, toca aqui: <a href="mailto:ferramenta@muse.ai?subject=' + assunto + '&body=' + corpo + '">📧 Acionar a Ferramenta agora</a> (abre seu e-mail já preenchido, é só enviar). Sem isso, eu pego na conferência de 15 em 15 minutos.';
    document.getElementById('obs').value = '';
  } catch (e) { console.error(e); msg.textContent = '❌ Não consegui enviar. Tenta de novo.'; }
};

function ouvirPedidos() {
  onValue(ref(db, `cps/${cpId}/solicitacoes_geracao`), (snap) => {
    const dados = snap.val() || {};
    const todos = Object.entries(dados).sort((a,b) => (b[1].criadoEm||'').localeCompare(a[1].criadoEm||''));
    const concluidos = todos.filter(([,p]) => p.status === 'concluida');
    const itens = todos.filter(([,p]) => p.status !== 'concluida').slice(0,20);
    const lista = document.getElementById('lista');
    if (!itens.length) { lista.innerHTML = '<p class="vazio">Nenhum pedido em aberto.</p>' + (concluidos.length ? `<p class="vazio">${concluidos.length} concluído(s) oculto(s)</p>` : ''); return; }
    lista.innerHTML = itens.map(([id,p]) => `
      <div class="pedido">
        <div class="topo"><strong>${(p.data||'').split('-').reverse().join('/')} · ${(p.acoes||[]).map(a=>ROTULOS[a]||a).join(' + ')}</strong>
        <span class="status st-${p.status||'pendente'}">${(p.status||'pendente').toUpperCase()}</span></div>
        <div>${(p.cidades||[]).map(c => c + (p.motoristas?.[c] ? ' (' + p.motoristas[c] + ')' : '')).join(', ')}</div>
        ${p.obs ? `<div>📝 ${p.obs}</div>` : ''}
        ${p.resultado ? `<div class="resultado">${p.resultado}</div>` : ''}
        <small>${p.criadoEm ? new Date(p.criadoEm).toLocaleString('pt-BR') : ''}</small>
      </div>`).join('') + (concluidos.length ? `<p class="vazio">${concluidos.length} concluído(s) oculto(s)</p>` : '');
  });
}
