// Regras de pontuação do imóvel. Cada item tem um peso; a nota vem da resposta
// marcada (tabela → nota automática) ou é escolhida à mão. Pontos = nota × peso.
// Pontuação final = soma dos pontos de todos os itens com nota.

const ck = (k) => (d) => (d.checklist || {})[k];

export const ITENS_NOTA = {
  tipo: { rotulo: 'Tipo do imóvel', peso: 1, resposta: (d) => d.tipo, tabela: { casa_edicula: 5, casa: 4, casa_cima: 3, apto_baixo: 2, apto_alto: 0 } },
  total_2anos: { rotulo: 'Total em 2 anos', peso: 3 },
  comodos: { rotulo: 'Quartos, suítes e banheiros', peso: 3 },
  mobiliado: { rotulo: 'Mobiliado', peso: 1, resposta: (d) => d.mobiliado, tabela: { nao: 1, semi: 3, sim: 5 } },
  localizacao: { rotulo: 'Localização e distância do trabalho', peso: 3 },
  garagem: { rotulo: 'Garagem', peso: 3, resposta: (d) => d.garagem, tabela: { sim: 2, nao: 0 } },
  tomadas: { rotulo: 'Tomadas', peso: 1, resposta: ck('tomadas'), tabela: { v127: 2, v220: 1 } },
  ar_condicionado: { rotulo: 'Ar-condicionado', peso: 2, resposta: ck('ar_condicionado'), tabela: { sim: 5, nao: 0 } },
  pontos_ar: { rotulo: 'Pontos de instalação para ar', peso: 1, resposta: ck('pontos_ar'), tabela: { sim: 3, nao: 0 } },
  sol: { rotulo: 'Sol', peso: 1, resposta: ck('sol'), tabela: { manha: 2, tarde: 0 } },
  rua_silenciosa: { rotulo: 'Rua silenciosa', peso: 1, resposta: ck('rua_silenciosa'), tabela: { sim: 3, nao: 0 } },
  sem_umidade: { rotulo: 'Sem umidade ou infiltração', peso: 2, resposta: ck('sem_umidade'), tabela: { sim: 2, nao: -3 } },
  pressao_agua: { rotulo: 'Pressão da água', peso: 1, resposta: ck('pressao_agua'), tabela: { sim: 3, nao: 0 } },
  sinal_celular: { rotulo: 'Sinal de celular e internet móvel', peso: 3, resposta: ck('sinal_celular'), tabela: { sim: 4, nao: -4 } },
  internet_cabo: { rotulo: 'Internet a cabo', peso: 3, resposta: ck('internet_cabo'), tabela: { sim: 5, nao: -5 } },
  rua_segura: { rotulo: 'Sensação de segurança na região', peso: 3, resposta: ck('rua_segura'), tabela: { sim: 5, nao: 0 } },
};

/** Nota automática do item a partir da resposta marcada (undefined se não há). */
export function notaAuto(item, d) {
  const r = ITENS_NOTA[item];
  return r.tabela ? r.tabela[r.resposta(d)] : undefined;
}

/** Nota em vigor: a escolhida à mão, senão a automática. null = sem nota. */
export function notaItem(item, d) {
  const manual = (d.notas || {})[item];
  if (manual !== undefined && manual !== null) return manual;
  return notaAuto(item, d) ?? null;
}

/** Valores do seletor: 0 a 5, mais as notas negativas que a regra do item usa. */
export function opcoesNota(item) {
  const negativas = Object.values(ITENS_NOTA[item].tabela || {}).filter((n) => n < 0);
  return [...new Set([...negativas, 0, 1, 2, 3, 4, 5])].sort((a, b) => a - b);
}

// Bônus fora da escala de notas: pontos somados direto ao total.
const BONUS = [
  {
    item: 'ar_qtd',
    rotulo: 'Aparelhos de ar-condicionado (+1 cada)',
    quantidade: (d) => ((d.checklist || {}).ar_condicionado === 'sim' ? Math.max(0, Number(d.ar_qtd) || 0) : 0),
  },
];

/** Detalhamento e total. */
export function calcularPontuacao(d) {
  const linhas = [];
  let total = 0;
  for (const [item, regra] of Object.entries(ITENS_NOTA)) {
    const nota = notaItem(item, d);
    if (nota === null) continue;
    const pontos = nota * regra.peso;
    total += pontos;
    linhas.push({ item, rotulo: regra.rotulo, nota, peso: regra.peso, pontos });
  }
  for (const b of BONUS) {
    const qtd = b.quantidade(d);
    if (!qtd) continue;
    total += qtd;
    linhas.push({ item: b.item, rotulo: b.rotulo, nota: qtd, peso: 1, pontos: qtd });
  }
  return { total, linhas };
}

/** "12", "−3" (sinal de menos tipográfico). */
export const fmtPontos = (n) => (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('pt-BR');
