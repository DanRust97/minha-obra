'use strict';
/* =====================================================================
   CÁLCULOS: previsto, planejado, executado, avanço, saúde da obra,
   projeções, alertas e folha de pagamento (CLT).
   ===================================================================== */

const TIPOS = {
  material: {nome: 'Material',         ic: 'hammer',    cor: 'c-azul'},
  mao:      {nome: 'Mão de obra',      ic: 'hard-hat',  cor: 'c-amar'},
  outros:   {nome: 'Taxas e serviços', ic: 'file-text', cor: 'c-cinza'},
  inicial:  {nome: 'Gasto anterior',   ic: 'archive',   cor: 'c-cinza'},
};

const etapaPorId = id => S.etapas.find(e => e.id === id);
const somaOrcado = () => S.etapas.reduce((a, e) => a + (+e.orcado || 0), 0);
const previsto = () => somaOrcado() + (+S.config.reserva || 0);
const gastoEtapa = id => S.lancamentos.filter(l => l.etapaId === id).reduce((a, l) => a + l.valor, 0);
const executado = () => S.lancamentos.reduce((a, l) => a + l.valor, 0);
const valorPronto = () => S.etapas.reduce((a, e) => a + e.orcado * e.pct / 100, 0);   // "quanto vale" o que já foi construído
const etapasEmAndamento = () => S.etapas.filter(e => e.pct > 0 && e.pct < 100);
const inicioObra = () => S.etapas.reduce((m, e) => e.iniPrev < m ? e.iniPrev : m, S.config.inicio);
const fimObra = () => S.etapas.reduce((m, e) => e.fimPrev > m ? e.fimPrev : m, S.config.fim);

/* Quanto do intervalo [ini, fim] já passou na data d (0 a 1) */
function fracao(d, ini, fim) {
  const a = dt(ini), b = dt(fim); if (!a || !b) return 0;
  b.setDate(b.getDate() + 1);
  if (d <= a) return 0; if (d >= b) return 1;
  return (d - a) / (b - a);
}
/* PLANEJADO até a data d: o valor de cada etapa espalhado por igual entre o início e o fim previstos */
const planejadoAte = d => S.etapas.reduce((a, e) => a + e.orcado * fracao(d, e.iniPrev, e.fimPrev), 0);
/* EXECUTADO até a data d. O gasto anterior ao app (sem datas) é espalhado pelo período previsto da etapa. */
function executadoAte(d) {
  let t = 0;
  for (const l of S.lancamentos) {
    if (l.inicial) {
      const e = etapaPorId(l.etapaId);
      if (!e) { if (dt(l.data) <= d) t += l.valor; continue; }
      const fim = e.fimPrev < l.data ? e.fimPrev : l.data;
      const ini = e.iniPrev < fim ? e.iniPrev : addDias(fim, -30);
      t += l.valor * fracao(d, ini, fim);
    } else if (dt(l.data) <= d) t += l.valor;
  }
  return t;
}
const avancoFisico = () => { const so = somaOrcado(); return so ? valorPronto() / so * 100 : 0; };

/* =====================================================================
   MATERIAL EM ESTOQUE: comprado antes da hora, ainda não usado.
   O gasto conta no total pago, mas fica fora do índice de custo e da projeção
   até a etapa avançar. Ele é liberado na proporção do que a etapa avançou DESDE
   a compra: porcelanato comprado com a etapa em 40% é para os 60% que faltam,
   então com a etapa em 70% metade dele já virou obra.
   ===================================================================== */
function parteEmEstoque(l) {
  if (!l.estoque) return 0;
  const e = etapaPorId(l.etapaId);
  if (!e || e.pct >= 100) return 0;
  const ini = Math.min(99, Math.max(0, +l.pctCompra || 0));
  return Math.min(1, Math.max(0, 1 - (e.pct - ini) / (100 - ini)));
}
const emEstoque = l => l.valor * parteEmEstoque(l);
const estoqueEtapa = id => S.lancamentos.reduce((a, l) => a + (l.etapaId === id ? emEstoque(l) : 0), 0);
const estoqueTotal = () => S.lancamentos.reduce((a, l) => a + emEstoque(l), 0);

/* Custo do que já virou obra: o que saiu do bolso, menos o material parado em estoque,
   mais o que a folha guardou para 13º, férias e rescisão (é custo do trabalho já feito, pago depois). */
const custoDaObraFeita = () => executado() - estoqueTotal() + saldoEquipe().guardado;

/* Etapas em andamento, a principal primeiro (a que ainda tem mais dinheiro para ser executado) */
function etapaAtual() {
  const and = etapasEmAndamento();
  if (and.length) return and.sort((a, b) => b.orcado * (1 - b.pct / 100) - a.orcado * (1 - a.pct / 100));
  const prox = S.etapas.filter(e => e.pct < 100).sort((a, b) => a.iniPrev.localeCompare(b.iniPrev))[0];
  return prox ? [prox] : [];
}

