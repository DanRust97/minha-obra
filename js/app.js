'use strict';
/* =====================================================================
   INTERFACE: telas, formulários, primeiro acesso, backup e Excel.
   ===================================================================== */

let viewAtual = 'inicio', diaRender = '';
const charts = {};
const ABA_DE = {diario: 'mais', notas: 'mais', orcamentos: 'mais', folha: 'mais', graficos: 'mais', backup: 'mais', config: 'mais', ajuda: 'mais'};
const ehIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalado = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

/* aviso passageiro; com "acao" ganha um botão (ex.: Desfazer) e fica mais tempo na tela */
function toast(msg, ms = 2800, acao) {
  $$('.toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status');
  const txt = document.createElement('span'); txt.textContent = msg; t.appendChild(txt);
  if (acao) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = acao.txt;
    b.onclick = () => { t.remove(); acao.fn(); };
    t.appendChild(b); ms = Math.max(ms, 6000);
  }
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}
/* trava o botão enquanto grava: dois toques seguidos em Salvar não duplicam nada */
async function gravar(btn, fn) {
  if (btn && btn.disabled) return;
  if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
  try { await fn(); }
  catch (e) { console.error(e); toast('Não deu para salvar. Tente de novo.'); }
  finally { if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); } }
}
const tela = v => $('#v-' + v);
const voltar = (para = 'mais', txt = 'Mais') => `<button class="voltar" onclick="ir('${para}')">${ic('chevron-left')}${txt}</button>`;
const titulo = (t, sub = '', dir = '') => `<div class="lt"><div><h1>${t}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${dir}</div>`;
const segOn = (id, el) => { $$('#' + id + ' button').forEach(b => b.classList.remove('on')); el.classList.add('on'); };
/* botões fixos no rodapé da folha de baixo: Cancelar e o principal (que trava enquanto grava) */
const rodape = (acao, txt, cancelar = 'Cancelar') => `<div class="rodape"><button class="btn sec" onclick="cancelarSheet()">${cancelar}</button><button class="btn principal" onclick="gravar(this,()=>${acao})">${txt}</button></div>`;
const rodapeFechar = () => `<div class="rodape"><button class="btn sec" onclick="fecharSheet()">Fechar</button></div>`;
function opcoesEtapa(sel, vazio) {
  return (vazio !== undefined ? `<option value="">${vazio}</option>` : '') +
    S.etapas.map(e => `<option value="${e.id}" ${e.id === sel ? 'selected' : ''}>${esc(e.nome)}</option>`).join('');
}
const mesesComGasto = () => [...new Set(S.lancamentos.map(l => l.data.slice(0, 7)))].sort().reverse();
const opcoesMes = sel => '<option value="">Todos os meses</option>' + mesesComGasto().map(m => `<option value="${m}" ${m === sel ? 'selected' : ''}>${fmtMes(m)}</option>`).join('');
async function carregarMiniaturas(raiz) {
  for (const el of $$('[data-arq]', raiz)) { const u = await urlArquivo(el.dataset.arq); if (u) el.style.backgroundImage = `url("${u}")`; }
}
const mb = n => (n / 1024 / 1024).toLocaleString('pt-BR', {maximumFractionDigits: 1}) + ' MB';
const checklistEtapas = (cls, marcadas) => `<div class="card" style="padding:2px 14px">${S.etapas.filter(e => e.pct < 100).map(e =>
  `<label class="checa"><input type="checkbox" value="${e.id}" class="${cls}" ${marcadas.includes(e.id) ? 'checked' : ''}><span style="flex:1">${esc(e.nome)}</span><span class="muted small">${e.pct}%</span></label>`).join('')}</div>`;
/* barra de gasto: a parte que já virou obra + a parte em estoque (mais clara) */
function barraGasto(total, estoque, base, cor, fina) {
  const p = v => base ? Math.max(0, Math.min(100, v / base * 100)) : 0, a = p(total - estoque), b = Math.min(100 - a, p(estoque));
  return `<div class="barra ${fina ? 'fina' : ''}"><i style="width:${a}%;background:${cor}"></i>${b > 0 ? `<i class="est" style="width:${b}%;background:${cor}"></i>` : ''}</div>`;
}

/* =====================================================================
   NAVEGAÇÃO
   ===================================================================== */
