import { useState } from 'react'
import { interacoesDe, semResponsavel, useAppState, usuarioPorId } from '../store'
import { podeTransitar } from '../machine'
import { rotuloStatus, type Status } from '../types'
import { contaDiasSemContato, defFase, detalheDaFase, diasSemContatoDe, faseDe, FASES_DO_CAMINHO, FASES_FORA, type Fase } from '../fases'
import { mudarStatus } from '../actions'
import { navegar } from '../router'
import { useUsuarioAtualId, usuarioAtual, visitantesVisiveis } from '../acesso'
import { IcoAlerta, IcoSino } from '../icones'
import { useAvisos } from '../avisos'
import Avatar from '../Avatar'

// Quadro Kanban da jornada, por FASE (fases.ts — os mesmos nomes das outras telas).
// Arraste o cartão para a próxima fase; o passo exato dentro dela (ex.: "visitou")
// é registrado na ficha. Transições inválidas são bloqueadas pela máquina de estados.

const COLUNAS_FLUXO: Fase[] = FASES_DO_CAMINHO.map((f) => f.id)
const COLUNAS_EXCECAO: Fase[] = FASES_FORA.map((f) => f.id)

// Para qual situação o cartão vai ao cair numa fase: a primeira dela que a máquina permite
function destinoNaFase(de: Status, fase: Fase): Status | undefined {
  return defFase(fase).statuses.find((st) => st !== de && podeTransitar(de, st))
}

export default function Jornada() {
  const s = useAppState()
  const { porVisitante: avisosPorVisitante } = useAvisos()
  const eu = usuarioAtual(s, useUsuarioAtualId())
  const visiveis = visitantesVisiveis(s, eu)
  const [erro, setErro] = useState('')
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [mostrarExcecoes, setMostrarExcecoes] = useState(false)

  function soltar(e: React.DragEvent, fase: Fase) {
    e.preventDefault()
    const id = e.dataTransfer.getData('text/plain')
    setArrastando(null)
    const v = visiveis.find((x) => x.id === id)
    if (!v || faseDe(v) === fase) return
    const destino = destinoNaFase(v.status, fase)
    if (!destino) {
      setErro(`De "${defFase(faseDe(v)).nome}" não dá para ir direto para "${defFase(fase).nome}". Abra a ficha de ${v.nome.split(' ')[0]} e siga o passo atual; para corrigir um engano, use "Corrigir status".`)
      return
    }
    // Encaminhar ao líder exige um grupo: sem ele, não há líder para receber o contato
    if (destino === 'encaminhado_lider' && !v.conexaoId) {
      setErro(`${v.nome} ainda não tem ${s.config.termoGrupo?.trim() || 'Conexão'}. Abra a ficha e escolha o grupo antes de encaminhar ao líder.`)
      return
    }
    setErro('')
    mudarStatus(v.id, destino, `Movido no quadro da jornada (${rotuloStatus(v.status)} → ${rotuloStatus(destino)})`)
  }

  const colunas = mostrarExcecoes ? [...COLUNAS_FLUXO, ...COLUNAS_EXCECAO] : COLUNAS_FLUXO
  const naoExibidos = visiveis.filter((v) => COLUNAS_EXCECAO.includes(faseDe(v))).length

  return (
    <div className="jornada">
      <div className="cab-detalhe">
        <div>
          <h1 className="titulo-pagina">Jornada</h1>
          <p className="subtitulo">Arraste o cartão para a próxima fase — ou clique para abrir a ficha. <a href="#/fluxo">Entenda o fluxo</a></p>
        </div>
        <button type="button" className={`pilula ${mostrarExcecoes ? 'sel' : ''}`} onClick={() => setMostrarExcecoes(!mostrarExcecoes)}>
          <i className="pilula-ponto" style={{ background: defFase('pausado').cor }} />
          {mostrarExcecoes ? 'Ocultar fora do caminho' : 'Mostrar fora do caminho'}
          <span className="pilula-n">{naoExibidos}</span>
        </button>
      </div>

      {erro && <div className="alerta alerta-warn"><IcoAlerta size={16} /><div>{erro}</div></div>}

      <div className="kanban">
        {colunas.map((fase) => {
          const def = defFase(fase)
          const cards = visiveis.filter((v) => faseDe(v) === fase)
          return (
            <div
              key={fase}
              className="kanban-col"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => soltar(e, fase)}
            >
              <div className="kanban-cab">
                <i className="pilula-ponto" style={{ background: def.cor }} />
                <span className="kanban-titulo" title={def.nome}>{def.nome}</span>
                <span className="kanban-n">{cards.length}</span>
              </div>
              <div className="kanban-corpo">
                {cards.map((v) => {
                  const dias = diasSemContatoDe(v, interacoesDe(s, v.id))
                  const mostraDias = contaDiasSemContato(v)
                  const resp = semResponsavel(s, v) ? undefined : usuarioPorId(s, v.responsavelId)
                  return (
                    <div
                      key={v.id}
                      className={`kanban-card ${arrastando === v.id ? 'arrastando' : ''}`}
                      style={{ borderLeftColor: def.cor }}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', v.id)
                        setArrastando(v.id)
                      }}
                      onDragEnd={() => setArrastando(null)}
                      onClick={() => navegar(`/visitante/${v.id}`)}
                    >
                      <div className="kanban-topo">
                        <Avatar nome={v.nome} tom={v.flagCuidado ? 'var(--danger)' : undefined} />
                        <div className="kanban-txt">
                          <div className="kanban-nome">{v.nome}</div>
                          <div className="kanban-info">
                            {resp ? resp.nome.split(' ')[0] : <span className="vis-sem-resp">sem responsável</span>}
                            {' · '}{detalheDaFase(v)}
                          </div>
                        </div>
                      </div>
                      {(v.flagCuidado || v.flagMenorIdade || mostraDias || avisosPorVisitante.has(v.id)) && (
                        <div className="kanban-chips">
                          {avisosPorVisitante.has(v.id) && (
                            <span className="aviso-selo" title={avisosPorVisitante.get(v.id)!.map((a) => a.titulo).join(' · ')}>
                              <IcoSino size={11} /> aviso
                            </span>
                          )}
                          {v.flagCuidado && <span className="painel-chip painel-chip-crit">cuidado</span>}
                          {v.flagMenorIdade && <span className="painel-chip painel-chip-warn">menor</span>}
                          {mostraDias && (
                            <span className={`painel-chip ${dias >= 14 ? 'painel-chip-crit' : dias >= 7 ? 'painel-chip-warn' : 'kanban-chip-neutro'}`}>
                              {dias}d sem contato
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
                {cards.length === 0 && <div className="kanban-vazio">Ninguém nesta fase</div>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
