// Ficha do imóvel: mesma tela para cadastrar e editar.
import { api } from './api.js';
import { estado, carregarImoveis, substituirImovel, removerImovel } from './estado.js';
import { comprimir, enfileirar, listarFila, removerDaFila, vincularNovas, enviarPendentes, progressoVideo, VIDEO_MAX } from './fotos.js';
import {
  $, $$, esc, reais, numBR, lerDinheiro, ehLink, linkWhats, normalizarLink, normalizarEndereco,
  debounce, toast, confirmar, TIPOS, STATUS, CHECKLIST, CHECK_NEUTRO, LIMITE_ALUGUEL, grupoTipo, opcoesCheck,
} from './util.js';
import { ITENS_NOTA, notaAuto, notaItem, opcoesNota, calcularPontuacao, fmtPontos } from './pontuacao.js';

const CAMPOS_TEXTO = ['link', 'corretor', 'imobiliaria', 'whatsapp', 'endereco', 'bairro', 'maps_link', 'visita_em', 'motivo_descarte', 'anotacoes', 'indice_reajuste'];
const VALORES = ['aluguel', 'condominio', 'iptu_ano', 'taxa_lixo', 'seguro_ano']; // em R$
const CAMPOS_DINHEIRO = [...VALORES, 'area', 'km_terminal', 'caucao_alugueis'];
const CAMPOS_INTEIROS = ['quartos', 'suites', 'banheiros', 'vagas', 'andar', 'minutos_terminal', 'ar_qtd', 'pontos_ar_qtd'];
const CAMPOS_RADIO = ['tipo', 'elevador', 'mobiliado', 'status', 'rescisao_12m', 'garagem', 'garagem_coberta'];
const SIM_NAO = { sim: 'Sim', nao: 'Não' };

// Velocidade dos vídeos no visualizador (vale para o app todo enquanto ele estiver aberto).
let velocidadeVideo = 1;
const fmtVel = (v) => v.toFixed(1).replace('.', ',') + 'x';

/** Botão pequeno com a nota do item (toque para escolher). */
const notaBtn = (item) =>
  `<button type="button" class="nota-item" data-nota="${item}" aria-label="Nota: ${esc(ITENS_NOTA[item].rotulo)}"><b>–</b><small>×${ITENS_NOTA[item].peso}</small></button>`;
const rotuloNota = (texto, item) => `<div class="rotulo-nota"><span>${texto}</span>${notaBtn(item)}</div>`;
const numero = (nome, rotulo) => campo(nome, rotulo, 'type="number" inputmode="numeric" min="0"');

