// As FASES da jornada — um vocabulário só para todas as telas (regras PURAS).
//
// Por dentro, o visitante continua com as 11 situações da máquina de estados
// (machine.ts). Mas quem usa o sistema pensa em poucas fases, e antes cada tela
// falava uma língua: a Jornada mostrava as situações, a ficha os 7 passos, a lista
// de Visitantes outros filtros e o Fluxo outros nomes. Agora todas mostram as mesmas
// 5 fases do caminho (Chegou → Primeira semana → Com o líder → Caminhando → Membro)
// e 3 situações fora dele (Pausado, Não quer contato, Encerrado). A situação exata
// aparece como detalhe ("Com o líder · antes da visita").
//
// Também responde "de quem é a vez" (quem age agora e até quando), que a ficha mostra
// no topo e as listas usam para o prazo.
import { alertasConfig } from './alertas'
import { STATUS_COR, type AppState, type Interacao, type Status, type Usuario, type Visitante } from './types'

export type Fase = 'chegou' | 'primeira_semana' | 'com_lider' | 'caminhando' | 'membro' | 'pausado' | 'nao_quer' | 'encerrado'

export interface DefFase {
  id: Fase
  readonly nome: string // o nome desta igreja (Configurações → Jornada) ou o padrão
  nomePadrao: string
  cor: string
  statuses: Status[]
  fora?: boolean // fora do caminho (pausado, não quer contato, encerrado)
}

// Nomes personalizados pela igreja (Configurações → Jornada). Ficam em módulo, como os
// rótulos de types.ts (aplicarRotulos): App.tsx os mantém em dia a cada render.
let nomesFaseAtuais: Partial<Record<string, string>> = {}
export function aplicarNomesFases(rotulos?: Partial<Record<string, string>>): void {
  nomesFaseAtuais = rotulos ?? {}
}

const fase = (d: Omit<DefFase, 'nome'>): DefFase => ({
  ...d,
  get nome() { return nomesFaseAtuais[d.id]?.trim() || d.nomePadrao },
})

export const FASES: DefFase[] = [
  fase({ id: 'chegou', nomePadrao: 'Chegou', cor: STATUS_COR.novo, statuses: ['novo'] }),
  fase({ id: 'primeira_semana', nomePadrao: 'Primeira semana', cor: STATUS_COR.em_contato, statuses: ['em_contato', 'aguardando_resposta'] }),
  fase({ id: 'com_lider', nomePadrao: 'Com o líder', cor: STATUS_COR.encaminhado_lider, statuses: ['encaminhado_lider', 'visitou', 'transferido'] }),
  fase({ id: 'caminhando', nomePadrao: 'Caminhando', cor: STATUS_COR.batismo, statuses: ['batismo'] }),
  fase({ id: 'membro', nomePadrao: 'Membro', cor: STATUS_COR.integrado, statuses: ['integrado'] }),
  fase({ id: 'pausado', nomePadrao: 'Pausado', cor: STATUS_COR.em_espera, statuses: ['em_espera'], fora: true }),
  fase({ id: 'nao_quer', nomePadrao: 'Não quer contato', cor: STATUS_COR.recusou, statuses: ['recusou'], fora: true }),
  fase({ id: 'encerrado', nomePadrao: 'Encerrado', cor: STATUS_COR.encerrado, statuses: ['encerrado'], fora: true }),
]

/** Atalho para textos: o nome da fase do jeito desta igreja. */
export const nomeFase = (id: Fase): string => defFase(id).nome

export const FASES_DO_CAMINHO = FASES.filter((f) => !f.fora)
export const FASES_FORA = FASES.filter((f) => f.fora)

export function defFase(id: Fase): DefFase {
  return FASES.find((f) => f.id === id)!
}

/**
 * A fase da pessoa. Quem pediu NO CADASTRO para não receber contato nasce "em espera"
 * (machine.ts), mas para a equipe isso é "Não quer contato", não um silêncio.
 */
export function faseDe(v: Pick<Visitante, 'status' | 'desejaContato' | 'historicoStatus'>): Fase {
  if (v.status === 'em_espera' && v.desejaContato === false && v.historicoStatus.length <= 1) return 'nao_quer'
  return FASES.find((f) => f.statuses.includes(v.status))!.id
}

/** A situação exata dentro da fase, em poucas palavras ("antes da visita"). */
export function detalheDaFase(v: Pick<Visitante, 'status' | 'situacaoBatismo' | 'desejaContato' | 'historicoStatus'>): string {
  switch (v.status) {
    case 'novo': return 'falta o 1º contato'
    case 'em_contato': return 'em contato'
    case 'aguardando_resposta': return 'aguardando resposta'
    case 'encaminhado_lider': return 'antes da visita'
    case 'visitou': return 'visitou; falta o líder assumir'
    case 'transferido': return 'o líder acompanha'
    case 'batismo':
      return v.situacaoBatismo === 'batizado_aqui' || v.situacaoBatismo === 'ja_batizado'
        ? 'batizado(a); falta receber como membro' : 'a caminho do batismo'
    case 'integrado': return 'jornada concluída'
    case 'em_espera': return faseDe(v) === 'nao_quer' ? 'pediu no cadastro; só informativos' : 'sem resposta; só informativos'
    case 'recusou': return 'pediu para parar'
    case 'encerrado': return 'sem acompanhamento'
  }
}

/** Estilo "suave" do selo da fase (fundo claro + texto colorido), igual ao das situações. */
export function estiloFase(f: Fase): { background: string; color: string } {
  const c = defFase(f).cor
  return { background: c + '22', color: c }
}

