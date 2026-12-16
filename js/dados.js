'use strict';
/* =====================================================================
   DADOS: utilidades, armazenamento no aparelho (IndexedDB) e o
   gerador que monta a obra a partir das respostas do primeiro acesso.
   Nenhum dado de obra real fica neste código: tudo vem do formulário.
   ===================================================================== */

/* ---------- utilidades ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const ic = (nome, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${nome}"/></svg>`;
const brl = v => (v || 0).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL', maximumFractionDigits: 0});
const brl2 = v => (v || 0).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
const fmtPct = (v, d = 0) => (isFinite(v) ? v : 0).toLocaleString('pt-BR', {maximumFractionDigits: d}) + '%';
const fmtNum = (v, d = 2) => (v || 0).toLocaleString('pt-BR', {minimumFractionDigits: d, maximumFractionDigits: d});
function brlCurto(v) {
  const a = Math.abs(v || 0);
  if (a >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', {maximumFractionDigits: 2}) + ' mi';
  if (a >= 1e4) return 'R$ ' + Math.round(v / 1e3).toLocaleString('pt-BR') + ' mil';
  return brl(v);
}
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const hoje = () => iso(new Date());
function dt(s) { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); }
const addDias = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return iso(d); };
// dia "d" do mês "m" (pode ser negativo ou passar de 11); se o mês for curto, fica no último dia dele
const diaNoMes = (y, m, d) => new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate()));
const diasEntre = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
const fmtData = s => s ? s.split('-').reverse().join('/') : '–';
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_L = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const fmtMes = ym => { const [y, m] = ym.split('-'); return MESES[+m - 1] + '/' + y.slice(2); };
const fmtMesLongo = d => MESES_L[d.getMonth()] + ' de ' + d.getFullYear();
function parseValor(s) {
  if (typeof s === 'number') return s;
  s = String(s || '').replace(/r\$|\s/gi, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = parseFloat(s);
  return isFinite(n) ? n : 0;
}
const valorInput = v => v ? v.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) : '';
const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const nomeCurto = e => e ? e.nome.split(' (')[0] : 'Sem etapa';

/* ---------- armazenamento no aparelho ---------- */
const DB = {
  db: null,
  abrir() {
    return new Promise((ok, erro) => {
      const r = indexedDB.open('minha-obra', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('arquivos'); };
      r.onsuccess = () => { this.db = r.result; ok(); };
      r.onerror = () => erro(r.error);
    });
  },
  _tx(store, modo, fn) {
    return new Promise((ok, erro) => {
      const tx = this.db.transaction(store, modo);
      const req = fn(tx.objectStore(store));
      tx.oncomplete = () => ok(req && req.result);
      tx.onerror = () => erro(tx.error);
      tx.onabort = () => erro(tx.error);
    });
  },
  get(store, k) { return this._tx(store, 'readonly', s => s.get(k)); },
  put(store, k, v) { return this._tx(store, 'readwrite', s => s.put(v, k)); },
  del(store, k) { return this._tx(store, 'readwrite', s => s.delete(k)); },
  limpar(store) { return this._tx(store, 'readwrite', s => s.clear()); },
  chaves(store) { return this._tx(store, 'readonly', s => s.getAllKeys()); },
  // várias gravações numa transação só: ou grava tudo, ou nada muda
  lote(stores, fn) {
    return new Promise((ok, erro) => {
      const tx = this.db.transaction(stores, 'readwrite'), st = {};
      for (const s of stores) st[s] = tx.objectStore(s);
      tx.oncomplete = () => ok();
      tx.onabort = () => erro(tx.error || new Error('gravação cancelada'));
      try { fn(st); } catch (e) { tx.abort(); }
    });
  },
};

let S = null;   // estado da obra em memória
let salvando = Promise.resolve();
function salvar() {
  // grava em fila, para duas gravações seguidas nunca se atropelarem
  const copia = JSON.parse(JSON.stringify(S));
  salvando = salvando.then(() => DB.put('kv', 'estado', copia)).catch(e => { console.error(e); toast('Não consegui salvar. Faça um backup.'); });
  return salvando;
}

/* Fotos e PDFs: imagens são reduzidas (lado maior 1600 px) para caberem bem no iPhone e no backup.
   Se não der para reduzir, o arquivo volta marcado ("grande") para o app perguntar antes de guardar. */