const unicos = (campo) =>
  [...new Set(estado.imoveis.map((i) => (i[campo] || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

const radios = (nome, opcoes, classe = '') =>
  `<div class="opcoes ${classe}" role="radiogroup">${Object.entries(opcoes)
    .map(([v, r]) => `<label><input type="radio" name="${nome}" value="${v}"><span>${esc(r)}</span></label>`)
    .join('')}</div>`;

const campo = (nome, rotulo, extra = '') =>
  `<label class="campo"><span>${rotulo}</span><input name="${nome}" ${extra}></label>`;

export async function abrirFicha(app, id, { veioDaLista = false } = {}) {
  let im = id ? estado.imoveis.find((x) => x.id === id) || null : null;
  if (id) {
    try {
      im = (await api('imoveis/' + id)).imovel;
      substituirImovel(im);
    } catch (e) {
      if (e.status === 404) {
        toast('Esse imóvel não existe mais.', 'erro');
        location.replace('#/');
        return null;
      }
      if (!im) {
        app.innerHTML = `<header class="topo"><a href="#/" class="icone voltar" aria-label="Voltar">←</a><h1>Imóvel</h1></header><div class="vazio"><p>${esc(e.message)}</p></div>`;
        return null;
      }
    }
  }
  if (!estado.carregado) carregarImoveis().catch(() => {});

  const chaveRascunho = 'cv-rascunho-' + (id || 'novo');
  const camadas = [];
  let saindo = false;
  let aposVoltar = null;
  let fecharVisor = null;
  let rascunho = null;
  try {
    rascunho = JSON.parse(localStorage.getItem(chaveRascunho));
  } catch {}
  const base = im || { status: 'a_visitar', checklist: {} };
  const valores = rascunho ? { ...base, ...rascunho.valores } : base;

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  app.innerHTML = `
    <header class="topo">
      <a href="#/" class="icone voltar" id="btn-voltar" aria-label="Voltar para a lista">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </a>
      <h1>${im ? esc(im.codigo) : 'Novo imóvel'}</h1>
    </header>
    <div class="pendentes" hidden></div>
    <div class="aviso-rascunho" id="aviso-rascunho" ${rascunho ? '' : 'hidden'}>
      <span>Rascunho não salvo restaurado deste aparelho.</span>
      <button type="button" class="link-btn" id="descartar-rascunho">Descartar</button>
    </div>
    <form class="ficha" id="ficha" novalidate autocomplete="off">
      ${im ? '' : '<p class="dica">O código (AR-…) é gerado ao salvar.</p>'}

      <section class="bloco">
        <h2>Anúncio e contato</h2>
        <div class="com-botao">
          ${campo('link', 'Link do anúncio', 'type="url" inputmode="url" placeholder="https://…"')}
          <button type="button" class="btn sec" id="abrir-link">Abrir</button>
        </div>
        ${campo('corretor', 'Corretor', 'list="dl-corretor" autocapitalize="words"')}
        ${campo('imobiliaria', 'Imobiliária', 'list="dl-imobiliaria" autocapitalize="words"')}
        <div class="com-botao">
          ${campo('whatsapp', 'WhatsApp', 'type="tel" inputmode="tel" placeholder="(27) 99999-9999"')}
          <button type="button" class="btn whats" id="abrir-whats">WhatsApp</button>
        </div>
        <div class="alerta-dup" id="dup" hidden></div>
      </section>

      <section class="bloco">
        <h2>Imóvel</h2>
        <div class="campo">${rotuloNota('Tipo', 'tipo')}${radios('tipo', TIPOS, 'grade2 tipos')}</div>
        ${campo('endereco', 'Endereço', 'autocapitalize="words"')}
        ${campo('bairro', 'Bairro', 'list="dl-bairro" autocapitalize="words"')}
        <div class="campo">
          ${rotuloNota('Quartos, suítes e banheiros', 'comodos')}
          <div class="grade2c igual">
            ${numero('quartos', 'Quartos')}
            ${numero('suites', 'Suítes')}
            ${numero('banheiros', 'Banheiros')}
            ${campo('area', 'Área (m²)', 'inputmode="decimal"')}
          </div>
        </div>
        <div class="so-apto grade2c">
          ${numero('andar', 'Andar')}
          <div class="campo"><span>Elevador</span>${radios('elevador', SIM_NAO)}</div>
        </div>
        <div class="campo">${rotuloNota('Mobiliado', 'mobiliado')}${radios('mobiliado', { nao: 'Não', semi: 'Semi', sim: 'Sim' })}</div>
      </section>

      <section class="bloco">
        <h2>Valores</h2>
        <div class="grade2c igual">
          ${campo('aluguel', 'Aluguel/mês (R$)', 'inputmode="decimal" class="dinheiro"')}
          ${campo('condominio', 'Condomínio/mês', 'inputmode="decimal" class="dinheiro"')}
          ${campo('iptu_ano', 'IPTU/ano', 'inputmode="decimal" class="dinheiro"')}
          ${campo('taxa_lixo', 'ITMR/ano', 'inputmode="decimal" class="dinheiro"')}
          ${campo('seguro_ano', 'Seguro residencial/ano', 'inputmode="decimal" class="dinheiro"')}
          ${campo('caucao_alugueis', 'Caução (nº de aluguéis)', 'inputmode="decimal"')}
        </div>
        <p class="alerta-caro" id="alerta-caro" hidden>Aluguel acima de ${reais(LIMITE_ALUGUEL)}</p>
        <p class="dica" id="caucao-valor" hidden></p>
        ${campo('indice_reajuste', 'Índice de reajuste', 'list="dl-indice" placeholder="IGP-M, IPCA…"')}
        <div class="campo"><span>Rescisão após 12 meses?</span>${radios('rescisao_12m', SIM_NAO)}</div>
        <div class="total" id="total"></div>
        <div class="total total2">
          <span>Total em 2 anos<small>24 × mensais + 2 × anuais</small></span>
          <b id="total2"></b>
          ${notaBtn('total_2anos')}
        </div>
      </section>

      <section class="bloco">
        <h2>Localização</h2>
        ${campo('maps_link', 'Link do Google Maps', 'type="url" inputmode="url" placeholder="Cole o link aqui"')}
        <div class="botoes2">
          <button type="button" class="btn sec" id="minha-loc">📍 Usar minha localização</button>
          <button type="button" class="btn sec" id="abrir-maps">🗺️ Abrir no Maps</button>
        </div>
        <div class="campo terminal">
          <span>Distância até o terminal (HGT Aracruz)</span>
          <div class="grade-terminal">
            <label class="campo"><span>Minutos de carro</span><input name="minutos_terminal" type="number" inputmode="numeric" min="0"></label>
            <label class="campo"><span>Km</span><input name="km_terminal" inputmode="decimal"></label>
            <button type="button" class="btn sec" id="calc-terminal">Calcular</button>
          </div>
          <p class="dica" id="status-terminal">Calcula sozinho ao colar o link do Maps.</p>
        </div>
        <div class="nota-secao">${rotuloNota('Nota da localização (inclui a distância do trabalho)', 'localizacao')}</div>
      </section>

      <section class="bloco">
        <h2>Fotos e vídeos</h2>
        <div class="botoes2">
          <label class="btn pri"><input type="file" accept="image/*" capture="environment" multiple id="in-camera" hidden>📷 Foto</label>
          <label class="btn pri"><input type="file" accept="video/*" capture="environment" id="in-filmar" hidden>🎥 Filmar</label>
        </div>
        <label class="btn sec largura"><input type="file" accept="image/*,video/*" multiple id="in-galeria" hidden>🖼️ Escolher da galeria</label>
        <p class="dica" id="status-fotos"></p>
        <div class="galeria" id="galeria"></div>
      </section>

      <section class="bloco">
        <h2>Checklist da visita</h2>
        <div class="checklist">
          <div class="item-check">
            ${rotuloNota('Garagem', 'garagem')}
            ${radios('garagem', SIM_NAO, 'tri')}
            <div class="so-garagem grade2c">
              <div class="campo"><span>Coberta?</span>${radios('garagem_coberta', SIM_NAO, 'tri')}</div>
              ${numero('vagas', 'Quantos carros')}
            </div>
          </div>
          ${Object.entries(CHECKLIST)
            .map(
              ([k, r]) => `<div class="item-check">
                ${rotuloNota(esc(r), k)}
                ${radios('ck_' + k, opcoesCheck(k), CHECK_NEUTRO.includes(k) ? 'tri neutro' : 'tri')}
                ${k === 'ar_condicionado' ? `<div class="qtd so-ar">${numero('ar_qtd', 'Quantidade de aparelhos')}</div>` : ''}
                ${k === 'pontos_ar' ? `<div class="qtd so-pontos-ar">${numero('pontos_ar_qtd', 'Quantidade de pontos')}</div>` : ''}
              </div>`,
            )
            .join('')}
        </div>
      </section>

      <section class="bloco">
        <h2>Avaliação</h2>
        <div class="campo"><span>Status</span>${radios('status', STATUS, 'chips-status')}</div>
        ${campo('visita_em', 'Data e hora da visita', 'type="datetime-local"')}
        <label class="campo so-descarte"><span>Motivo do descarte</span><textarea name="motivo_descarte" rows="2"></textarea></label>
        <div class="pontuacao">
          <div class="pont-total"><span>Pontuação do imóvel</span><b id="pont-total">0</b></div>
          <details>
            <summary>Ver cálculo</summary>
            <table id="pont-tabela"></table>
          </details>
          <p class="dica">A nota de cada item aparece ao lado dele: vem da resposta marcada e pode ser trocada tocando nela. Pontos = nota × peso.</p>
        </div>
      </section>

      <section class="bloco">
        <h2>Anotações</h2>
        <textarea name="anotacoes" rows="8" class="anotacoes" placeholder="Impressões da visita, combinados com o corretor…"></textarea>
        ${
          SR
            ? `<button type="button" class="btn sec mic" id="mic" aria-pressed="false">🎤 Ditar</button><p class="parcial" id="parcial" aria-live="polite"></p>`
            : '<p class="dica">Para ditar, use o microfone do teclado.</p>'
        }
      </section>

      <datalist id="dl-bairro">${unicos('bairro').map((b) => `<option value="${esc(b)}">`).join('')}</datalist>
      <datalist id="dl-corretor">${unicos('corretor').map((b) => `<option value="${esc(b)}">`).join('')}</datalist>
      <datalist id="dl-indice">${['IGP-M', 'IPCA', 'INPC', 'IVAR'].map((x) => `<option value="${x}">`).join('')}</datalist>
      <datalist id="dl-imobiliaria">${unicos('imobiliaria').map((b) => `<option value="${esc(b)}">`).join('')}</datalist>
    </form>
    <div class="barra-acoes">
      ${im ? '<button type="button" class="btn perigo-contorno" id="excluir">Excluir</button>' : ''}
      <button type="button" class="btn pri grande" id="salvar">Salvar</button>
    </div>`;

  const form = $('#ficha');
  const el = (nome) => form.elements[nome];

  // ── Preenche ──
  let notas = {}; // notas escolhidas à mão, por item
  const decimal = (n) => (n == null || n === '' ? '' : String(n).replace('.', ','));
  function preencher(v) {
    CAMPOS_TEXTO.forEach((c) => (el(c).value = v[c] ?? ''));
    VALORES.forEach((c) => (el(c).value = numBR(v[c])));
    ['area', 'km_terminal', 'caucao_alugueis'].forEach((c) => (el(c).value = decimal(v[c])));
    CAMPOS_INTEIROS.forEach((c) => (el(c).value = v[c] ?? ''));
    // Cadastros antigos tinham só "Vagas": se havia vaga, há garagem.
    const garagem = v.garagem ?? (Number(v.vagas) > 0 ? 'sim' : null);
    CAMPOS_RADIO.forEach((c) => $$(`input[name="${c}"]`, form).forEach((r) => (r.checked = r.value === (c === 'garagem' ? garagem : v[c]))));
    Object.keys(CHECKLIST).forEach((k) =>
      $$(`input[name="ck_${k}"]`, form).forEach((r) => (r.checked = r.value === (v.checklist || {})[k])),
    );
    notas = { ...(v.notas || {}) };
    atualizarTudo();
  }

  // ── Coleta ──
  function coletar() {
    const d = {};
    CAMPOS_TEXTO.forEach((c) => (d[c] = el(c).value.trim() || null));
    d.anotacoes = el('anotacoes').value || null;
    CAMPOS_DINHEIRO.forEach((c) => (d[c] = lerDinheiro(el(c).value)));
    CAMPOS_INTEIROS.forEach((c) => {
      const n = parseInt(el(c).value, 10);
      d[c] = Number.isFinite(n) && n >= 0 ? n : null;
    });
    CAMPOS_RADIO.forEach((c) => (d[c] = $(`input[name="${c}"]:checked`, form)?.value || null));
    d.checklist = {};
    Object.keys(CHECKLIST).forEach((k) => {
      const v = $(`input[name="ck_${k}"]:checked`, form)?.value;
      if (v) d.checklist[k] = v;
    });
    if (grupoTipo(d.tipo) !== 'apto') {
      d.andar = null;
      d.elevador = null;
    }
    if (d.garagem === 'nao') {
      d.garagem_coberta = null;
      d.vagas = null;
    }
    if (d.checklist.ar_condicionado === 'nao') d.ar_qtd = null;
    if (d.checklist.pontos_ar === 'nao') d.pontos_ar_qtd = null;
    if (d.status !== 'descartado') d.motivo_descarte = null;
    d.notas = { ...notas };
    d.pontuacao = calcularPontuacao(d).total;
    return d;
  }

  // ── Campos calculados e condicionais ──
  function atualizarTudo() {
    const d = coletar();
    const mensais = (d.aluguel || 0) + (d.condominio || 0);
    const anuais = (d.iptu_ano || 0) + (d.taxa_lixo || 0) + (d.seguro_ano || 0);
    $('#total').innerHTML = `<span>Total mensal${anuais ? '<small>inclui IPTU, ITMR e seguro ÷ 12</small>' : ''}</span><b>${reais(mensais + anuais / 12)}</b>`;
    $('#total2').textContent = reais(mensais * 24 + anuais * 2);
    const caro = (d.aluguel || 0) > LIMITE_ALUGUEL;
    el('aluguel').classList.toggle('alerta', caro);
    $('#total').classList.toggle('caro', caro);
    $('#alerta-caro').hidden = !caro;
    const caucao = $('#caucao-valor');
    caucao.hidden = !(d.caucao_alugueis && d.aluguel);
    caucao.textContent = caucao.hidden ? '' : `Caução: ${decimal(d.caucao_alugueis)} × aluguel = ${reais(d.caucao_alugueis * d.aluguel)}`;
    form.classList.toggle('eh-apto', grupoTipo(d.tipo) === 'apto');
    form.classList.toggle('eh-descarte', d.status === 'descartado');
    form.classList.toggle('tem-garagem', d.garagem === 'sim');
    form.classList.toggle('tem-ar', d.checklist.ar_condicionado === 'sim');
    form.classList.toggle('tem-pontos-ar', d.checklist.pontos_ar === 'sim');
    desenharNotas(d);
    verificarDuplicados(d);
  }

  function verificarDuplicados(d) {
    const link = normalizarLink(d.link);
    const end = normalizarEndereco(d.endereco);
    const achados = [];
    for (const o of estado.imoveis) {
      if (o.id === id) continue;
      const motivos = [];
      if (link && normalizarLink(o.link) === link) motivos.push('mesmo link');
      if (end.length >= 8 && normalizarEndereco(o.endereco) === end) motivos.push('mesmo endereço');
      if (motivos.length) achados.push(`<a href="#/imovel/${o.id}">${esc(o.codigo)}</a> (${motivos.join(' e ')})`);
    }
    const box = $('#dup');
    box.hidden = !achados.length;
    box.innerHTML = achados.length ? `⚠️ Possível duplicado: ${achados.join(', ')}` : '';
  }

  // ── Rascunho automático ──
  let sujo = !!rascunho; // rascunho restaurado também conta como alteração não salva
  const salvarRascunho = debounce(() => {
    try {
      localStorage.setItem(chaveRascunho, JSON.stringify({ valores: coletar(), base: im?.atualizado_em || null, ts: Date.now() }));
    } catch {}
  }, 400);
  const mudou = () => {
    sujo = true;
    atualizarTudo();
    salvarRascunho();
  };
  form.addEventListener('input', mudou);
  form.addEventListener('change', mudou);
  VALORES.forEach((c) =>
    el(c).addEventListener('blur', () => {
      const n = lerDinheiro(el(c).value);
      if (n !== null) el(c).value = numBR(n);
    }),
  );
  window.addEventListener('pagehide', salvarRascunhoJa);
  function salvarRascunhoJa() {
    if (!sujo) return;
    try {
      localStorage.setItem(chaveRascunho, JSON.stringify({ valores: coletar(), base: im?.atualizado_em || null, ts: Date.now() }));
    } catch {}
  }

  $('#descartar-rascunho').onclick = async () => {
    const ok = await confirmar({
      titulo: 'Descartar rascunho?',
      texto: id ? 'A ficha volta a mostrar o que está salvo no servidor.' : 'O formulário fica em branco e as fotos ainda não enviadas deste cadastro são apagadas.',
      ok: 'Descartar',
      perigo: true,
    });
    if (!ok) return;
    localStorage.removeItem(chaveRascunho);
    sujo = false;
    if (!id) for (const it of (await listarFila()).filter((i) => !i.imovel_id)) await removerDaFila(it.uid);
    $('#aviso-rascunho').hidden = true;
    preencher(base);
    desenharGaleria();
  };

  // ── Notas e pontuação ──
  function desenharNotas(d) {
    $$('[data-nota]', app).forEach((b) => {
      const item = b.dataset.nota;
      const n = notaItem(item, d);
      b.querySelector('b').textContent = n === null ? '–' : fmtPontos(n);
      b.classList.toggle('vazia', n === null);
      b.classList.toggle('manual', notas[item] != null);
      b.classList.toggle('neg', n !== null && n < 0);
    });
    const { total, linhas } = calcularPontuacao(d);
    const t = $('#pont-total');
    t.textContent = `${fmtPontos(total)} pts`;
    t.classList.toggle('neg', total < 0);
    $('#pont-tabela').innerHTML = linhas.length
      ? `<tr><th>Item</th><th>Nota</th><th>Peso</th><th>Pontos</th></tr>` +
        linhas
          .map((l) => `<tr><td>${esc(l.rotulo)}</td><td>${fmtPontos(l.nota)}</td><td>×${l.peso}</td><td class="${l.pontos < 0 ? 'neg' : ''}">${fmtPontos(l.pontos)}</td></tr>`)
          .join('') +
        `<tr class="soma"><td colspan="3">Total</td><td>${fmtPontos(total)}</td></tr>`
      : '<tr><td>Nenhum item com nota ainda.</td></tr>';
  }

  function abrirSeletorNota(item) {
    const regra = ITENS_NOTA[item];
    const d = coletar();
    const auto = notaAuto(item, d);
    const atual = notaItem(item, d);
    const fundo = document.createElement('div');
    fundo.className = 'modal-fundo';
    fundo.innerHTML = `
      <div class="modal seletor-nota" role="dialog" aria-modal="true" aria-labelledby="sn-t">
        <h2 id="sn-t">${esc(regra.rotulo)}</h2>
        <p>Peso ${regra.peso}: cada ponto de nota vale ${regra.peso} na pontuação.${
          auto !== undefined ? ` Pela resposta marcada, a nota é <b>${fmtPontos(auto)}</b>.` : ''
        }</p>
        <div class="grade-notas">${opcoesNota(item)
          .map((n) => `<button type="button" data-v="${n}" class="${n === atual ? 'atual' : ''} ${n < 0 ? 'neg' : ''}">${fmtPontos(n)}</button>`)
          .join('')}</div>
        <div class="modal-acoes">
          <button type="button" class="btn sec" data-r="0">Cancelar</button>
          <button type="button" class="btn sec" data-v="auto">${regra.tabela ? 'Usar a da resposta' : 'Sem nota'}</button>
        </div>
      </div>`;
    const fechar = () => fundo.remove();
    fundo.addEventListener('click', (e) => {
      if (e.target === fundo || e.target.closest('[data-r]')) return fechar();
      const b = e.target.closest('[data-v]');
      if (!b) return;
      if (b.dataset.v === 'auto') delete notas[item];
      else notas[item] = Number(b.dataset.v);
      fechar();
      mudou();
    });
    document.body.appendChild(fundo);
  }
  app.addEventListener('click', (e) => {
    const b = e.target.closest('[data-nota]');
    if (b) abrirSeletorNota(b.dataset.nota);
  });
  // Mudou a resposta de um item: a nota volta a ser a automática dessa resposta.
  form.addEventListener('change', (e) => {
    const nome = e.target.name || '';
    const item = nome.startsWith('ck_') ? nome.slice(3) : nome;
    if (ITENS_NOTA[item]?.tabela && notas[item] != null) {
      delete notas[item];
      atualizarTudo();
    }
  });

  // ── Botões de abrir ──
  const abrir = (url) => window.open(url, '_blank', 'noopener');
  $('#abrir-link').onclick = () => (ehLink(el('link').value) ? abrir(el('link').value.trim()) : toast('Cole um link começando com https://', 'erro'));
  $('#abrir-whats').onclick = () => {
    const u = linkWhats(el('whatsapp').value);
    u ? abrir(u) : toast('Digite o número do WhatsApp.', 'erro');
  };
  $('#abrir-maps').onclick = () => {
    const l = el('maps_link').value.trim();
    if (ehLink(l)) return abrir(l);
    const e = el('endereco').value.trim();
    if (e) return abrir('https://maps.google.com/?q=' + encodeURIComponent(`${e}, ${el('bairro').value}, Aracruz - ES`));
    toast('Cole o link do Maps ou preencha o endereço.', 'erro');
  };
  $('#minha-loc').onclick = () => {
    if (!navigator.geolocation) return toast('Este aparelho não informa a localização.', 'erro');
    const btn = $('#minha-loc');
    btn.disabled = true;
    btn.textContent = 'Localizando…';
    navigator.geolocation.getCurrentPosition(
      (p) => {
        el('maps_link').value = `https://maps.google.com/?q=${p.coords.latitude.toFixed(6)},${p.coords.longitude.toFixed(6)}`;
        mudou();
        calcularTerminal(true);
        toast(`Localização registrada (precisão ~${Math.round(p.coords.accuracy)} m).`);
        btn.disabled = false;
        btn.textContent = '📍 Usar minha localização';
      },
      (err) => {
        toast(err.code === 1 ? 'Permita o acesso à localização nas configurações do navegador.' : 'Não consegui obter a localização. Tente ao ar livre.', 'erro');
        btn.disabled = false;
        btn.textContent = '📍 Usar minha localização';
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  };

  // ── Distância até o terminal ──
  let ultimoLinkCalculado = el('maps_link').value.trim();
  async function calcularTerminal(automatico = false) {
    const link = el('maps_link').value.trim();
    const endereco = [el('endereco').value, el('bairro').value].filter((x) => x.trim()).join(', ');
    if (automatico && !ehLink(link)) return;
    if (!link && !endereco) return toast('Cole o link do Maps ou preencha o endereço.', 'erro');
    const st = $('#status-terminal');
    const btn = $('#calc-terminal');
    btn.disabled = true;
    st.textContent = 'Calculando rota até o terminal…';
    try {
      const r = await api('distancia', { metodo: 'POST', corpo: { link, endereco } });
      ultimoLinkCalculado = link;
      el('minutos_terminal').value = r.minutos;
      el('km_terminal').value = String(r.km).replace('.', ',');
      mudou();
      st.textContent =
        r.origem === 'link'
          ? `✓ ${r.minutos} min · ${String(r.km).replace('.', ',')} km de carro (pelo link do Maps)`
          : `≈ ${r.minutos} min · ${String(r.km).replace('.', ',')} km — aproximado pelo endereço. Para precisão, use "Usar minha localização" no imóvel.`;
    } catch (e) {
      st.textContent = e.status === 0 ? 'Sem conexão — calcule depois.' : e.message;
    } finally {
      btn.disabled = false;
    }
  }
  $('#calc-terminal').onclick = () => calcularTerminal(false);
  const autoTerminal = debounce(() => {
    const l = el('maps_link').value.trim();
    if (ehLink(l) && l !== ultimoLinkCalculado) calcularTerminal(true);
  }, 900);
  el('maps_link').addEventListener('input', autoTerminal);
  el('maps_link').addEventListener('change', autoTerminal);

  // ── Fotos ──
  const urlsLocais = new Map();
  let itensGaleria = [];
  let arrastandoGaleria = false;
  let redesenharDepois = false;
  let bloquearCliqueAte = 0;

  async function desenharGaleria() {
    if (arrastandoGaleria) {
      redesenharDepois = true; // não mexe na galeria no meio de um arraste
      return;
    }
    const fila = (await listarFila()).filter((i) => (id ? i.imovel_id === id : !i.imovel_id));
    const doServidor = (im?.fotos || []).map((f) => ({
      tipo: 'servidor', id: f.id, url: f.url, video: f.tipo === 'video', capa: f.id === im.capa_foto_id,
    }));
    const pendentes = fila.map((i) => {
      if (!urlsLocais.has(i.uid)) urlsLocais.set(i.uid, URL.createObjectURL(i.blob));
      return { tipo: 'pendente', uid: i.uid, url: urlsLocais.get(i.uid), video: i.tipo === 'video', capa: false };
    });
    if (!doServidor.some((f) => !f.video)) {
      const primeira = pendentes.find((f) => !f.video);
      if (primeira) primeira.capa = true;
    }
    itensGaleria = [...doServidor, ...pendentes];
    $('#galeria').innerHTML = itensGaleria
      .map((f, i) => {
        const pct = progressoVideo.get(f.uid);
        const midia = f.video
          ? `<video src="${esc(f.url)}#t=0.1" preload="metadata" muted playsinline></video><span class="play" aria-hidden="true">▶</span>`
          : `<img src="${esc(f.url)}" alt="" loading="lazy">`;
        const arrastavel = f.tipo === 'servidor' ? ` arrastavel" data-id="${f.id}` : '';
        return `<button type="button" class="miniatura${arrastavel}" data-i="${i}" aria-label="Ver ${f.video ? 'vídeo' : 'foto'} ${i + 1}">
          ${midia}
          ${f.capa ? '<span class="selo capa">Capa</span>' : ''}
          ${f.tipo === 'pendente' ? `<span class="selo pend">${!id ? 'envia ao salvar' : pct != null ? `enviando ${pct}%` : 'pendente'}</span>` : ''}
        </button>`;
      })
      .join('');
    const nPend = pendentes.length;
    const nVid = itensGaleria.filter((f) => f.video).length;
    const nFot = itensGaleria.length - nVid;
    const partes = [nFot && `${nFot} foto${nFot > 1 ? 's' : ''}`, nVid && `${nVid} vídeo${nVid > 1 ? 's' : ''}`].filter(Boolean);
    $('#status-fotos').textContent = itensGaleria.length
      ? `${partes.join(' e ')}${nPend ? ` · ${nPend} aguardando envio` : ''} · toque para ampliar` +
        (doServidor.length > 1 ? ' · segure e arraste para mudar a ordem' : '')
      : '';
  }

  $('#galeria').addEventListener('click', (e) => {
    if (Date.now() < bloquearCliqueAte) return; // o toque que terminou um arraste não abre a foto
    const b = e.target.closest('.miniatura');
    if (b) abrirVisor(Number(b.dataset.i));
  });
  $('#galeria').addEventListener('contextmenu', (e) => e.preventDefault());

  // ── Reordenar fotos e vídeos: segurar e arrastar ──
  async function salvarOrdemFotos(ids) {
    const anterior = im.fotos;
    const porId = new Map(im.fotos.map((f) => [f.id, f]));
    im.fotos = [...ids.map((i) => porId.get(i)).filter(Boolean), ...im.fotos.filter((f) => !ids.includes(f.id))];
    recalcularCapa();
    substituirImovel(im);
    desenharGaleria();
    try {
      im = (await api(`imoveis/${id}/ordem-fotos`, { metodo: 'POST', corpo: { ids } })).imovel;
      substituirImovel(im);
      desenharGaleria();
    } catch (e) {
      im.fotos = anterior;
      recalcularCapa();
      substituirImovel(im);
      desenharGaleria();
      toast(e.status === 0 ? 'Sem conexão — a nova ordem não foi salva.' : e.message, 'erro');
    }
  }
  const sortGaleria = window.Sortable
    ? Sortable.create($('#galeria'), {
        draggable: '.miniatura.arrastavel',
        delay: 350, // segurar ~meio segundo antes de arrastar (o toque rápido abre a foto)
        delayOnTouchOnly: true,
        touchStartThreshold: 8, // mexeu o dedo antes disso = rolagem da página, não arraste
        forceFallback: true,
        fallbackTolerance: 3,
        animation: 160,
        ghostClass: 'fantasma',
        chosenClass: 'escolhido-foto',
        onChoose: () => navigator.vibrate?.(25),
        onStart: () => {
          arrastandoGaleria = true;
        },
        onEnd: (ev) => {
          arrastandoGaleria = false;
          bloquearCliqueAte = Date.now() + 400;
          if (ev.oldIndex !== ev.newIndex) {
            redesenharDepois = false;
            salvarOrdemFotos($$('#galeria .miniatura.arrastavel').map((el) => Number(el.dataset.id)));
          } else if (redesenharDepois) {
            redesenharDepois = false;
            desenharGaleria();
          }
        },
      })
    : null;

  async function receberArquivos(lista) {
    const ehVideo = (f) => f.type.startsWith('video/') || /\.(mp4|mov|webm|3gp|m4v)$/i.test(f.name);
    const arquivos = [...lista].filter((f) => ehVideo(f) || f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
    if (!arquivos.length) return;
    const st = $('#status-fotos');
    let feitas = 0;
    for (const f of arquivos) {
      st.textContent = `Preparando ${++feitas} de ${arquivos.length}…`;
      try {
        if (ehVideo(f)) {
          if (f.size > VIDEO_MAX) {
            toast(`Vídeo grande demais (${Math.round(f.size / 1048576)} MB). O limite é 300 MB — grave trechos mais curtos.`, 'erro');
            continue;
          }
          await enfileirar(f, id || null, 'video');
        } else {
          await enfileirar(await comprimir(f), id || null);
        }
      } catch {
        toast('Um dos arquivos não pôde ser lido.', 'erro');
      }
    }
    if (!id) {
      sujo = true;
      salvarRascunhoJa();
    }
    desenharGaleria();
  }
  ['#in-camera', '#in-filmar', '#in-galeria'].forEach((s) =>
    $(s).addEventListener('change', (e) => {
      receberArquivos(e.target.files);
      e.target.value = '';
    }),
  );

  function recalcularCapa() {
    const fotos = im.fotos.filter((f) => f.tipo !== 'video');
    const c = fotos.find((f) => f.id === im.capa_foto_id) || fotos[0];
    im.capa_foto_id = c?.id ?? null;
    im.capa_url = c?.url ?? null;
  }

  const aoEnviar = (e) => {
    if (!im || e.detail.imovel_id !== id) return;
    if (!im.fotos.some((f) => f.id === e.detail.foto.id)) im.fotos.push(e.detail.foto);
    const u = urlsLocais.get(e.detail.uid);
    if (u) URL.revokeObjectURL(u), urlsLocais.delete(e.detail.uid);
    recalcularCapa();
    substituirImovel(im);
    desenharGaleria();
  };
  const aoErro = (e) => toast('Arquivo recusado pelo servidor: ' + e.detail.msg, 'erro');
  const aoFila = () => desenharGaleria();
  window.addEventListener('foto-enviada', aoEnviar);
  window.addEventListener('foto-erro', aoErro);
  window.addEventListener('fila-fotos', aoFila);

  // ── Visualizador em tela cheia (deslizar) ──
  function abrirVisor(inicio) {
    const v = document.createElement('div');
    v.className = 'visor';
    v.setAttribute('role', 'dialog');
    v.setAttribute('aria-label', 'Fotos');
    v.innerHTML = `
      <div class="visor-topo">
        <button type="button" class="icone claro" data-a="fechar" aria-label="Fechar">✕</button>
        <span class="visor-cont"></span>
        <span></span>
      </div>
      <div class="visor-trilho">${itensGaleria
        .map((f) => `<div class="visor-slide">${f.video ? `<video src="${esc(f.url)}" controls playsinline preload="metadata"></video>` : `<img src="${esc(f.url)}" alt="">`}</div>`)
        .join('')}</div>
      <div class="visor-acoes">
        <button type="button" class="btn claro" data-a="capa">★ Marcar como capa</button>
        <button type="button" class="vel" data-a="vel" aria-label="Velocidade de reprodução">${fmtVel(velocidadeVideo)}</button>
        <button type="button" class="btn perigo" data-a="excluir">Excluir</button>
      </div>`;
    document.body.appendChild(v);
    document.body.classList.add('travado');
    const trilho = $('.visor-trilho', v);
    const aplicarVelocidade = () => {
      $$('video', v).forEach((vid) => {
        vid.defaultPlaybackRate = velocidadeVideo;
        vid.playbackRate = velocidadeVideo;
      });
      $('[data-a="vel"]', v).textContent = fmtVel(velocidadeVideo);
    };
    aplicarVelocidade();
    // Alguns navegadores voltam a 1x ao carregar o vídeo: reaplica.
    $$('video', v).forEach((vid) => vid.addEventListener('loadedmetadata', () => (vid.playbackRate = velocidadeVideo)));
    const atual = () => Math.round(trilho.scrollLeft / trilho.clientWidth);
    const atualizarVisor = () => {
      const i = Math.min(atual(), itensGaleria.length - 1);
      const f = itensGaleria[i];
      if (!f) return;
      $('.visor-cont', v).textContent = `${i + 1} / ${itensGaleria.length}`;
      const bc = $('[data-a="capa"]', v);
      bc.disabled = f.capa || f.video || f.tipo === 'pendente';
      bc.textContent = f.capa ? '★ É a capa' : f.video ? 'Vídeo (não vira capa)' : f.tipo === 'pendente' ? 'Aguardando envio' : '★ Marcar como capa';
      $('[data-a="vel"]', v).style.visibility = f.video ? 'visible' : 'hidden';
      // Pausa vídeos que saíram da tela.
      $$('video', v).forEach((vid, k) => k !== i && !vid.paused && vid.pause());
    };
    trilho.addEventListener('scroll', debounce(atualizarVisor, 60));
    requestAnimationFrame(() => {
      trilho.scrollLeft = inicio * trilho.clientWidth;
      atualizarVisor();
    });
    // O visor ocupa uma entrada no histórico: o "voltar" do Android fecha só ele.
    empilhar('visor');
    fecharVisor = () => {
      v.remove();
      document.body.classList.remove('travado');
      document.removeEventListener('keydown', tecla);
      fecharVisor = null;
    };
    const fechar = () => history.back();
    const tecla = (e) => {
      if (e.key === 'Escape') fechar();
      if (e.key === 'ArrowRight') trilho.scrollBy({ left: trilho.clientWidth, behavior: 'smooth' });
      if (e.key === 'ArrowLeft') trilho.scrollBy({ left: -trilho.clientWidth, behavior: 'smooth' });
    };
    document.addEventListener('keydown', tecla);

    v.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      if (a === 'fechar') return fechar();
      if (a === 'vel') {
        // 1,0x → 1,5x → 2,0x → 1,0x …
        velocidadeVideo = velocidadeVideo === 1 ? 1.5 : velocidadeVideo === 1.5 ? 2 : 1;
        aplicarVelocidade();
        return;
      }
      const f = itensGaleria[atual()];
      if (!f) return;
      if (a === 'capa' && f.tipo === 'servidor') {
        try {
          im = (await api(`imoveis/${id}/capa`, { metodo: 'POST', corpo: { foto_id: f.id } })).imovel;
          substituirImovel(im);
          await desenharGaleria();
          atualizarVisor();
          toast('Capa definida.');
        } catch (err) {
          toast(err.status === 0 ? 'Sem conexão — tente de novo.' : err.message, 'erro');
        }
      }
      if (a === 'excluir') {
        const ok = await confirmar({ titulo: `Excluir ${f.video ? 'este vídeo' : 'esta foto'}?`, texto: 'Não dá para desfazer.', ok: 'Excluir', perigo: true });
        if (!ok) return;
        try {
          if (f.tipo === 'servidor') {
            await api(`fotos/${f.id}/excluir`, { metodo: 'POST' });
            im.fotos = im.fotos.filter((x) => x.id !== f.id);
            recalcularCapa();
            substituirImovel(im);
          } else {
            await removerDaFila(f.uid);
          }
          fechar();
          desenharGaleria();
          toast(f.video ? 'Vídeo excluído.' : 'Foto excluída.');
        } catch (err) {
          toast(err.status === 0 ? 'Sem conexão — tente de novo.' : err.message, 'erro');
        }
      }
    });
  }

  // ── Ditado (Web Speech API) ──
  let rec = null;
  let ouvindo = false;
  function acrescentar(txt) {
    txt = txt.trim();
    if (!txt) return;
    const ta = el('anotacoes');
    const atual = ta.value.replace(/\s+$/, '');
    const inicioFrase = !atual || /[.!?\n]$/.test(atual);
    if (inicioFrase) txt = txt.charAt(0).toUpperCase() + txt.slice(1);
    ta.value = atual + (atual ? (atual.endsWith('\n') ? '' : ' ') : '') + txt;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function pararDitado() {
    ouvindo = false;
    try {
      rec?.stop();
    } catch {}
    const b = $('#mic');
    if (b) {
      b.classList.remove('gravando');
      b.setAttribute('aria-pressed', 'false');
      b.textContent = '🎤 Ditar';
    }
    const p = $('#parcial');
    if (p) p.textContent = '';
  }
  if (SR) {
    $('#mic').onclick = () => {
      if (ouvindo) return pararDitado();
      rec = new SR();
      rec.lang = 'pt-BR';
      rec.interimResults = true;
      rec.continuous = false; // reinicia a cada frase: evita texto duplicado no Android
      rec.onresult = (e) => {
        let final = '';
        let parcial = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i][0].transcript;
          if (e.results[i].isFinal) final += t;
          else parcial += t;
        }
        $('#parcial').textContent = parcial;
        if (final) acrescentar(final);
      };
      rec.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          toast('Permita o uso do microfone para ditar.', 'erro');
          pararDitado();
        } else if (e.error === 'network') {
          toast('O ditado precisa de internet.', 'erro');
          pararDitado();
        }
      };
      rec.onend = () => {
        if (!ouvindo) return;
        try {
          rec.start();
        } catch {
          pararDitado();
        }
      };
      try {
        rec.start();
        ouvindo = true;
        const b = $('#mic');
        b.classList.add('gravando');
        b.setAttribute('aria-pressed', 'true');
        b.textContent = '⏹ Parar ditado';
      } catch {
        toast('Não consegui iniciar o microfone.', 'erro');
      }
    };
  }

  // ── Salvar ──
  $('#salvar').onclick = async () => {
    const d = coletar();
    for (const [c, nome] of [['link', 'Link do anúncio'], ['maps_link', 'Link do Maps']]) {
      if (d[c] && !ehLink(d[c])) {
        toast(`${nome}: precisa começar com https://`, 'erro');
        el(c).focus();
        return;
      }
    }
    const btn = $('#salvar');
    btn.disabled = true;
    btn.textContent = 'Salvando…';
    try {
      const r = await api(id ? 'imoveis/' + id : 'imoveis', { metodo: 'POST', corpo: d });
      localStorage.removeItem(chaveRascunho);
      sujo = false;
      substituirImovel(r.imovel);
      if (!id) {
        vincularNovas(r.imovel.id);
        toast(`Salvo como ${r.imovel.codigo} ✓`, 'ok');
        irParaLista(camadas.length, '#/imovel/' + r.imovel.id);
        return;
      }
      im = r.imovel;
      $('#aviso-rascunho').hidden = true;
      toast('Salvo ✓', 'ok');
    } catch (e) {
      salvarRascunhoJa();
      toast(e.status === 0 ? 'Sem sinal. Está tudo guardado no aparelho — toque em Salvar quando a conexão voltar.' : e.message, 'erro');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Salvar';
    }
  };

  // ── Excluir ──
  $('#excluir')?.addEventListener('click', async () => {
    const ok = await confirmar({
      titulo: `Excluir ${im.codigo}?`,
      texto: 'O imóvel e todas as fotos dele serão apagados. Não dá para desfazer. O código não será reutilizado.',
      ok: 'Excluir',
      perigo: true,
    });
    if (!ok) return;
    try {
      await api(`imoveis/${id}/excluir`, { metodo: 'POST' });
      localStorage.removeItem(chaveRascunho);
      for (const it of (await listarFila()).filter((i) => i.imovel_id === id)) await removerDaFila(it.uid);
      removerImovel(id);
      sujo = false;
      toast(`${im.codigo} excluído.`);
      irParaLista(camadas.length);
    } catch (e) {
      toast(e.status === 0 ? 'Sem conexão — tente de novo.' : e.message, 'erro');
    }
  });

  // ── Botão "voltar" do Android / navegador ──
  // Pilha de camadas no histórico: 'ficha' (a própria tela) e 'visor' (foto/vídeo aberto).
  function empilhar(nome) {
    history.pushState({ camada: nome }, '');
    camadas.push(nome);
  }
  function trocarRota(destino) {
    history.replaceState({ veioDaLista }, '', destino);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
  /** Sai da ficha. `acima` = quantas entradas nossas ainda estão no topo do histórico. */
  function irParaLista(acima, destino = '#/') {
    saindo = true;
    if (destino === '#/' && veioDaLista) return history.go(-(acima + 1)); // volta à lista que já existe
    if (!acima) return trocarRota(destino);
    aposVoltar = () => trocarRota(destino);
    history.go(-acima);
  }
  async function descartarAlteracoes() {
    localStorage.removeItem(chaveRascunho);
    sujo = false;
    if (!id) for (const it of (await listarFila()).filter((i) => !i.imovel_id)) await removerDaFila(it.uid);
  }
  const aoVoltar = async () => {
    if (saindo) {
      const f = aposVoltar;
      aposVoltar = null;
      f?.();
      return;
    }
    const camada = camadas.pop();
    if (!camada) return;
    // Com uma janela de confirmação aberta, o "voltar" só cancela a janela.
    const modal = $('.modal-fundo');
    if (modal) {
      empilhar(camada);
      modal.querySelector('[data-r="0"]')?.click();
      return;
    }
    if (camada === 'visor') return fecharVisor?.();
    if (!sujo) return irParaLista(0);
    empilhar('ficha'); // continua na ficha enquanto pergunta
    const ok = await confirmar({
      titulo: 'Sair sem salvar?',
      texto: 'Há alterações que ainda não foram salvas. Se sair agora, elas serão perdidas.',
      ok: 'Sair sem salvar',
      perigo: true,
    });
    if (!ok) return;
    await descartarAlteracoes();
    irParaLista(camadas.length);
  };
  window.addEventListener('popstate', aoVoltar);
  $('#btn-voltar').addEventListener('click', (e) => {
    e.preventDefault();
    history.back(); // mesmo comportamento do botão do Android
  });
  if (history.state?.camada) {
    camadas.push('ficha'); // recarregou a página já na ficha: a entrada de proteção já existe
    if (history.state.camada === 'visor') camadas.push('visor');
  } else {
    history.replaceState({ veioDaLista }, '');
    empilhar('ficha');
  }

  preencher(valores);
  desenharGaleria();
  if (id) enviarPendentes();

  return () => {
    sortGaleria?.destroy();
    window.removeEventListener('popstate', aoVoltar);
    salvarRascunhoJa();
    pararDitado();
    window.removeEventListener('pagehide', salvarRascunhoJa);
    window.removeEventListener('foto-enviada', aoEnviar);
    window.removeEventListener('foto-erro', aoErro);
    window.removeEventListener('fila-fotos', aoFila);
    urlsLocais.forEach((u) => URL.revokeObjectURL(u));
    $('.visor')?.remove();
    document.body.classList.remove('travado');
  };
}
