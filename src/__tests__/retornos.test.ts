import { describe, expect, it } from 'vitest'
import { aplicarRetornos, anotarRetorno, ehRetorno, fichaOriginal, retornoRecente } from '../retornos'
import { calcularAlertas } from '../alertas'
import type { AppState, ConfigIgreja, Interacao, Status, Usuario, Visitante } from '../types'

const AGORA = new Date('2026-12-03T12:00:00-03:00')
const atras = (dias: number): string => new Date(AGORA.getTime() - dias * 86_400_000).toISOString()

function visitante(id: string, status: Status, dias: number, extra: Partial<Visitante> = {}): Visitante {
  const quando = atras(dias)
  return {
    id, nome: `Visitante ${id}`, whatsapp: '(12) 99999-0000', dataCadastro: quando, origem: 'culto', status,
    flagMenorIdade: false, flagOutraCidade: false, flagCuidado: false, transferenciaConfirmada: false,
    consentimentoLgpd: true, historicoStatus: [{ de: null, para: status, data: quando, motivo: '', automatica: false }],
    criadoEm: quando, atualizadoEm: quando, ...extra,
  }
}
const usuario = (id: string, papeis: Usuario['papeis']): Usuario =>
  ({ id, nome: id, whatsapp: '', papeis, ativo: true, statusAcesso: 'aprovado' })

function estado(visitantes: Visitante[], interacoes: Interacao[] = []): AppState {
  return {
    config: { prazoEsperaDias: 14, cultosDef: [] } as unknown as ConfigIgreja,
    visitantes, interacoes, conexoes: [], templates: [], auditoria: [],
    usuarios: [usuario('gestor', ['coordenacao']), usuario('ana', ['consolidador'])],
  }
}

describe('quem volta à igreja', () => {
  it('a ficha original é a mais antiga com o mesmo WhatsApp', () => {
    const a = visitante('a', 'em_espera', 60)
    const b = visitante('b', 'encerrado', 3, { whatsapp: '12999990000' })
    expect(fichaOriginal([b, a], '12 99999-0000')?.id).toBe('a')
    expect(fichaOriginal([a], '123')).toBeUndefined()
  })

  it('mesmo culto (menos de 2 dias) não é retorno', () => {
    const a = visitante('a', 'novo', 1)
    expect(ehRetorno(a, AGORA.toISOString())).toBe(false)
    expect(ehRetorno(visitante('a', 'novo', 3), AGORA.toISOString())).toBe(true)
  })

  it('duplicada recente vira retorno na original: em espera volta ao contato, uma vez só', () => {
    const a = visitante('a', 'em_espera', 60, { responsavelId: 'ana' })
    const dup = visitante('dup', 'encerrado', 2, { origem: 'qr_code', cultoPrimeiraVisita: 'Domingo — noite' })
    const s1 = aplicarRetornos(estado([dup, a]), AGORA)
    const a1 = s1.visitantes.find((v) => v.id === 'a')!
    expect(a1.status).toBe('em_contato')
    expect(a1.retornos).toEqual([{ fichaId: 'dup', em: dup.dataCadastro, culto: 'Domingo — noite', origem: 'qr_code' }])
    expect(a1.historicoStatus[a1.historicoStatus.length - 1].motivo).toContain('Voltou à igreja')
    expect(s1.visitantes.find((v) => v.id === 'dup')!.status).toBe('encerrado') // a duplicada fica como está
    // idempotente: rodar de novo não muda nada
    expect(aplicarRetornos(s1, AGORA)).toBe(s1)
  })

  it('membro e quem está em acompanhamento só ganham a anotação; duplicada antiga é ignorada', () => {
    const membro = visitante('m', 'integrado', 200)
    const dupM = visitante('dm', 'encerrado', 5)
    const r = anotarRetorno(membro, { fichaId: 'dm', em: dupM.dataCadastro, origem: 'culto' }, AGORA)
    expect(r.status).toBe('integrado')
    expect(r.retornos).toHaveLength(1)
    const velha = visitante('v', 'encerrado', 90)
    const orig = visitante('o', 'em_espera', 200)
    const s = estado([velha, orig])
    expect(aplicarRetornos(s, AGORA)).toBe(s)
  })

  it('quem pediu para parar também volta ao contato (a porta seguia aberta)', () => {
    const a = visitante('a', 'recusou', 40)
    const s = aplicarRetornos(estado([visitante('d', 'encerrado', 1), a]), AGORA)
    expect(s.visitantes.find((v) => v.id === 'a')!.status).toBe('em_contato')
  })

  it('aviso "voltou" para o responsável, até alguém registrar um contato', () => {
    const a = visitante('a', 'em_espera', 60, { responsavelId: 'ana' })
    const s = aplicarRetornos(estado([visitante('d', 'encerrado', 2), a]), AGORA)
    const avisos = calcularAlertas(s, AGORA).filter((x) => x.tipo === 'voltou')
    expect(avisos).toHaveLength(1)
    expect(avisos[0].destinatarios).toEqual(['ana'])
    expect(avisos[0].titulo).toContain('voltou à igreja')
    const contato: Interacao = {
      id: 'i1', visitanteId: 'a', autorId: 'ana', autorPapel: 'consolidador', data: atras(1), canal: 'whatsapp',
      tipo: 'livre', respondeu: true, grauAbertura: 'medio', retornoResumo: '', proximosPassos: '', encaminhamentos: '', flagCuidado: false,
    }
    expect(calcularAlertas({ ...s, interacoes: [contato] }, AGORA).some((x) => x.tipo === 'voltou')).toBe(false)
    // sem responsável: vai para a Gestão
    const semResp = aplicarRetornos(estado([visitante('d', 'encerrado', 2), visitante('a', 'em_espera', 60)]), AGORA)
    expect(calcularAlertas(semResp, AGORA).find((x) => x.tipo === 'voltou')?.destinatarios).toEqual(['gestor'])
  })

  it('retornoRecente respeita a janela', () => {
    const a = { ...visitante('a', 'em_contato', 60), retornos: [{ fichaId: 'd', em: atras(10), origem: 'culto' as const }] }
    expect(retornoRecente(a, 7, AGORA)).toBeUndefined()
    expect(retornoRecente(a, 30, AGORA)?.fichaId).toBe('d')
  })
})

describe('quem já está com o líder', () => {
  it('cadastro repetido só anota (sem aviso)', () => {
    const a = visitante('a', 'transferido', 90, { responsavelId: 'ana' })
    const s = aplicarRetornos(estado([visitante('d', 'encerrado', 2), a]), AGORA)
    expect(s.visitantes.find((v) => v.id === 'a')!.retornos).toHaveLength(1)
    expect(calcularAlertas(s, AGORA).some((x) => x.tipo === 'voltou')).toBe(false)
  })
})