const LIMITE_ARQUIVO = 3 * 1024 * 1024;
function abrirImagem(file) {
  const porElemento = () => new Promise((ok, erro) => {
    const u = URL.createObjectURL(file), img = new Image();
    img.onload = () => { ok(img); setTimeout(() => URL.revokeObjectURL(u), 1000); };
    img.onerror = () => { URL.revokeObjectURL(u); erro(new Error('imagem ilegível')); };
    img.src = u;
  });
  return window.createImageBitmap ? createImageBitmap(file).catch(porElemento) : porElemento();
}
async function comprimir(file) {
  const nome = file.name || 'arquivo';
  if (!file.type.startsWith('image/')) return {blob: file, mime: file.type || 'application/octet-stream', nome, grande: file.size > LIMITE_ARQUIVO};
  try {
    const img = await abrirImagem(file);
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const k = Math.min(1, 1600 / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    if (img.close) img.close();
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.78));
    if (blob && blob.size) {
      if (k === 1 && file.size <= blob.size) return {blob: file, mime: file.type, nome, grande: file.size > LIMITE_ARQUIVO};
      return {blob, mime: 'image/jpeg', nome: nome.replace(/\.\w+$/, '') + '.jpg', grande: false};
    }
  } catch (e) { console.warn('não deu para reduzir a imagem', e); }
  return {blob: file, mime: file.type || 'image/jpeg', nome, grande: file.size > LIMITE_ARQUIVO, naoReduziu: true};
}
const urlCache = {};
async function urlArquivo(id) {
  if (urlCache[id]) return urlCache[id];
  const a = await DB.get('arquivos', id);
  if (!a) return null;
  return (urlCache[id] = URL.createObjectURL(a.blob));
}

/* =====================================================================
   MODELO DE ETAPAS: casa de alto padrão
   peso = % do custo da obra · jan = [início, fim] como fração do prazo total
   ===================================================================== */
const MODELO_ETAPAS = [
  {id: 'prelim',     nome: 'Serviços preliminares',             peso: 3,   jan: [0, .06],   ajuda: 'Projetos, alvará, canteiro, ligações provisórias'},
  {id: 'fundacao',   nome: 'Fundação',                          peso: 8,   jan: [.03, .15], ajuda: 'Sapatas, estacas, baldrame'},
  {id: 'estrutura',  nome: 'Estrutura (pilares, vigas, lajes)', peso: 15,  jan: [.12, .38], ajuda: 'Concreto, aço, formas'},
  {id: 'alvenaria',  nome: 'Alvenaria (paredes)',               peso: 6,   jan: [.18, .42], ajuda: 'Tijolos ou blocos'},
  {id: 'cobertura',  nome: 'Cobertura (telhado)',               peso: 8,   jan: [.38, .52], ajuda: 'Madeiramento, telhas, calhas'},
  {id: 'eletrica',   nome: 'Instalações elétricas',             peso: 6.5, jan: [.30, .80], ajuda: 'Eletrodutos, fios, quadros'},
  {id: 'hidraulica', nome: 'Instalações hidráulicas e esgoto',  peso: 5.5, jan: [.30, .75], ajuda: 'Tubos, conexões, caixas'},
  {id: 'impermeab',  nome: 'Impermeabilização',                 peso: 2,   jan: [.10, .62], ajuda: 'Baldrame, lajes, banheiros'},
  {id: 'reboco',     nome: 'Reboco',                            peso: 5.5, jan: [.44, .62], ajuda: 'Chapisco, emboço, reboco'},
  {id: 'forro',      nome: 'Forro e gesso',                     peso: 2.5, jan: [.58, .72], ajuda: 'Forro, sancas, drywall'},
  {id: 'contrapiso', nome: 'Contrapiso',                        peso: 3,   jan: [.56, .70], ajuda: 'Regularização do piso'},
  {id: 'revest',     nome: 'Revestimentos (pisos e paredes)',   peso: 11,  jan: [.64, .86], ajuda: 'Porcelanato, cerâmica, rodapés'},
  {id: 'esquadrias', nome: 'Esquadrias (portas e janelas)',     peso: 8.5, jan: [.70, .90], ajuda: 'Alumínio, vidro, madeira'},
  {id: 'pintura',    nome: 'Pintura',                           peso: 4.5, jan: [.76, .95], ajuda: 'Massa, selador, tinta'},
  {id: 'loucas',     nome: 'Louças e metais',                   peso: 4.5, jan: [.86, .96], ajuda: 'Vasos, cubas, torneiras, chuveiros'},
  {id: 'paisagismo', nome: 'Paisagismo, muros e área externa',  peso: 5.5, jan: [.84, .99], ajuda: 'Jardim, calçadas, muros, portão'},
  {id: 'limpeza',    nome: 'Limpeza final',                     peso: 1,   jan: [.96, 1],   ajuda: 'Entulho, faxina de entrega'},
];
const EXTRAS = [
  {id: 'piscina', nome: 'Piscina',       peso: 6,   jan: [.45, .85], ajuda: 'Escavação, estrutura, filtro, revestimento'},
  {id: 'gourmet', nome: 'Área gourmet',  peso: 4.5, jan: [.62, .92], ajuda: 'Churrasqueira, bancadas, cobertura'},
  {id: 'edicula', nome: 'Edícula',       peso: 5,   jan: [.25, .80], ajuda: 'Construção de apoio no fundo do lote'},
  {id: 'solar',   nome: 'Energia solar', peso: 2,   jan: [.85, .95], ajuda: 'Placas, inversor, instalação'},
];

