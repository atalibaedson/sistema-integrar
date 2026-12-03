import { describe, expect, it } from 'vitest'
import { cargaDe, responsavelComMenosFichas } from '../distribuicao'
import { calcularAlertas, pedidoOracaoMaisRecente } from '../alertas'
import { aplicarRetornos } from '../retornos'
import type { AppState, ConfigIgreja, Status, Usuario, Visitante } from '../types'

const AGORA = new Date('2026-12-03T12:00:00-03:00')
const atras = (dias: number): string => new Date(AGORA.getTime() - dias * 86_400_000).toISOString()

function visitante(id: string, status: Status, dias: number, extra: Partial<Visitante> = {}): Visitante {
  const quando = atras(dias)
  return {
    id, nome: `Visitante ${id}`, whatsapp: `(12) 99999-00${id.length}${id.charCodeAt(0) % 10}`, dataCadastro: quando, origem: 'culto', status,
    flagMenorIdade: false, flagOutraCidade: false, flagCuidado: false, transferenciaConfirmada: false,
    consentimentoLgpd: true, historicoStatus: [{ de: null, para: status, data: quando, motivo: '', automatica: false }],
    criadoEm: quando, atualizadoEm: quando, ...extra,
  }
}
const usuario = (id: string, papeis: Usuario['papeis'], extra: Partial<Usuario> = {}): Usuario =>
  ({ id, nome: id, whatsapp: '', papeis, ativo: true, statusAcesso: 'aprovado', ...extra })

function estado(visitantes: Visitante[], usuarios: Usuario[]): AppState {
  return {
    config: { prazoEsperaDias: 14, cultosDef: [] } as unknown as ConfigIgreja,
    visitantes, interacoes: [], conexoes: [], templates: [], auditoria: [], usuarios,
  }
}

describe('distribuição do responsável', () => {
  it('vai para o integrador com menos fichas em andamento (empate: ordem alfabética)', () => {
    const usuarios = [usuario('bruno', ['consolidador']), usuario('ana', ['consolidador']), usuario('gestor', ['coordenacao'])]
    const visitantes = [
      visitante('a', 'em_contato', 3, { responsavelId: 'ana' }),
      visitante('b', 'novo', 1, { responsavelId: 'ana' }),
      visitante('c', 'integrado', 90, { responsavelId: 'bruno' }), // concluída: não pesa
      visitante('d', 'em_espera', 30, { responsavelId: 'bruno' }), // em espera: não pesa
    ]
    expect(cargaDe(visitantes, 'ana')).toBe(2)
    expect(cargaDe(visitantes, 'bruno')).toBe(0)
    expect(responsavelComMenosFichas({ usuarios, visitantes })?.id).toBe('bruno')
    expect(responsavelComMenosFichas({ usuarios, visitantes: [] })?.id).toBe('ana')
  })

  it('ignora inativos e contas esperando aprovação; sem integrador, a Gestão', () => {
    const usuarios = [
      usuario('ana', ['consolidador'], { ativo: false }),
      usuario('bia', ['consolidador'], { statusAcesso: 'pendente_aprovacao' }),
      usuario('gestor', ['coordenacao']),
      usuario('pastor', ['pastor']),
    ]
    expect(responsavelComMenosFichas({ usuarios, visitantes: [] })?.id).toBe('gestor')
    expect(responsavelComMenosFichas({ usuarios: [usuario('pastor', ['pastor'])], visitantes: [] })).toBeUndefined()
  })
})

describe('pedido de oração', () => {
  const usuarios = [usuario('gestor', ['coordenacao']), usuario('ana', ['consolidador'])]

  it('vira aviso para o responsável na semana do pedido — inclusive em espera', () => {
    const v = visitante('a', 'em_espera', 2, { responsavelId: 'ana', pedidoOracao: 'Pela saúde da minha mãe', desejaContato: false })
    const alertas = calcularAlertas(estado([v], usuarios), AGORA).filter((a) => a.tipo === 'oracao')
    expect(alertas).toHaveLength(1)
    expect(alertas[0].destinatarios).toEqual(['ana'])
    expect(alertas[0].chave).toBe('oracao:a:cadastro')
    expect(alertas[0].detalhe).toContain('Pela saúde da minha mãe')
  })

  it('sem responsável vai para a Gestão; depois de 7 dias sai; cuidado/crise e encerrado não geram', () => {
    const sem = visitante('a', 'novo', 1, { pedidoOracao: 'Emprego' })
    const velho = visitante('b', 'em_contato', 10, { responsavelId: 'ana', pedidoOracao: 'Família' })
    const cuidado = visitante('c', 'em_contato', 1, { responsavelId: 'ana', pedidoOracao: 'Luto', flagCuidado: true })
    const enc = visitante('d', 'encerrado', 1, { pedidoOracao: 'Viagem' })
    const alertas = calcularAlertas(estado([sem, velho, cuidado, enc], usuarios), AGORA).filter((a) => a.tipo === 'oracao')
    expect(alertas.map((a) => a.visitanteId)).toEqual(['a'])
    expect(alertas[0].destinatarios).toEqual(['gestor'])
  })

  it('quem volta com um pedido novo: o pedido do retorno vale (pelo QR, vem da ficha duplicada)', () => {
    const a = visitante('a', 'em_espera', 60, { responsavelId: 'ana', pedidoOracao: 'Antigo' })
    const dup = visitante('dup', 'encerrado', 1, { whatsapp: a.whatsapp, origem: 'qr_code', pedidoOracao: 'Pela minha filha' })
    const s = aplicarRetornos(estado([dup, a], usuarios), AGORA)
    const a1 = s.visitantes.find((v) => v.id === 'a')!
    expect(pedidoOracaoMaisRecente(a1)).toEqual({ texto: 'Pela minha filha', em: dup.dataCadastro, chave: 'dup' })
    const alertas = calcularAlertas(s, AGORA).filter((x) => x.tipo === 'oracao' && x.visitanteId === 'a')
    expect(alertas.map((x) => x.chave)).toEqual(['oracao:a:dup'])
  })
})
