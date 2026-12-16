'use strict';
/* =====================================================================
   LANÇAMENTO RÁPIDO: transforma uma frase em lançamento.
   Ex.: "paguei 3.500 de cimento e areia na fundação, Loja X"
        → valor 3500 · etapa Fundação · Material · Loja X · "Cimento e areia"
   Funciona também com texto ditado (sem vírgula e sem maiúscula):
        "paguei 1200 de tinta na pintura loja cor" → fornecedor "Loja Cor"
   ===================================================================== */

// casa a palavra com ou sem acento
const rxAcento = w => w.replace(/[a-z]/g, ch => ({a: '[aáàâã]', e: '[eéê]', i: '[ií]', o: '[oóôõ]', u: '[uúü]', c: '[cç]'}[ch] || ch));

// nomes = jeitos de chamar a etapa · itens = materiais e profissionais típicos dela
const VOCAB = {
  prelim:     {nomes: ['servicos preliminares', 'preliminares', 'canteiro'], itens: ['tapume', 'barracao', 'ligacao provisoria', 'topograf', 'locacao da obra', 'alvara', 'projeto', 'sondagem', 'terraplanagem', 'limpeza do terreno', 'container']},
  fundacao:   {nomes: ['fundacao', 'fundacoes'], itens: ['sapata', 'estaca', 'baldrame', 'radier']},
  estrutura:  {nomes: ['estrutura'], itens: ['laje', 'pilar', 'viga', 'forma', 'escora', 'trelica', 'vergalhao', 'ferragem', 'concreto usinado']},
  alvenaria:  {nomes: ['alvenaria'], itens: ['tijolo', 'bloco', 'parede', 'verga']},
  cobertura:  {nomes: ['cobertura', 'telhado'], itens: ['telha', 'madeiramento', 'calha', 'rufo', 'cumeeira']},
  eletrica:   {nomes: ['eletrica', 'instalacao eletrica', 'instalacoes eletricas'], itens: ['fio', 'cabo', 'eletroduto', 'disjuntor', 'quadro de luz', 'tomada', 'interruptor', 'luminaria', 'spot', 'conduite', 'eletricista']},
  hidraulica: {nomes: ['hidraulica', 'instalacao hidraulica', 'instalacoes hidraulicas', 'esgoto'], itens: ['tubo', 'cano', 'pvc', 'registro', 'caixa d agua', 'caixa dagua', 'conexoes', 'ralo', 'aquecedor', 'encanador']},
  impermeab:  {nomes: ['impermeabilizacao'], itens: ['impermeabiliz', 'manta', 'vedacit', 'emulsao']},
  reboco:     {nomes: ['reboco'], itens: ['chapisco', 'emboco', 'andaime', 'argamassa', 'cal']},
  forro:      {nomes: ['forro', 'gesso'], itens: ['drywall', 'sanca', 'gesseiro']},
  contrapiso: {nomes: ['contrapiso'], itens: ['regularizacao']},
  revest:     {nomes: ['revestimento', 'revestimentos'], itens: ['porcelanato', 'piso', 'ceramica', 'azulejo', 'rejunte', 'pastilha', 'rodape', 'azulejista']},
  esquadrias: {nomes: ['esquadria', 'esquadrias'], itens: ['porta', 'janela', 'vidro', 'aluminio', 'portao', 'fechadura', 'vidracaria', 'serralheiro']},
  pintura:    {nomes: ['pintura'], itens: ['tinta', 'massa corrida', 'selador', 'lixa', 'textura', 'pintor']},
  loucas:     {nomes: ['loucas e metais', 'loucas', 'metais'], itens: ['vaso sanitario', 'bacia', 'cuba', 'torneira', 'chuveiro', 'misturador', 'ducha']},
  piscina:    {nomes: ['piscina'], itens: ['filtro', 'bomba']},
  gourmet:    {nomes: ['area gourmet', 'gourmet'], itens: ['churrasqueira', 'pergolado', 'forno de pizza', 'coifa']},
  edicula:    {nomes: ['edicula'], itens: []},
  solar:      {nomes: ['energia solar', 'solar'], itens: ['placa solar', 'painel solar', 'inversor', 'fotovoltai']},
  paisagismo: {nomes: ['paisagismo', 'jardim', 'area externa'], itens: ['grama', 'muda', 'planta', 'palmeira', 'terra vegetal', 'muro', 'calcada']},
  limpeza:    {nomes: ['limpeza final', 'limpeza'], itens: ['faxina', 'cacamba']},
};
const PAL_MAO = ['pedreiro', 'ajudante', 'servente', 'mao de obra', 'diaria', 'salario', 'folha', 'empreiteir', 'eletricista', 'encanador', 'pintor', 'mestre de obra', 'carpinteiro', 'armador', 'gesseiro', 'azulejista', 'serralheiro', 'marceneiro', 'encargo', 'inss', 'fgts', 'ferias', 'decimo terceiro', 'empreitada'];
const PAL_OUTROS = ['taxa', 'alvara', 'projeto', 'aluguel', 'locacao', 'locadora', 'topograf', 'cartorio', 'imposto', 'frete', 'cacamba', 'conta de agua', 'conta de luz', 'engenheiro', 'arquiteto', 'rrt', 'sondagem'];
const TIPO_LOJA = ['loja', 'deposito', 'casa', 'madeireira', 'ferragens', 'comercial', 'distribuidora', 'concreteira', 'ceramica', 'vidracaria', 'serralheria', 'marmoraria', 'home center', 'materiais', 'locadora', 'eletrica', 'hidraulica', 'armazem', 'atacadao'];
// palavras comuns que não apontam uma etapa, mas mostram que o trecho é descrição e não fornecedor
const MATERIAIS = ['cimento', 'areia', 'brita', 'pedra', 'cal', 'ferro', 'aco', 'arame', 'prego', 'parafuso', 'madeira', 'tabua', 'sarrafo', 'massa', 'cola', 'silicone', 'material', 'materiais', 'entulho', 'conta', 'servico', 'servicos', 'sinal', 'parcela', 'entrada'];
// palavra logo depois do número que mostra que ele é quantidade e não valor: "50 sacos", "20 m²"
const UNIDADES = ['sacos?', 'sc', 'latas?', 'galoes', 'galao', 'baldes?', 'metros?', 'm2', 'm²', 'm3', 'm³', 'm', 'ml', 'kg', 'quilos?', 'kilos?', 'toneladas?', 'ton', 'litros?', 'unidades?', 'un', 'und', 'pecas?', 'pcs?', 'barras?', 'rolos?', 'caixas?', 'pacotes?', 'milheiros?', 'tubos?', 'canos?', 'chapas?', 'placas?', 'folhas?', 'telhas?', 'tijolos?', 'blocos?', 'portas?', 'janelas?', 'pontos?', 'viagens?', 'carradas?', 'cargas?', 'caminhoes', 'caminhao', 'horas?', 'dias', 'diarias?', 'vezes', 'pessoas?'];
const RX_UNIDADE = new RegExp('^\\s*(?:' + UNIDADES.join('|') + ')(?![a-z0-9])');