function montarEtapas(pavimentos, extras) {
  const lista = MODELO_ETAPAS.map(m => ({...m}));
  const por = id => lista.find(m => m.id === id);
  // sobrado: mais estrutura e fundação, menos telhado por m²
  if (pavimentos === 2) { por('estrutura').peso += 4; por('fundacao').peso += 1; por('cobertura').peso -= 3; }
  if (pavimentos >= 3) { por('estrutura').peso += 7; por('fundacao').peso += 2; por('cobertura').peso -= 4; }
  const iPais = lista.findIndex(m => m.id === 'paisagismo');
  EXTRAS.filter(x => extras.includes(x.id)).forEach((x, k) => lista.splice(iPais + k, 0, {...x}));
  const soma = lista.reduce((a, m) => a + m.peso, 0);
  lista.forEach(m => m.peso = m.peso / soma * 100);
  return lista;
}

const ENCARGOS_PADRAO = {inss: 20, rat: 3, terceiros: 5.8, fgts: 8, decimo: 8.33, ferias: 11.11, multa: 3.2};

const VERSAO_ESTADO = 3;
function estadoVazio() {
  return {
    versao: VERSAO_ESTADO, configurado: false, temExemplo: false,
    config: {nome: 'Minha obra', area: 0, pavimentos: 1, extras: [], orcamento: 0, reservaPct: 10, reserva: 0,
             inicio: hoje(), fim: hoje(), inicialTotal: 0, inicialData: hoje(), tema: 'auto'},
    etapas: [], lancamentos: [], cotacoes: [], equipe: [], encargos: {...ENCARGOS_PADRAO}, folhas: [], diario: [],
    pagtosEquipe: [], ultimoBackup: null, lembreteAte: null,
  };
}

/* Estado gravado por versões antigas do app (no aparelho ou em backup) → formato atual.
   Versão 3: material em estoque nos gastos, provisões da folha guardadas e pagamentos de 13º/férias/rescisão.
   As folhas da versão 2 não têm "provisao": elas lançaram tudo como gasto e continuam valendo assim. */
function migrarEstado(st) {
  if (!st || typeof st !== 'object') return st;
  const base = estadoVazio();
  for (const k of Object.keys(base)) if (st[k] === undefined) st[k] = base[k];
  st.config = {...base.config, ...st.config};
  st.encargos = {...ENCARGOS_PADRAO, ...st.encargos};
  for (const k of ['etapas', 'lancamentos', 'cotacoes', 'equipe', 'folhas', 'diario', 'pagtosEquipe']) if (!Array.isArray(st[k])) st[k] = [];
  for (const l of st.lancamentos) { if (l.estoque && typeof l.pctCompra !== 'number') l.pctCompra = 0; }
  for (const d of st.diario) if (!Array.isArray(d.fotos)) d.fotos = [];
  st.versao = VERSAO_ESTADO;
  return st;
}
/* ids de todas as fotos e notas que o estado usa */
const idsDeArquivos = st => [...st.lancamentos.filter(l => l.anexo).map(l => l.anexo.id), ...st.diario.flatMap(d => d.fotos.map(f => f.id))];

/* Monta a obra inteira a partir das respostas:
   r = {nome, area, pavimentos, extras[], orcamento, reservaPct, inicio, fim, status{idEtapa: 'nao'|'fazendo'|'pronta'}, gasto} */
