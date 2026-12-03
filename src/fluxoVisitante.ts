// O fluxo do visitante na igreja, explicado — conteúdo da tela "Fluxo do visitante" e do PDF.
// Sai das MESMAS regras do sistema (machine.ts, actions.ts, alertas.ts) e usa os nomes e prazos
// configurados pela igreja: termo do grupo, nomes das etapas e funções, prazos dos avisos.
// Mudou uma regra do funil? Atualize aqui também (teste: fluxo-visitante.test.ts).
// Módulo PURO: sem navegador nem React. Nenhum dado de pessoa entra aqui.
import { alertasConfig } from './alertas'
import { rotuloPapel, STATUS_COR, type ConfigIgreja, type Status } from './types'
import { defFase, FASES } from './fases'

export interface PassoFluxo {
  numero: number
  titulo: string
  status: Status[] // etapas do sistema que este passo cobre
  etapas: string // a FASE da jornada deste passo (fases.ts — o mesmo nome das outras telas)
  cor: string
  quem: string
  oQue: string
  avanca: string
  prazo?: string
  opcional?: boolean
}

export interface DesvioFluxo {
  id: 'encerrado' | 'em_espera' | 'recusou' | 'cuidado'
  titulo: string
  cor: string
  quando: string
  fazer: string
  volta: string
}