function situacao(e) {
  const h = hoje();
  if (e.pct >= 100) return {t: 'Pronta', c: 'c-verde', ic: 'circle-check'};
  if (e.fimPrev < h) return {t: 'Atrasada', c: 'c-verm', ic: 'clock'};
  if (e.pct > 0) return {t: 'Em andamento', c: 'c-azul', ic: 'hammer'};
  if (e.iniPrev <= h) return {t: 'Deveria ter começado', c: 'c-amar', ic: 'clock'};
  return {t: 'Não começou', c: 'c-cinza', ic: 'calendar'};
}

/* Data em que o cronograma previa ter construído "va" reais de obra.
   Comparar essa data com hoje diz quantos dias a obra está atrasada ou adiantada. */
function dataEquivalente(va) {
  let a = dt(inicioObra()), b = dt(fimObra()); b.setDate(b.getDate() + 1);
  if (va <= 0) return a;
  if (va >= planejadoAte(b)) return b;
  for (let k = 0; k < 40; k++) {
    const m = new Date((a.getTime() + b.getTime()) / 2);
    if (planejadoAte(m) < va) a = m; else b = m;
  }
  return b;
}

/* =====================================================================
   SAÚDE DA OBRA: semáforo com dois índices simples
   · Prazo: quantos dias a obra está atrás (ou à frente) do cronograma
   · Custo: para cada R$ 1 de obra construída, quanto saiu do bolso
   ===================================================================== */
function saude() {
  const h = new Date(), so = somaOrcado(), vp = planejadoAte(h), va = valorPronto(), cr = executado();
  const estoque = estoqueTotal(), guardado = saldoEquipe().guardado, feito = cr - estoque + guardado;
  const pct = v => so ? v / so * 100 : 0;
  const r = {so, vp, va, cr, estoque, guardado, feito, fisico: pct(va), financeiro: pct(cr), usado: pct(feito), planejadoPct: pct(vp)};
  const terminado = va >= so - 1;
  const cedo = vp < so * 0.03 && va < so * 0.03;

  // PRAZO
  if (cedo) r.prazo = {c: 'c-cinza', titulo: 'Começando', v: '—', d: 'Cedo para medir'};
  else if (terminado) r.prazo = {c: 'c-verde', titulo: 'Concluída', v: 'Pronta', d: 'Obra terminada'};
  else {
    const eq = dataEquivalente(va);
    r.atraso = Math.round((h - eq) / 864e5);
    r.fimProjetado = dt(addDias(fimObra(), Math.max(r.atraso, -60)));
    if (r.atraso > 30) r.prazo = {c: 'c-verm', titulo: 'Atrasada', v: `${r.atraso} dias`, d: 'atrás do cronograma'};
    else if (r.atraso > 10) r.prazo = {c: 'c-amar', titulo: 'Um pouco atrasada', v: `${r.atraso} dias`, d: 'atrás do cronograma'};
    else if (r.atraso < -10) r.prazo = {c: 'c-verde', titulo: 'Adiantada', v: `${-r.atraso} dias`, d: 'à frente do cronograma'};
    else r.prazo = {c: 'c-verde', titulo: 'Em dia', v: 'Em dia', d: 'seguindo o cronograma'};
  }

  // CUSTO
  if (va < so * 0.03) r.custo = {c: 'c-cinza', titulo: 'Começando', v: '—', d: 'Cedo para medir'};
  else {
    r.porReal = feito / va;
    r.custoFinal = r.porReal * so;
    const v = 'R$ ' + fmtNum(r.porReal);
    if (r.porReal > 1.10) r.custo = {c: 'c-verm', titulo: 'Gastando demais', v, d: 'para cada R$ 1,00 previsto'};
    else if (r.porReal > 1.03) r.custo = {c: 'c-amar', titulo: 'Atenção ao custo', v, d: 'para cada R$ 1,00 previsto'};
    else r.custo = {c: 'c-verde', titulo: 'Custo sob controle', v, d: 'para cada R$ 1,00 previsto'};
  }

  // GERAL: vale a pior das duas luzes
  const ordem = ['c-verm', 'c-amar', 'c-verde', 'c-cinza'];
  const pior = [r.prazo.c, r.custo.c].sort((a, b) => ordem.indexOf(a) - ordem.indexOf(b))[0];
  r.geral = {
    'c-verm': {c: 'c-verm', ic: 'triangle-alert', t: 'Cuidado', f: 'A obra precisa de atenção agora.'},
    'c-amar': {c: 'c-amar', ic: 'triangle-alert', t: 'Atenção', f: 'Tem algo saindo do plano. Veja abaixo.'},
    'c-verde': {c: 'c-verde', ic: 'circle-check', t: 'Tudo certo', f: 'A obra está dentro do plano.'},
    'c-cinza': {c: 'c-cinza', ic: 'gauge', t: 'Começando', f: 'Os indicadores aparecem com o avanço da obra.'},
  }[pior];
  return r;
}