function gerarObra(r) {
  const st = estadoVazio();
  Object.assign(st.config, {nome: r.nome || 'Minha obra', area: r.area, pavimentos: r.pavimentos, extras: r.extras,
    orcamento: r.orcamento, reservaPct: r.reservaPct, inicio: r.inicio, fim: r.fim, inicialTotal: r.gasto || 0, inicialData: hoje()});
  const reserva = Math.round(r.orcamento * r.reservaPct / 100);
  const base = r.orcamento - reserva;
  const dur = Math.max(30, diasEntre(r.inicio, r.fim));
  const modelos = montarEtapas(r.pavimentos, r.extras);
  st.etapas = modelos.map(m => {
    const s = (r.status || {})[m.id];
    const iniPrev = addDias(r.inicio, Math.round(dur * m.jan[0])), fimPrev = addDias(r.inicio, Math.round(dur * m.jan[1]));
    // datas reais estimadas pelo cronograma (nunca no futuro); ela corrige depois se quiser
    const ate = x => x < hoje() ? x : hoje();
    return {id: m.id, nome: m.nome, orcado: Math.round(base * m.peso / 100), pct: s === 'pronta' ? 100 : s === 'fazendo' ? 50 : 0,
      iniPrev, fimPrev, iniReal: s ? (s === 'nao' ? '' : ate(iniPrev)) : '', fimReal: s === 'pronta' ? ate(fimPrev) : '', obs: ''};
  });
  // arredondamento: a soma das etapas fecha exatamente com o orçamento menos a reserva
  const dif = base - st.etapas.reduce((a, e) => a + e.orcado, 0);
  st.etapas.sort((a, b) => b.orcado - a.orcado)[0].orcado += dif;
  st.etapas.sort((a, b) => modelos.findIndex(m => m.id === a.id) - modelos.findIndex(m => m.id === b.id));
  st.config.reserva = reserva;
  st.configurado = true;
  return st;
}

/* Recalcula as datas previstas a partir do início e do fim da obra, mantendo valores e % */
function recalcularCronograma() {
  const dur = Math.max(30, diasEntre(S.config.inicio, S.config.fim));
  const todos = [...MODELO_ETAPAS, ...EXTRAS];
  for (const e of S.etapas) {
    const m = todos.find(x => x.id === e.id); if (!m) continue;
    e.iniPrev = addDias(S.config.inicio, Math.round(dur * m.jan[0]));
    e.fimPrev = addDias(S.config.inicio, Math.round(dur * m.jan[1]));
  }
}

/* O que foi gasto antes de começar a usar o app entra como "gasto anterior",
   dividido entre as etapas na proporção do que cada uma já avançou. */
function gerarGastoAnterior() {
  S.lancamentos = S.lancamentos.filter(l => !l.inicial);
  const total = +S.config.inicialTotal || 0;
  if (!total || !S.etapas.length) return;
  const data = S.config.inicialData || hoje();
  const partes = new Map();                                       // etapa → parte estimada do gasto anterior
  const dividir = (lista, valor, peso) => {                       // reparte "valor" na proporção de "peso"
    const soma = lista.reduce((a, e) => a + peso(e), 0);
    if (soma > 0) lista.forEach(e => partes.set(e, (partes.get(e) || 0) + valor * peso(e) / soma));
  };
  const pronto = e => e.orcado * e.pct / 100;                     // quanto vale o que já está feito na etapa
  const falta = e => e.orcado - pronto(e);
  const comecadas = S.etapas.filter(e => e.pct > 0);
  const va = comecadas.reduce((a, e) => a + pronto(e), 0);
  if (va > 0) {
    // 1) cada etapa começada recebe o valor do que já está pronto nela
    dividir(comecadas, Math.min(total, va), pronto);
    let sobra = total - va;
    // 2) gastou mais do que o pronto? O comum é material comprado antes, para as etapas em andamento
    //    (até o previsto de cada uma). Assim as etapas terminadas não aparecem "estouradas" por uma estimativa.
    const andamento = comecadas.filter(e => e.pct < 100);
    const cabe = andamento.reduce((a, e) => a + falta(e), 0);
    if (sobra > 0 && cabe > 0) { const v = Math.min(sobra, cabe); dividir(andamento, v, falta); sobra -= v; }
    // 3) ainda sobrou: aí as etapas começadas passaram do previsto de verdade
    if (sobra > 0) dividir(comecadas, sobra, pronto);
  } else {
    // nada marcado como começado: segue o cronograma até a data; sem isso, tudo na primeira etapa
    const previstoAte = e => e.orcado * fracao(dt(data), e.iniPrev, e.fimPrev);
    if (S.etapas.some(e => previstoAte(e) > 0)) dividir(S.etapas, total, previstoAte); else partes.set(S.etapas[0], total);
  }
  // centavos: arredonda cada parte e a última fecha o total exato
  const lista = [...partes].filter(([, v]) => v > 0);
  let resto = total;
  lista.forEach(([e, v], i) => {
    const valor = i === lista.length - 1 ? resto : Math.round(v);
    resto -= valor;
    S.lancamentos.push({id: uid(), data, etapaId: e.id, tipo: 'inicial', inicial: true, fornecedor: 'Vários (antes do app)',
      descricao: 'Gasto acumulado até ' + fmtData(data) + ' (estimado)', valor, anexo: null});
  });
}