function ir(v) {
  viewAtual = v;
  $$('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
  const aba = ABA_DE[v] || v;
  $$('nav.abas button[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === aba));
  window.scrollTo(0, 0);
  render();
}
function render() {
  if (!S || !S.configurado) return;
  diaRender = hoje();
  ({inicio: renderInicio, etapas: renderEtapas, gastos: renderGastos, mais: renderMais, diario: renderDiario, notas: renderNotas,
    orcamentos: renderCotacoes, folha: renderFolha, graficos: renderGraficos, backup: renderBackup, config: renderConfig, ajuda: renderAjuda}[viewAtual] || renderInicio)();
}

/* =====================================================================
   INÍCIO: o painel que se entende em 5 segundos
   ===================================================================== */
// valor curto para os cartões: "R$" e "mil" pequenos, o número grande
function brlKpi(v) {
  const a = Math.abs(v || 0);
  if (a >= 1e6) return `<small>R$&#8239;</small>${(v / 1e6).toLocaleString('pt-BR', {maximumFractionDigits: 2})}<small> mi</small>`;
  if (a >= 1e3) return `<small>R$&#8239;</small>${Math.round(v / 1e3).toLocaleString('pt-BR')}<small> mil</small>`;
  return `<small>R$&#8239;</small>${Math.round(v || 0)}`;
}
const kpi = (lab, cor, v, sub) => `<div class="kpi" style="--k:${cor}"><div class="lab">${lab}</div><div class="v num">${v}</div><div class="s">${sub}</div></div>`;

/* A frase principal da saúde da obra: só a mensagem mais importante, para não repetir a mesma coisa em várias caixas */
function fraseSaude(s) {
  if (s.geral.c === 'c-cinza') return s.geral.f;
  if (s.custoFinal > previsto() + 1) return 'Se continuar neste ritmo, a obra vai <b>passar do orçamento</b>.';
  if (s.usado - s.fisico > 3) return `O dinheiro está indo mais rápido que a obra: já foi usado <b>${fmtPct(s.usado)}</b> do dinheiro das etapas e só <b>${fmtPct(s.fisico)}</b> da casa está pronta.`;
  if (s.custo.c === 'c-verm') return 'Cada parte da obra está saindo <b>bem mais cara</b> que o previsto.';
  if (s.atraso > 10) return `A obra está <b>${s.atraso} dias atrás</b> do cronograma.`;
  if (s.custoFinal > s.so + 1) return 'Se continuar neste ritmo, vai precisar usar <b>parte da reserva</b>.';
  if (s.atraso < -10) return 'A obra está adiantada e dentro do orçamento.';
  return 'A obra está dentro do plano.';
}
let textoRapido = '', rapidoPendente = false;   // o texto do Lançar rápido sobrevive a sair e voltar ao app
function renderInicio() {
  const s = saude(), h = new Date(), at = etapaAtual(), al = alertas(), dif = s.usado - s.fisico;
  let html = '';
  if (S.temExemplo) html += `<div class="faixa c-azul" style="margin-top:8px"><b>Esta é uma obra de exemplo.</b> Explore à vontade. Quando quiser, apague e configure a sua.
      <div style="margin-top:10px"><button class="btn sm escuro" onclick="sairDoExemplo()">Apagar exemplo e configurar a minha</button></div></div>`;
  else if (backupAtrasado()) html += `<div class="faixa c-amar row" style="margin-top:8px;cursor:pointer" onclick="ir('backup')">${ic('hard-drive-download')}<div class="small"><b>${S.ultimoBackup ? 'Hora do backup da semana.' : 'Faça seu primeiro backup.'}</b> Os dados ficam só neste iPhone. Toque aqui.</div></div>`;

  html += titulo(esc(S.config.nome), h.toLocaleDateString('pt-BR', {weekday: 'long', day: 'numeric', month: 'long'}) + (at.length ? ' · Agora: ' + esc(nomeCurto(at[0])) : ''));

  // 1. Saúde da obra: semáforo, a mensagem principal, prazo e custo, previsão. Tudo num bloco.
  const prev = previsto();
  html += `<div class="card saude ${s.geral.c}">
    <div class="topo"><div class="luz">${ic(s.geral.ic)}</div><div><div class="estado">${s.geral.t}</div><div class="frase">${fraseSaude(s)}</div></div></div>
    <div class="indices">
      <button class="indice ${s.prazo.c}" onclick="explicar('prazo')"><div class="lab">${ic('clock', 'sm')} Prazo</div><div class="v num">${s.prazo.v}</div><div class="d">${s.prazo.d}</div></button>
      <button class="indice ${s.custo.c}" onclick="explicar('custo')"><div class="lab">${ic('banknote', 'sm')} Custo</div><div class="v num">${s.custo.v}</div><div class="d">${s.custo.d}</div></button>
    </div>
    ${s.custoFinal ? `<div class="previsao">
      <div><div class="lab">Custo final previsto</div><div class="v num" style="color:${s.custoFinal > prev + 1 ? 'var(--verm)' : 'var(--ink)'}">${brlCurto(s.custoFinal)}</div><div class="s">orçamento ${brlCurto(prev)}</div></div>
      <div><div class="lab">Término previsto</div><div class="v num">${fmtMesCurto(s.fimProjetado || dt(fimObra()))}</div><div class="s">combinado ${fmtMesCurto(dt(S.config.fim))}</div></div></div>`
    : `<div class="previsao" style="display:block"><div class="s">A previsão de custo final e de término aparece quando a obra passar de 3% construída.</div></div>`}
    ${s.estoque > 0.5 ? `<button class="nota-estoque" onclick="explicar('custo')">${ic('package')}<span><b>${brl(s.estoque)}</b> de material em estoque. Fica fora da conta de custo até ser usado.</span></button>` : ''}
  </div>`;

  // 2. Lançamento rápido, logo no alto
  html += `<div class="card rapido"><h2>Lançar rápido</h2>
    <div class="muted small">Escreva ou toque no ${ic('mic', 'sm')} do teclado e fale. Ex.: <i>"paguei 1.200 de tinta na pintura, Loja Cor"</i></div>
    <input class="in" id="q-texto" style="margin-top:10px" placeholder="O que você pagou?" enterkeyhint="done" autocomplete="off" value="${esc(textoRapido)}" oninput="textoRapido=this.value" onkeydown="if(event.key==='Enter')lancarRapido()">
    <button class="btn bloco" onclick="lancarRapido()">${ic('sparkles')} Preencher lançamento</button></div>`;

  // 3. Obra × dinheiro: previsto, planejado, executado e as duas barras
  html += `<div class="card"><h2>Obra × dinheiro</h2><div class="grid3" style="margin-top:10px">
      ${kpi('Previsto', 'var(--cinza)', brlKpi(prev), 'orçamento total')}
      ${kpi('Planejado', 'var(--azul)', brlKpi(s.vp), 'até hoje')}
      ${kpi('Executado', 'var(--acento)', brlKpi(s.cr), 'gasto real')}</div>
    <div class="duo" style="margin-top:14px">
      <div><div class="row between"><span>${ic('hard-hat', 'sm')} Construído</span><b>${fmtPct(s.fisico)}</b></div>
        <div class="barra"><i style="width:${Math.min(100, s.fisico)}%;background:var(--verde)"></i><span class="marca" style="left:calc(${Math.min(100, s.planejadoPct)}% - 1px)"></span></div></div>
      <div><div class="row between"><span>${ic('wallet', 'sm')} Gasto</span><b>${fmtPct(s.financeiro)}</b></div>
        ${barraGasto(s.cr, s.estoque, s.so, dif > 3 ? 'var(--verm)' : 'var(--acento)')}
        ${s.estoque > 0.5 ? `<div class="tiny muted" style="margin-top:4px">A parte listrada é material em estoque (${brl(s.estoque)}).</div>` : ''}</div></div>
    <div class="small muted" style="margin-top:10px"><span class="ponto" style="background:var(--azul);border-radius:2px;width:4px;height:12px"></span>
      A risca azul é onde a obra deveria estar hoje: <b>${fmtPct(s.planejadoPct)}</b> construída.</div>
    <details style="margin-top:4px"><summary class="link small">O que é cada número?</summary><div class="defs">
      <div><b>Previsto</b> é o orçamento inicial da obra inteira, com a reserva. É o teto.</div>
      <div><b>Planejado</b> é o cronograma em dinheiro: quanto <i>deveria</i> ter sido gasto até hoje, se tudo seguisse o plano.</div>
      <div><b>Executado</b> é tudo o que foi realmente pago, inclusive material em estoque.</div></div></details></div>`;

  // 4. Etapas em andamento
  if (at.length) html += `<div class="sec-t">Etapas em andamento</div><div class="lista">${at.slice(0, 4).map(liEtapa).join('')}</div>`;

  // 5. Alertas
  html += `<div class="sec-t">Alertas</div><div class="card" style="padding:2px 14px">` + (al.length
    ? al.map(a => `<div class="alerta ${a.c}" ${a.acao ? `onclick="${a.acao}" style="cursor:pointer"` : ''}>${ic(a.ic)}<div>${a.txt}</div></div>`).join('')
    : `<div class="alerta c-verde">${ic('circle-check')}<div>Nenhum alerta. Tudo dentro do esperado.</div></div>`) + '</div>';

  // 6. Curva S
  html += `<div class="card"><div class="row between"><h2>Curva S</h2><button class="link small" onclick="ir('graficos')">Mais gráficos</button></div>
    <div class="small muted" style="margin-bottom:8px">Dinheiro acumulado: <b style="color:var(--azul)">planejado</b> × <b style="color:var(--acento)">executado</b>. Se a linha laranja passa da azul, está gastando antes do previsto.</div>
    <div class="chartbox"><canvas id="c-mini" role="img" aria-label="Curva S"></canvas></div></div>`;

  // 7. Diário
  const ult = [...S.diario].sort((a, b) => b.data.localeCompare(a.data))[0];
  html += `<div class="sec-t">Diário de obra</div>` + (ult
    ? `<div class="diario-item" onclick="ir('diario')" style="cursor:pointer">${ult.fotos.length ? `<div class="fotos"><div data-arq="${ult.fotos[0].id}"></div></div>` : ''}<div class="txt"><b>${fmtData(ult.data)}</b><div class="small" style="margin-top:4px">${esc(ult.texto)}</div></div></div>`
    : `<div class="card row" style="cursor:pointer" onclick="editarDiario()"><div class="li" style="padding:0;flex:1"><div class="ico c-verde">${ic('camera')}</div><div class="mid"><div class="t">Registrar o dia</div><div class="s">Foto + comentário do avanço</div></div>${ic('chevron-right', 'chev')}</div></div>`);

  tela('inicio').innerHTML = html;
  graficoCurva('c-mini', true);
  carregarMiniaturas(tela('inicio'));
}
const fmtMesCurto = d => MESES[d.getMonth()] + '/' + d.getFullYear();

function liEtapa(e) {
  const g = gastoEtapa(e.id), est = estoqueEtapa(e.id), usado = e.orcado ? g / e.orcado * 100 : 0, a = avaliar(e);
  const corG = a ? (a.c === 'c-verm' ? 'var(--verm)' : 'var(--amar)') : 'var(--acento)';
  const linha = (lab, barra, txt) => `<div class="row" style="gap:8px;margin-top:5px"><span class="tiny muted" style="width:52px">${lab}</span><div style="flex:1">${barra}</div><b class="tiny num" style="width:40px;text-align:right">${txt}</b></div>`;
  return `<div class="li" onclick="editarEtapa('${e.id}')"><div class="mid"><div class="row between"><span class="t">${esc(nomeCurto(e))}</span>${a ? `<span class="pill ${a.c}" aria-label="Atenção">${ic('triangle-alert', 'sm')}</span>` : ''}</div>
    ${linha('Pronto', `<div class="barra fina"><i style="width:${Math.min(100, e.pct)}%;background:var(--verde)"></i></div>`, e.pct + '%')}${linha('Gasto', barraGasto(g, est, e.orcado, corG, true), fmtPct(usado))}</div>${ic('chevron-right', 'chev')}</div>`;
}

function explicar(tipo) {
  const s = saude();
  if (tipo === 'prazo') abrirSheet(`<h2>${ic('clock')} Prazo</h2>
    <p>Compara o que <b>já foi construído</b> com o que o cronograma dizia que estaria pronto hoje.</p>
    <div class="card"><div class="row between"><span>Construído hoje</span><b class="num">${fmtPct(s.fisico)}</b></div>
      <div class="row between" style="margin-top:6px"><span>Deveria estar</span><b class="num">${fmtPct(s.planejadoPct)}</b></div>
      ${s.atraso !== undefined ? `<div class="row between" style="margin-top:6px"><span>${s.atraso >= 0 ? 'Atraso' : 'Adiantamento'}</span><b class="num">${Math.abs(s.atraso)} dias</b></div>` : ''}</div>
    <p class="small muted"><b>Como ler:</b> verde = em dia ou adiantada; amarelo = de 10 a 30 dias atrás; vermelho = mais de 30 dias atrás.
    Os dias são calculados assim: "em que data o cronograma previa ter construído o que existe hoje?". A diferença até hoje é o atraso.</p>
    <p class="small muted">Para melhorar: confira se o % de cada etapa está atualizado e converse com a equipe sobre o que está travando.</p>` + rodapeFechar());
  else abrirSheet(`<h2>${ic('banknote')} Custo</h2>
    <p>Mostra <b>quanto está custando cada R$ 1,00 de obra construída</b>, pelo valor previsto de cada etapa.</p>
    <div class="card"><div class="row between"><span>Valor do que já está pronto</span><b class="num">${brl(s.va)}</b></div>
      <div class="row between" style="margin-top:6px"><span>Pago até hoje</span><b class="num">${brl(s.cr)}</b></div>
      ${s.estoque > 0.5 ? `<div class="row between" style="margin-top:6px"><span>− Material em estoque (ainda não usado)</span><b class="num">${brl(s.estoque)}</b></div>` : ''}
      ${s.guardado > 0.5 ? `<div class="row between" style="margin-top:6px"><span>+ Guardado para 13º, férias e rescisão</span><b class="num">${brl(s.guardado)}</b></div>` : ''}
      ${s.estoque > 0.5 || s.guardado > 0.5 ? `<div class="row between" style="margin-top:6px"><span>= Custo do que já foi feito</span><b class="num">${brl(s.feito)}</b></div>` : ''}
      ${s.porReal ? `<div class="row between" style="margin-top:6px;padding-top:6px;border-top:1px solid var(--line)"><span>Para cada R$ 1,00</span><b class="num">R$ ${fmtNum(s.porReal)}</b></div>` : ''}</div>
    <p class="small muted"><b>Como ler:</b> até R$ 1,03 = verde; até R$ 1,10 = amarelo; acima disso = vermelho.
    Ex.: R$ 1,12 quer dizer que cada parte da obra está saindo 12% mais cara que o previsto.</p>
    <p class="small muted"><b>Material comprado antes da hora</b> (ex.: porcelanato guardado para depois): ao lançar o gasto, marque <b>"Material comprado antes, ainda não usado"</b>.
    Ele fica fora desta conta e da previsão, e vai entrando aos poucos, conforme a etapa avança. O total pago continua contando tudo.</p>` + rodapeFechar());
}

/* =====================================================================
   ETAPAS: as em andamento ou atrasadas ganham a barra de arrastar;
   as prontas e as que não começaram viram uma linha (toque abre o detalhe)
   ===================================================================== */
let filtroE = 'todas';
const etapaAtrasada = e => ['Atrasada', 'Deveria ter começado'].includes(situacao(e).t);
const etapaAtiva = e => (e.pct > 0 && e.pct < 100) || etapaAtrasada(e);
function renderEtapas() {
  const so = somaOrcado(), prontas = S.etapas.filter(e => e.pct >= 100).length;
  const lista = S.etapas.filter(e => filtroE === 'todas' || (filtroE === 'andamento' && e.pct > 0 && e.pct < 100) || (filtroE === 'atrasadas' && etapaAtrasada(e)) || (filtroE === 'prontas' && e.pct >= 100));
  let html = titulo('Etapas', `${prontas} de ${S.etapas.length} prontas · ${fmtPct(avancoFisico())} da obra`, `<button class="btn sm sec" onclick="editarEtapa()">${ic('plus', 'sm')} Etapa</button>`);
  html += `<div class="chips" style="margin-bottom:4px">${[['todas', 'Todas'], ['andamento', 'Em andamento'], ['atrasadas', 'Atrasadas'], ['prontas', 'Prontas']]
    .map(([k, n]) => `<button class="chip ${filtroE === k ? 'on' : ''}" onclick="filtroE='${k}';renderEtapas()">${n}</button>`).join('')}</div>`;
  const ativas = lista.filter(etapaAtiva), proximas = lista.filter(e => !etapaAtiva(e) && e.pct < 100), feitas = lista.filter(e => e.pct >= 100);
  if (ativas.length) html += `<div class="sec-t">Em andamento ou atrasadas · ${ativas.length}</div>
    <div class="small muted" style="margin:0 6px 8px">Arraste a barra <b>Pronto</b> para dizer quanto da etapa está feito.</div>` + ativas.map(cardEtapa).join('');
  if (proximas.length) html += `<div class="sec-t">Ainda não começaram · ${proximas.length}</div><div class="lista">${proximas.map(linhaEtapa).join('')}</div>`;
  if (feitas.length) html += `<div class="sec-t">Prontas · ${feitas.length}</div><div class="lista">${feitas.map(linhaEtapa).join('')}</div>`;
  if (!lista.length) html += `<div class="vazio">${ic('list-checks')}<div>Nenhuma etapa aqui.</div></div>`;
  html += `<div class="faixa c-cinza small" style="margin-top:14px">Toque numa etapa para mudar valor, datas e o quanto está pronto.
    <div style="margin-top:6px">Etapas ${brl(so)} + reserva ${brl(S.config.reserva)} = <b>${brl(previsto())}</b>${Math.abs(previsto() - S.config.orcamento) > 1 ? ` <span class="pill c-amar">orçamento informado: ${brl(S.config.orcamento)}</span>` : ''}</div></div>`;
  tela('etapas').innerHTML = html;
}
function cardEtapa(e) {
  const g = gastoEtapa(e.id), est = estoqueEtapa(e.id), s = situacao(e), usado = e.orcado ? g / e.orcado * 100 : 0;
  const a = avaliar(e), corG = a ? (a.c === 'c-verm' ? 'var(--verm)' : 'var(--amar)') : 'var(--acento)';
  return `<div class="etapa" id="et-${e.id}">
    <div class="cab" onclick="editarEtapa('${e.id}')"><div class="nome">${esc(e.nome)}</div><span class="pill ${s.c}">${ic(s.ic, 'sm')} ${s.t}</span></div>
    <div class="meta">Previsto <b>${brl(e.orcado)}</b> · Gasto <b ${usado > 100 ? 'style="color:var(--verm)"' : ''}>${brl(g)}</b>${est > 0.5 ? ` · em estoque <b>${brl(est)}</b>` : ''}</div>
    <div class="duo">
      <div><div class="row between small" style="margin-bottom:0"><span>${ic('hard-hat', 'sm')} Pronto</span><b id="pv-${e.id}">${e.pct}%</b></div>
        <input type="range" min="0" max="100" step="5" value="${e.pct}" aria-label="Quanto de ${esc(nomeCurto(e))} está pronto" oninput="$('#pv-${e.id}').textContent=this.value+'%'" onchange="mudarPct('${e.id}',this.value)"></div>
      <div><div class="row between small"><span>${ic('wallet', 'sm')} Dinheiro usado</span><b>${fmtPct(usado)}</b></div>${barraGasto(g, est, e.orcado, corG, true)}</div>
    </div>
    ${a ? `<div class="small" style="margin-top:8px;color:${corG}">${ic('triangle-alert', 'sm')} ${a.texto}</div>` : ''}
    <div class="meta">${ic('calendar', 'sm')} Previsto ${fmtData(e.iniPrev)} → ${fmtData(e.fimPrev)}${e.iniReal ? ` · começou ${fmtData(e.iniReal)}` : ''}</div>
  </div>`;
}
function linhaEtapa(e) {
  const s = situacao(e), g = gastoEtapa(e.id), a = avaliar(e);
  const sub = e.pct >= 100 ? `Pronta${e.fimReal ? ' em ' + fmtData(e.fimReal) : ''} · gasto ${brl(g)} de ${brl(e.orcado)}` : `Começa em ${fmtData(e.iniPrev)} · previsto ${brl(e.orcado)}`;
  return `<div class="li" onclick="editarEtapa('${e.id}')"><div class="ico ${s.c}">${ic(s.ic)}</div>
    <div class="mid"><div class="t">${esc(nomeCurto(e))}</div><div class="s quebra">${sub}</div></div>
    ${a ? `<span class="pill ${a.c}" aria-label="Atenção">${ic('triangle-alert', 'sm')}</span>` : ''}${ic('chevron-right', 'chev')}</div>`;
}
function aplicarPct(e, pct) {
  e.pct = pct;
  if (pct > 0 && !e.iniReal) e.iniReal = hoje();
  if (pct >= 100 && !e.fimReal) e.fimReal = hoje();
  if (pct < 100) e.fimReal = '';
}
function mudarPct(id, v) {
  const e = etapaPorId(id), antes = {pct: e.pct, iniReal: e.iniReal, fimReal: e.fimReal};
  aplicarPct(e, +v);
  salvar(); render();
  toast(`${nomeCurto(e)}: ${v}% pronto`, 6000, {txt: 'Desfazer', fn: () => { Object.assign(e, antes); salvar(); render(); toast(`Voltou para ${antes.pct}%`); }});
}
function abrirEtapa(id) { editarEtapa(id); }

/* =====================================================================
   GASTOS
   ===================================================================== */
const filtroG = {tipo: '', etapa: '', mes: '', busca: ''};
function renderGastos() {
  let html = titulo('Gastos', `Total gasto: ${brl(executado())}`, `<button class="btn sm" onclick="editarLanc()">${ic('plus', 'sm')} Novo</button>`);
  html += `<div class="card" style="padding:12px">
    <input class="in" type="search" placeholder="Buscar descrição ou fornecedor" value="${esc(filtroG.busca)}" oninput="filtroG.busca=this.value;renderListaGastos()">
    <div class="chips" style="margin-top:10px">${[['', 'Todos'], ...Object.entries(TIPOS).map(([k, t]) => [k, t.nome])]
      .map(([k, n]) => `<button class="chip ${filtroG.tipo === k ? 'on' : ''}" onclick="filtroG.tipo='${k}';renderGastos()">${n}</button>`).join('')}</div>
    <div class="grid2" style="margin-top:8px"><select class="in" aria-label="Etapa" onchange="filtroG.etapa=this.value;renderListaGastos()">${opcoesEtapa(filtroG.etapa, 'Todas as etapas')}</select>
      <select class="in" aria-label="Mês" onchange="filtroG.mes=this.value;renderListaGastos()">${opcoesMes(filtroG.mes)}</select></div></div>
    <div id="lista-gastos"></div>`;
  tela('gastos').innerHTML = html;
  renderListaGastos();
}
function renderListaGastos() {
  const b = semAcento(filtroG.busca);
  const lista = S.lancamentos.filter(l => (!filtroG.tipo || l.tipo === filtroG.tipo) && (!filtroG.etapa || l.etapaId === filtroG.etapa) &&
    (!filtroG.mes || l.data.startsWith(filtroG.mes)) && (!b || semAcento(l.descricao + ' ' + l.fornecedor).includes(b)))
    .sort((x, y) => y.data.localeCompare(x.data));
  if (!lista.length) { $('#lista-gastos').innerHTML = `<div class="card vazio">${ic('receipt-text')}<div>Nenhum gasto encontrado.<br>Toque no <b>+</b> laranja para lançar.</div></div>`; return; }
  const meses = [...new Set(lista.map(l => l.data.slice(0, 7)))];
  const totalFiltro = lista.reduce((a, l) => a + l.valor, 0);
  $('#lista-gastos').innerHTML = (lista.length !== S.lancamentos.length ? `<div class="small muted" style="margin:0 6px 4px">Filtrado: <b>${brl2(totalFiltro)}</b> em ${lista.length} gasto(s)</div>` : '') +
    meses.map(m => {
      const doMes = lista.filter(l => l.data.startsWith(m));
      return `<div class="mes-t"><span>${fmtMes(m)}</span><span>${brl(doMes.reduce((a, l) => a + l.valor, 0))}</span></div><div class="lista">${doMes.map(liGasto).join('')}</div>`;
    }).join('');
}
const semNotaOk = l => l.inicial || l.folhaId || l.pgtoEquipeId;     // gastos que não têm nota fiscal
function liGasto(l) {
  const t = TIPOS[l.tipo] || TIPOS.material, est = parteEmEstoque(l);
  const nota = l.anexo ? `${ic('receipt-text', 'sm')} nota` : semNotaOk(l) ? '' : '<span style="color:var(--amar)">sem nota</span>';
  return `<div class="li" onclick="editarLanc('${l.id}')"><div class="ico ${t.cor}">${ic(t.ic)}</div>
    <div class="mid"><div class="t">${esc(l.descricao)}</div><div class="s">${est > 0 ? `${ic('package', 'sm')} em estoque · ` : ''}${fmtData(l.data)} · ${esc(l.fornecedor || 'sem fornecedor')} · ${esc(nomeCurto(etapaPorId(l.etapaId)))}</div></div>
    <div class="v">${brl2(l.valor)}<small>${nota}</small></div></div>`;
}

/* =====================================================================
   MAIS
   ===================================================================== */
function renderMais() {
  const li = (acao, icone, cor, t, s) => `<div class="li" onclick="${acao}"><div class="ico ${cor}">${ic(icone)}</div><div class="mid"><div class="t">${t}</div><div class="s">${s}</div></div>${ic('chevron-right', 'chev')}</div>`;
  tela('mais').innerHTML = titulo('Mais') + `
    <div class="sec-t">Registros</div><div class="lista">
      ${li("ir('diario')", 'notebook-pen', 'c-verde', 'Diário de obra', `${S.diario.length} registro(s) com foto e comentário`)}
      ${li("ir('notas')", 'receipt-text', 'c-azul', 'Notas fiscais', `${S.lancamentos.filter(l => l.anexo).length} arquivada(s), busca por loja, etapa e mês`)}
      ${li("ir('orcamentos')", 'scale', 'c-amar', 'Comparar orçamentos', `${S.cotacoes.length} item(ns) em comparação`)}
      ${li("ir('folha')", 'users', 'c-amar', 'Equipe e folha', S.equipe.length ? `Custo real: ${brl(calcFolha().total)} por mês` : 'Cadastre a equipe com carteira assinada')}
    </div>
    <div class="sec-t">Acompanhamento</div><div class="lista">
      ${li("ir('graficos')", 'chart-line', 'c-azul', 'Gráficos', 'Curva S, obra × dinheiro, gasto por etapa')}
    </div>
    <div class="sec-t">Seus dados</div><div class="lista">
      ${li("ir('backup')", 'hard-drive-download', backupAtrasado() ? 'c-verm' : 'c-verde', 'Backup e Excel', S.ultimoBackup ? 'Último backup: ' + new Date(S.ultimoBackup).toLocaleDateString('pt-BR') : 'Nenhum backup ainda')}
      ${li("ir('config')", 'settings', 'c-cinza', 'Dados da obra', 'Orçamento, prazo, reserva, gasto inicial')}
      ${li("ir('ajuda')", 'book-open', 'c-cinza', 'Como usar', 'Passo a passo e dicas para não estourar')}
    </div>
    <div class="sec-t">Aparência</div><div class="card" style="padding:10px"><div class="seg" id="seg-tema">
      ${[['auto', 'Automático'], ['claro', 'Claro'], ['escuro', 'Escuro']].map(([k, n]) => `<button class="${S.config.tema === k ? 'on' : ''}" onclick="mudarTema('${k}')">${ic(k === 'escuro' ? 'moon' : 'sun', 'sm')} ${n}</button>`).join('')}</div></div>
    <div class="tiny muted" style="text-align:center;margin:16px 0">Minha Obra · seus dados ficam só neste aparelho</div>`;
}

/* =====================================================================
   DIÁRIO DE OBRA
   ===================================================================== */
function renderDiario() {
  const lista = [...S.diario].sort((a, b) => b.data.localeCompare(a.data));
  let html = voltar() + titulo('Diário de obra', 'Foto + comentário do dia', `<button class="btn sm" onclick="editarDiario()">${ic('plus', 'sm')} Novo</button>`);
  if (!lista.length) html += `<div class="card vazio">${ic('notebook-pen')}<div>Registre o dia com uma foto e um comentário. Em poucos meses, você vai ver a casa crescendo aqui.</div>
    <button class="btn" style="margin-top:14px" onclick="editarDiario()">${ic('camera')} Primeiro registro</button></div>`;
  html += lista.map(d => `<div class="diario-item">
      ${d.fotos.length ? `<div class="fotos">${d.fotos.map(f => `<div data-arq="${f.id}" onclick="verFotoDiario('${d.id}','${f.id}')"></div>`).join('')}</div>` : ''}
      <div class="txt" onclick="editarDiario('${d.id}')" style="cursor:pointer"><div class="row between"><b>${fmtData(d.data)}</b>${d.etapaId && etapaPorId(d.etapaId) ? `<span class="pill c-azul">${esc(nomeCurto(etapaPorId(d.etapaId)))}</span>` : ''}</div>
      <div style="margin-top:6px;white-space:pre-wrap">${esc(d.texto) || '<span class="muted">Sem comentário</span>'}</div></div></div>`).join('');
  tela('diario').innerHTML = html;
  carregarMiniaturas(tela('diario'));
}
function verFotoDiario(did, fid) {
  const d = S.diario.find(x => x.id === did), f = d.fotos.find(x => x.id === fid);
  // corta antes de escapar: cortar depois pode partir um "&amp;" no meio
  verArquivo(f, 'Diário · ' + fmtData(d.data), esc(d.texto.length > 140 ? d.texto.slice(0, 140) + '…' : d.texto));
}
let fotosDiario = [];   // [{arq existente} | {novo: {blob, mime, nome}, url}]
function editarDiario(id) {
  const d = id ? S.diario.find(x => x.id === id) : {data: hoje(), etapaId: (etapaAtual()[0] || {}).id || '', texto: '', fotos: []};
  fotosDiario = d.fotos.map(f => ({arq: f}));
  abrirSheet(`<h2>${id ? 'Editar registro' : 'Registro do dia'}</h2>
    <div class="grid2"><div><label class="f">Data</label><input class="in" type="date" id="d-data" value="${d.data}"></div>
      <div><label class="f">Etapa (opcional)</label><select class="in" id="d-etapa">${opcoesEtapa(d.etapaId, '—')}</select></div></div>
    <label class="f">O que aconteceu hoje?</label>
    <textarea class="in" id="d-texto" placeholder="Ex.: terminaram o reboco da sala. Chegou o porcelanato.">${esc(d.texto)}</textarea>
    <label class="f">Fotos</label>
    <div class="grid2">
      <label class="btn sec">${ic('camera')} Tirar foto<input type="file" accept="image/*" capture="environment" class="hide" onchange="addFotosDiario(this.files);this.value=''"></label>
      <label class="btn sec">${ic('image-plus')} Da galeria<input type="file" accept="image/*" multiple class="hide" onchange="addFotosDiario(this.files);this.value=''"></label>
    </div>
    <div class="miniaturas" id="d-mini"></div>
    ${id ? `<button class="btn perigo bloco" style="margin-top:22px" onclick="gravar(this,()=>excluirDiario('${id}'))">${ic('trash-2', 'sm')} Excluir registro</button>` : ''}
    ${rodape(`salvarDiario('${id || ''}')`, 'Salvar registro')}`);
  desenharFotosDiario();
}
/* reduz a foto; se não der e ela for grande, pergunta antes de guardar */
async function prepararArquivo(file) {
  const a = await comprimir(file);
  if (a.grande && !confirm(a.naoReduziu
    ? `Não consegui diminuir esta foto. Ela tem ${mb(a.blob.size)} e vai deixar o app e o backup mais pesados. Guardar assim mesmo?`
    : `Este arquivo tem ${mb(a.blob.size)} e vai deixar o app e o backup mais pesados. Guardar assim mesmo?`)) return null;
  return a;
}
async function addFotosDiario(files) {
  for (const f of [...files]) { const a = await prepararArquivo(f); if (a) { fotosDiario.push({novo: a, url: URL.createObjectURL(a.blob)}); sujoExtra = true; } }
  desenharFotosDiario();
}
async function desenharFotosDiario() {
  const el = $('#d-mini'); if (!el) return;
  el.innerHTML = fotosDiario.map((f, i) => `<div ${f.arq ? `data-arq="${f.arq.id}"` : `style="background-image:url('${f.url}')"`}><button onclick="fotosDiario.splice(${i},1);sujoExtra=true;desenharFotosDiario()" aria-label="Remover foto">${ic('x')}</button></div>`).join('');
  carregarMiniaturas(el);
}
async function salvarDiario(id) {
  const dados = {data: $('#d-data').value || hoje(), etapaId: $('#d-etapa').value, texto: $('#d-texto').value.trim()};
  if (!dados.texto && !fotosDiario.length) return toast('Escreva algo ou adicione uma foto');
  const fotos = [];
  for (const f of fotosDiario) {
    if (f.arq) fotos.push(f.arq);
    else { const fid = uid(); await DB.put('arquivos', fid, f.novo); f.arq = {id: fid, nome: f.novo.nome, mime: f.novo.mime}; delete f.novo; fotos.push(f.arq); }
  }
  dados.fotos = fotos;
  if (id) {
    const d = S.diario.find(x => x.id === id);
    for (const f of d.fotos) if (!fotos.some(x => x.id === f.id)) DB.del('arquivos', f.id);
    Object.assign(d, dados);
  } else S.diario.push({id: uid(), ...dados});
  await salvar(); fecharSheet(); render(); toast('Registro salvo');
}
async function excluirDiario(id) {
  if (!confirm('Excluir este registro e as fotos dele?')) return;
  const d = S.diario.find(x => x.id === id);
  for (const f of d.fotos) await DB.del('arquivos', f.id);
  S.diario = S.diario.filter(x => x.id !== id);
  await salvar(); fecharSheet(); render();
}

/* =====================================================================
   NOTAS FISCAIS
   ===================================================================== */
const filtroN = {modo: 'com', agrupar: 'mes', etapa: '', mes: '', busca: ''};
function irNotas(modo) { filtroN.modo = modo; ir('notas'); }
function renderNotas() {
  tela('notas').innerHTML = voltar() + titulo('Notas fiscais', '', '') + `<div class="card" style="padding:12px">
    <input class="in" type="search" placeholder="Buscar loja ou descrição" value="${esc(filtroN.busca)}" oninput="filtroN.busca=this.value;renderListaNotas()">
    <div class="seg" id="n-modo" style="margin-top:10px">
      <button class="${filtroN.modo === 'com' ? 'on' : ''}" onclick="filtroN.modo='com';segOn('n-modo',this);renderListaNotas()">Arquivadas</button>
      <button class="${filtroN.modo === 'sem' ? 'on' : ''}" onclick="filtroN.modo='sem';segOn('n-modo',this);renderListaNotas()">Faltando</button></div>
    <div class="seg" id="n-agr" style="margin-top:8px">
      <button class="${filtroN.agrupar === 'mes' ? 'on' : ''}" onclick="filtroN.agrupar='mes';segOn('n-agr',this);renderListaNotas()">Por mês</button>
      <button class="${filtroN.agrupar === 'etapa' ? 'on' : ''}" onclick="filtroN.agrupar='etapa';segOn('n-agr',this);renderListaNotas()">Por etapa</button></div>
    <div class="grid2" style="margin-top:8px"><select class="in" aria-label="Etapa" onchange="filtroN.etapa=this.value;renderListaNotas()">${opcoesEtapa(filtroN.etapa, 'Todas as etapas')}</select>
      <select class="in" aria-label="Mês" onchange="filtroN.mes=this.value;renderListaNotas()">${opcoesMes(filtroN.mes)}</select></div></div>
    <div id="n-resumo" class="small muted" style="margin:0 6px"></div><div id="lista-notas"></div>`;
  renderListaNotas();
}
function renderListaNotas() {
  const b = semAcento(filtroN.busca);
  const base = S.lancamentos.filter(l => !semNotaOk(l) && (!filtroN.etapa || l.etapaId === filtroN.etapa) &&
    (!filtroN.mes || l.data.startsWith(filtroN.mes)) && (!b || semAcento(l.fornecedor + ' ' + l.descricao).includes(b)));
  const lista = base.filter(l => filtroN.modo === 'com' ? l.anexo : !l.anexo).sort((x, y) => y.data.localeCompare(x.data));
  $('#n-resumo').innerHTML = `${base.filter(l => l.anexo).length} nota(s) arquivada(s) · ${base.filter(l => !l.anexo).length} faltando`;
  if (!lista.length) { $('#lista-notas').innerHTML = `<div class="card vazio" style="margin-top:10px">${ic(filtroN.modo === 'com' ? 'folder-open' : 'circle-check')}<div>${filtroN.modo === 'com' ? 'Nenhuma nota com esses filtros.' : 'Nenhum gasto sem nota. Ótimo!'}</div></div>`; return; }
  const chave = l => filtroN.agrupar === 'mes' ? l.data.slice(0, 7) : l.etapaId;
  const rotulo = k => filtroN.agrupar === 'mes' ? fmtMes(k) : nomeCurto(etapaPorId(k));
  const grupos = [...new Set(lista.map(chave))];
  $('#lista-notas').innerHTML = grupos.map(k => {
    const g = lista.filter(l => chave(l) === k);
    const cab = `<div class="mes-t"><span>${esc(rotulo(k))}</span><span>${brl(g.reduce((a, l) => a + l.valor, 0))}</span></div>`;
    if (filtroN.modo === 'sem') return cab + `<div class="lista">${g.map(liGasto).join('')}</div>`;
    return cab + `<div class="galeria">${g.map(l => `<div class="foto" onclick="verNota('${l.id}')">
      <div class="th" ${l.anexo.mime.startsWith('image/') ? `data-arq="${l.anexo.id}"` : ''}>${l.anexo.mime.startsWith('image/') ? '' : ic('file-text')}</div>
      <div class="nb"><b>${esc(l.fornecedor || l.descricao)}</b>${fmtData(l.data)} · ${brl(l.valor)}</div></div>`).join('')}</div>`;
  }).join('');
  carregarMiniaturas($('#lista-notas'));
}
function verNota(lid) {
  const l = S.lancamentos.find(x => x.id === lid);
  verArquivo(l.anexo, l.fornecedor || 'Nota fiscal', `${fmtData(l.data)} · ${brl2(l.valor)} · ${esc(l.descricao)}`,
    `<button class="btn sec" onclick="editarLanc('${l.id}')">${ic('pencil', 'sm')} Editar gasto</button>`);
}
async function verArquivo(arq, tit, sub, extra) {
  const a = await DB.get('arquivos', arq.id); if (!a) return toast('Arquivo não encontrado');
  const url = await urlArquivo(arq.id);
  window._arqAtual = new File([a.blob], a.nome || 'arquivo', {type: a.mime});
  abrirSheet(`<h2>${esc(tit)}</h2><div class="small muted" style="margin-bottom:12px">${sub}</div>
    ${a.mime.startsWith('image/') ? `<img class="img-cheia" src="${url}" alt="">` : `<div class="card vazio">${ic('file-text')}<div>${esc(a.nome)}</div></div>`}
    <div class="grid2" style="margin-top:12px"><button class="btn sec" onclick="compartilharArquivo(window._arqAtual)">${ic('share', 'sm')} Compartilhar</button>
    ${extra || `<button class="btn sec" onclick="fecharSheet()">Fechar</button>`}</div>`);
}

/* =====================================================================
   COMPARAR ORÇAMENTOS
   ===================================================================== */
function renderCotacoes() {
  let html = voltar() + titulo('Comparar orçamentos', '', `<button class="btn sm" onclick="editarCotacao()">${ic('plus', 'sm')} Item</button>`) +
    `<div class="faixa c-cinza small">Cadastre 2 ou mais propostas para o mesmo serviço ou material. A mais barata fica em verde. Compare também prazo, forma de pagamento e o que está incluso.</div>`;
  if (!S.cotacoes.length) html += `<div class="card vazio">${ic('scale')}<div>Nenhum orçamento cadastrado ainda.</div><button class="btn" style="margin-top:14px" onclick="editarCotacao()">Comparar o primeiro</button></div>`;
  html += S.cotacoes.map(c => {
    const ps = [...c.propostas].sort((a, b) => a.valor - b.valor);
    const min = ps.length ? ps[0].valor : 0, max = ps.length ? ps[ps.length - 1].valor : 0, e = etapaPorId(c.etapaId);
    const cabe = e && min ? (min <= e.orcado ? `<span class="pill c-verde">${ic('circle-check', 'sm')} A mais barata cabe no previsto da etapa (${brl(e.orcado)})</span>` : `<span class="pill c-verm">${ic('triangle-alert', 'sm')} Até a mais barata passa do previsto da etapa (${brl(e.orcado)})</span>`) : '';
    return `<div class="card">
      <div class="row between" style="align-items:flex-start"><div><h3>${esc(c.item)}</h3><div class="small muted">${esc(e ? e.nome : 'Sem etapa')}</div></div><button class="link" onclick="editarCotacao('${c.id}')">Editar</button></div>
      <div class="pill-quebra" style="margin:8px 0">${cabe}</div>
      ${ps.length > 1 ? `<div class="small">Diferença entre a mais cara e a mais barata: <b>${brl(max - min)}</b> (${fmtPct((max / min - 1) * 100)})</div>` : ''}
      <div class="cmp" style="margin-top:8px">${ps.map((p, i) => `<div class="prop ${i === 0 && ps.length > 1 ? 'melhor' : ''} ${c.escolhida === p.id ? 'escolhida' : ''}">
        ${i === 0 && ps.length > 1 ? `<span class="pill c-verde">${ic('circle-check', 'sm')} Mais barata</span>` : ps.length > 1 ? `<span class="pill c-cinza">+${brl(p.valor - min)}</span>` : ''}
        ${c.escolhida === p.id ? ` <span class="pill c-azul">Escolhida</span>` : ''}
        <div style="font-weight:800;margin-top:8px">${esc(p.fornecedor)}</div><div class="pv num">${brl(p.valor)}</div>
        <dl><dt>Prazo</dt><dd>${esc(p.prazo || '–')}</dd><dt>Pagto.</dt><dd>${esc(p.pagamento || '–')}</dd>${p.obs ? `<dt>Obs.</dt><dd>${esc(p.obs)}</dd>` : ''}</dl>
        <div class="row" style="margin-top:10px;gap:6px"><button class="btn sm ${c.escolhida === p.id ? 'sec' : ''}" onclick="escolher('${c.id}','${p.id}')">${c.escolhida === p.id ? 'Desfazer' : 'Escolher'}</button>
          <button class="btn sm sec" onclick="editarProposta('${c.id}','${p.id}')" aria-label="Editar">${ic('pencil', 'sm')}</button></div>
        ${c.escolhida === p.id ? `<button class="link small" style="margin-top:6px" onclick="lancarDaCotacao('${c.id}','${p.id}')">Lançar como gasto ›</button>` : ''}
      </div>`).join('')}</div>
      <button class="btn sec bloco sm" style="margin-top:6px" onclick="editarProposta('${c.id}')">${ic('plus', 'sm')} Adicionar proposta</button></div>`;
  }).join('');
  tela('orcamentos').innerHTML = html;
}
function escolher(cid, pid) { const c = S.cotacoes.find(x => x.id === cid); c.escolhida = c.escolhida === pid ? null : pid; salvar(); render(); }
function lancarDaCotacao(cid, pid) {
  const c = S.cotacoes.find(x => x.id === cid), p = c.propostas.find(x => x.id === pid);
  editarLanc(null, {data: hoje(), etapaId: c.etapaId, tipo: 'material', fornecedor: p.fornecedor, descricao: c.item, valor: p.valor});
}
function editarCotacao(id) {
  const c = id ? S.cotacoes.find(x => x.id === id) : {item: '', etapaId: (etapaAtual()[0] || {}).id};
  abrirSheet(`<h2>${id ? 'Editar item' : 'O que vai comparar?'}</h2>
    <label class="f">Serviço ou material</label><input class="in" id="c-item" value="${esc(c.item)}" placeholder="Ex.: Telhado completo">
    <label class="f">Etapa</label><select class="in" id="c-etapa">${opcoesEtapa(c.etapaId)}</select>
    ${id ? `<button class="btn perigo bloco" style="margin-top:22px" onclick="excluirCotacao('${id}')">${ic('trash-2', 'sm')} Excluir item</button>` : ''}
    ${rodape(`salvarCotacao('${id || ''}')`, id ? 'Salvar' : 'Continuar')}`);
}
function excluirCotacao(id) {
  if (!confirm('Excluir este item e as propostas?')) return;
  S.cotacoes = S.cotacoes.filter(x => x.id !== id); salvar(); fecharSheet(); render();
}
function salvarCotacao(id) {
  const d = {item: $('#c-item').value.trim(), etapaId: $('#c-etapa').value};
  if (!d.item) return toast('Descreva o item');
  if (id) { Object.assign(S.cotacoes.find(x => x.id === id), d); salvar(); fecharSheet(); render(); }
  else { const nid = uid(); S.cotacoes.unshift({id: nid, escolhida: null, propostas: [], ...d}); salvar(); render(); editarProposta(nid); }
}
function editarProposta(cid, pid) {
  const c = S.cotacoes.find(x => x.id === cid), p = pid ? c.propostas.find(x => x.id === pid) : {fornecedor: '', valor: 0, prazo: '', pagamento: '', obs: ''};
  abrirSheet(`<h2>Proposta</h2><div class="small muted">${esc(c.item)}</div>
    <label class="f">Fornecedor ou profissional</label><input class="in" id="pp-forn" value="${esc(p.fornecedor)}">
    <label class="f">Valor total (R$)</label><input class="in grande" id="pp-valor" inputmode="decimal" value="${valorInput(p.valor)}" placeholder="0,00">
    <div class="grid2"><div><label class="f">Prazo</label><input class="in" id="pp-prazo" value="${esc(p.prazo)}" placeholder="20 dias"></div>
      <div><label class="f">Pagamento</label><input class="in" id="pp-pag" value="${esc(p.pagamento)}" placeholder="30% + 3x"></div></div>
    <label class="f">O que está incluso / observações</label><textarea class="in" id="pp-obs">${esc(p.obs)}</textarea>
    ${pid ? `<button class="btn perigo bloco" style="margin-top:22px" onclick="excluirProposta('${cid}','${pid}')">${ic('trash-2', 'sm')} Excluir proposta</button>` : ''}
    ${rodape(`salvarProposta('${cid}','${pid || ''}')`, 'Salvar proposta')}`);
}
function excluirProposta(cid, pid) {
  if (!confirm('Excluir esta proposta?')) return;
  const c = S.cotacoes.find(x => x.id === cid); c.propostas = c.propostas.filter(x => x.id !== pid); salvar(); fecharSheet(); render();
}
function salvarProposta(cid, pid) {
  const c = S.cotacoes.find(x => x.id === cid);
  const d = {fornecedor: $('#pp-forn').value.trim(), valor: parseValor($('#pp-valor').value), prazo: $('#pp-prazo').value.trim(), pagamento: $('#pp-pag').value.trim(), obs: $('#pp-obs').value.trim()};
  if (!d.fornecedor || !d.valor) return toast('Informe fornecedor e valor');
  if (pid) Object.assign(c.propostas.find(x => x.id === pid), d); else c.propostas.push({id: uid(), ...d});
  salvar(); fecharSheet(); render(); toast('Proposta salva');
}

/* =====================================================================
   EQUIPE E FOLHA
   A folha do mês lança como gasto só o que sai do bolso (salários, benefícios, INSS e FGTS).
   13º, férias, encargos sobre eles e multa do FGTS ficam GUARDADOS. Quando o 13º, as férias
   ou a rescisão são pagos de verdade, o pagamento sai do guardado: nada é contado duas vezes.
   ===================================================================== */
function renderFolha() {
  const f = calcFolha(), e = S.encargos, sq = saldoEquipe();
  let html = voltar() + titulo('Equipe e folha', 'Funcionários com carteira assinada', `<button class="btn sm sec" onclick="editarFunc()">${ic('plus', 'sm')} Pessoa</button>`);
  html += S.equipe.length ? `<div class="lista">${S.equipe.map(p => `<div class="li" onclick="editarFunc('${p.id}')"><div class="ico c-amar">${ic('hard-hat')}</div>
      <div class="mid"><div class="t">${esc(p.nome)}</div><div class="s">${esc(p.funcao)}${p.beneficios ? ' · benefícios ' + brl(p.beneficios) : ''}</div></div><div class="v">${brl2(p.salario)}</div></div>`).join('')}</div>`
    : `<div class="card vazio">${ic('users')}<div>Cadastre cada funcionário com o salário da carteira. O app calcula o custo real com os encargos.</div><button class="btn" style="margin-top:14px" onclick="editarFunc()">Cadastrar o primeiro</button></div>`;
  if (S.equipe.length) html += `<div class="card"><h2>Custo real por mês</h2>
    <div class="small muted">Com carteira assinada, o custo não é só o salário. Confirme os percentuais com o contador.</div>
    <table class="tbl" style="margin-top:4px">
      <tr class="grupo"><td colspan="2">Sai do bolso todo mês</td></tr>
      <tr><td>Salários (${S.equipe.length} pessoa${S.equipe.length > 1 ? 's' : ''})</td><td>${brl2(f.sal)}</td></tr>
      ${f.ben ? `<tr><td>Benefícios (vale, café…)</td><td>${brl2(f.ben)}</td></tr>` : ''}
      <tr><td>INSS da empresa + RAT + terceiros (${fmtPct(e.inss + e.rat + e.terceiros, 1)})</td><td>${brl2(f.inss)}</td></tr>
      <tr><td>FGTS (${fmtPct(e.fgts, 1)})</td><td>${brl2(f.fgts)}</td></tr>
      <tr class="sub"><td>Entra como gasto na folha</td><td>${brl2(f.caixa)}</td></tr>
      <tr class="grupo"><td colspan="2">Guardar para pagar depois</td></tr>
      <tr><td>13º salário (${fmtPct(e.decimo, 2)})</td><td>${brl2(f.decimo)}</td></tr>
      <tr><td>Férias + 1/3 (${fmtPct(e.ferias, 2)})</td><td>${brl2(f.ferias)}</td></tr>
      <tr><td>INSS e FGTS sobre 13º e férias</td><td>${brl2(f.incid)}</td></tr>
      <tr><td>Multa do FGTS na demissão (${fmtPct(e.multa, 1)})</td><td>${brl2(f.multa)}</td></tr>
      <tr class="sub"><td>Fica guardado</td><td>${brl2(f.provisao)}</td></tr>
      <tr class="tot"><td>Custo real por mês</td><td>${brl2(f.total)}</td></tr></table>
    <div class="faixa c-amar small" style="margin-top:10px">Os encargos somam <b>${fmtPct((f.total - f.sal - f.ben) / (f.sal || 1) * 100)}</b> em cima dos salários. Até o fim da obra (${fmtMesLongo(dt(S.config.fim))}), separe cerca de <b>${brl(f.total * Math.max(0, Math.ceil(diasEntre(hoje(), S.config.fim) / 30.4)))}</b> só para a equipe.</div>
    <button class="btn bloco" style="margin-top:4px" onclick="lancarFolha()">${ic('banknote')} Lançar folha do mês</button>
    <button class="link small" style="margin-top:6px" onclick="editarEncargos()">Ajustar percentuais dos encargos</button></div>`;
  if (S.folhas.length || S.pagtosEquipe.length) html += `<div class="card"><h2>Guardado para 13º, férias e rescisão</h2>
    <div class="grande-v num">${brl2(sq.total)}</div>
    <div class="small muted">Vem das folhas lançadas. Quando pagar o 13º, as férias ou uma rescisão, lance por aqui: o valor sai deste saldo e não é contado duas vezes.</div>
    ${sq.jaLancado > 0.5 ? `<div class="tiny muted" style="margin-top:6px">${brl2(sq.jaLancado)} vêm de folhas lançadas antes desta versão do app e já entraram como gasto.</div>` : ''}
    <button class="btn sec bloco" style="margin-top:12px" onclick="pagarEquipe()">${ic('wallet')} Pagar 13º, férias ou rescisão</button></div>`;
  html += `<div class="sec-t">Folhas lançadas</div>` + (S.folhas.length ? `<div class="lista">${[...S.folhas].sort((a, b) => b.mes.localeCompare(a.mes)).map(x => `<div class="li" onclick="verFolha('${x.id}')">
      <div class="ico c-amar">${ic('file-text')}</div><div class="mid"><div class="t">Folha de ${fmtMes(x.mes)}</div><div class="s">Paga em ${fmtData(x.dataPgto)} · ${x.pessoas} pessoa${x.pessoas > 1 ? 's' : ''}${guardaProvisao(x) ? ` · + ${brl(provisaoDe(x))} guardado` : ''}</div></div><div class="v">${brl2(lancadoDe(x))}</div></div>`).join('')}</div>`
    : `<div class="card vazio small">Nenhuma folha lançada ainda.</div>`);
  if (S.pagtosEquipe.length) html += `<div class="sec-t">Pagamentos de 13º, férias e rescisão</div><div class="lista">${[...S.pagtosEquipe].sort((a, b) => b.data.localeCompare(a.data)).map(p => `<div class="li" onclick="verPagamento('${p.id}')">
      <div class="ico c-verde">${ic('wallet')}</div><div class="mid"><div class="t">${esc(TIPOS_PGTO[p.tipo] || p.tipo)}${p.obs ? ' · ' + esc(p.obs) : ''}</div><div class="s">Pago em ${fmtData(p.data)} · gasto novo ${brl(p.gasto)}</div></div><div class="v">${brl2(p.valor)}</div></div>`).join('')}</div>`;
  tela('folha').innerHTML = html;
}
function editarFunc(id) {
  const f = id ? S.equipe.find(x => x.id === id) : {nome: '', funcao: 'Pedreiro', salario: 0, beneficios: 0};
  abrirSheet(`<h2>${id ? 'Editar pessoa' : 'Nova pessoa'}</h2>
    <label class="f">Nome</label><input class="in" id="p-nome" value="${esc(f.nome)}">
    <label class="f">Função</label><input class="in" id="p-func" value="${esc(f.funcao)}" list="dl-func"><datalist id="dl-func"><option value="Pedreiro"><option value="Ajudante"><option value="Mestre de obras"><option value="Servente"><option value="Carpinteiro"><option value="Armador"></datalist>
    <div class="grid2"><div><label class="f">Salário na carteira (R$)</label><input class="in" id="p-sal" inputmode="decimal" value="${valorInput(f.salario)}"></div>
      <div><label class="f">Benefícios/mês (R$)</label><input class="in" id="p-ben" inputmode="decimal" value="${valorInput(f.beneficios)}" placeholder="vale, café"></div></div>
    ${id ? `<button class="btn perigo bloco" style="margin-top:22px" onclick="removerFunc('${id}')">Remover da equipe</button>` : ''}
    ${rodape(`salvarFunc('${id || ''}')`, 'Salvar')}`);
}
function removerFunc(id) {
  if (!confirm('Remover esta pessoa da equipe? As folhas já lançadas continuam.')) return;
  S.equipe = S.equipe.filter(x => x.id !== id); salvar(); fecharSheet(); render();
}
function salvarFunc(id) {
  const d = {nome: $('#p-nome').value.trim() || 'Sem nome', funcao: $('#p-func').value.trim(), salario: parseValor($('#p-sal').value), beneficios: parseValor($('#p-ben').value)};
  if (!d.salario) return toast('Informe o salário');
  if (id) Object.assign(S.equipe.find(x => x.id === id), d); else S.equipe.push({id: uid(), ...d});
  salvar(); fecharSheet(); render();
}
function editarEncargos() {
  const e = S.encargos;
  const campo = (k, n, aj) => `<div><label class="f">${n} (%)</label><input class="in" id="enc-${k}" inputmode="decimal" value="${String(e[k]).replace('.', ',')}"><div class="tiny muted" style="margin-top:3px">${aj}</div></div>`;
  abrirSheet(`<h2>Percentuais dos encargos</h2><div class="small muted">Valores comuns para obra de pessoa física com empregados registrados no CNO. Peça para o contador conferir.</div>
    <div class="grid2">${campo('inss', 'INSS da empresa', 'sobre o salário')}${campo('rat', 'RAT', 'risco de acidente; construção ≈ 3%')}
      ${campo('terceiros', 'Terceiros', 'Sesi, Senai, Incra… ≈ 5,8%')}${campo('fgts', 'FGTS', '8% do salário')}
      ${campo('decimo', '13º salário', '1/12 = 8,33%')}${campo('ferias', 'Férias + 1/3', '1/12 + 1/3 = 11,11%')}
      ${campo('multa', 'Multa do FGTS', '40% do FGTS = 3,2%')}</div>
    ${rodape('salvarEncargos()', 'Salvar')}`);
}
function salvarEncargos() { for (const k of Object.keys(S.encargos)) S.encargos[k] = parseValor($('#enc-' + k).value); salvar(); fecharSheet(); render(); }
function lancarFolha() {
  if (!S.equipe.length) { fecharSheet(); ir('folha'); return toast('Cadastre a equipe primeiro'); }
  const h = new Date(), mesRef = iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)).slice(0, 7);   // mês passado, sem tropeçar no dia 31
  const and = etapasEmAndamento().map(e => e.id), f = calcFolha();
  abrirSheet(`<h2>Lançar folha</h2><div class="small muted">Lança o que sai do bolso no mês e divide entre as etapas em que a equipe trabalhou. 13º, férias e multa do FGTS ficam guardados para quando forem pagos.</div>
    <div class="grid2"><div><label class="f">Mês de referência</label><input class="in" type="month" id="fo-mes" value="${mesRef}"></div>
      <div><label class="f">Data do pagamento</label><input class="in" type="date" id="fo-data" value="${hoje()}"></div></div>
    <div class="aviso c-azul" style="margin-top:14px">${ic('users')}<div><b class="t">Entra como gasto: ${brl2(f.caixa)}</b><div class="x small">salários ${brl(f.sal)}${f.ben ? ` + benefícios ${brl(f.ben)}` : ''} + INSS e FGTS ${brl(f.inss + f.fgts)}</div>
      <div class="x small" style="margin-top:4px">Fica guardado para 13º, férias e rescisão: <b>${brl2(f.provisao)}</b>. Custo real do mês: ${brl2(f.total)}.</div></div></div>
    <label class="f">Etapas em que a equipe trabalhou</label>${checklistEtapas('fo-et', and)}
    <div class="tiny muted">O valor é dividido conforme o quanto falta de cada etapa.</div>
    ${rodape('confirmarFolha()', `Lançar ${brl(f.caixa)}`)}`);
}
function confirmarFolha() {
  const mes = $('#fo-mes').value, data = $('#fo-data').value || hoje();
  const ids = $$('.fo-et:checked').map(x => x.value);
  if (!mes) return toast('Escolha o mês');
  if (!ids.length) return toast('Marque pelo menos uma etapa');
  if (S.folhas.some(f => f.mes === mes) && !confirm(`Já existe folha de ${fmtMes(mes)}. Lançar outra mesmo assim?`)) return;
  registrarFolha(mes, data, ids); salvar(); fecharSheet(); render(); toast('Folha lançada');
}
function verFolha(id) {
  const f = S.folhas.find(x => x.id === id), nova = guardaProvisao(f);
  abrirSheet(`<h2>Folha de ${fmtMes(f.mes)}</h2><div class="small muted">Paga em ${fmtData(f.dataPgto)} · ${f.pessoas} pessoa${f.pessoas > 1 ? 's' : ''}</div>
    <div class="card" style="margin-top:12px"><table class="tbl"><tr><td>Salários</td><td>${brl2(f.sal)}</td></tr>${f.ben ? `<tr><td>Benefícios</td><td>${brl2(f.ben)}</td></tr>` : ''}
      <tr><td>INSS + RAT + terceiros</td><td>${brl2(f.inss)}</td></tr><tr><td>FGTS</td><td>${brl2(f.fgts)}</td></tr>
      <tr><td>Provisão 13º</td><td>${brl2(f.decimo)}</td></tr><tr><td>Provisão férias + 1/3</td><td>${brl2(f.ferias)}</td></tr>
      <tr><td>Encargos sobre 13º e férias</td><td>${brl2(f.incid)}</td></tr><tr><td>Provisão multa FGTS</td><td>${brl2(f.multa)}</td></tr>
      <tr class="tot"><td>Custo real</td><td>${brl2(f.total)}</td></tr></table></div>
    <div class="faixa c-cinza small">${nova ? `Entrou como gasto: <b>${brl2(lancadoDe(f))}</b>. Ficou guardado para 13º, férias e rescisão: <b>${brl2(provisaoDe(f))}</b>.`
      : `Esta folha foi lançada antes da versão nova do app: tudo, inclusive as provisões, entrou como gasto (${brl2(f.total)}). Ela continua valendo assim, e as provisões dela contam no saldo guardado sem virar gasto de novo.`}</div>
    <button class="btn perigo bloco" onclick="excluirFolha('${id}')">${ic('trash-2', 'sm')} Excluir esta folha</button>` + rodapeFechar());
}
function excluirFolha(id) {
  if (!confirm('Excluir a folha e os gastos que ela gerou?')) return;
  S.lancamentos = S.lancamentos.filter(l => l.folhaId !== id); S.folhas = S.folhas.filter(f => f.id !== id);
  salvar(); fecharSheet(); render();
}
let tipoPgto = 'decimo';
function pagarEquipe() {
  const and = etapasEmAndamento().map(e => e.id);
  tipoPgto = new Date().getMonth() >= 10 ? 'decimo' : 'ferias';
  abrirSheet(`<h2>Pagar 13º, férias ou rescisão</h2>
    <div class="small muted">O pagamento sai do que foi guardado nas folhas. Só entra como gasto o que ainda não tinha sido contado.</div>
    <label class="f">O que está pagando?</label>
    <div class="seg" id="pg-tipo">${Object.entries(TIPOS_PGTO).map(([k, n]) => `<button type="button" data-v="${k}" class="${tipoPgto === k ? 'on' : ''}" onclick="tipoPgto='${k}';segOn('pg-tipo',this)">${n}</button>`).join('')}</div>
    <label class="f">Valor pago (R$)</label><input class="in grande" id="pg-valor" inputmode="decimal" placeholder="0,00" oninput="previaPagamento()">
    <div class="grid2"><div><label class="f">Data do pagamento</label><input class="in" type="date" id="pg-data" value="${hoje()}"></div>
      <div><label class="f">Observação</label><input class="in" id="pg-obs" placeholder="1ª parcela, nome…"></div></div>
    <div class="aviso c-azul" style="margin-top:14px">${ic('wallet')}<div class="x" id="pg-previa"></div></div>
    <label class="f">Etapas em que a equipe trabalhou</label>${checklistEtapas('pg-et', and)}
    <div class="tiny muted">O gasto novo é dividido conforme o quanto falta de cada etapa.</div>
    ${rodape('confirmarPagamento()', 'Lançar pagamento')}`);
  previaPagamento();
}
function previaPagamento() {
  const v = parseValor($('#pg-valor').value), sq = saldoEquipe(), d = dividirPagamento(v);
  $('#pg-previa').innerHTML = !v ? `Guardado até agora: <b>${brl2(sq.total)}</b>.`
    : `<b class="t" style="color:var(--azul)">Entra como gasto: ${brl2(d.gasto)}</b>` +
      (d.doLancado ? `<div class="small">${brl2(d.doLancado)} já tinham entrado como gasto nas folhas antigas, então não contam de novo.</div>` : '') +
      (d.doGuardado ? `<div class="small">${brl2(d.doGuardado)} saem do que estava guardado.</div>` : '') +
      (d.extra ? `<div class="small">${brl2(d.extra)} passam do que estava guardado.</div>` : '') +
      `<div class="small" style="margin-top:4px">Guardado depois deste pagamento: <b>${brl2(Math.max(0, sq.total - d.doLancado - d.doGuardado))}</b></div>`;
}
function confirmarPagamento() {
  const v = parseValor($('#pg-valor').value), data = $('#pg-data').value || hoje(), ids = $$('.pg-et:checked').map(x => x.value);
  if (!v) return toast('Informe o valor pago');
  const d = dividirPagamento(v);
  if (d.gasto > 0 && !ids.length) return toast('Marque pelo menos uma etapa');
  registrarPagamentoEquipe(tipoPgto, v, data, ids, $('#pg-obs').value.trim());
  salvar(); fecharSheet(); render(); toast(`Pagamento lançado. Gasto novo: ${brl(d.gasto)}`, 4000);
}
function verPagamento(id) {
  const p = S.pagtosEquipe.find(x => x.id === id);
  abrirSheet(`<h2>${esc(TIPOS_PGTO[p.tipo] || p.tipo)}</h2><div class="small muted">Pago em ${fmtData(p.data)}${p.obs ? ' · ' + esc(p.obs) : ''}</div>
    <div class="card" style="margin-top:12px"><table class="tbl"><tr><td>Valor pago</td><td>${brl2(p.valor)}</td></tr>
      ${p.doLancado ? `<tr><td>Já contado nas folhas antigas</td><td>${brl2(p.doLancado)}</td></tr>` : ''}
      ${p.doGuardado ? `<tr><td>Saiu do guardado</td><td>${brl2(p.doGuardado)}</td></tr>` : ''}
      ${p.extra ? `<tr><td>Passou do guardado</td><td>${brl2(p.extra)}</td></tr>` : ''}
      <tr class="tot"><td>Entrou como gasto</td><td>${brl2(p.gasto)}</td></tr></table></div>
    <button class="btn perigo bloco" onclick="excluirPagamento('${id}')">${ic('trash-2', 'sm')} Excluir este pagamento</button>` + rodapeFechar());
}
function excluirPagamento(id) {
  if (!confirm('Excluir este pagamento e o gasto que ele gerou? O valor volta para o guardado.')) return;
  S.lancamentos = S.lancamentos.filter(l => l.pgtoEquipeId !== id); S.pagtosEquipe = S.pagtosEquipe.filter(p => p.id !== id);
  salvar(); fecharSheet(); render();
}