// ---- De quem é a vez ----

export interface Vez {
  quem?: Usuario
  papel: 'Integração' | 'Líder' | ''
  prazo?: string // ISO — até quando a próxima ação deveria acontecer
  atrasado: boolean
}

const DIA = 86_400_000
const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

function somarDias(iso: string, dias: number): string {
  const d = new Date(iso)
  d.setDate(d.getDate() + dias)
  return d.toISOString()
}

/**
 * Quem age agora e até quando. Na primeira parte é a Integração (o responsável); a
 * partir do encaminhamento, o líder. O prazo usa os mesmos dias dos avisos
 * (Configurações → Avisos): 1º contato, intervalo entre contatos e o contato do líder
 * antes da visita. Sem prazo quando não há uma próxima ação com data.
 * `ints` = interações da pessoa (qualquer ordem).
 */
export function vezDe(s: Pick<AppState, 'usuarios' | 'conexoes' | 'config'>, v: Visitante, ints: readonly Interacao[], agora: Date = new Date()): Vez {
  const cfg = alertasConfig(s.config)
  const usuario = (id?: string) => (id ? s.usuarios.find((u) => u.id === id && u.ativo) : undefined)
  const fase = faseDe(v)
  const atrasou = (prazo?: string) => !!prazo && new Date(prazo).getTime() < inicioDoDia(agora)

  if (fase === 'chegou' || fase === 'primeira_semana' || fase === 'pausado' || fase === 'nao_quer') {
    const quem = usuario(v.responsavelId)
    let prazo: string | undefined
    if (cfg.ativo && (fase === 'chegou' || fase === 'primeira_semana')) {
      const ultimo = [...ints].map((i) => i.data).sort().pop()
      prazo = somarDias(ultimo ?? v.dataCadastro, ultimo ? cfg.intervaloContatoDias : cfg.primeiroContatoDias)
    }
    return { quem, papel: 'Integração', prazo, atrasado: atrasou(prazo) }
  }
  if (fase === 'com_lider' || fase === 'caminhando') {
    const cx = s.conexoes.find((c) => c.id === v.conexaoId)
    const quem = usuario(v.liderConexaoId) ?? usuario(cx?.liderId) ?? usuario(cx?.lider2Id)
    let prazo: string | undefined
    if (cfg.ativo && v.status === 'encaminhado_lider') {
      const desde = [...v.historicoStatus].reverse().find((h) => h.para === 'encaminhado_lider')?.data ?? v.atualizadoEm
      const liderFalou = ints.some((i) => i.data >= desde && i.autorPapel === 'lider')
      if (!liderFalou) prazo = somarDias(desde, cfg.liderSemContatoDias)
    }
    // Visitou o grupo: o líder confirma que assumiu (ou explica por que não) — Configurações → Avisos
    if (cfg.ativo && v.status === 'visitou' && cfg.liderAssumirDias > 0) {
      const desde = [...v.historicoStatus].reverse().find((h) => h.para === 'visitou')?.data ?? v.atualizadoEm
      prazo = somarDias(desde, cfg.liderAssumirDias)
    }
    return { quem, papel: 'Líder', prazo, atrasado: atrasou(prazo) }
  }
  return { papel: '', atrasado: false }
}

/** Dias sem contato: a MEDIDA ÚNICA de atraso das listas (último contato registrado, ou o cadastro). */
export function diasSemContatoDe(v: Visitante, ints: readonly Interacao[], agora: Date = new Date()): number {
  const ultimo = [...ints].map((i) => i.data).sort().pop() ?? v.dataCadastro
  return Math.max(0, Math.floor((inicioDoDia(agora) - inicioDoDia(new Date(ultimo))) / DIA))
}

/**
 * Situações em que "dias sem contato" importa (fora delas a lista mostra "—"): da chegada
 * até o líder assumir. Depois, o líder acompanha no ritmo do grupo e a conta vira ruído.
 */
export function contaDiasSemContato(v: Pick<Visitante, 'status'>): boolean {
  return ['novo', 'em_contato', 'aguardando_resposta', 'encaminhado_lider', 'visitou'].includes(v.status)
}

// ---- A fila de trabalho: prazos em poucas palavras e a ordem da fila ----

export interface RotuloPrazo {
  texto: string // "atrasado há 2 dias", "vence hoje", "vence amanhã", "até sáb., 05/12"
  tom: 'crit' | 'warn' | 'neutro'
  dias: number // dias até o prazo (negativo = atrasado)
}

/** O prazo como a fila mostra: atrasado (vermelho), vence hoje (amarelo) ou a data. */
export function rotuloPrazo(prazo: string, agora: Date = new Date()): RotuloPrazo {
  const dias = Math.round((inicioDoDia(new Date(prazo)) - inicioDoDia(agora)) / DIA)
  if (dias < 0) return { texto: `atrasado há ${-dias} ${dias === -1 ? 'dia' : 'dias'}`, tom: 'crit', dias }
  if (dias === 0) return { texto: 'vence hoje', tom: 'warn', dias }
  if (dias === 1) return { texto: 'vence amanhã', tom: 'neutro', dias }
  const data = new Date(prazo).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
  return { texto: `até ${data}`, tom: 'neutro', dias }
}

/** Ordem pelo prazo: o atraso mais antigo primeiro, depois o que vence antes; sem prazo por último. */
export function compararPrazo(a?: string, b?: string): number {
  if (a && b) return a.localeCompare(b)
  return a ? -1 : b ? 1 : 0
}