/* =====================================================================
   OBRA DE EXEMPLO (fictícia), para conhecer o app antes de configurar
   ===================================================================== */
async function imagemExemplo(titulo, linhas, cor = '#E9E1D3') {
  const c = document.createElement('canvas'); c.width = 800; c.height = 600;
  const g = c.getContext('2d');
  g.fillStyle = cor; g.fillRect(0, 0, 800, 600);
  g.fillStyle = 'rgba(0,0,0,.06)'; for (let i = 0; i < 12; i++) g.fillRect(0, i * 52, 800, 2);
  g.fillStyle = '#2B2B2B'; g.font = 'bold 40px -apple-system, Arial'; g.fillText(titulo.slice(0, 30), 40, 90);
  g.font = '28px Courier New, monospace'; g.fillStyle = '#444';
  linhas.forEach((l, i) => g.fillText(l.slice(0, 42), 40, 160 + i * 44));
  g.save(); g.translate(400, 330); g.rotate(-0.35); g.font = 'bold 110px -apple-system, Arial'; g.fillStyle = 'rgba(217,96,42,.25)';
  g.textAlign = 'center'; g.fillText('EXEMPLO', 0, 0); g.restore();
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .8));
  const id = uid(); await DB.put('arquivos', id, {blob, mime: 'image/jpeg', nome: 'exemplo.jpg'});
  return {id, nome: 'exemplo.jpg', mime: 'image/jpeg'};
}