/* =====================================================================
   GRÁFICOS (Chart.js)
   ===================================================================== */
function cores() {
  const cs = getComputedStyle(document.documentElement), g = n => cs.getPropertyValue(n).trim();
  return {verde: g('--verde'), amar: g('--amar'), verm: g('--verm'), azul: g('--azul'), acento: g('--acento'), ink2: g('--ink2'), linha: g('--line'), cinza: g('--cinza'), card2: g('--card2'), card: g('--card'), azulL: g('--azul-l')};
}
function configurarGraficos() {
  if (typeof Chart === 'undefined') return;
  const c = cores();
  Chart.defaults.font.family = '-apple-system, BlinkMacSystemFont, system-ui, sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.color = c.ink2;
  Chart.defaults.borderColor = c.linha;
}
function mesesObra() {
  const ini = dt(inicioObra()), fim = dt(fimObra()), out = [];
  const d = new Date(ini.getFullYear(), ini.getMonth(), 1);
  while (d <= fim) { out.push({ym: iso(d).slice(0, 7), ini: new Date(d), fim: new Date(d.getFullYear(), d.getMonth() + 1, 0)}); d.setMonth(d.getMonth() + 1); }
  return out;
}
function novoGrafico(id, cfg) {
  const el = document.getElementById(id); if (!el) return;
  if (typeof Chart === 'undefined') { el.parentElement.innerHTML = '<div class="vazio small">Não foi possível carregar os gráficos.</div>'; return; }
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart(el, cfg);
}
const tooltipBRL = {callbacks: {label: c => ` ${c.dataset.label || c.label}: ${brl(c.raw)}`}};
function graficoCurva(id, mini) {
  const c = cores(), ms = mesesObra(), h = new Date();
  novoGrafico(id, {type: 'line', data: {labels: ms.map(m => fmtMes(m.ym)), datasets: [
    {label: 'Planejado', data: ms.map(m => planejadoAte(m.fim)), borderColor: c.azul, backgroundColor: c.azulL, fill: true, tension: .35, pointRadius: 0, borderWidth: 2.5},
    {label: 'Executado', data: ms.map(m => m.ini <= h ? executadoAte(m.fim < h ? m.fim : h) : null), borderColor: c.acento, backgroundColor: c.acento, tension: .3, pointRadius: mini ? 0 : 3, borderWidth: 3},
    {label: 'Previsto (teto)', data: ms.map(() => previsto()), borderColor: c.cinza, borderDash: [6, 5], pointRadius: 0, borderWidth: 1.5},
  ]}, options: {responsive: true, maintainAspectRatio: false, interaction: {mode: 'index', intersect: false}, animation: {duration: 400},
    plugins: {legend: {display: !mini, labels: {boxWidth: 12, usePointStyle: true}}, tooltip: tooltipBRL},
    scales: {y: {beginAtZero: true, ticks: {callback: v => brlCurto(v)}}, x: {ticks: {maxRotation: 0, autoSkip: true, maxTicksLimit: mini ? 5 : 8}, grid: {display: false}}}}});
}
function renderGraficos() {
  const et = S.etapas, alt = Math.max(260, et.length * 30 + 60);
  tela('graficos').innerHTML = voltar() + titulo('Gráficos') + `
    <div class="card"><h2>Curva S</h2><div class="small muted" style="margin-bottom:8px">Azul: o que deveria ter saído até cada mês (planejado). Laranja: o que saiu de verdade (executado). Cinza: o teto (previsto).</div>
      <div class="chartbox" style="height:290px"><canvas id="c-curva"></canvas></div></div>
    <div class="card"><h2>Obra × dinheiro por etapa</h2><div class="small muted" style="margin-bottom:8px">Verde: quanto está pronto. Laranja: quanto do dinheiro da etapa já virou obra (sem o material em estoque). Laranja maior que verde = gastando na frente.</div>
      <div class="chartbox" style="height:${alt}px"><canvas id="c-fisfin"></canvas></div></div>
    <div class="card"><h2>Gasto por etapa</h2><div class="small muted" style="margin-bottom:8px">Barra clara: previsto. Barra forte: tudo o que foi pago (vermelha se passou).</div>
      <div class="chartbox" style="height:${alt}px"><canvas id="c-etapas"></canvas></div></div>
    <div class="card"><h2>Material × mão de obra</h2><div class="chartbox" style="height:260px"><canvas id="c-tipos"></canvas></div>
      <div class="small muted" style="margin-top:8px">Em obra com equipe própria registrada, a mão de obra costuma ficar entre 35% e 45% do total.</div></div>
    <div class="card"><h2>Gasto por mês</h2><div class="chartbox"><canvas id="c-meses"></canvas></div></div>`;
  const c = cores(), nomes = et.map(nomeCurto);
  graficoCurva('c-curva', false);
  const barH = {indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: {legend: {labels: {boxWidth: 12, usePointStyle: true}}}, scales: {y: {grid: {display: false}}}};
  novoGrafico('c-fisfin', {type: 'bar', data: {labels: nomes, datasets: [
    {label: 'Pronto', data: et.map(e => e.pct), backgroundColor: c.verde, borderRadius: 5},
    {label: 'Dinheiro usado', data: et.map(e => e.orcado ? Math.round((gastoEtapa(e.id) - estoqueEtapa(e.id)) / e.orcado * 100) : 0), backgroundColor: et.map(e => gastoEtapa(e.id) > e.orcado ? c.verm : c.acento), borderRadius: 5},
  ]}, options: {...barH, plugins: {...barH.plugins, tooltip: {callbacks: {label: x => ` ${x.dataset.label}: ${x.raw}%`}}}, scales: {...barH.scales, x: {suggestedMax: 100, ticks: {callback: v => v + '%'}}}}});
  novoGrafico('c-etapas', {type: 'bar', data: {labels: nomes, datasets: [
    {label: 'Previsto', data: et.map(e => e.orcado), backgroundColor: c.card2, borderRadius: 5},
    {label: 'Executado', data: et.map(e => gastoEtapa(e.id)), backgroundColor: et.map(e => gastoEtapa(e.id) > e.orcado ? c.verm : c.acento), borderRadius: 5},
  ]}, options: {...barH, plugins: {...barH.plugins, tooltip: tooltipBRL}, scales: {...barH.scales, x: {ticks: {callback: v => brlCurto(v)}}}}});
  const tipos = Object.entries(TIPOS).map(([k, t]) => [t.nome, S.lancamentos.filter(l => l.tipo === k).reduce((a, l) => a + l.valor, 0)]).filter(x => x[1] > 0);
  novoGrafico('c-tipos', {type: 'doughnut', data: {labels: tipos.map(x => x[0]), datasets: [{data: tipos.map(x => x[1]), backgroundColor: [c.azul, c.amar, c.cinza, c.card2].slice(0, tipos.length), borderColor: c.card, borderWidth: 3}]},
    options: {responsive: true, maintainAspectRatio: false, cutout: '62%', plugins: {legend: {position: 'bottom', labels: {boxWidth: 12, usePointStyle: true}}, tooltip: tooltipBRL}}});
  const ms = mesesObra().filter(m => m.ini <= new Date());
  const noMes = (fn, m) => fn(m.fim) - fn(new Date(m.ini.getTime() - 1));
  novoGrafico('c-meses', {type: 'bar', data: {labels: ms.map(m => fmtMes(m.ym)), datasets: [
    {label: 'Planejado no mês', data: ms.map(m => noMes(planejadoAte, m)), backgroundColor: c.azulL, borderColor: c.azul, borderWidth: 1, borderRadius: 5},
    {label: 'Executado no mês', data: ms.map(m => noMes(executadoAte, m)), backgroundColor: c.acento, borderRadius: 5},
  ]}, options: {responsive: true, maintainAspectRatio: false, plugins: {legend: {labels: {boxWidth: 12, usePointStyle: true}}, tooltip: tooltipBRL},
    scales: {y: {ticks: {callback: v => brlCurto(v)}}, x: {grid: {display: false}}}}});
}