const tem = (s, kw) => achar(s, kw) >= 0;
function achar(s, kw) {
  const m = new RegExp('\\b' + kw.replace(/ /g, '\\s+') + (kw.length <= 3 ? '\\b' : '')).exec(s);
  return m ? m.index : -1;
}

/* ---------- números por extenso: "dois mil e quinhentos" → 2500 ---------- */
const EXTENSO = {um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezasseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100,
  duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500,
  seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900};
const ehMil = t => t === 'mil' || t === 'milhao' || t === 'milhoes';
const numExtenso = t => typeof EXTENSO[t] === 'number' ? EXTENSO[t] : 0;
function lerExtenso(toks, k) {
  let total = 0, grupo = 0, ult = -1, soUm = true;
  for (let j = k; j < toks.length; j++) {
    const t = toks[j].t, n = numExtenso(t);
    const depoisDoMil = j >= k + 2 && toks[j - 1].t === 'e' && ehMil(toks[j - 2].t);
    if (n) { grupo += n; if (n !== 1) soUm = false; }
    else if (/^\d/.test(t) && j === k && toks[j + 1] && ehMil(toks[j + 1].t)) { grupo = parseValor(t); soUm = false; }
    else if (/^\d/.test(t) && depoisDoMil) grupo += parseValor(t);      // "3 mil e 500"
    else if (ehMil(t)) { total += (grupo || 1) * (t === 'mil' ? 1e3 : 1e6); grupo = 0; soUm = false; }
    else if (t === 'e' && ult === j - 1 && toks[j + 1] && (numExtenso(toks[j + 1].t) || (ehMil(toks[j - 1].t) && /^\d/.test(toks[j + 1].t)))) continue;
    else break;
    ult = j;
  }
  // "um" e "uma" sozinhos são artigo ("um saco de cimento"), não valor
  return ult < k || soUm ? null : {v: total + grupo, ate: ult};
}
function trocarExtenso(txt) {
  const s = semAcento(txt);                                  // mesmo tamanho de txt: as posições batem
  const toks = [...s.matchAll(/[a-z]+|\d+(?:[.,]\d+)*/g)].map(m => ({t: m[0], i: m.index, f: m.index + m[0].length}));
  let out = '', pos = 0;
  for (let k = 0; k < toks.length; k++) {
    const n = lerExtenso(toks, k);
    if (!n) continue;
    out += txt.slice(pos, toks[k].i) + String(Math.round(n.v * 100) / 100).replace('.', ',');
    pos = toks[n.ate].f; k = n.ate;
  }
  return out + txt.slice(pos);
}

