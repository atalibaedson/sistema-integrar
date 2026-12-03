import { describe, expect, it } from 'vitest'
import { aplicarNomesFases, compararPrazo, contaDiasSemContato, defFase, detalheDaFase, diasSemContatoDe, faseDe, FASES, FASES_DO_CAMINHO, nomeFase, rotuloPrazo, vezDe } from '../fases'
import type { AppState, ConfigIgreja, Interacao, Status, Usuario, Visitante } from '../types'

const AGORA = new Date('2026-12-03T12:00:00-03:00')
const atras = (dias: number): string => new Date(AGORA.getTime() - dias * 86_400_000).toISOString()
const TODOS: Status[] = ['novo', 'em_contato', 'aguardando_resposta', 'encaminhado_lider', 'visitou', 'transferido', 'batismo', 'integrado', 'em_espera', 'recusou', 'encerrado']

function visitante(status: Status, dias: number, extra: Partial<Visitante> = {}): Visitante {
  const quando = atras(dias)
  return {
    id: 'v', nome: 'Beatriz Nunes', whatsapp: '12999990000', dataCadastro: quando, origem: 'culto', status,
    flagMenorIdade: false, flagOutraCidade: false, flagCuidado: false, transferenciaConfirmada: false,
    consentimentoLgpd: true, historicoStatus: [{ de: null, para: status, data: quando, motivo: '', automatica: false }],
    criadoEm: quando, atualizadoEm: quando, ...extra,
  }
}
const usuario = (id: string, papeis: Usuario['papeis']): Usuario => ({ id, nome: id, whatsapp: '', papeis, ativo: true, statusAcesso: 'aprovado' })
const int = (dias: number, extra: Partial<Interacao> = {}): Interacao => ({
  id: `i${dias}`, visitanteId: 'v', autorPapel: 'consolidador', data: atras(dias), canal: 'whatsapp', tipo: 'aproximacao',
  respondeu: true, grauAbertura: 'medio', retornoResumo: '', proximosPassos: '', encaminhamentos: '', flagCuidado: false, ...extra,
})
const s: Pick<AppState, 'usuarios' | 'conexoes' | 'config'> = {
  usuarios: [usuario('ana', ['consolidador']), usuario('carla', ['lider'])],
  conexoes: [{ id: 'cx', nome: 'Vida Nova', liderId: 'carla' } as AppState['conexoes'][number]],
  config: {} as ConfigIgreja,
}

describe('fases da jornada', () => {
  it('toda situação cai em exatamente uma fase, e cada fase tem um detalhe', () => {
    for (const st of TODOS) {
      expect(FASES.filter((f) => f.statuses.includes(st))).toHaveLength(1)
      expect(detalheDaFase(visitante(st, 1)).length).toBeGreaterThan(0)
    }
    expect(faseDe(visitante('novo', 1))).toBe('chegou')
    expect(faseDe(visitante('aguardando_resposta', 1))).toBe('primeira_semana')
    expect(faseDe(visitante('visitou', 1))).toBe('com_lider')
    expect(faseDe(visitante('transferido', 1))).toBe('com_lider')
    expect(faseDe(visitante('batismo', 1))).toBe('caminhando')
  })

  it('quem pediu no cadastro para não receber contato é "Não quer contato", não "Pausado"', () => {
    expect(faseDe(visitante('em_espera', 1, { desejaContato: false }))).toBe('nao_quer')
    expect(faseDe(visitante('em_espera', 20))).toBe('pausado')
    const voltouDoSilencio = visitante('em_espera', 30, { desejaContato: false })
    voltouDoSilencio.historicoStatus.push({ de: 'em_contato', para: 'em_espera', data: atras(1), motivo: '', automatica: true })
    expect(faseDe(voltouDoSilencio)).toBe('pausado')
  })
})

