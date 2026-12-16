'use strict';
/* =====================================================================
   LANÇAMENTO RÁPIDO: transforma uma frase em lançamento.
   Ex.: "paguei 3.500 de cimento e areia na fundação, Loja X"
        → valor 3500 · etapa Fundação · Material · Loja X · "Cimento e areia"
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

const tem = (s, kw) => new RegExp('\\b' + kw.replace(/ /g, '\\s+') + (kw.length <= 3 ? '\\b' : '')).test(s);

function interpretarTexto(txt) {
  const orig = txt.trim();
  let resto = ' ' + orig + ' ';                 // as partes reconhecidas vão sendo retiradas daqui
  const s = semAcento(orig);
  const r = {data: hoje(), etapaId: '', tipo: 'material', fornecedor: '', descricao: '', valor: 0, faltou: []};
  let m;

  // 1) DATA: hoje / ontem / anteontem / dia 12 / 12/10
  const hd = new Date();
  if (/\banteontem\b/.test(s)) { hd.setDate(hd.getDate() - 2); r.data = iso(hd); resto = resto.replace(/anteontem/i, ' '); }
  else if (/\bontem\b/.test(s)) { hd.setDate(hd.getDate() - 1); r.data = iso(hd); resto = resto.replace(/ontem/i, ' '); }
  else if ((m = s.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    let y = m[3] ? +m[3] : hd.getFullYear(); if (y < 100) y += 2000;
    const d = new Date(y, +m[2] - 1, +m[1]); if (!isNaN(d)) r.data = iso(d);
    resto = resto.replace(m[0], ' ');
  } else if ((m = s.match(/\bdia\s+(\d{1,2})\b/))) {
    const d = new Date(hd.getFullYear(), hd.getMonth(), +m[1]);
    if (d > new Date()) d.setMonth(d.getMonth() - 1);
    r.data = iso(d); resto = resto.replace(new RegExp('(no\\s+)?dia\\s+' + m[1], 'i'), ' ');
  }
  resto = resto.replace(/\bhoje\b/i, ' ');

  // 2) VALOR: "3.500", "R$ 3.500,00", "3,5 mil", "3 mil e 500", "12k"
  const N = '(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:,\\d{1,2})?)';
  const cands = [];
  const sv = semAcento(resto);            // mesmo tamanho de "resto": as posições batem
  let rx = new RegExp('(r\\$\\s*)?' + N + '\\s*(mil|k)\\b(?:\\s+e\\s+' + N + ')?(\\s*reais)?', 'gi');
  while ((m = rx.exec(sv))) cands.push({txt: m[0], v: parseValor(m[2]) * 1000 + (m[4] ? parseValor(m[4]) : 0), score: 3, i: m.index});
  rx = new RegExp('(r\\$\\s*)?' + N + '(\\s*reais)?', 'gi');
  while ((m = rx.exec(sv))) {
    if (cands.some(c => m.index >= c.i && m.index < c.i + c.txt.length)) continue;
    let score = (m[1] || m[3]) ? 3 : 1;
    if (/(paguei|pagamos|gastei|gastamos|comprei|compramos|custou|deu|valor|foi|por)\s*(r\$)?\s*$/.test(sv.slice(0, m.index))) score += 2;
    cands.push({txt: m[0], v: parseValor(m[2]), score, i: m.index});
  }
  if (cands.length) {
    cands.sort((a, b) => b.score - a.score || b.v - a.v);
    const c = cands[0]; r.valor = c.v;
    resto = resto.slice(0, c.i) + ' ' + resto.slice(c.i + c.txt.length);
  } else r.faltou.push('valor');

  // 3) ETAPA: o nome da etapa vale mais do que um material típico dela
  let melhor = null;
  for (const [id, v] of Object.entries(VOCAB)) {
    if (!etapaPorId(id)) continue;
    let pts = 0, nomeAchado = null;
    for (const n of v.nomes) if (tem(s, n)) { pts += 5; nomeAchado = nomeAchado || n; }
    for (const it of v.itens) if (tem(s, it)) pts += 2;
    if (pts && (!melhor || pts > melhor.pts)) melhor = {id, pts, nomeAchado};
  }
  for (const e of S.etapas) if (!VOCAB[e.id]) {          // etapas criadas pela própria usuária
    const n = semAcento(nomeCurto(e));
    if (n.length > 3 && s.includes(n) && (!melhor || melhor.pts < 5)) melhor = {id: e.id, pts: 5, nomeAchado: n};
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

  // 4) TIPO
  if (PAL_MAO.some(k => tem(s, k))) r.tipo = 'mao';
  else if (PAL_OUTROS.some(k => tem(s, k))) r.tipo = 'outros';

  // 5) FORNECEDOR: depois da última vírgula, ou "Loja X", "Depósito Y", "pro João"
  const partes = orig.split(/\s*[,;]\s*|\s+-\s+/);
  const ultima = partes.length > 1 ? partes[partes.length - 1].trim() : '';
  const ehEtapa = t => Object.values(VOCAB).some(v => v.nomes.some(n => tem(semAcento(t), n)));
  const limpaPrep = t => t.replace(/^(na|no|da|do|com|em|pela|pelo|fornecedor)\s+/i, '').trim();
  if (ultima && !/\d/.test(ultima) && ultima.split(/\s+/).length <= 5 && !ehEtapa(ultima)) {
    r.fornecedor = limpaPrep(ultima);
    resto = resto.replace(ultima, ' ');
  } else {
    // "loja Cor" ou "Loja Cor": a primeira letra do tipo pode ser maiúscula; o nome, sim, precisa começar com maiúscula
    const lojaRx = new RegExp('\\b((?:' + TIPO_LOJA.map(w => '[' + w[0] + w[0].toUpperCase() + ']' + rxAcento(w.slice(1))).join('|') + ')\\s+(?:d[aoe]s?\\s+)?[A-ZÀ-Ú0-9][\\wÀ-ú&\'.]*(?:\\s+[A-ZÀ-Ú0-9][\\wÀ-ú&\'.]*)*)');
    const pessoaRx = /\b(?:pro|pra|para o|para a|ao|à|com o|com a|do|da|no|na)\s+([A-ZÀ-Ú][\wÀ-ú]+(?:\s+[A-ZÀ-Ú][\wÀ-ú]+)*)/;
    if ((m = orig.match(lojaRx)) && !ehEtapa(m[1])) { r.fornecedor = m[1].trim(); resto = resto.replace(m[0], ' '); }
    else if ((m = orig.match(pessoaRx)) && !ehEtapa(m[1])) { r.fornecedor = m[1].trim(); resto = resto.replace(m[0], ' '); }
  }
  if (!r.fornecedor) r.faltou.push('fornecedor');

  // 6) DESCRIÇÃO: o que sobrou, sem verbos e conectivos soltos
  let d = resto
    .replace(/\b(eu\s+)?(paguei|pagamos|pago|gastei|gastamos|comprei|compramos|custou|deu|foi|acertei|acertamos)\b/gi, ' ')
    .replace(/\b(reais|real|r\$)\b/gi, ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(/^(de|do|da|dos|das|em|no|na|com|o|a|e|pra|pro|para)\s+/i, '')
    .replace(/(\s+(de|do|da|em|no|na|com|e|pra|pro|para|por|,))+$/i, '')
    .replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '');
  if (!d) d = r.tipo === 'mao' ? 'Mão de obra' : 'Material';
  r.descricao = d.charAt(0).toUpperCase() + d.slice(1);
  return r;
}