/* Alerta de cada etapa: vermelho se passou do orçamento (conta tudo o que foi pago),
   amarelo se o dinheiro corre na frente do avanço (sem o material que ainda está em estoque) */
function avaliarEtapa(orcado, gasto, pct, estoque = 0) {
  if (!(orcado > 0)) return null;
  const pago = gasto / orcado * 100, usado = (gasto - estoque) / orcado * 100;
  if (pago > 100) return {c: 'c-verm', texto: `passou ${fmtPct(pago - 100)} do orçamento (${brl(gasto - orcado)} a mais)`};
  // Só avisa a partir de 30% do dinheiro usado: no começo de uma etapa é normal comprar o material antes.
  if (usado >= 30 && usado > pct + 20) return {c: 'c-amar', texto: `já usou ${fmtPct(usado)} do dinheiro e só ${pct}% está pronto`};
  return null;
}
const avaliar = e => avaliarEtapa(e.orcado, gastoEtapa(e.id), e.pct, estoqueEtapa(e.id));

function alertas() {
  const out = [], so = somaOrcado();
  for (const e of S.etapas) {
    const a = avaliar(e);
    if (a) out.push({c: a.c, ic: a.c === 'c-verm' ? 'triangle-alert' : 'trending-up', txt: `<b>${esc(nomeCurto(e))}</b> ${a.texto}`, acao: `abrirEtapa('${e.id}')`});
  }
  for (const e of S.etapas) {
    const s = situacao(e);
    if (s.t === 'Atrasada') out.push({c: 'c-amar', ic: 'clock', txt: `<b>${esc(nomeCurto(e))}</b> deveria ter terminado em ${fmtData(e.fimPrev)} e está em ${e.pct}%`, acao: `abrirEtapa('${e.id}')`});
    else if (s.t === 'Deveria ter começado') out.push({c: 'c-amar', ic: 'calendar', txt: `<b>${esc(nomeCurto(e))}</b> estava prevista para começar em ${fmtData(e.iniPrev)}`, acao: `abrirEtapa('${e.id}')`});
  }
  const ex = executado();
  if (ex > so && ex <= previsto()) out.push({c: 'c-amar', ic: 'wallet', txt: `A reserva para imprevistos já está sendo usada: ${brl(ex - so)} de ${brl(S.config.reserva)}.`});
  if (ex > previsto()) out.push({c: 'c-verm', ic: 'triangle-alert', txt: `O gasto passou do orçamento total (${brl(previsto())}).`});
  const semNota = S.lancamentos.filter(l => !l.anexo && !l.inicial && !l.folhaId && !l.pgtoEquipeId).length;
  if (semNota) out.push({c: 'c-azul', ic: 'receipt-text', txt: `${semNota} gasto(s) sem foto da nota fiscal.`, acao: `irNotas('sem')`});
  if (S.lancamentos.some(l => l.inicial) && !S.config.inicialConferido) out.push({c: 'c-azul', ic: 'info', txt: `O gasto de ${brl(S.config.inicialTotal)} antes do app é uma estimativa. Confira e ajuste.`, acao: `ir('config')`});
  const ordem = {'c-verm': 0, 'c-amar': 1, 'c-azul': 2};
  return out.sort((a, b) => ordem[a.c] - ordem[b.c]);
}

const backupAtrasado = () => !S.ultimoBackup || (Date.now() - new Date(S.ultimoBackup)) > 7 * 864e5;

/* =====================================================================
   FOLHA DE PAGAMENTO (carteira assinada)
   ===================================================================== */