export interface FluxoVisitante {
  termoGrupo: string
  passos: PassoFluxo[]
  desvios: DesvioFluxo[]
  retorno: string // quem para de frequentar depois de entregue ao líder
  escalada?: string // o que acontece quando um prazo vence (avisos)
  observacoes: string[]
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export function montarFluxo(cfg: ConfigIgreja): FluxoVisitante {
  const termoGrupo = cfg.termoGrupo?.trim() || 'Conexão'
  const termo = termoGrupo.toLowerCase()
  const al = alertasConfig(cfg)
  const espera = Math.max(1, cfg.prazoEsperaDias ?? 14)
  const meses = Math.max(0, cfg.mesesMinimosConexao ?? 0)
  const freq = Math.max(0, cfg.frequenciaMinimaConexao ?? 0)
  const acolhedor = rotuloPapel('acolhedor')
  const integrador = rotuloPapel('consolidador')
  const lider = rotuloPapel('lider')
  const pastor = rotuloPapel('pastor')
  const gestao = rotuloPapel('coordenacao')
  const faseDoPasso = (l: Status[]) => FASES.find((f) => f.statuses.includes(l[0]))!.nome
  const prazoDe = (texto: string) => (al.ativo ? texto : undefined)

  const requisitos = [
    meses > 0 ? `pelo menos ${plural(meses, 'mês', 'meses')} frequentando o grupo` : '',
    freq > 0 ? `cerca de ${freq}% de presença` : '',
  ].filter(Boolean).join(' e ')

  const passo = (
    numero: number, titulo: string, status: Status[], resto: Omit<PassoFluxo, 'numero' | 'titulo' | 'status' | 'etapas' | 'cor'>,
  ): PassoFluxo => ({ numero, titulo, status, etapas: faseDoPasso(status), cor: STATUS_COR[status[0]], ...resto })

  return {
    termoGrupo,
    passos: [
      passo(1, 'Chegada e cadastro', ['novo'], {
        quem: `${acolhedor} ou o próprio visitante`,
        oQue: `A pessoa é cadastrada no culto ou se cadastra sozinha pelo QR code. O sistema entrega a ficha a quem está com menos visitantes e sugere um grupo (${termo}) pela região. O pedido de oração vira aviso para quem acompanha. Quem já tem ficha não ganha outra: o sistema anota que a pessoa voltou à igreja e avisa quem acompanha. Quem pede para não receber contato fica em espera, só com informativos.`,
        avanca: 'Quando o primeiro contato é registrado.',
        prazo: prazoDe(`Primeiro contato em até ${plural(al.primeiroContatoDias, 'dia', 'dias')}.`),
      }),
      passo(2, defFase('primeira_semana').nome, ['em_contato', 'aguardando_resposta'], {
        quem: integrador,
        oQue: 'Três contatos pelo WhatsApp, em sequência e com a mensagem já pronta: acolhida, convite para conhecer o grupo e convite para a celebração. Não há dia da semana fixo: a ficha mostra até quando fazer o próximo. Cada contato é registrado na ficha. Quem disse no cadastro que já visita um grupo vai direto ao líder.',
        avanca: 'Quando a pessoa aceita conhecer o grupo (e o grupo dela está escolhido).',
        prazo: prazoDe(`O sistema avisa se passar ${plural(al.intervaloContatoDias, 'dia', 'dias')} sem contato.`),
      }),
      passo(3, 'Entrega ao líder', ['encaminhado_lider'], {
        quem: `${integrador} passa para ${lider}`,
        oQue: 'O contato passa ao líder do grupo, que fala com a pessoa ANTES da visita. Assim, ela não chega sem conhecer ninguém.',
        avanca: 'Quando a pessoa comparece ao grupo.',
        prazo: prazoDe(`O líder fala com a pessoa em até ${plural(al.liderSemContatoDias, 'dia', 'dias')}.`),
      }),
      passo(4, 'Visita ao grupo', ['visitou'], {
        quem: lider,
        oQue: 'A pessoa participa do grupo pela primeira vez.',
        avanca: 'Quando o líder confirma que assumiu o acompanhamento.',
        prazo: al.liderAssumirDias > 0 ? prazoDe(`O líder confirma que assumiu em até ${plural(al.liderAssumirDias, 'dia', 'dias')} depois da visita.`) : undefined,
      }),
      passo(5, 'O líder assume', ['transferido'], {
        quem: lider,
        oQue: 'O líder registra quando a pessoa começou a frequentar e passa a acompanhá-la. A equipe de integração fica de apoio.',
        avanca: 'Já é batizada: segue para a recepção como membro. Ainda não: segue para o batismo.',
      }),
      passo(6, 'Batismo', ['batismo'], {
        quem: `${lider} e ${pastor}`,
        oQue: 'Passo só para quem ainda não é batizado. Quem chegou batizado pula direto para a recepção como membro.',
        avanca: 'Depois do batismo, a pessoa é recebida como membro.',
        opcional: true,
      }),
      passo(7, defFase('membro').nome, ['integrado'], {
        quem: `${lider} e ${pastor}`,
        oQue: requisitos
          ? `A pessoa é recebida como membro e a jornada termina. Antes, a liderança confirma: ${requisitos}.`
          : 'A pessoa é recebida como membro e a jornada termina.',
        avanca: 'Fim da jornada: a pessoa faz parte da família.',
      }),
    ],
    desvios: [
      {
        id: 'encerrado', titulo: defFase('encerrado').nome, cor: STATUS_COR.encerrado,
        quando: 'Cadastro sem WhatsApp válido, ou visitante de passagem (de outra cidade).',
        fazer: 'Nada a fazer: o cadastro sai do acompanhamento.',
        volta: 'Não volta sozinho. Se foi engano, use “Corrigir status” na ficha.',
      },
      {
        id: 'em_espera', titulo: defFase('pausado').nome, cor: STATUS_COR.em_espera,
        quando: `${plural(espera, 'dia', 'dias')} sem resposta (o sistema move sozinho), ou o líder sinaliza que a pessoa ainda não engajou.`,
        fazer: 'Sem cobrança: enviar apenas informativos da celebração.',
        volta: 'Se a pessoa responder, registre o contato: o acompanhamento recomeça.',
      },
      {
        id: 'recusou', titulo: defFase('nao_quer').nome, cor: STATUS_COR.recusou,
        quando: 'A pessoa pediu para não ser mais contatada (ou marcou no cadastro que não quer contato). Pode acontecer em qualquer passo antes de virar membro.',
        fazer: 'Parar os contatos, com gentileza.',
        volta: 'A porta segue aberta: se ela voltar a responder, o caminho reabre.',
      },
      {
        id: 'cuidado', titulo: 'Cuidado e crise', cor: '#dc2626',
        quando: 'A pessoa relata uma crise ou precisa de cuidado pastoral. Vale em qualquer passo.',
        fazer: `Sair do roteiro, acionar ${pastor} e registrar o encaminhamento.`,
        volta: 'A etapa não muda: o caso fica marcado até ser cuidado, e só a liderança pastoral e o responsável o veem.',
      },
    ],
    retorno: 'Se a pessoa parar de frequentar depois de entregue ao líder, a equipe de integração retoma o contato.',
    escalada: al.ativo
      ? `Se um prazo vence, o aviso vai primeiro para o responsável. Depois de ${plural(al.subirLiderDias, 'dia', 'dias')} de atraso, sobe para quem está acima dele e, depois de ${plural(al.subirCoordenacaoDias, 'dia', 'dias')}, para ${gestao}.`
      : undefined,
    observacoes: [
      'O sistema avança sozinho: ao registrar um contato ou tocar no botão do passo, a etapa muda e a ficha mostra o que fazer em seguida.',
      'Menor de idade: o contato é feito com o responsável.',
    ],
  }
}

// ---- O desenho (as mesmas formas viram SVG na tela e vetor no PDF) ----

export type TokenCor = 'superficie' | 'texto' | 'texto2' | 'texto3' | 'borda' | 'destaque'
export type CorDesenho = TokenCor | (string & {}) // token do tema ou cor em #hex

export type Forma =
  | { t: 'ret'; x: number; y: number; l: number; a: number; raio: number; preenche?: CorDesenho; alfa?: number; borda?: CorDesenho; tracejado?: boolean }
  | { t: 'circ'; cx: number; cy: number; r: number; preenche: CorDesenho }
  | { t: 'linha'; pontos: [number, number][]; cor: CorDesenho; tracejado?: boolean; seta?: boolean }
  | { t: 'texto'; x: number; y: number; txt: string; tam: number; negrito?: boolean; serifa?: boolean; cor: CorDesenho; ancora?: 'inicio' | 'meio'; giro?: number }

export interface Desenho { largura: number; altura: number; formas: Forma[] }

/** Quebra o texto em linhas por uma estimativa de largura (a mesma na tela e no PDF). */
export function quebrarTexto(texto: string, larguraMax: number, tam: number, negrito = false): string[] {
  const porLetra = tam * (negrito ? 0.58 : 0.53)
  const cabe = Math.max(4, Math.floor(larguraMax / porLetra))
  const linhas: string[] = []
  let atual = ''
  for (const palavra of texto.split(/\s+/).filter(Boolean)) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra
    if (tentativa.length > cabe && atual) { linhas.push(atual); atual = palavra } else atual = tentativa
  }
  if (atual) linhas.push(atual)
  return linhas
}

