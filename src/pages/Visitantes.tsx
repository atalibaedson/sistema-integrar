import { useState } from 'react'
import { consolidadoresAtivos, interacoesDe, semResponsavel, useAppState, usuarioPorId } from '../store'
import { type Visitante } from '../types'
import { linkWhatsApp, normalizarTexto, proximaAcao } from '../actions'
import { navegar } from '../router'
import { IcoBusca, IcoSino, IcoWhats } from '../icones'
import { contaDiasSemContato, diasSemContatoDe, faseDe, FASES_DO_CAMINHO, FASES_FORA, type Fase } from '../fases'
import ChipFase from '../ChipFase'
import { useAvisos } from '../avisos'
import Avatar from '../Avatar'
import { useUsuarioAtualId, usuarioAtual, visitantesVisiveis } from '../acesso'

// Filtros pelas FASES da jornada (fases.ts) — os mesmos nomes da Jornada, da ficha e do
// Fluxo. `cor` = bolinha da pílula (a mesma cor da fase em todas as telas).
const DIAS_SEM_CONTATO_ALERTA = 7
const GRUPOS: { id: string; rotulo: string; cor?: string; fases?: Fase[]; soCuidado?: boolean; soSemContato?: boolean }[] = [
  { id: 'todos', rotulo: 'Todos' },
  // getter: o nome da fase pode ser trocado pela igreja depois que este módulo carregou
  ...FASES_DO_CAMINHO.map((f) => ({ id: f.id, get rotulo() { return f.nome }, cor: f.cor, fases: [f.id] })),
  { id: 'fora', rotulo: 'Fora do caminho', cor: FASES_FORA[0].cor, fases: FASES_FORA.map((f) => f.id) },
  { id: 'sem_atualizacao', rotulo: `Sem contato ${DIAS_SEM_CONTATO_ALERTA}+ dias`, cor: 'var(--warn)', soSemContato: true },
  { id: 'cuidado', rotulo: 'Cuidado', cor: 'var(--danger)', soCuidado: true },
]
// Endereços antigos (avisos, atalhos e favoritos) continuam abrindo o filtro certo
const ALIAS_GRUPO: Record<string, string> = {
  consolidacao: 'primeira_semana', lider: 'com_lider', acompanhando: 'com_lider', batismo: 'caminhando',
  integrados: 'membro', parados: 'fora',
}

// Filtro inicial pelo endereço (#/visitantes?grupo=cuidado&resp=sem) — é como os
// itens do Painel ("Para resolver hoje") abrem a lista já filtrada.
function parametroDoEndereco(nome: string): string | null {
  const q = window.location.hash.split('?')[1]
  return q ? new URLSearchParams(q).get(nome) : null
}