async function criarExemplo() {
  const h = new Date();
  const ini = new Date(h.getFullYear(), h.getMonth() - 8, 1), fim = new Date(h.getFullYear(), h.getMonth() + 9, 28);
  const r = {nome: 'Casa Exemplo', area: 220, pavimentos: 1, extras: ['piscina', 'gourmet'], orcamento: 600000, reservaPct: 10,
             inicio: iso(ini), fim: iso(fim), status: {}, gasto: 0};
  S = gerarObra(r);
  // avanço coerente com o cronograma e uns 20 dias atrasado ("Atenção"), em qualquer dia em que o exemplo for aberto:
  // testa o avanço de algumas datas um pouco para trás e fica com a que dá o atraso mais perto de 20 dias
  const avancoEm = dias => {
    const ref = dt(addDias(hoje(), -dias));
    for (const e of S.etapas) {
      const f = fracao(ref, e.iniPrev, e.fimPrev);
      e.pct = f >= 1 ? 100 : Math.min(95, Math.round(f * 20) * 5);
      if (e.id === 'cobertura') e.pct = Math.min(e.pct, 20);   // uma etapa mais atrasada, para o exemplo ter alerta
    }
    return Math.round((h - dataEquivalente(valorPronto())) / 864e5);
  };
  let melhor = 0;
  for (let dias = 0; dias <= 30; dias++) if (Math.abs(avancoEm(dias) - 20) < Math.abs(avancoEm(melhor) - 20)) melhor = dias;
  avancoEm(melhor);
  for (const e of S.etapas) {
    if (e.pct > 0) e.iniReal = e.iniPrev;
    if (e.pct >= 100) { const fr = addDias(e.fimPrev, 6); e.fimReal = fr < hoje() ? fr : hoje(); }
  }
  S.equipe = [
    {id: uid(), nome: 'Pedreiro A', funcao: 'Pedreiro', salario: 2600, beneficios: 0},
    {id: uid(), nome: 'Pedreiro B', funcao: 'Pedreiro', salario: 2600, beneficios: 0},
    {id: uid(), nome: 'Ajudante A', funcao: 'Ajudante', salario: 1800, beneficios: 0},
  ];
  const d = n => addDias(hoje(), -n);
  const andamento = S.etapas.filter(e => e.pct > 0 && e.pct < 100).map(e => e.id);
  const alvo = id => S.etapas.some(e => e.id === id) ? id : (andamento[0] || S.etapas[0].id);
  const ex = [
    [18, 'cobertura', 'material', 'Madeireira Central', 'Madeiramento do telhado (sinal)', 8500, true],
    [15, 'reboco', 'material', 'Depósito Bom Preço', 'Cimento, cal e areia para chapisco', 3850, true],
    [11, 'hidraulica', 'material', 'Hidráulica Fácil', 'Tubos e conexões de água fria', 2740, true],
    [8, 'eletrica', 'material', 'Elétrica Luz', 'Eletrodutos e caixas 4x2', 1380, false],
    [6, 'revest', 'material', 'Casa do Piso', 'Porcelanato 90×90 (150 m²), comprado na promoção', 19050, true, true],
    [5, 'reboco', 'outros', 'Locadora Obra Fácil', 'Aluguel de andaimes', 950, true],
  ];
  for (const [n, et, tipo, forn, desc, valor, nota, estoque] of ex) {
    const l = {id: uid(), data: d(n), etapaId: alvo(et), tipo, fornecedor: forn, descricao: desc, valor, anexo: null};
    if (estoque) { l.estoque = true; l.pctCompra = (etapaPorId(l.etapaId) || {}).pct || 0; }
    if (nota) l.anexo = await imagemExemplo(forn, ['CUPOM / NOTA FISCAL', 'Data: ' + fmtData(d(n)), desc.slice(0, 34), '', 'TOTAL ' + brl2(valor)], '#FBF8F1');
    S.lancamentos.push(l);
  }
  registrarFolha(iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)).slice(0, 7), d(10), andamento.length ? andamento : [S.etapas[0].id]);
  // gasto antes do app: o bastante para a obra de exemplo ficar em "atenção leve" (cerca de R$ 1,05 por R$ 1,00)
  const va = S.etapas.reduce((a, e) => a + e.orcado * e.pct / 100, 0);
  S.config.inicialTotal = Math.max(0, Math.round((va * 1.05 - custoDaObraFeita()) / 1000) * 1000);
  S.config.inicialData = addDias(hoje(), -21);
  gerarGastoAnterior();
  S.cotacoes.push(
    {id: uid(), item: 'Telhado completo (madeira + telha + calhas)', etapaId: 'cobertura', escolhida: null, propostas: [
      {id: uid(), fornecedor: 'Madeireira Central', valor: 46000, prazo: '20 dias', pagamento: '30% + 3x', obs: 'Calha não inclusa'},
      {id: uid(), fornecedor: 'Telhas & Cia', valor: 43500, prazo: '35 dias', pagamento: 'À vista (-5%)', obs: 'Inclui calhas e rufos'},
      {id: uid(), fornecedor: 'Cobertura Forte', valor: 49200, prazo: '15 dias', pagamento: 'Entrada + 4x', obs: 'Inclui mão de obra'},
    ]},
    {id: uid(), item: 'Porcelanato 90×90 (150 m²)', etapaId: 'revest', escolhida: 'piso-casa', propostas: [
      {id: uid(), fornecedor: 'Cerâmica Boa Vista', valor: 21000, prazo: 'Pronta entrega', pagamento: '10x sem juros', obs: 'R$ 140/m²'},
      {id: 'piso-casa', fornecedor: 'Casa do Piso', valor: 19050, prazo: '25 dias', pagamento: 'Pix -3%', obs: 'R$ 127/m², mesma linha'},
    ]});
  S.diario.push(
    {id: uid(), data: d(3), etapaId: alvo('reboco'), texto: 'Começou o chapisco nas paredes da sala e dos quartos. Chegaram 40 sacos de cimento.',
     fotos: [await imagemExemplo('Diário de obra', ['Chapisco nas paredes', 'Sala e quartos'], '#D9D2C3')]},
    {id: uid(), data: d(12), etapaId: alvo('cobertura'), texto: 'Madeiramento do telhado sendo montado. Previsão de telhas na próxima semana.',
     fotos: [await imagemExemplo('Diário de obra', ['Madeiramento do telhado'], '#CFC6B4')]});
  S.temExemplo = true;
  S.ultimoBackup = new Date().toISOString();
}
