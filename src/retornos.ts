// Quem VOLTA à igreja — regras PURAS (sem navegador).
//
// Antes, quem já tinha ficha e se cadastrava de novo (QR code no culto) ganhava uma ficha
// nova já "Encerrada" como duplicada, a ficha antiga não mudava e ninguém ficava sabendo.
// Mas "a pessoa voltou" é o sinal mais valioso do acompanhamento. Agora o retorno é
// anotado na ficha ORIGINAL (a mais antiga com o mesmo WhatsApp): quem estava em espera ou
// tinha pedido para parar volta para o contato, e o responsável recebe o aviso "voltou".
//
// Roda dentro das automações (store.ts), então vale também para o cadastro pelo QR code,
// que o servidor grava como duplicado encerrado. É idempotente: cada ficha duplicada é
// anotada uma única vez (pelo id dela), em qualquer aparelho.
import { aplicarTransicao } from './machine'
import type { AppState, Origem, RetornoVisitante, Visitante } from './types'

/** Cadastros com menos de 2 dias de diferença são o MESMO culto (ex.: QR + equipe), não um retorno. */
export const DIAS_MINIMOS_RETORNO = 2
/** Só olha duplicadas recentes: o histórico antigo não vira aviso de "voltou". */
export const JANELA_RETORNO_DIAS = 45

const DIA = 86_400_000
const soDigitos = (w: string) => (w ?? '').replace(/\D/g, '')
const fmtDia = (iso: string) => {
  const d = new Date(iso)
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** A segunda vinda conta como retorno (não é o mesmo culto cadastrado duas vezes)? */
export function ehRetorno(original: Visitante, emIso: string): boolean {
  return new Date(emIso).getTime() - new Date(original.dataCadastro).getTime() >= DIAS_MINIMOS_RETORNO * DIA
}

/**
 * Anota o retorno na ficha original. Em espera ou "pediu para parar" → volta para o contato
 * (a porta seguia aberta). Membro e encerrado ficam como estão: só a anotação e o aviso.
 * Devolve a mesma ficha se esse retorno já estava anotado.
 */
export function anotarRetorno(v: Visitante, r: RetornoVisitante, agora: Date = new Date()): Visitante {
  if ((v.retornos ?? []).some((x) => x.fichaId === r.fichaId)) return v
  let novo: Visitante = { ...v, retornos: [...(v.retornos ?? []), r], atualizadoEm: agora.toISOString() }
  if (novo.status === 'em_espera' || novo.status === 'recusou') {
    const onde = r.culto ? ` (${r.culto})` : ''
    novo = aplicarTransicao(novo, 'em_contato', `Voltou à igreja em ${fmtDia(r.em)}${onde} — o contato recomeça`, true)
  }
  return novo
}

/** A ficha original de quem tem este WhatsApp: a mais antiga (empate: menor id). */
export function fichaOriginal(visitantes: Visitante[], whatsapp: string, exceto?: string): Visitante | undefined {
  const w = soDigitos(whatsapp)
  if (w.length < 10) return undefined
  return visitantes
    .filter((v) => v.id !== exceto && soDigitos(v.whatsapp) === w)
    .sort((a, b) => a.dataCadastro.localeCompare(b.dataCadastro) || a.id.localeCompare(b.id))[0]
}

/**
 * Automação: fichas duplicadas recentes (encerradas na triagem por WhatsApp repetido) viram
 * retorno anotado na ficha original. Não apaga nem muda a duplicada.
 */
export function aplicarRetornos(s: AppState, agora: Date = new Date()): AppState {
  const limite = agora.getTime() - JANELA_RETORNO_DIAS * DIA
  const porId = new Map(s.visitantes.map((v) => [v.id, v]))
  let mudou = false
  for (const d of s.visitantes) {
    if (d.status !== 'encerrado' || new Date(d.dataCadastro).getTime() < limite) continue
    const o = fichaOriginal(s.visitantes, d.whatsapp)
    if (!o || o.id === d.id || !ehRetorno(o, d.dataCadastro)) continue
    const atual = porId.get(o.id)!
    const anotado = anotarRetorno(atual, { fichaId: d.id, em: d.dataCadastro, culto: d.cultoPrimeiraVisita, origem: d.origem as Origem, pedidoOracao: d.pedidoOracao }, agora)
    if (anotado !== atual) { porId.set(o.id, anotado); mudou = true }
  }
  return mudou ? { ...s, visitantes: s.visitantes.map((v) => porId.get(v.id) ?? v) } : s
}

/** O último retorno, se foi há no máximo `dias` dias (para o aviso e o destaque na ficha). */
export function retornoRecente(v: Visitante, dias: number, agora: Date = new Date()): RetornoVisitante | undefined {
  const r = (v.retornos ?? []).slice().sort((a, b) => b.em.localeCompare(a.em))[0]
  return r && agora.getTime() - new Date(r.em).getTime() <= dias * DIA ? r : undefined
}