const ROTULO_SETA: Record<number, string> = {
  1: 'primeiro contato registrado',
  2: 'aceitou conhecer o grupo',
  3: 'compareceu ao grupo',
  4: 'líder confirmou',
  5: 'ainda não é batizada',
  6: 'foi batizada',
}

/**
 * Desenha o fluxo. Largo (>= 600): caminho à esquerda e desvios à direita, com setas.
 * Estreito (celular): só o caminho, com os desvios empilhados embaixo.
 */
export function desenharFluxo(f: FluxoVisitante, largura: number): Desenho {
  const formas: Forma[] = []
  const largo = largura >= 600
  const xPasso = 36 // a margem esquerda é da linha "parou de frequentar"
  const fimPasso = largo ? Math.round(largura * 0.58) : largura - 26 // à direita, a linha "já batizada"
  const lPasso = fimPasso - xPasso
  const VAO = 34
  const ys: { y: number; a: number }[] = []
  let y = 4

  for (const p of f.passos) {
    const larguraTexto = lPasso - 58
    const etapas = quebrarTexto(`Etapa: ${p.etapas}`, larguraTexto, 11.5)
    const quem = quebrarTexto(`Quem: ${p.quem}`, larguraTexto, 11.5)
    const a = 34 + (etapas.length + quem.length) * 15
    const fim = p.numero === f.passos.length
    formas.push({ t: 'ret', x: xPasso, y, l: lPasso, a, raio: 12, preenche: fim ? p.cor : 'superficie', alfa: fim ? 0.14 : undefined, borda: p.opcional ? p.cor : fim ? p.cor : 'borda', tracejado: p.opcional })
    formas.push({ t: 'circ', cx: xPasso + 26, cy: y + a / 2, r: 15, preenche: p.cor })
    formas.push({ t: 'texto', x: xPasso + 26, y: y + a / 2 + 5, txt: String(p.numero), tam: 14, negrito: true, cor: '#ffffff', ancora: 'meio' })
    const xT = xPasso + 50
    let yT = y + 21
    formas.push({ t: 'texto', x: xT, y: yT, txt: p.opcional ? `${p.titulo} (opcional)` : p.titulo, tam: 14, negrito: true, serifa: true, cor: 'texto' })
    yT += 16
    for (const l of [...etapas, ...quem]) { formas.push({ t: 'texto', x: xT, y: yT, txt: l, tam: 11.5, cor: 'texto2' }); yT += 15 }
    ys.push({ y, a })
    y += a + VAO
  }
  const fimCaminho = y - VAO
  const cx = xPasso + 26

  // setas do caminho
  f.passos.slice(0, -1).forEach((p, i) => {
    const de = ys[i].y + ys[i].a
    const para = ys[i + 1].y
    formas.push({ t: 'linha', pontos: [[cx, de], [cx, para]], cor: 'texto3', seta: true })
    const rotulo = ROTULO_SETA[p.numero]
    if (rotulo) formas.push({ t: 'texto', x: cx + 10, y: de + VAO / 2 + 4, txt: rotulo, tam: 11, cor: 'texto3' })
  })

  // quem já é batizado pula o passo 6 (linha à direita do caminho)
  const iLider = f.passos.findIndex((p) => p.numero === 5)
  const iMembro = f.passos.findIndex((p) => p.numero === 7)
  const yDe = ys[iLider].y + ys[iLider].a / 2
  const yPara = ys[iMembro].y + ys[iMembro].a / 2
  const xPulo = fimPasso + 14
  formas.push({ t: 'linha', pontos: [[fimPasso, yDe], [xPulo, yDe], [xPulo, yPara], [fimPasso, yPara]], cor: f.passos[iMembro].cor, seta: true })
  formas.push({ t: 'texto', x: xPulo + 5, y: (yDe + yPara) / 2 + (largo ? 4 : 0), txt: 'já é batizada', tam: 11, cor: 'texto3', giro: largo ? undefined : 90, ancora: largo ? 'inicio' : 'meio' })

  // parou de frequentar: volta à primeira semana (linha à esquerda)
  const iSemana = f.passos.findIndex((p) => p.numero === 2)
  const yVolta = ys[iLider].y + ys[iLider].a / 2
  const yChega = ys[iSemana].y + ys[iSemana].a / 2
  formas.push({ t: 'linha', pontos: [[xPasso, yVolta], [14, yVolta], [14, yChega], [xPasso, yChega]], cor: 'texto3', tracejado: true, seta: true })
  formas.push({ t: 'texto', x: 9, y: (yVolta + yChega) / 2, txt: 'parou de frequentar', tam: 11, cor: 'texto3', giro: -90, ancora: 'meio' })

  // desvios
  const caixaDesvio = (d: DesvioFluxo, x: number, yD: number, l: number): number => {
    const quando = quebrarTexto(d.quando, l - 24, 11.5)
    const a = 32 + quando.length * 15
    formas.push({ t: 'ret', x, y: yD, l, a, raio: 10, preenche: d.cor, alfa: 0.1, borda: d.cor, tracejado: true })
    formas.push({ t: 'texto', x: x + 12, y: yD + 20, txt: d.titulo, tam: 12.5, negrito: true, cor: 'texto' })
    quando.forEach((linha, i) => formas.push({ t: 'texto', x: x + 12, y: yD + 37 + i * 15, txt: linha, tam: 11.5, cor: 'texto2' }))
    return a
  }
  let altura: number
  const porId = (id: DesvioFluxo['id']) => f.desvios.find((d) => d.id === id)!

  if (largo) {
    const xD = fimPasso + 58
    const lD = largura - xD - 2
    // cada desvio na altura do passo de onde costuma sair, ligado por seta tracejada
    const ligacoes: [DesvioFluxo['id'], number][] = [['encerrado', 1], ['em_espera', 2], ['recusou', 3]]
    let yLivre = 4
    for (const [id, numero] of ligacoes) {
      const d = porId(id)
      const i = f.passos.findIndex((p) => p.numero === numero)
      const yBase = Math.max(yLivre, ys[i].y)
      const a = caixaDesvio(d, xD, yBase, lD)
      const yLig = Math.min(ys[i].y + ys[i].a / 2, yBase + a - 8)
      formas.push({ t: 'linha', pontos: [[fimPasso, yLig], [xD, yLig]], cor: d.cor, tracejado: true, seta: true })
      yLivre = yBase + a + 14
    }
    const d = porId('cuidado')
    const a = caixaDesvio(d, xD, Math.max(yLivre, ys[iMembro].y - 8), lD)
    altura = Math.max(fimCaminho, Math.max(yLivre, ys[iMembro].y - 8) + a) + 6
  } else {
    let yD = fimCaminho + 44
    formas.push({ t: 'texto', x: 2, y: yD - 10, txt: 'Fora do caminho', tam: 13, negrito: true, serifa: true, cor: 'texto' })
    for (const d of f.desvios) yD += caixaDesvio(d, 2, yD, largura - 4) + 10
    altura = yD
  }
  return { largura, altura, formas }
}