export default function Visitantes() {
  const s = useAppState()
  const [grupo, setGrupo] = useState(() => {
    const bruto = parametroDoEndereco('grupo')
    const g = bruto ? ALIAS_GRUPO[bruto] ?? bruto : null
    return GRUPOS.some((x) => x.id === g) ? (g as string) : 'todos'
  })
  const [busca, setBusca] = useState('')
  // '' = todos · 'sem' = sem responsável · id
  // (id de pessoa vem dos avisos: "fulano tem 3 fichas paradas")
  const [consolidador, setConsolidador] = useState(() => {
    const r = parametroDoEndereco('resp')
    return r === 'sem' || (r && s.usuarios.some((u) => u.id === r)) ? r! : ''
  })
  const { porVisitante: avisosPorVisitante } = useAvisos()
  const consolidadores = consolidadoresAtivos(s)

  // Base: só os visitantes que a identidade atual pode ver
  const eu = usuarioAtual(s, useUsuarioAtualId())
  const base = visitantesVisiveis(s, eu)

  const g = GRUPOS.find((x) => x.id === grupo)!
  // "Sem responsável" inclui quem tem um responsável removido/inativo — a
  // ficha já mostra "sem responsável" nesses casos; o filtro tem de bater.
  const passaConsolidador = (v: Visitante) =>
    consolidador === '' || (consolidador === 'sem' ? semResponsavel(s, v) : v.responsavelId === consolidador)
  // A medida única de atraso: dias sem contato registrado (fases.ts)
  const semContato = (v: Visitante) => diasSemContatoDe(v, interacoesDe(s, v.id))
  const atrasado = (v: Visitante) => contaDiasSemContato(v) && semContato(v) >= DIAS_SEM_CONTATO_ALERTA
  const passaGrupo = (gr: typeof GRUPOS[number], v: Visitante) => {
    if (gr.soCuidado) return v.flagCuidado
    if (gr.soSemContato) return atrasado(v)
    return gr.fases ? gr.fases.includes(faseDe(v)) : true
  }
  const contaGrupo = (gr: typeof GRUPOS[number]) => base.filter((v) => passaConsolidador(v) && passaGrupo(gr, v)).length

  const lista = base
    .filter((v) => {
      if (!passaGrupo(g, v)) return false
      if (!passaConsolidador(v)) return false
      if (busca && !normalizarTexto(v.nome).includes(normalizarTexto(busca)) && !v.whatsapp.includes(busca)) return false
      return true
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }))

  const abrir = (v: Visitante) => navegar(`/visitante/${v.id}`)

  return (
    <div className="vis">
      <h1 className="titulo-pagina">Visitantes</h1>
      <p className="subtitulo">Cada pessoa em uma fase da jornada — e o que fazer com ela agora.</p>

      {/* Filtros por etapa da jornada */}
      <div className="pilulas" role="tablist" aria-label="Filtrar por fase">
        {GRUPOS.map((gr) => {
          const n = contaGrupo(gr)
          if (gr.id !== 'todos' && n === 0) return null
          return (
            <button
              key={gr.id} type="button" role="tab" aria-selected={grupo === gr.id}
              className={`pilula ${grupo === gr.id ? 'sel' : ''}`} onClick={() => setGrupo(gr.id)}
            >
              {gr.cor && <i className="pilula-ponto" style={{ background: gr.cor }} />}
              {gr.rotulo}
              <span className="pilula-n">{n}</span>
            </button>
          )
        })}
      </div>

      <div className="vis-barra">
        <div className="search-box vis-busca">
          <span className="search-icon"><IcoBusca /></span>
          <input
            type="text"
            placeholder="Buscar por nome ou WhatsApp…"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        <select
          className="vis-resp"
          value={consolidador}
          onChange={(e) => setConsolidador(e.target.value)}
          title="Filtrar pelo consolidador responsável"
        >
          <option value="">Todos os consolidadores</option>
          <option value="sem">— Sem responsável —</option>
          {consolidadores.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <span className="vis-total">{lista.length} {lista.length === 1 ? 'pessoa' : 'pessoas'}</span>
      </div>

      <div className="card vis-lista">
        <div className="vis-cab" aria-hidden>
          <span /><span>Visitante</span><span>Fase</span><span>Próxima ação</span><span>Sem contato</span><span />
        </div>
        {lista.length === 0 ? (
          <div className="painel-vazio">
            {busca ? 'Ninguém encontrado com essa busca.' : `Nenhum visitante ${grupo === 'todos' ? 'cadastrado ainda' : 'neste filtro'}.`}
          </div>
        ) : (
          lista.map((v) => {
            const acao = proximaAcao(s, v)
            const dias = semContato(v)
            const mostraDias = contaDiasSemContato(v)
            const resp = semResponsavel(s, v) ? undefined : usuarioPorId(s, v.responsavelId)
            return (
              <div
                key={v.id} className="vis-linha" role="link" tabIndex={0}
                onClick={() => abrir(v)}
                onKeyDown={(e) => { if (e.key === 'Enter') abrir(v) }}
              >
                <Avatar nome={v.nome} tom={v.flagCuidado ? 'var(--danger)' : undefined} />
                <div className="vis-pessoa">
                  <b>
                    {v.nome}
                    {v.flagCuidado && <span className="painel-chip painel-chip-crit">cuidado</span>}
                    {v.flagMenorIdade && <span className="painel-chip painel-chip-warn">menor</span>}
                    {avisosPorVisitante.has(v.id) && (
                      <span className="aviso-selo" title={avisosPorVisitante.get(v.id)!.map((a) => a.titulo).join(' · ')}>
                        <IcoSino size={11} /> aviso
                      </span>
                    )}
                  </b>
                  <span>
                    {v.whatsapp}
                    {' · '}
                    {resp ? resp.nome.split(' ')[0] : <em className="vis-sem-resp">sem responsável</em>}
                  </span>
                </div>
                <div className="vis-etapa">
                  <ChipFase v={v} />
                </div>
                <div className={`vis-acao ${acao.urgente ? 'painel-urgente' : ''}`}>
                  {acao.titulo}
                </div>
                <div className="vis-dias">
                  {mostraDias ? (
                    <span className={dias >= 14 ? 'painel-chip painel-chip-crit' : dias >= DIAS_SEM_CONTATO_ALERTA ? 'painel-chip painel-chip-warn' : 'vis-dias-n'} title={`${dias} dias sem contato registrado`}>
                      {dias}d
                    </span>
                  ) : <span className="vis-dias-n">—</span>}
                </div>
                <a
                  className="btn-icone whats vis-whats" href={linkWhatsApp(v.whatsapp)} target="_blank" rel="noreferrer"
                  title="WhatsApp" aria-label={`WhatsApp de ${v.nome}`}
                  onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
                ><IcoWhats /></a>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
