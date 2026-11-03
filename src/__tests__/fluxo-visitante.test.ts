import { afterEach, describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { desenharFluxo, montarFluxo, quebrarTexto } from '../fluxoVisitante'
import { montarFluxoPdf, nomeDoArquivo } from '../fluxoPdf'
import { podeTransitar } from '../machine'
import { aplicarRotulos, STATUS_LABEL, type ConfigIgreja, type Status } from '../types'

const cfg = (extra: Partial<ConfigIgreja> = {}) =>
  ({ termoGrupo: 'Conexão', prazoEsperaDias: 14, mesesMinimosConexao: 3, frequenciaMinimaConexao: 80, ...extra }) as ConfigIgreja

afterEach(() => aplicarRotulos({ termoGrupo: 'Conexão' }))

describe('o fluxo explicado segue as regras do sistema', () => {
  it('cobre todas as etapas do sistema', () => {
    const f = montarFluxo(cfg())
    const cobertas = new Set<string>([...f.passos.flatMap((p) => p.status), ...f.desvios.map((d) => d.id)])
    for (const st of Object.keys(STATUS_LABEL)) expect(cobertas, st).toContain(st)
  })
  it('o caminho desenhado é permitido pela máquina de estados', () => {
    const caminho: [Status, Status][] = [
      ['novo', 'em_contato'], ['em_contato', 'encaminhado_lider'], ['aguardando_resposta', 'encaminhado_lider'],
      ['encaminhado_lider', 'visitou'], ['visitou', 'transferido'], ['transferido', 'batismo'], ['batismo', 'integrado'],
      ['transferido', 'integrado'], // já batizada pula o batismo
      ['transferido', 'em_contato'], // parou de frequentar
      ['em_contato', 'em_espera'], ['em_espera', 'em_contato'], ['recusou', 'em_contato'], ['novo', 'encerrado'],
    ]
    for (const [de, para] of caminho) expect(podeTransitar(de, para), `${de} > ${para}`).toBe(true)
    // o que o texto diz que NÃO acontece
    expect(podeTransitar('integrado', 'recusou')).toBe(false)
    expect(podeTransitar('encerrado', 'em_contato')).toBe(false)
  })
  it('usa os prazos e os nomes da igreja', () => {
    aplicarRotulos({ termoGrupo: 'Célula', rotulosStatus: { em_espera: 'Pausado' }, rotulosPapel: { lider: 'Líder de Célula' } })
    const f = montarFluxo(cfg({ termoGrupo: 'Célula', prazoEsperaDias: 10, alertas: { primeiroContatoDias: 1 } as ConfigIgreja['alertas'] }))
    expect(f.passos[0].oQue).toContain('célula')
    expect(f.passos[0].prazo).toBe('Primeiro contato em até 1 dia.')
    expect(f.passos[3].quem).toBe('Líder de Célula')
    const espera = f.desvios.find((d) => d.id === 'em_espera')!
    expect(espera.titulo).toBe('Pausado')
    expect(espera.quando).toContain('10 dias')
  })
  it('sem requisitos de membro ou com avisos desligados, não promete o que não existe', () => {
    const f = montarFluxo(cfg({ mesesMinimosConexao: 0, frequenciaMinimaConexao: 0, alertas: { ativo: false } as ConfigIgreja['alertas'] }))
    expect(f.passos[6].oQue).not.toContain('confirma')
    expect(f.passos.every((p) => !p.prazo)).toBe(true)
    expect(f.escalada).toBeUndefined()
    expect(montarFluxo(cfg()).passos[6].oQue).toContain('pelo menos 3 meses')
  })
})

describe('o desenho', () => {
  it.each([760, 360])('cabe na largura %i (nada para fora nem texto cortado)', (largura) => {
    const d = desenharFluxo(montarFluxo(cfg()), largura)
    expect(d.altura).toBeGreaterThan(300)
    for (const f of d.formas) {
      if (f.t === 'ret') {
        expect(f.x).toBeGreaterThanOrEqual(0)
        expect(f.x + f.l).toBeLessThanOrEqual(largura)
        expect(f.y + f.a).toBeLessThanOrEqual(d.altura)
      }
      if (f.t === 'texto' && !f.giro && f.ancora !== 'meio') {
        expect(f.x + f.txt.length * f.tam * (f.negrito ? 0.56 : 0.5), f.txt).toBeLessThanOrEqual(largura)
      }
    }
    // todos os passos e desvios aparecem
    const textos = d.formas.flatMap((f) => (f.t === 'texto' ? [f.txt] : []))
    expect(textos).toContain('Chegada e cadastro')
    expect(textos).toContain('Membro')
    expect(textos).toContain('Cuidado e crise')
  })
  it('quebrarTexto respeita a largura e não perde palavras', () => {
    const t = 'A pessoa é cadastrada no culto ou se cadastra sozinha pelo QR code'
    const linhas = quebrarTexto(t, 150, 12)
    expect(linhas.length).toBeGreaterThan(1)
    expect(linhas.join(' ')).toBe(t)
  })
})

describe('o PDF', () => {
  it('gera o documento com o desenho e a explicação', () => {
    const doc = montarFluxoPdf(jsPDF, montarFluxo(cfg()), 'Igreja Exemplo', new Date(2026, 10, 3))
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2)
    expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(5000)
  })
  it('nome do arquivo sem acento nem espaço', () => {
    expect(nomeDoArquivo('Igreja Família Extraordinária São José')).toBe('Fluxo-do-visitante-Igreja-Familia-Extraordinaria-Sao-Jose.pdf')
  })
})