/* =====================================================================
   BACKUP E EXCEL
   O backup é um .zip: backup.json com os dados e as fotos/notas como arquivos.
   Backups .json antigos (fotos em base64 dentro do arquivo) continuam abrindo.
   ===================================================================== */
function renderBackup() {
  const atrasado = backupAtrasado();
  tela('backup').innerHTML = voltar() + titulo('Backup e Excel') + `
    <div class="aviso ${atrasado ? 'c-amar' : 'c-verde'}">${ic(atrasado ? 'triangle-alert' : 'circle-check')}<div><b class="t">${S.ultimoBackup ? 'Último backup: ' + new Date(S.ultimoBackup).toLocaleDateString('pt-BR') : 'Nenhum backup ainda'}</b>
      <div class="x">Os dados ficam <b>só neste iPhone</b>. Se perder o celular ou apagar o app, só o backup salva tudo. Faça toda semana.</div></div></div>
    <div class="card"><h2>${ic('hard-drive-download')} Backup</h2>
      <div class="small muted">Gera um arquivo <b>.zip</b> com tudo, inclusive as fotos. Salve em <b>Arquivos › iCloud Drive</b> ou mande para você mesma no <b>WhatsApp</b>.</div>
      <button class="btn bloco" style="margin-top:12px" onclick="gravar(this,fazerBackup)">${ic('hard-drive-download')} Fazer backup agora</button>
      <label class="btn sec bloco" style="margin-top:10px">${ic('upload')} Restaurar um backup<input type="file" class="hide" onchange="restaurarBackup(this.files[0]);this.value=''"></label>
      <div class="tiny muted" style="margin-top:8px">Aceita o backup .zip e também os arquivos .json das versões anteriores do app.</div></div>
    <div class="card"><h2>${ic('sheet')} Planilha Excel</h2>
      <div class="small muted">Resumo, etapas, gastos, folha, orçamentos, diário e curva S. Abre no Excel, no Numbers ou no Google Planilhas. Bom para mandar ao engenheiro.</div>
      <button class="btn sec bloco" style="margin-top:12px" onclick="gravar(this,exportarExcel)">${ic('sheet')} Gerar planilha</button></div>
    <div class="sec-t">Zona de cuidado</div>
    <div class="card"><button class="btn perigo bloco" onclick="recomecar()">${ic('trash-2')} Apagar tudo e começar do zero</button>
      <div class="tiny muted" style="margin-top:8px">Faça um backup antes. Não dá para desfazer.</div></div>`;
  // já deixa prontas as bibliotecas do backup e da planilha
  carregarScript('vendor/fflate.min.js', 'fflate').catch(() => {});
  carregarScript('vendor/xlsx.full.min.js', 'XLSX').catch(() => {});
}
function carregarScript(src, global) {
  if (window[global]) return Promise.resolve();
  return new Promise((ok, erro) => {
    let s = document.querySelector(`script[src="${src}"]`);
    if (!s) { s = document.createElement('script'); s.src = src; document.head.appendChild(s); }
    s.addEventListener('load', () => window[global] ? ok() : erro(new Error(src)));
    s.addEventListener('error', () => { s.remove(); erro(new Error(src)); });
  });
}
/* No iPhone, o "Compartilhar" só abre se for chamado logo depois de um toque.
   Por isso o arquivo é preparado antes e entregue num botão: oferecerArquivo(). */