describe('de quem é a vez', () => {
  it('primeira semana: o responsável, com o prazo do 1º contato e depois do intervalo', () => {
    const novo = visitante('novo', 1, { responsavelId: 'ana' })
    const v1 = vezDe(s, novo, [], AGORA)
    expect(v1.quem?.id).toBe('ana')
    expect(v1.papel).toBe('Integração')
    expect(v1.prazo?.slice(0, 10)).toBe(new Date(new Date(novo.dataCadastro).getTime() + 2 * 86_400_000).toISOString().slice(0, 10))
    expect(v1.atrasado).toBe(false)
    const v2 = vezDe(s, visitante('em_contato', 10, { responsavelId: 'ana' }), [int(6)], AGORA)
    expect(v2.atrasado).toBe(true) // 6 dias desde o último contato > 4 de intervalo
  })

  it('com o líder: a vez é do líder do grupo; o prazo some quando o líder fala com a pessoa', () => {
    const v = visitante('encaminhado_lider', 5, { conexaoId: 'cx', responsavelId: 'ana' })
    v.historicoStatus.push({ de: 'em_contato', para: 'encaminhado_lider', data: atras(4), motivo: '', automatica: false })
    const antes = vezDe(s, v, [], AGORA)
    expect(antes.quem?.id).toBe('carla')
    expect(antes.papel).toBe('Líder')
    expect(antes.atrasado).toBe(true) // 4 dias > 3
    const depois = vezDe(s, v, [int(2, { autorPapel: 'lider' })], AGORA)
    expect(depois.prazo).toBeUndefined()
  })

  it('pausado não tem prazo; membro não tem vez', () => {
    expect(vezDe(s, visitante('em_espera', 30, { responsavelId: 'ana' }), [], AGORA).prazo).toBeUndefined()
    expect(vezDe(s, visitante('integrado', 90), [], AGORA).papel).toBe('')
  })
})

describe('dias sem contato (a medida única das listas)', () => {
  it('conta do último contato registrado, ou do cadastro', () => {
    expect(diasSemContatoDe(visitante('em_contato', 10), [int(3), int(8)], AGORA)).toBe(3)
    expect(diasSemContatoDe(visitante('novo', 2), [], AGORA)).toBe(2)
    expect(contaDiasSemContato(visitante('integrado', 2))).toBe(false)
    expect(contaDiasSemContato(visitante('encaminhado_lider', 2))).toBe(true)
  })
})

describe('a fila de trabalho', () => {
  it('visitou o grupo: o líder tem uma semana (ajustável) para confirmar que assumiu', () => {
    const v = visitante('visitou', 9, { liderConexaoId: 'carla', conexaoId: 'cx' })
    const vez = vezDe(s, v, [], AGORA)
    expect(vez.quem?.id).toBe('carla')
    expect(vez.atrasado).toBe(true) // 9 dias desde a visita > 7 (padrão)
    expect(vezDe(s, visitante('visitou', 2, { liderConexaoId: 'carla' }), [], AGORA).atrasado).toBe(false)
    const comDez = { ...s, config: { alertas: { liderAssumirDias: 10 } } as unknown as ConfigIgreja }
    expect(vezDe(comDez, v, [], AGORA).atrasado).toBe(false)
    const desligado = { ...s, config: { alertas: { liderAssumirDias: 0 } } as unknown as ConfigIgreja }
    expect(vezDe(desligado, v, [], AGORA).prazo).toBeUndefined()
  })

  it('o prazo em poucas palavras', () => {
    const em = (dias: number) => new Date(AGORA.getTime() + dias * 86_400_000).toISOString()
    expect(rotuloPrazo(em(-2), AGORA)).toMatchObject({ texto: 'atrasado há 2 dias', tom: 'crit' })
    expect(rotuloPrazo(em(-1), AGORA)).toMatchObject({ texto: 'atrasado há 1 dia', tom: 'crit' })
    expect(rotuloPrazo(em(0), AGORA)).toMatchObject({ texto: 'vence hoje', tom: 'warn' })
    expect(rotuloPrazo(em(1), AGORA)).toMatchObject({ texto: 'vence amanhã', tom: 'neutro' })
    expect(rotuloPrazo(em(5), AGORA).texto).toMatch(/^até /)
  })

  it('a fila põe o atraso mais antigo primeiro e quem não tem prazo por último', () => {
    const prazos = [undefined, '2026-12-05T10:00:00Z', '2026-11-20T10:00:00Z', undefined, '2026-12-01T10:00:00Z']
    expect([...prazos].sort(compararPrazo)).toEqual(['2026-11-20T10:00:00Z', '2026-12-01T10:00:00Z', '2026-12-05T10:00:00Z', undefined, undefined])
  })
})

describe('nomes das fases por igreja', () => {
  it('o nome personalizado vale em todo lugar; vazio volta ao padrão', () => {
    aplicarNomesFases({ com_lider: 'Na Célula', pausado: '  ' })
    try {
      expect(defFase('com_lider').nome).toBe('Na Célula')
      expect(nomeFase('com_lider')).toBe('Na Célula')
      expect(FASES_DO_CAMINHO.find((f) => f.id === 'com_lider')!.nome).toBe('Na Célula')
      expect(defFase('com_lider').nomePadrao).toBe('Com o líder')
      expect(defFase('pausado').nome).toBe('Pausado') // em branco = padrão
    } finally {
      aplicarNomesFases(undefined)
    }
    expect(defFase('com_lider').nome).toBe('Com o líder')
  })
})