/* ---------- fornecedor ---------- */
const CONECTIVOS = ['de', 'da', 'do', 'das', 'dos', 'e'];
// "loja cor" → "Loja Cor"; quem escreveu com maiúscula fica como escreveu
const formatarNome = t => t !== t.toLowerCase() ? t : t.replace(/\S+/g, (w, i) => i && CONECTIVOS.includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1));
const RX_PREP = /^(?:na|no|nas|nos|da|do|com|em|pela|pelo|fornecedor|fornecedora)\s+/i;
const palavrasDe = t => semAcento(t).split(/[^a-z0-9²³]+/).filter(Boolean);
const ehVocab = w => [...Object.values(VOCAB).flatMap(v => [...v.nomes, ...v.itens]), ...MATERIAIS, ...PAL_MAO, ...PAL_OUTROS]
  .some(k => !k.includes(' ') && (w === k || (k.length > 4 && w.startsWith(k))));
const lojaNoInicio = su => TIPO_LOJA.find(t => su === t || su.startsWith(t + ' '));
// trecho que só aponta a etapa ("na fundação", "parte elétrica")
const soEtapa = t => { let su = semAcento(t).replace(RX_PREP, ''); for (const v of Object.values(VOCAB)) for (const n of v.nomes) su = su.replace(new RegExp('\\b' + n + '\\b'), ' '); return !su.replace(/\b(parte|da|do|de|a|o)\b/g, '').trim(); };

/* Procura o fornecedor no texto. Devolve {nome, trecho} (trecho = parte do texto a retirar) ou null */
function acharFornecedor(txt) {
  // 1) depois da última vírgula: "…, Loja X", "…, Elétrica Luz", "…, João"
  const partes = txt.split(/\s*[,;]\s*|\s+-\s+/);
  if (partes.length > 1) {
    const ultima = partes[partes.length - 1].trim(), u = ultima.replace(RX_PREP, '').trim(), su = semAcento(u);
    const ws = palavrasDe(u), tipo = lojaNoInicio(su);
    if (u && !/\d/.test(u) && ws.length <= 6) {
      if (tipo && ws.length > tipo.split(' ').length) return {nome: formatarNome(u), trecho: ultima};
      if (!soEtapa(u) && !ws.some(ehVocab) && !/\s+e\s+/.test(su)) return {nome: formatarNome(u), trecho: ultima};
    }
  }
  // 2) tipo de loja + nome, com ou sem maiúscula: "Loja Cor", "loja cor", "casa do construtor", "Depósito São José"
  const s = semAcento(txt);
  const rx = new RegExp('(?:^|\\s)((' + TIPO_LOJA.map(t => t.replace(/ /g, '\\s+')).join('|') + ')((?:\\s+d[aoe]s?)?)((?:\\s+[a-z0-9&\'.]+)+))', 'g');
  const PARA = /^(na|no|nas|nos|em|para|pra|pro|por|de|da|do|dia|hoje|ontem|anteontem|com|e|reais|real|r)$/;
  let m;
  while ((m = rx.exec(s))) {
    const nome = [];
    for (const w of m[4].trim().split(/\s+/)) { if (PARA.test(w) || /^\d/.test(w)) break; nome.push(w); }
    if (!nome.length || nome.every(ehVocab)) continue;
    if (m[2] === 'casa' && !m[3]) continue;                   // "casa" só vale como loja em "Casa do Construtor"
    const ini = m.index + m[0].indexOf(m[1]);
    let fim = ini + m[2].length + m[3].length;
    for (const w of nome) fim = s.indexOf(w, fim) + w.length;
    const trecho = txt.slice(ini, fim);
    return {nome: formatarNome(trecho), trecho};
  }
  // 3) pessoa: "pro João", "para o Zé"; sem maiúscula só no fim da frase ("paguei 300 pro joão")
  const pessoaRx = /(?:^|\s)(?:pro|pra|para o|para a|ao|à|com o|com a|do|da|no|na)\s+([A-ZÀ-Ú][\wÀ-ú]+(?:\s+[A-ZÀ-Ú][\wÀ-ú]+)*)/;
  if ((m = txt.match(pessoaRx)) && !soEtapa(m[1]) && !palavrasDe(m[1]).some(ehVocab)) return {nome: m[1].trim(), trecho: m[0].trim()};
  if ((m = txt.match(/(?:^|\s)(?:pro|pra|para o|para a|ao)\s+([a-zà-ú]+(?:\s+[a-zà-ú]+)?)\s*$/)) && !palavrasDe(m[1]).some(ehVocab) && !soEtapa(m[1]) && !lojaNoInicio(semAcento(m[1])))
    return {nome: formatarNome(m[1]), trecho: m[0].trim()};
  return null;
}