async function compartilharArquivo(file) {
  if (navigator.canShare && navigator.canShare({files: [file]})) {
    try { await navigator.share({files: [file]}); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
let arquivoPronto = null, aoSalvarArquivo = null;
function oferecerArquivo(file, tit, txt, depois) {
  arquivoPronto = file; aoSalvarArquivo = depois || null;
  abrirSheet(`<h2>${tit}</h2><p class="small muted">${txt}</p>
    <div class="card row">${ic('file-text', 'lg')}<div class="mid" style="min-width:0"><div class="t" style="font-weight:700;word-break:break-all">${esc(file.name)}</div><div class="small muted">${(file.size / 1024 / 1024).toFixed(file.size > 1e6 ? 1 : 2).replace('.', ',')} MB</div></div></div>
    <div class="tiny muted" style="margin-top:8px;text-align:center">Escolha <b>Salvar em Arquivos</b> ou o <b>WhatsApp</b>.</div>
    <div class="rodape"><button class="btn sec" onclick="fecharSheet()">Fechar</button><button class="btn principal" onclick="gravar(this,salvarArquivoPronto)">${ic('share')} Salvar ou enviar</button></div>`);
}
async function salvarArquivoPronto() {
  const ok = await compartilharArquivo(arquivoPronto);
  if (ok) { if (aoSalvarArquivo) aoSalvarArquivo(); fecharSheet(); }
}
const bytesDe = b => b.arrayBuffer ? b.arrayBuffer().then(x => new Uint8Array(x))
  : new Promise((ok, erro) => { const fr = new FileReader(); fr.onload = () => ok(new Uint8Array(fr.result)); fr.onerror = () => erro(fr.error); fr.readAsArrayBuffer(b); });
const EXT = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/webp': 'webp', 'image/gif': 'gif', 'application/pdf': 'pdf'};
const extensao = a => EXT[a.mime] || ((a.nome || '').match(/\.(\w{1,5})$/) || [])[1] || 'bin';
async function fazerBackup() {
  toast('Preparando o backup…', 60000);
  try { await carregarScript('vendor/fflate.min.js', 'fflate'); } catch (e) { return toast('Não consegui carregar o compactador. Abra o app com internet uma vez e tente de novo.', 5000); }
  await salvando;
  const criado = new Date().toISOString(), meta = {}, zip = {};
  for (const k of await DB.chaves('arquivos')) {
    const a = await DB.get('arquivos', k); if (!a || !a.blob) continue;
    const caminho = `arquivos/${k}.${extensao(a)}`;
    zip[caminho] = [await bytesDe(a.blob), {level: 0}];        // fotos já são comprimidas: só guarda
    meta[k] = {nome: a.nome, mime: a.mime, caminho};
  }
  zip['backup.json'] = [fflate.strToU8(JSON.stringify({app: 'minha-obra', versao: VERSAO_ESTADO, formato: 'zip', criado, estado: S, arquivos: meta})), {level: 6}];
  zip['LEIA-ME.txt'] = fflate.strToU8('Backup do app Minha Obra.\r\nPara recuperar: abra o app, toque em Mais > Backup e Excel > Restaurar um backup e escolha este arquivo .zip.\r\n');
  const dados = fflate.zipSync(zip);
  const nome = `backup-${semAcento(S.config.nome).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'obra'}-${hoje()}.zip`;
  $$('.toast').forEach(t => t.remove());
  oferecerArquivo(new File([dados], nome, {type: 'application/zip'}), 'Backup pronto', 'Guarde este arquivo num lugar seguro. Para recuperar tudo num iPhone novo, use "Restaurar um backup".',
    () => { S.ultimoBackup = criado; S.lembreteAte = null; salvar(); render(); toast('Backup feito'); });
}
function dataURLParaBlob(u) {
  const i = u.indexOf(','), cab = u.slice(0, i), corpo = u.slice(i + 1), mime = (cab.match(/^data:([^;,]+)/) || [])[1] || 'application/octet-stream';
  if (!/;base64$/i.test(cab)) return new Blob([decodeURIComponent(corpo)], {type: mime});
  const bin = atob(corpo), a = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k);
  return new Blob([a], {type: mime});
}
/* Lê o backup (.zip novo ou .json antigo) sem mexer em nada do aparelho */
async function lerBackup(file) {
  const bytes = await bytesDe(file), arquivos = {};
  let b;
  if (bytes[0] === 0x50 && bytes[1] === 0x4B) {                 // "PK": é um .zip
    await carregarScript('vendor/fflate.min.js', 'fflate');
    const z = fflate.unzipSync(bytes);
    if (!z['backup.json']) throw new Error('zip sem backup.json');
    b = JSON.parse(fflate.strFromU8(z['backup.json']));
    for (const [id, a] of Object.entries(b.arquivos || {})) if (a && z[a.caminho]) arquivos[id] = {nome: a.nome, mime: a.mime, blob: new Blob([z[a.caminho]], {type: a.mime})};
  } else {
    b = JSON.parse(new TextDecoder().decode(bytes));
    for (const [id, a] of Object.entries(b.arquivos || {})) {
      try { if (a && a.data) arquivos[id] = {nome: a.nome, mime: a.mime, blob: dataURLParaBlob(a.data)}; }
      catch (e) { console.warn('foto ilegível no backup', id, e); }   // conta como foto faltando
    }
  }
  if (!b || b.app !== 'minha-obra' || !b.estado || !Array.isArray(b.estado.etapas) || !Array.isArray(b.estado.lancamentos)) throw new Error('arquivo inválido');
  return {criado: b.criado, estado: migrarEstado(b.estado), arquivos};
}
async function restaurarBackup(file) {
  if (!file) return;
  let lido;
  try { toast('Lendo o backup…', 60000); lido = await lerBackup(file); }
  catch (e) { console.error(e); return toast('Não consegui ler esse arquivo de backup', 4000); }
  $$('.toast').forEach(t => t.remove());
  const {estado, arquivos} = lido, faltam = idsDeArquivos(estado).filter(id => !arquivos[id]).length;
  if (!confirm(`Restaurar o backup de ${lido.criado ? new Date(lido.criado).toLocaleString('pt-BR') : 'data desconhecida'}?${faltam ? ` Atenção: ${faltam} foto(s) não vieram no arquivo.` : ''} O que está neste aparelho agora será substituído.`)) return;
  toast('Restaurando…', 60000);
  try {
    await salvando;                                             // espera gravações pendentes do estado atual
    const antigas = await DB.chaves('arquivos');
    estado.configurado = true;
    // 1) fotos do backup + dados numa transação só: se faltar espaço, nada muda
    await DB.lote(['kv', 'arquivos'], st => {
      for (const [k, a] of Object.entries(arquivos)) st.arquivos.put(a, k);
      st.kv.put(estado, 'estado');
    });
    // 2) só agora, com tudo gravado, apaga as fotos antigas que não estão no backup
    const manter = new Set(Object.keys(arquivos));
    for (const k of antigas) if (!manter.has(k)) await DB.del('arquivos', k).catch(e => console.warn(e));
  } catch (e) {
    console.error(e);
    return toast('Não deu para restaurar (o iPhone pode estar sem espaço). Nada foi apagado.', 6000);
  }
  for (const k of Object.keys(urlCache)) { URL.revokeObjectURL(urlCache[k]); delete urlCache[k]; }
  S = estado;
  aplicarTema(); $('#bv').hidden = true; fecharSheet(); ir('inicio'); toast('Backup restaurado');
}
async function exportarExcel() {
  try { await carregarScript('vendor/xlsx.full.min.js', 'XLSX'); } catch (e) { return toast('Não consegui carregar a planilha'); }
  const wb = XLSX.utils.book_new(), so = somaOrcado(), h = new Date(), s = saude(), sq = saldoEquipe();
  const nomeEt = id => (etapaPorId(id) || {}).nome || '';
  const add = (nome, linhas, dinheiro = [], larg = []) => {
    if (!linhas.length) linhas = [{'': 'Sem dados'}];
    const ws = XLSX.utils.json_to_sheet(linhas), cab = Object.keys(linhas[0]);
    const ref = XLSX.utils.decode_range(ws['!ref']);
    dinheiro.forEach(col => { const ci = cab.indexOf(col); if (ci < 0) return;
      for (let r = 1; r <= ref.e.r; r++) { const cel = ws[XLSX.utils.encode_cell({r, c: ci})]; if (cel && typeof cel.v === 'number') cel.z = '"R$" #,##0.00'; } });
    ws['!cols'] = cab.map((k, i) => ({wch: larg[i] || Math.max(12, k.length + 2)}));
    XLSX.utils.book_append_sheet(wb, ws, nome);
  };
  add('Resumo', [
    {Item: 'Obra', Valor: S.config.nome}, {Item: 'Data do relatório', Valor: h.toLocaleDateString('pt-BR')},
    {Item: 'Área construída (m²)', Valor: S.config.area}, {Item: 'Previsto (orçamento total com reserva)', Valor: previsto()},
    {Item: 'Soma das etapas', Valor: so}, {Item: 'Reserva para imprevistos', Valor: S.config.reserva},
    {Item: 'Planejado até hoje', Valor: Math.round(s.vp)}, {Item: 'Executado (tudo o que foi pago)', Valor: s.cr},
    {Item: 'Material em estoque (pago, ainda não usado)', Valor: Math.round(s.estoque)},
    {Item: 'Guardado para 13º, férias e rescisão', Valor: Math.round(sq.total * 100) / 100},
    {Item: 'Valor do que está construído', Valor: Math.round(s.va)},
    {Item: 'Avanço físico (%)', Valor: +s.fisico.toFixed(1)}, {Item: 'Avanço financeiro (%)', Valor: +s.financeiro.toFixed(1)},
    {Item: 'Deveria estar (%)', Valor: +s.planejadoPct.toFixed(1)},
    {Item: 'Saúde da obra', Valor: s.geral.t}, {Item: 'Prazo', Valor: s.prazo.titulo + (s.atraso !== undefined ? ` (${s.atraso} dias)` : '')},
    {Item: 'Custo: R$ gastos para cada R$ 1 previsto (sem material em estoque)', Valor: s.porReal ? +s.porReal.toFixed(2) : '-'},
    {Item: 'Projeção de custo final', Valor: s.custoFinal ? Math.round(s.custoFinal) : '-'},
    {Item: 'Projeção de término', Valor: s.fimProjetado ? fmtMesLongo(s.fimProjetado) : '-'},
  ], ['Valor'], [52, 26]);
  add('Etapas', S.etapas.map(e => { const g = gastoEtapa(e.id); return {
    Etapa: e.nome, 'Peso (%)': +(e.orcado / so * 100).toFixed(1), Previsto: e.orcado, Executado: g, 'Em estoque': Math.round(estoqueEtapa(e.id) * 100) / 100, Saldo: e.orcado - g,
    'Pronto (%)': e.pct, 'Dinheiro usado (%)': e.orcado ? +(g / e.orcado * 100).toFixed(1) : 0,
    'Início previsto': fmtData(e.iniPrev), 'Fim previsto': fmtData(e.fimPrev), 'Início real': fmtData(e.iniReal), 'Fim real': fmtData(e.fimReal), 'Situação': situacao(e).t, Obs: e.obs}; }),
    ['Previsto', 'Executado', 'Em estoque', 'Saldo'], [34, 9, 14, 14, 13, 14, 10, 12, 13, 13, 13, 13, 20, 30]);
  add('Gastos', [...S.lancamentos].sort((a, b) => a.data.localeCompare(b.data)).map(l => ({
    Data: fmtData(l.data), Etapa: nomeEt(l.etapaId), Tipo: (TIPOS[l.tipo] || {}).nome, Fornecedor: l.fornecedor, 'Descrição': l.descricao, Valor: l.valor,
    'Material em estoque': l.estoque ? (parteEmEstoque(l) > 0 ? 'Sim, ainda não usado' : 'Já usado') : '',
    'Nota fiscal': l.anexo ? 'Sim' : (semNotaOk(l) ? '-' : 'Falta')})), ['Valor'], [11, 30, 16, 24, 46, 14, 20, 11]);
  add('Folha', S.folhas.map(f => ({'Mês': fmtMes(f.mes), Pagamento: fmtData(f.dataPgto), Pessoas: f.pessoas, 'Salários': f.sal, 'Benefícios': f.ben, 'INSS+RAT+terceiros': f.inss,
    FGTS: f.fgts, 'Provisão 13º': f.decimo, 'Provisão férias': f.ferias, 'Encargos s/ provisões': f.incid, 'Provisão multa FGTS': f.multa, 'Custo real': f.total,
    'Entrou como gasto': Math.round(lancadoDe(f) * 100) / 100, 'Provisões': guardaProvisao(f) ? 'Guardadas' : 'Lançadas como gasto (versão antiga)'})),
    ['Salários', 'Benefícios', 'INSS+RAT+terceiros', 'FGTS', 'Provisão 13º', 'Provisão férias', 'Encargos s/ provisões', 'Provisão multa FGTS', 'Custo real', 'Entrou como gasto']);
  if (S.pagtosEquipe.length) add('Pagamentos equipe', S.pagtosEquipe.map(p => ({Data: fmtData(p.data), Tipo: TIPOS_PGTO[p.tipo] || p.tipo, Obs: p.obs, 'Valor pago': p.valor,
    'Já contado nas folhas antigas': p.doLancado, 'Saiu do guardado': p.doGuardado, 'Passou do guardado': p.extra, 'Entrou como gasto': p.gasto})),
    ['Valor pago', 'Já contado nas folhas antigas', 'Saiu do guardado', 'Passou do guardado', 'Entrou como gasto'], [11, 14, 24, 14, 26, 18, 18, 18]);
  const cot = [];
  S.cotacoes.forEach(c => { const min = Math.min(...c.propostas.map(p => p.valor)); c.propostas.forEach(p => cot.push({Item: c.item, Etapa: nomeEt(c.etapaId), Fornecedor: p.fornecedor, Valor: p.valor,
    Prazo: p.prazo, Pagamento: p.pagamento, Obs: p.obs, 'Mais barata': p.valor === min ? 'Sim' : '', Escolhida: c.escolhida === p.id ? 'Sim' : ''})); });
  add('Orçamentos', cot, ['Valor'], [34, 26, 22, 14, 14, 16, 36, 12, 11]);
  add('Diário', [...S.diario].sort((a, b) => a.data.localeCompare(b.data)).map(d => ({Data: fmtData(d.data), Etapa: nomeEt(d.etapaId), Registro: d.texto, Fotos: d.fotos.length})), [], [11, 30, 70, 8]);
  add('Curva S', mesesObra().map(m => ({'Mês': fmtMes(m.ym), 'Planejado acumulado': Math.round(planejadoAte(m.fim)),
    'Executado acumulado': m.ini <= h ? Math.round(executadoAte(m.fim < h ? m.fim : h)) : ''})), ['Planejado acumulado', 'Executado acumulado'], [10, 22, 22]);
  const buf = XLSX.write(wb, {bookType: 'xlsx', type: 'array'});
  oferecerArquivo(new File([buf], `planilha-obra-${hoje()}.xlsx`, {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),
    'Planilha pronta', 'Salve no app Arquivos ou mande pelo WhatsApp para quem precisar.');
}
function lembreteBackup() {
  if (!S.configurado || S.temExemplo || !backupAtrasado()) return;
  if (S.lembreteAte && S.lembreteAte > hoje()) return;
  if (!$('#sheet').hidden) return;
  abrirSheet(`<div style="text-align:center"><div class="passo c-amar" style="min-height:0;padding:0"><div class="grande-ic" style="width:84px;height:84px;margin-bottom:14px">${ic('hard-drive-download', 'lg')}</div></div>
    <h2>Hora do backup da semana</h2><p class="muted">${S.ultimoBackup ? 'O último foi em ' + new Date(S.ultimoBackup).toLocaleDateString('pt-BR') + '.' : 'Você ainda não fez nenhum backup.'} Os dados ficam só neste iPhone. Leva 10 segundos.</p></div>
    <div class="rodape"><button class="btn sec" onclick="S.lembreteAte=addDias(hoje(),1);salvar();fecharSheet()">Amanhã</button><button class="btn principal" onclick="gravar(this,fazerBackup)">${ic('hard-drive-download')} Fazer agora</button></div>`);
}

/* =====================================================================
   DADOS DA OBRA (configuração)
   ===================================================================== */
function renderConfig() {
  const c = S.config;
  tela('config').innerHTML = voltar() + titulo('Dados da obra') + `
    <div class="card">
      <label class="f">Nome da obra</label><input class="in" id="a-nome" value="${esc(c.nome)}">
      <div class="grid2"><div><label class="f">Área construída (m²)</label><input class="in" id="a-area" inputmode="decimal" value="${esc(c.area)}"></div>
        <div><label class="f">Orçamento total (R$)</label><input class="in" id="a-orc" inputmode="decimal" value="${valorInput(c.orcamento)}"></div>
        <div><label class="f">Início da obra</label><input class="in" type="date" id="a-ini" value="${c.inicio}"></div>
        <div><label class="f">Término previsto</label><input class="in" type="date" id="a-fim" value="${c.fim}"></div></div>
      <label class="f">Reserva para imprevistos (R$)</label><input class="in" id="a-res" inputmode="decimal" value="${valorInput(c.reserva)}">
      <div class="small muted" style="margin-top:8px">Custo previsto por m²: <b>${brl(previsto() / (c.area || 1))}</b> · reserva = ${fmtPct(c.reserva / (previsto() || 1) * 100, 1)} do previsto</div>
      <button class="btn bloco" style="margin-top:14px" onclick="gravar(this,salvarConfig)">Salvar</button></div>
    <div class="card"><h2>Ajustes automáticos</h2>
      <button class="btn sec bloco" style="margin-top:8px" onclick="if(confirm('Recalcular as datas previstas de todas as etapas a partir do início e do término da obra?')){recalcularCronograma();salvar();render();toast('Cronograma recalculado')}">${ic('calendar')} Refazer cronograma pelas datas</button>
      <button class="btn sec bloco" style="margin-top:10px" onclick="encaixarNoOrcamento()">${ic('scale')} Ajustar etapas ao orçamento</button>
      <div class="tiny muted" style="margin-top:8px">O primeiro redistribui as datas previstas. O segundo ajusta o valor de todas as etapas, na mesma proporção, para somarem o orçamento menos a reserva.</div></div>
    <div class="card"><h2>Gasto antes de usar o app</h2>
      <div class="small muted">O que foi pago antes de começar a usar o app entra como "gasto anterior", dividido entre as etapas na proporção do que cada uma já avançou.</div>
      <label class="f">Total gasto até a data abaixo (R$)</label><input class="in" id="a-it" inputmode="decimal" value="${valorInput(c.inicialTotal)}">
      <label class="f">Até a data</label><input class="in" type="date" id="a-id" value="${c.inicialData}">
      <label class="checa" style="margin-top:6px;border:0"><input type="checkbox" id="a-conf" ${c.inicialConferido ? 'checked' : ''}><span class="small">Já conferi este valor</span></label>
      <button class="btn bloco" style="margin-top:8px" onclick="gravar(this,salvarInicial)">Salvar e redistribuir</button></div>`;
}
function salvarConfig() {
  const c = S.config, ini = $('#a-ini').value || c.inicio, fim = $('#a-fim').value || c.fim;
  // confere tudo antes de mudar qualquer campo
  if (fim <= ini) return toast('O término precisa ser depois do início');
  c.nome = $('#a-nome').value.trim() || c.nome; c.area = parseValor($('#a-area').value) || c.area;
  c.orcamento = parseValor($('#a-orc').value) || c.orcamento; c.reserva = parseValor($('#a-res').value);
  c.inicio = ini; c.fim = fim;
  salvar(); render(); toast('Dados salvos');
}
function encaixarNoOrcamento() {
  const alvo = S.config.orcamento - S.config.reserva, so = somaOrcado();
  if (!so || alvo <= 0) return toast('Confira o orçamento e a reserva');
  if (!confirm(`Ajustar todas as etapas para somarem ${brl(alvo)} (orçamento ${brl(S.config.orcamento)} menos reserva ${brl(S.config.reserva)})?`)) return;
  S.etapas.forEach(e => e.orcado = Math.round(e.orcado * alvo / so));
  salvar(); render(); toast('Etapas ajustadas');
}
function salvarInicial() {
  S.config.inicialTotal = parseValor($('#a-it').value); S.config.inicialData = $('#a-id').value || S.config.inicialData;
  S.config.inicialConferido = $('#a-conf').checked;
  gerarGastoAnterior(); salvar(); render(); toast('Gasto anterior atualizado');
}
function mudarTema(t) { S.config.tema = t; salvar(); aplicarTema(); render(); }
/* O tema fica sempre escrito no <html>: "claro" ou "escuro" (o automático segue o iPhone) */
function aplicarTema() {
  const t = S && S.config ? S.config.tema : 'auto';
  const escuro = t === 'escuro' || (t !== 'claro' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.tema = escuro ? 'escuro' : 'claro';
  try { localStorage.setItem('minha-obra-tema', t || 'auto'); } catch (e) { /* sem localStorage: o app acerta o tema ao abrir */ }
  $$('meta[name=theme-color]').forEach(m => m.remove());
  const m = document.createElement('meta'); m.name = 'theme-color'; m.content = escuro ? '#000000' : '#F2F2F7'; document.head.appendChild(m);
  configurarGraficos();
}

/* =====================================================================
   COMO USAR
   ===================================================================== */
function renderAjuda() {
  tela('ajuda').innerHTML = voltar() + titulo('Como usar') + `<div class="card guia">
    <h3>Toda vez que pagar algo (1 minuto)</h3>
    <ol><li>Toque no <b>+</b> laranja. Ou escreva no <b>Lançar rápido</b>, do jeito que você falaria: <i>"paguei 1.200 de tinta na pintura, Loja Cor"</i>. Pode ditar sem vírgula, e pode falar o valor por extenso (<i>"dois mil de areia"</i>).</li>
      <li>Confira o que o app preencheu.</li><li>Toque em <b>Fotografar</b> para guardar a nota e salve.</li></ol>
    <p><b>Sem nota, não paga.</b> Pix para pessoa física também vale: tire um print do comprovante.</p>
    <h3>Comprou material antes da hora?</h3>
    <p>Ex.: porcelanato comprado na promoção para usar daqui a meses. Ao lançar, marque <b>"Material comprado antes, ainda não usado"</b>.
    Ele conta no total pago, mas não deixa o semáforo vermelho à toa: entra na conta de custo aos poucos, conforme a etapa avança.</p>
    <h3>Toda sexta-feira (15 minutos)</h3>
    <ol><li>Vá à obra. Em <b>Etapas</b>, arraste a barra <b>Pronto</b> de cada etapa que avançou. Errou? Toque em <b>Desfazer</b> no aviso.</li>
      <li>Faça um registro no <b>Diário</b> com fotos, sempre dos mesmos ângulos.</li>
      <li>Olhe o <b>semáforo</b> e os <b>alertas</b> no Início.</li>
      <li>Em <b>Notas fiscais › Faltando</b>, cobre as notas que não vieram.</li>
      <li>Faça o <b>backup</b>.</li></ol>
    <h3>Todo mês</h3>
    <ol><li>Lance a <b>folha</b> da equipe em <b>Mais › Equipe e folha</b>. Entra como gasto o que sai do bolso no mês; o 13º, as férias e a multa do FGTS ficam guardados.</li>
      <li>Quando pagar o 13º, as férias ou uma rescisão, use <b>Pagar 13º, férias ou rescisão</b> na mesma tela. Assim nada é contado duas vezes.</li>
      <li>Olhe a <b>Curva S</b>: a linha laranja (gasto) não deve correr muito na frente da azul (plano).</li>
      <li>Mande a <b>planilha Excel</b> para o engenheiro ou o arquiteto.</li></ol>
    <h3>Os três números</h3>
    <ul><li><b>Previsto</b>: o orçamento total. É o teto.</li><li><b>Planejado</b>: quanto deveria ter saído até hoje, pelo cronograma.</li><li><b>Executado</b>: o que saiu de verdade.</li></ul>
    <h3>O semáforo</h3>
    <ul><li><b>Prazo</b>: quantos dias a obra está atrás (ou na frente) do cronograma.</li>
      <li><b>Custo</b>: quanto está saindo do bolso para cada R$ 1,00 de obra pronta. Acima de R$ 1,10, acenda o alerta.</li></ul>
    <h3>Para não estourar</h3>
    <ul><li>Peça pelo menos <b>3 orçamentos</b> de tudo que é caro (use <b>Comparar orçamentos</b>).</li>
      <li>Pague empreiteiro <b>pelo que está pronto</b> (medição), nunca adiantado. Sinal pequeno e 5–10% retido até o fim.</li>
      <li>Defina acabamentos <b>antes</b> e evite mudar o projeto no meio.</li>
      <li>Use a <b>reserva</b> só para imprevistos de verdade. Mudança de gosto não é imprevisto.</li></ul>
    </div>
    <button class="btn sec bloco" onclick="mostrarBoasVindas(0)">Ver a apresentação de novo</button>`;
}

/* =====================================================================
   FOLHA DE BAIXO (sheet) E O BOTÃO +
   O que estiver em <div class="rodape"> vai para o rodapé fixo, sempre visível.
   Tocar fora ou em Cancelar com algo preenchido pede confirmação.
   ===================================================================== */
let formInicial = '', sujoExtra = false;
function estadoForm() {
  const c = $('#sheet-corpo');
  return $$('input, select, textarea', c).filter(el => el.type !== 'file').map(el => /checkbox|radio/.test(el.type) ? el.checked : el.value).join('␟') +
    '␞' + $$('.seg button.on', c).map(b => b.dataset.v || b.textContent).join(',');
}
function abrirSheet(html) {
  const corpo = $('#sheet-corpo'), pe = $('#sheet-rodape');
  corpo.innerHTML = html; pe.innerHTML = '';
  $$('.rodape', corpo).forEach(r => pe.appendChild(r));
  $('#sheet-painel').classList.toggle('com-rodape', pe.children.length > 0);
  $('#sheet').hidden = false; document.body.style.overflow = 'hidden';
  corpo.scrollTop = 0;
  sujoExtra = false; formInicial = estadoForm();
}
function fecharSheet() {
  $('#sheet').hidden = true; $('#sheet-corpo').innerHTML = ''; $('#sheet-rodape').innerHTML = ''; document.body.style.overflow = '';
  sujoExtra = false;
}
const formSujo = () => !$('#sheet').hidden && (sujoExtra || estadoForm() !== formInicial);
function cancelarSheet() {
  if ($('#sheet').hidden) return;
  if (formSujo() && !confirm('Descartar o que você preencheu?')) return;
  fecharSheet();
}

function acoesMais() {
  const li = (acao, icone, cor, t, s) => `<div class="li" onclick="${acao}"><div class="ico ${cor}">${ic(icone)}</div><div class="mid"><div class="t">${t}</div><div class="s">${s}</div></div></div>`;
  abrirSheet(`<h2>O que você quer registrar?</h2><div class="lista acoes" style="margin-top:12px">
    ${li('editarLanc()', 'wallet', 'c-verde', 'Novo gasto', 'Material, mão de obra, taxa')}
    ${li("editarLanc(null,null,true)", 'sparkles', 'c-azul', 'Lançar falando ou escrevendo', '"paguei 800 de fio na elétrica…"')}
    <label class="li">${`<div class="ico c-amar">${ic('camera')}</div><div class="mid"><div class="t">Fotografar nota e lançar</div><div class="s">Abre a câmera direto</div></div>`}
      <input type="file" accept="image/*" capture="environment" class="hide" onchange="novoGastoComFoto(this.files[0])"></label>
    ${li('editarDiario()', 'notebook-pen', 'c-verde', 'Registro no diário', 'Foto + comentário do dia')}
    ${li('lancarFolha()', 'users', 'c-amar', 'Folha do mês', 'Salários + encargos da equipe')}
    ${li("editarCotacao()", 'scale', 'c-cinza', 'Comparar orçamentos', 'Cadastrar propostas lado a lado')}
  </div>` + rodapeFechar());
}
function novoGastoComFoto(file) { if (!file) return; editarLanc(); escolherAnexo(file); }

/* =====================================================================
   LANÇAMENTO DE GASTO
   ===================================================================== */
let anexoNovo = null, anexoRemover = false;
function editarLanc(id, pre, focarTexto) {
  const l = id ? S.lancamentos.find(x => x.id === id) : {data: hoje(), etapaId: (etapaAtual()[0] || {}).id, tipo: 'material', fornecedor: '', descricao: '', valor: 0, ...(pre || {})};
  anexoNovo = null; anexoRemover = false; rapidoPendente = false;
  const forns = [...new Set(S.lancamentos.map(x => x.fornecedor).filter(Boolean))].sort();
  const est = id ? emEstoque(l) : 0;
  abrirSheet(`<h2>${id ? 'Editar gasto' : 'Novo gasto'}</h2>
    ${l.folhaId ? '<div class="faixa c-azul small">Este gasto faz parte de uma folha. Para mudar valores, exclua a folha em Mais › Equipe e folha e lance de novo.</div>' : ''}
    ${l.pgtoEquipeId ? '<div class="faixa c-azul small">Este gasto faz parte de um pagamento de 13º, férias ou rescisão. Para mudar, exclua o pagamento em Mais › Equipe e folha e lance de novo.</div>' : ''}
    ${l.inicial ? '<div class="faixa c-azul small">Este é o gasto anterior ao app, estimado. Para mudar o total, use Mais › Dados da obra.</div>' : ''}
    ${!id && !pre ? `<div class="card" style="padding:12px;margin-top:8px"><div class="small muted" style="margin-bottom:8px">${ic('sparkles', 'sm')} Escreva ou dite pelo ${ic('mic', 'sm')} do teclado e toque em Preencher</div>
      <input class="in" id="f-rapido" placeholder="paguei 800 de fio na elétrica, Loja Luz" enterkeyhint="done" onkeydown="if(event.key==='Enter')preencherDoTexto(this.value)">
      <button class="btn sec bloco sm" style="margin-top:8px" onclick="preencherDoTexto($('#f-rapido').value)">Preencher</button></div>` : ''}
    <div id="f-dica"></div>
    <label class="f">Valor (R$)</label><input class="in grande" id="f-valor" inputmode="decimal" value="${valorInput(l.valor)}" placeholder="0,00">
    <div class="grid2"><div><label class="f">Data</label><input class="in" type="date" id="f-data" value="${l.data}"></div>
      <div><label class="f">Etapa</label><select class="in" id="f-etapa">${opcoesEtapa(l.etapaId)}</select></div></div>
    <label class="f">Tipo</label>
    <div class="seg" id="f-tipo">${Object.entries(TIPOS).filter(([k]) => k !== 'inicial' || l.tipo === 'inicial').map(([k, t]) => `<button type="button" data-v="${k}" class="${l.tipo === k ? 'on' : ''}" onclick="segOn('f-tipo',this);mostrarOpcaoEstoque()">${t.nome}</button>`).join('')}</div>
    <label class="opcao" id="f-estoque-box" ${l.tipo !== 'material' ? 'hidden' : ''}><input type="checkbox" id="f-estoque" ${l.estoque ? 'checked' : ''}>
      <span><b>Material comprado antes, ainda não usado</b><span class="small muted">Ex.: porcelanato guardado para depois. Fica fora da conta de custo até a etapa avançar.${est > 0.5 ? ` Ainda em estoque: <b>${brl(est)}</b>.` : ''}</span></span></label>
    <label class="f">Fornecedor</label><input class="in" id="f-forn" list="dl-forn" value="${esc(l.fornecedor)}" placeholder="Loja, depósito, profissional"><datalist id="dl-forn">${forns.map(f => `<option value="${esc(f)}">`).join('')}</datalist>
    <label class="f">Descrição</label><input class="in" id="f-desc" value="${esc(l.descricao)}" placeholder="Ex.: 50 sacos de cimento">
    <label class="f">Nota fiscal</label>
    <div id="f-anexo-info" class="small">${l.anexo ? `${ic('receipt-text', 'sm')} ${esc(l.anexo.nome)} <button class="link" onclick="anexoRemover=true;sujoExtra=true;this.parentElement.innerHTML='A nota será removida ao salvar'">remover</button>` : '<span class="muted">Nenhuma nota anexada</span>'}</div>
    <div class="grid2" style="margin-top:8px">
      <label class="btn sec">${ic('camera')} Fotografar<input type="file" accept="image/*" capture="environment" class="hide" onchange="escolherAnexo(this.files[0]);this.value=''"></label>
      <label class="btn sec">${ic('folder-open')} Foto ou PDF<input type="file" accept="image/*,application/pdf" class="hide" onchange="escolherAnexo(this.files[0]);this.value=''"></label></div>
    <div id="f-prev"></div>
    ${id ? `<button class="btn perigo bloco" style="margin-top:22px" onclick="gravar(this,()=>excluirLanc('${id}'))">${ic('trash-2', 'sm')} Excluir gasto</button>` : ''}
    ${rodape(`salvarLanc('${id || ''}')`, id ? 'Salvar' : 'Salvar gasto')}`);
  if (l.anexo && l.anexo.mime.startsWith('image/')) urlArquivo(l.anexo.id).then(u => { if (u && $('#f-prev')) $('#f-prev').innerHTML = `<img class="img-cheia" style="margin-top:10px" src="${u}" alt="Nota">`; });
  if (focarTexto && $('#f-rapido')) $('#f-rapido').focus();
}
const tipoEscolhido = () => ($('#f-tipo button.on') || {dataset: {v: 'material'}}).dataset.v;
function mostrarOpcaoEstoque() { const b = $('#f-estoque-box'); if (b) b.hidden = tipoEscolhido() !== 'material'; }
function preencherDoTexto(txt) {
  if (!txt || !txt.trim()) return toast('Escreva o que foi pago');
  const r = interpretarTexto(txt);
  if (r.valor) $('#f-valor').value = valorInput(r.valor);
  $('#f-data').value = r.data;
  if (r.etapaId) $('#f-etapa').value = r.etapaId;
  $$('#f-tipo button').forEach(b => b.classList.toggle('on', b.dataset.v === r.tipo));
  if (r.estoque) $('#f-estoque').checked = true;
  mostrarOpcaoEstoque();
  if (r.fornecedor) $('#f-forn').value = r.fornecedor;
  $('#f-desc').value = r.descricao;
  // 13º, férias e rescisão da equipe registrada saem do guardado da folha
  const s = semAcento(txt);
  $('#f-dica').innerHTML = S.folhas.length && /\b(13|13o|decimo terceiro|ferias|rescisao)\b/.test(s)
    ? `<div class="faixa c-amar small">É o 13º, as férias ou a rescisão da equipe registrada? Lance por <button class="link" onclick="pagarEquipe()">Pagar 13º, férias ou rescisão</button> para não contar duas vezes.</div>` : '';
  document.activeElement && document.activeElement.blur();
  const nomes = {valor: 'valor', etapa: 'etapa', fornecedor: 'fornecedor'};
  toast(r.faltou.length ? 'Preenchido. Confira: ' + r.faltou.map(x => nomes[x]).join(', ') : 'Preenchido! Confira e salve');
}
function lancarRapido() {
  const t = $('#q-texto').value;
  if (!t.trim()) { $('#q-texto').focus(); return toast('Escreva o que foi pago'); }
  editarLanc(); $('#f-rapido').value = t; preencherDoTexto(t);
  rapidoPendente = true;                       // o texto só sai do Início depois que o gasto for salvo
}
async function escolherAnexo(file) {
  if (!file) return;
  const a = await prepararArquivo(file); if (!a || !$('#f-anexo-info')) return;
  anexoNovo = a; anexoRemover = false; sujoExtra = true;
  $('#f-anexo-info').innerHTML = `${ic('receipt-text', 'sm')} ${esc(anexoNovo.nome)} <span class="muted">(${Math.round(anexoNovo.blob.size / 1024)} KB)</span>`;
  $('#f-prev').innerHTML = anexoNovo.mime.startsWith('image/') ? `<img class="img-cheia" style="margin-top:10px" src="${URL.createObjectURL(anexoNovo.blob)}" alt="Nota">` : '';
}
async function salvarLanc(id) {
  const valor = parseValor($('#f-valor').value);
  if (!valor) return toast('Informe o valor');
  const tipo = tipoEscolhido();
  const dados = {data: $('#f-data').value || hoje(), etapaId: $('#f-etapa').value, tipo,
    fornecedor: $('#f-forn').value.trim(), descricao: $('#f-desc').value.trim() || 'Gasto', valor, estoque: tipo === 'material' && $('#f-estoque').checked};
  let l = id && S.lancamentos.find(x => x.id === id);
  // material em estoque: guarda o % da etapa no dia da compra; a partir dele o material vai sendo liberado
  if (dados.estoque) dados.pctCompra = l && l.estoque && l.etapaId === dados.etapaId ? l.pctCompra : (etapaPorId(dados.etapaId) || {}).pct || 0;
  if (l) { Object.assign(l, dados); if (!dados.estoque) delete l.pctCompra; } else { l = {id: uid(), anexo: null, ...dados}; S.lancamentos.push(l); }
  if ((anexoRemover || anexoNovo) && l.anexo) { await DB.del('arquivos', l.anexo.id); l.anexo = null; }
  if (anexoNovo) { const aid = uid(); await DB.put('arquivos', aid, anexoNovo); l.anexo = {id: aid, nome: anexoNovo.nome, mime: anexoNovo.mime}; anexoNovo = null; }
  await salvar();
  if (rapidoPendente) { textoRapido = ''; rapidoPendente = false; }
  fecharSheet(); render();
  const e = etapaPorId(l.etapaId), a = e && avaliar(e);
  if (l.estoque) toast('Salvo como material em estoque', 3500);
  else toast(a ? `Salvo. Atenção: ${nomeCurto(e)} ${a.texto}` : (l.anexo ? 'Gasto salvo com a nota' : 'Gasto salvo'), a ? 4500 : 2800);
}
async function excluirLanc(id) {
  if (!confirm('Excluir este gasto? Não dá para desfazer.')) return;
  const l = S.lancamentos.find(x => x.id === id);
  if (l.anexo) await DB.del('arquivos', l.anexo.id);
  S.lancamentos = S.lancamentos.filter(x => x.id !== id);
  await salvar(); fecharSheet(); render(); toast('Gasto excluído');
}

/* ---------- etapa ---------- */
function editarEtapa(id) {
  const e = id ? etapaPorId(id) : {nome: '', orcado: 0, pct: 0, iniPrev: hoje(), fimPrev: addDias(hoje(), 30), iniReal: '', fimReal: '', obs: ''};
  const g = id ? gastoEtapa(id) : 0, est = id ? estoqueEtapa(id) : 0, s = id && situacao(e);
  abrirSheet(`<h2>${id ? esc(e.nome) : 'Nova etapa'}</h2>
    ${id ? `<div class="row wrapf" style="gap:6px;margin-top:4px"><span class="pill ${s.c}">${ic(s.ic, 'sm')} ${s.t}</span></div>
      <div class="small muted" style="margin-top:6px">Gasto até agora: <b>${brl(g)}</b> de ${brl(e.orcado)}${est > 0.5 ? ` · em estoque ${brl(est)}` : ''}</div>` : ''}
    <label class="f">Quanto está pronto: <b id="e-pv">${e.pct}%</b></label>
    <input type="range" id="e-pct" min="0" max="100" step="5" value="${e.pct}" aria-label="Quanto está pronto" oninput="$('#e-pv').textContent=this.value+'%'">
    <label class="f">Nome</label><input class="in" id="e-nome" value="${esc(e.nome)}">
    <label class="f">Valor previsto da etapa (R$)</label><input class="in" id="e-orc" inputmode="decimal" value="${valorInput(e.orcado)}">
    <div class="grid2"><div><label class="f">Início previsto</label><input class="in" type="date" id="e-ip" value="${e.iniPrev}"></div>
      <div><label class="f">Fim previsto</label><input class="in" type="date" id="e-fp" value="${e.fimPrev}"></div>
      <div><label class="f">Início real</label><input class="in" type="date" id="e-ir" value="${e.iniReal}"></div>
      <div><label class="f">Fim real</label><input class="in" type="date" id="e-fr" value="${e.fimReal}"></div></div>
    <label class="f">Observações</label><textarea class="in" id="e-obs">${esc(e.obs)}</textarea>
    ${id ? `<button class="btn sec bloco" style="margin-top:22px" onclick="fecharSheet();filtroG.etapa='${id}';ir('gastos')">Ver gastos desta etapa</button>
      <button class="btn perigo bloco" style="margin-top:10px" onclick="excluirEtapa('${id}')">${ic('trash-2', 'sm')} Excluir etapa</button>` : ''}
    ${rodape(`salvarEtapa('${id || ''}')`, 'Salvar')}`);
}
function salvarEtapa(id) {
  const d = {nome: $('#e-nome').value.trim(), orcado: parseValor($('#e-orc').value), pct: +$('#e-pct').value, iniPrev: $('#e-ip').value, fimPrev: $('#e-fp').value,
    iniReal: $('#e-ir').value, fimReal: $('#e-fr').value, obs: $('#e-obs').value};
  if (!d.nome) return toast('Dê um nome à etapa');
  if (!d.iniPrev || !d.fimPrev || d.fimPrev < d.iniPrev) return toast('Confira as datas previstas');
  if (d.pct > 0 && !d.iniReal) d.iniReal = hoje();
  if (d.pct >= 100 && !d.fimReal) d.fimReal = hoje();
  if (d.pct < 100) d.fimReal = '';                // sem 100%, a etapa ainda não terminou
  if (id) Object.assign(etapaPorId(id), d); else S.etapas.push({id: uid(), ...d});
  salvar(); fecharSheet(); render(); toast('Etapa salva');
}
function excluirEtapa(id) {
  const n = S.lancamentos.filter(l => l.etapaId === id).length;
  if (n) return toast(`Esta etapa tem ${n} gasto(s). Mude-os de etapa antes de excluir.`);
  if (!confirm('Excluir esta etapa?')) return;
  S.etapas = S.etapas.filter(e => e.id !== id); salvar(); fecharSheet(); render();
}

/* =====================================================================
   PRIMEIRO ACESSO: apresentação + configuração da obra
   ===================================================================== */
const PASSOS = [
  {ic: 'house', c: 'c-verde', t: 'Boas-vindas ao Minha Obra', html: () => `<p>Saiba quanto a obra vai custar, quanto já saiu do bolso e em que fase ela está. Tudo fica guardado <b>só neste iPhone</b>.</p>` +
    (instalado() ? `<div class="exemplo">${ic('circle-check')} <b>App instalado.</b> Você já está usando pela Tela de Início.</div>`
      : `<div class="exemplo"><b>Primeiro, instale o app:</b><ol>
        <li>No Safari, toque nos <b>três pontinhos</b> <span class="share-ic">${ic('ellipsis')}</span> na barra do endereço e depois em <span class="share-ic">${ic('share')}</span> <b>Compartilhar</b>.
          <div class="small muted" style="margin-top:4px">Em iPhones com sistema mais antigo, o <b>Compartilhar</b> já aparece direto na barra de baixo.</div></li>
        <li>Role e toque em <b>Adicionar à Tela de Início</b></li><li>Toque em <b>Adicionar</b> e abra pelo novo ícone</li></ol></div>`)},
  {ic: 'sparkles', c: 'c-azul', t: 'Lançar um gasto', html: () => `<p>Toque no botão laranja <b>+</b> ou escreva no <b>Lançar rápido</b>. Pode falar pelo ${ic('mic', 'sm')} do teclado:</p>
    <div class="exemplo"><i>"paguei 3.500 de cimento e areia na fundação, Loja X"</i></div><p>O app preenche o valor, a etapa e a loja. Você só confere e salva.</p>`},
  {ic: 'camera', c: 'c-amar', t: 'Fotografar a nota', html: () => `<p>No lançamento, toque em <b>Fotografar</b>. A foto da nota fica guardada junto com o gasto.</p>
    <p>Depois, ache qualquer nota por <b>loja, etapa ou mês</b> em <b>Mais › Notas fiscais</b>.</p>`},
  {ic: 'hard-drive-download', c: 'c-verm', t: 'Backup toda semana', html: () => `<p>Como os dados ficam só no iPhone, faça um <b>backup</b> toda semana. O app vai lembrar você.</p>
    <p>O arquivo pode ser salvo no <b>app Arquivos (iCloud)</b> ou enviado pelo <b>WhatsApp</b>.</p>`},
];
let passoBV = 0;
function mostrarBoasVindas(i = 0) {
  passoBV = i; const p = PASSOS[i], ult = i === PASSOS.length - 1, bv = $('#bv');
  bv.hidden = false;
  bv.innerHTML = `<div class="wrap"><div class="row between" style="min-height:44px"><span></span>${!ult ? `<button class="link" onclick="mostrarBoasVindas(${PASSOS.length - 1})">Pular</button>` : ''}</div>
    <div class="passo ${p.c}"><div class="grande-ic">${ic(p.ic)}</div><h1>${p.t}</h1>${p.html()}</div>
    <div class="pontos">${PASSOS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
    ${ult ? `${ehIOS() && !instalado() ? `<div class="faixa c-amar small">${ic('info', 'sm')} Instale o app <b>antes</b> de configurar. O que for preenchido no Safari não aparece no ícone da Tela de Início.</div>` : ''}
      <button class="btn bloco" onclick="mostrarConfiguracao()">Configurar minha obra</button>
      <button class="btn sec bloco" style="margin-top:10px" onclick="gravar(this,explorarExemplo)">Explorar uma obra de exemplo</button>
      <label class="btn sec bloco" style="margin-top:10px">${ic('upload')} Já tenho um backup<input type="file" class="hide" onchange="restaurarBackup(this.files[0]);this.value=''"></label>
      ${S && S.configurado ? `<button class="link bloco" style="margin-top:14px;width:100%;justify-content:center" onclick="$('#bv').hidden=true">Fechar</button>` : ''}`
    : `<button class="btn bloco" onclick="mostrarBoasVindas(${i + 1})">Continuar</button>${i > 0 ? `<button class="btn sec bloco" style="margin-top:10px" onclick="mostrarBoasVindas(${i - 1})">Voltar</button>` : ''}`}</div>`;
  bv.scrollTop = 0;
}
// deslizar o dedo para os lados troca o passo da apresentação
let toqueX = null;
document.addEventListener('touchstart', e => { if (!$('#bv').hidden && $('.passo')) toqueX = e.touches[0].clientX; }, {passive: true});
document.addEventListener('touchend', e => {
  if (toqueX === null) return; const dx = e.changedTouches[0].clientX - toqueX; toqueX = null;
  if (Math.abs(dx) < 60 || !$('.passo')) return;
  if (dx < 0 && passoBV < PASSOS.length - 1) mostrarBoasVindas(passoBV + 1);
  if (dx > 0 && passoBV > 0) mostrarBoasVindas(passoBV - 1);
}, {passive: true});

const resp = {nome: '', area: '', pavimentos: 1, extras: [], orcamento: '', reservaPct: 10, inicio: '', fim: '', gasto: '', status: {}};
function mostrarConfiguracao() {
  const bv = $('#bv'); bv.hidden = false;
  bv.innerHTML = `<div class="wrap">${titulo('Sua obra', 'Responda o que souber. Tudo pode ser mudado depois.')}
    <div class="sec-t">A casa</div><div class="card">
      <label class="f">Nome da obra</label><input class="in" placeholder="Ex.: Minha casa" value="${esc(resp.nome)}" oninput="resp.nome=this.value">
      <label class="f">Área construída (m²)</label><input class="in" inputmode="decimal" placeholder="Ex.: 250" value="${esc(resp.area)}" oninput="resp.area=this.value;resumoSetup()">
      <label class="f">Pavimentos</label><div class="seg" id="s-pav">${[1, 2, 3].map(n => `<button class="${resp.pavimentos === n ? 'on' : ''}" onclick="resp.pavimentos=${n};segOn('s-pav',this);etapasSetup()">${n === 1 ? 'Térrea' : n === 2 ? '2 andares' : '3 ou mais'}</button>`).join('')}</div>
      <label class="f">Itens extras</label><div class="chips wrapf">${EXTRAS.map(x => `<button class="chip ${resp.extras.includes(x.id) ? 'on' : ''}" onclick="alternarExtra('${x.id}',this)">${x.nome}</button>`).join('')}</div></div>
    <div class="sec-t">O dinheiro</div><div class="card">
      <label class="f">Orçamento total da obra (R$)</label><input class="in grande" inputmode="decimal" placeholder="0,00" value="${esc(resp.orcamento)}" oninput="resp.orcamento=this.value;resumoSetup()">
      <label class="f">Reserva para imprevistos</label><div class="seg" id="s-res">${[5, 10, 15].map(n => `<button class="${resp.reservaPct === n ? 'on' : ''}" onclick="resp.reservaPct=${n};segOn('s-res',this);resumoSetup()">${n}%${n === 10 ? ' (recomendado)' : ''}</button>`).join('')}</div>
      <div class="small muted" id="s-resumo" style="margin-top:10px"></div></div>
    <div class="sec-t">O prazo</div><div class="card"><div class="grid2">
      <div><label class="f">Início da obra</label><input class="in" type="date" value="${resp.inicio}" onchange="resp.inicio=this.value"></div>
      <div><label class="f">Término previsto</label><input class="in" type="date" value="${resp.fim}" onchange="resp.fim=this.value"></div></div></div>
    <div class="sec-t">Até hoje</div><div class="card">
      <label class="f">Quanto já foi gasto até hoje (R$)</label><input class="in" inputmode="decimal" placeholder="0,00 se ainda não começou" value="${esc(resp.gasto)}" oninput="resp.gasto=this.value">
      <div class="tiny muted" style="margin-top:6px">Pode ser aproximado. Você confere e corrige depois.</div>
      <label class="f" style="margin-top:18px">Em que pé está cada etapa?</label><div id="s-etapas"></div></div>
    <button class="btn bloco" style="margin-top:8px" onclick="gravar(this,criarObra)">${ic('circle-check')} Criar minha obra</button>
    <button class="btn sec bloco" style="margin-top:10px" onclick="mostrarBoasVindas(${PASSOS.length - 1})">Voltar</button></div>`;
  etapasSetup(); resumoSetup(); bv.scrollTop = 0;
}
function alternarExtra(id, el) {
  resp.extras = resp.extras.includes(id) ? resp.extras.filter(x => x !== id) : [...resp.extras, id];
  el.classList.toggle('on'); etapasSetup();
}
function etapasSetup() {
  const est = [['nao', 'Não começou'], ['fazendo', 'Fazendo'], ['pronta', 'Pronta']];
  $('#s-etapas').innerHTML = montarEtapas(resp.pavimentos, resp.extras).map(m => `<div class="tri"><div class="n">${esc(m.nome)}<div class="tiny muted">${esc(m.ajuda)}</div></div>
    <div class="seg" id="st-${m.id}">${est.map(([k, n]) => `<button class="${(resp.status[m.id] || 'nao') === k ? 'on' : ''}" onclick="resp.status['${m.id}']='${k}';segOn('st-${m.id}',this)">${n}</button>`).join('')}</div></div>`).join('');
}
function resumoSetup() {
  const orc = parseValor(resp.orcamento), area = parseValor(resp.area), res = orc * resp.reservaPct / 100;
  $('#s-resumo').innerHTML = orc ? `${brl(orc - res)} para as etapas + ${brl(res)} guardados para imprevistos${area ? ` · ${brl(orc / area)} por m²` : ''}` : 'A reserva é um dinheiro separado para o que ninguém consegue prever.';
}
async function criarObra() {
  const r = {...resp, area: parseValor(resp.area), orcamento: parseValor(resp.orcamento), gasto: parseValor(resp.gasto)};
  if (!r.area) return toast('Informe a área construída');
  if (!r.orcamento) return toast('Informe o orçamento total');
  if (!r.inicio || !r.fim) return toast('Informe o início e o término');
  if (r.fim <= r.inicio) return toast('O término precisa ser depois do início');
  if (r.gasto > r.orcamento && !confirm('O valor já gasto é maior que o orçamento. Está certo?')) return;
  if (ehIOS() && !instalado() && !confirm('Você está no Safari, fora do app instalado. O que for criado aqui não aparece no ícone da Tela de Início. Criar mesmo assim?')) return;
  S = gerarObra(r);
  gerarGastoAnterior();
  S.lembreteAte = addDias(hoje(), 2);
  await DB.limpar('arquivos'); await salvar();
  $('#bv').hidden = true; aplicarTema(); ir('inicio');
  toast('Obra criada! Confira as etapas e o % de cada uma.', 4000);
}
async function explorarExemplo() {
  toast('Montando a obra de exemplo…');
  await DB.limpar('arquivos'); await criarExemplo(); await salvar();
  $('#bv').hidden = true; aplicarTema(); ir('inicio');
}
async function sairDoExemplo() {
  if (!confirm('Apagar a obra de exemplo e configurar a sua?')) return;
  await DB.limpar('arquivos'); S = estadoVazio(); await salvar(); mostrarConfiguracao();
}
async function recomecar() {
  if (!confirm('Apagar TUDO deste aparelho (gastos, notas, fotos, etapas)? Faça um backup antes. Não dá para desfazer.')) return;
  if (!confirm('Tem certeza? Esta é a última confirmação.')) return;
  await DB.limpar('arquivos'); S = estadoVazio(); await salvar(); mostrarBoasVindas(0);
}

/* =====================================================================
   INÍCIO DO APP
   ===================================================================== */
async function iniciar() {
  try { await DB.abrir(); S = await DB.get('kv', 'estado'); }
  catch (e) { document.body.innerHTML = '<p style="padding:40px 24px;font-size:18px">Este navegador não deixou guardar dados. No iPhone, abra no Safari fora do modo privado.</p>'; return; }
  // dados gravados por versões antigas do app: atualiza o formato e grava de novo
  if (S && S.versao !== VERSAO_ESTADO) { S = migrarEstado(S); if (S.configurado) salvar(); }
  aplicarTema();
  if (!S || !S.configurado) { S = S || estadoVazio(); mostrarBoasVindas(0); }
  else { ir('inicio'); setTimeout(lembreteBackup, 900); }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { aplicarTema(); render(); });
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
  // ao voltar para o app num outro dia, a data de "hoje" e os alertas se atualizam (sem apagar o que estava digitado)
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S && S.configurado && hoje() !== diaRender) render(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') cancelarSheet(); });
}
document.addEventListener('DOMContentLoaded', iniciar);