const centavos = v => Math.round(v * 100) / 100;
function calcFolha(equipe = S.equipe, enc = S.encargos) {
  const sal = equipe.reduce((a, f) => a + (+f.salario || 0), 0);
  const ben = equipe.reduce((a, f) => a + (+f.beneficios || 0), 0);
  const pInss = (enc.inss + enc.rat + enc.terceiros) / 100;
  const inss = sal * pInss, fgts = sal * enc.fgts / 100;
  const decimo = sal * enc.decimo / 100, ferias = sal * enc.ferias / 100;
  const incid = (decimo + ferias) * (pInss + enc.fgts / 100);     // INSS e FGTS também incidem sobre 13º e férias
  const multa = sal * enc.multa / 100;                            // 40% do FGTS, pago na demissão sem justa causa
  const caixa = sal + ben + inss + fgts;                          // sai do bolso todo mês
  const provisao = decimo + ferias + incid + multa;               // fica guardado para pagar depois
  return {sal, ben, inss, fgts, decimo, ferias, incid, multa, caixa, provisao, total: caixa + provisao};
}
const provisaoDe = f => (f.decimo || 0) + (f.ferias || 0) + (f.incid || 0) + (f.multa || 0);
/* Folhas da versão 2 do app lançaram tudo como gasto, inclusive o que era provisão.
   A partir da versão 3, a folha só lança o que sai do bolso no mês e guarda o resto. */
const guardaProvisao = f => f.provisao === 'reserva';
const lancadoDe = f => guardaProvisao(f) ? f.total - provisaoDe(f) : f.total;

/* Saldo guardado para 13º, férias e rescisão.
   · jaLancado: provisões das folhas antigas, que já entraram como gasto
   · guardado: provisões das folhas novas, que ainda não entraram como gasto
   Cada pagamento consome primeiro o que já foi lançado (para não contar duas vezes) e depois o guardado. */
function saldoEquipe() {
  const pg = S.pagtosEquipe || [];
  const soma = (lista, fn) => lista.reduce((a, x) => a + (fn(x) || 0), 0);
  const jaLancado = Math.max(0, soma(S.folhas.filter(f => !guardaProvisao(f)), provisaoDe) - soma(pg, p => p.doLancado));
  const guardado = Math.max(0, soma(S.folhas.filter(guardaProvisao), provisaoDe) - soma(pg, p => p.doGuardado));
  return {jaLancado, guardado, total: jaLancado + guardado};
}
function dividirPagamento(valor) {
  const s = saldoEquipe();
  const doLancado = centavos(Math.min(valor, s.jaLancado));
  const doGuardado = centavos(Math.min(valor - doLancado, s.guardado));
  return {doLancado, doGuardado, extra: centavos(valor - doLancado - doGuardado), gasto: centavos(valor - doLancado)};
}

/* Lança um valor de mão de obra da equipe dividido entre as etapas em que ela trabalhou
   (proporcional ao que falta de cada uma). Devolve os ids dos gastos criados. */
function lancarMaoDeObra(valor, data, etapaIds, descricao, extra) {
  const alvo = etapaIds.map(etapaPorId).filter(Boolean);
  if (!alvo.length || !(valor > 0)) return [];
  const pesos = alvo.map(e => Math.max(1, e.orcado * (1 - e.pct / 100)));
  const somaP = pesos.reduce((a, b) => a + b, 0);
  let resto = centavos(valor); const ids = [];
  alvo.forEach((e, i) => {
    const v = i === alvo.length - 1 ? centavos(resto) : centavos(valor * pesos[i] / somaP);
    resto -= v;
    const id = uid(); ids.push(id);
    S.lancamentos.push({id, data, etapaId: e.id, tipo: 'mao', fornecedor: 'Equipe própria (CLT)',
      descricao: descricao + (alvo.length > 1 ? ` · parte de ${nomeCurto(e)}` : ''), valor: v, anexo: null, ...extra});
  });
  return ids;
}
/* Folha do mês: entra como gasto só o que sai do bolso agora (salários, benefícios, INSS e FGTS).
   13º, férias, encargos sobre eles e multa do FGTS ficam guardados até o pagamento de verdade. */
function registrarFolha(mes, dataPgto, etapaIds) {
  const f = calcFolha(), fid = uid();
  const lancIds = lancarMaoDeObra(f.caixa, dataPgto, etapaIds, `Folha ${fmtMes(mes)}: salários, INSS e FGTS`, {folhaId: fid});
  S.folhas.push({id: fid, mes, dataPgto, ...f, pessoas: S.equipe.length, lancIds, provisao: 'reserva'});
}
const TIPOS_PGTO = {decimo: '13º salário', ferias: 'Férias', rescisao: 'Rescisão'};
/* Pagamento real de 13º, férias ou rescisão: sai do saldo guardado.
   Só vira gasto novo a parte que ainda não tinha sido lançada como gasto. */
function registrarPagamentoEquipe(tipo, valor, data, etapaIds, obs) {
  const d = dividirPagamento(valor), pid = uid();
  const lancIds = lancarMaoDeObra(d.gasto, data, etapaIds, `Pagamento de ${TIPOS_PGTO[tipo] || tipo}` + (obs ? ` (${obs})` : ''), {pgtoEquipeId: pid});
  S.pagtosEquipe.push({id: pid, tipo, data, valor: centavos(valor), obs: obs || '', ...d, lancIds});
}