function interpretarTexto(txt) {
  const orig = trocarExtenso(String(txt || '').normalize('NFC').trim());
  let resto = ' ' + orig + ' ';                 // as partes reconhecidas vão sendo retiradas daqui
  const s = semAcento(orig);
  const r = {data: hoje(), etapaId: '', tipo: 'material', fornecedor: '', descricao: '', valor: 0, estoque: false, faltou: []};
  let m;

  // 1) DATA: hoje / ontem / anteontem / dia 12 / 12/10
  const hd = new Date();
  if (/\banteontem\b/.test(s)) { hd.setDate(hd.getDate() - 2); r.data = iso(hd); resto = resto.replace(/anteontem/i, ' '); }
  else if (/\bontem\b/.test(s)) { hd.setDate(hd.getDate() - 1); r.data = iso(hd); resto = resto.replace(/ontem/i, ' '); }
  else if ((m = s.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    const dia = +m[1], mes = +m[2] - 1;
    let y = m[3] ? +m[3] : hd.getFullYear(); if (y < 100) y += 2000;
    if (mes >= 0 && mes < 12 && dia >= 1 && dia <= new Date(y, mes + 1, 0).getDate()) {
      let d = new Date(y, mes, dia);
      if (!m[3] && d > hd) d = new Date(y - 1, mes, dia);     // sem ano e no futuro: é do ano passado
      r.data = iso(d);
    }
    resto = resto.replace(m[0], ' ');
  } else if ((m = s.match(/\bdia\s+(\d{1,2})\b/)) && +m[1] >= 1 && +m[1] <= 31) {
    // o dia deste mês; se ainda não chegou, o do mês passado (num mês curto, o último dia dele)
    let d = diaNoMes(hd.getFullYear(), hd.getMonth(), +m[1]);
    if (d > hd) d = diaNoMes(hd.getFullYear(), hd.getMonth() - 1, +m[1]);
    r.data = iso(d); resto = resto.replace(new RegExp('(no\\s+)?dia\\s+' + m[1] + '\\b', 'i'), ' ');
  }
  resto = resto.replace(/\bhoje\b/i, ' ');

  // 2) VALOR: "3.500", "R$ 3.500,00", "3,5 mil", "3 mil e 500", "12k", "dois mil"
  const N = '(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:,\\d{1,2})?)';
  const cands = [];
  const sv = semAcento(resto);            // mesmo tamanho de "resto": as posições batem
  let rx = new RegExp('(r\\$\\s*)?' + N + '\\s*(mil|k)\\b(?:\\s+e\\s+' + N + ')?(\\s*reais)?', 'gi');
  while ((m = rx.exec(sv))) cands.push({txt: m[0], v: parseValor(m[2]) * 1000 + (m[4] ? parseValor(m[4]) : 0), score: 3, i: m.index});
  rx = new RegExp('(r\\$\\s*)?' + N + '(\\s*reais)?', 'gi');
  while ((m = rx.exec(sv))) {
    if (cands.some(c => m.index >= c.i && m.index < c.i + c.txt.length)) continue;
    // número seguido de unidade ("50 sacos", "20 m²") é quantidade: fica na descrição
    if (!m[1] && !m[3] && RX_UNIDADE.test(sv.slice(m.index + m[0].length))) continue;
    let score = (m[1] || m[3]) ? 3 : 1;
    if (/(paguei|pagamos|gastei|gastamos|comprei|compramos|custou|deu|valor|foi|por)\s*(r\$)?\s*$/.test(sv.slice(0, m.index))) score += 2;
    cands.push({txt: m[0], v: parseValor(m[2]), score, i: m.index});
  }
  if (cands.length) {
    cands.sort((a, b) => b.score - a.score || b.v - a.v);
    const c = cands[0]; r.valor = c.v;
    resto = resto.slice(0, c.i) + ' ' + resto.slice(c.i + c.txt.length);
  } else r.faltou.push('valor');

  // 3) FORNECEDOR: procurado antes da etapa, para "Elétrica Luz" não virar a etapa Elétrica
  const f = acharFornecedor(resto.trim());
  if (f) { r.fornecedor = f.nome; resto = resto.replace(f.trecho, ' '); }
  else r.faltou.push('fornecedor');
  const s2 = semAcento(resto);

  // 4) ETAPA: o nome da etapa vale mais do que um material típico dela.
  //    Material citado depois de "para" ("tinta para parede") pesa menos; empate: vale o que aparece primeiro.
  let melhor = null;
  for (const [id, v] of Object.entries(VOCAB)) {
    if (!etapaPorId(id)) continue;
    let pts = 0, pos = Infinity, nomeAchado = null;
    for (const n of v.nomes) { const i = achar(s2, n); if (i >= 0) { pts += 5; pos = Math.min(pos, i); nomeAchado = nomeAchado || n; } }
    for (const it of v.itens) {
      const i = achar(s2, it); if (i < 0) continue;
      pts += /\b(para|pra|pro)\s+(o\s+|a\s+|os\s+|as\s+)?$/.test(s2.slice(0, i)) ? 1 : 2; pos = Math.min(pos, i);
    }
    if (pts && (!melhor || pts > melhor.pts || (pts === melhor.pts && pos < melhor.pos))) melhor = {id, pts, pos, nomeAchado};
  }
  for (const e of S.etapas) if (!VOCAB[e.id]) {          // etapas criadas pela própria usuária
    const n = semAcento(nomeCurto(e));
    if (n.length > 3 && s2.includes(n) && (!melhor || melhor.pts < 5)) melhor = {id: e.id, pts: 5, nomeAchado: n};
  }
  if (melhor) {
    r.etapaId = melhor.id;
    if (melhor.nomeAchado) {
      const w = rxAcento(melhor.nomeAchado).replace(/ /g, '\\s+');
      resto = resto.replace(new RegExp('\\s(?:na|no|da|do|de|para\\s+a|para\\s+o|pra|pro|em)?\\s*(?:parte\\s+)?(?:da\\s+|do\\s+)?' + w + '\\b', 'i'), ' ');
    }
  } else {
    const at = etapaAtual()[0]; if (at) r.etapaId = at.id; r.faltou.push('etapa');
  }

  // 5) TIPO (sem olhar o nome do fornecedor: "Casa do Pintor" é loja, não mão de obra)
  if (PAL_MAO.some(k => tem(s2, k))) r.tipo = 'mao';
  else if (PAL_OUTROS.some(k => tem(s2, k))) r.tipo = 'outros';

  // 6) MATERIAL EM ESTOQUE: "para estoque", "comprei antes da hora", "para usar depois"
  if (r.tipo === 'material' && /\b(estoque|estocad|antes da hora|(para|pra) usar depois|(para|pra) guardar|ainda nao (foi )?usad)/.test(s2)) r.estoque = true;

  // 7) DESCRIÇÃO: o que sobrou, sem verbos e conectivos soltos
  let d = resto
    .replace(/\b(eu\s+)?(paguei|pagamos|pago|gastei|gastamos|comprei|compramos|custou|deu|foi|acertei|acertamos)\b/gi, ' ')
    .replace(/\b(reais|real)\b|r\$/gi, ' ')
    .replace(/\s+([,;.])/g, '$1').replace(/\s+/g, ' ').trim()
    .replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '')
    .replace(/^((de|do|da|dos|das|em|no|na|com|o|a|e|pra|pro|para|por)\s+)+/i, '')
    .replace(/(\s+(de|do|da|dos|das|em|no|na|nos|nas|com|e|o|a|os|as|pra|pro|para|por|pelo|pela))+$/i, '')
    .replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '');
  if (!d) d = r.tipo === 'mao' ? 'Mão de obra' : 'Material';
  r.descricao = d.charAt(0).toUpperCase() + d.slice(1);
  return r;
}
