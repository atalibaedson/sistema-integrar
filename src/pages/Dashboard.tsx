import type { ReactNode } from 'react'
import { interacoesDe, useAppState } from '../store'
import { diasDesde } from '../machine'
import { type Visitante } from '../types'
import { aplicarTemplate, linkWhatsApp, proximaAcao, type AcaoSugerida } from '../actions'
import { navegar } from '../router'
import { podeAcessarRota, podeVerCuidado, useUsuarioAtualId, usuarioAtual, visitantesVisiveis } from '../acesso'
import {
  IcoGota, IcoJornada, IcoQr, IcoRelatorios, IcoSeta, IcoUserCheck, IcoUserPlus, IcoUsuarios, IcoWhats,
} from '../icones'
import Avatar from '../Avatar'
import ChipFase from '../ChipFase'
import { ICONE_ALERTA, textoNivel, useAvisos } from '../avisos'
import type { Alerta, TipoAlerta } from '../alertas'
import { compararPrazo, diasSemContatoDe, faseDe, FASES_DO_CAMINHO, rotuloPrazo, vezDe, type Vez } from '../fases'

// Painel — padrão da família iFE (Louvor / Check-iFE): a saudação fica no topo.
// Antes, a mesma pessoa aparecia em até 4 listas ("Precisa de atenção", "Para resolver
// hoje", "Ações de hoje", "Cuidado pastoral"). Agora há UMA lista, "O que fazer agora":
// cada pessoa aparece uma vez, com o aviso mais grave dela (se houver) e a próxima ação.
// É a FILA DE TRABALHO: cada linha diz o prazo (fases.ts → vezDe) e com quem está a vez,
// e a ordem segue o que vence primeiro. O resto do Painel são números (fases, chegadas, batismo, canais). Tudo é calculado só
// sobre o que a identidade atual pode ver.

const ORDEM_GRAVIDADE: Record<Alerta['gravidade'], number> = { crit: 0, warn: 1, gold: 2, acc: 3 }

// O aviso de uma pessoa em poucas palavras (o nome já está na linha)
const AVISO_CURTO: Partial<Record<TipoAlerta, string>> = {
  sem_responsavel: 'Sem responsável: atribua alguém na ficha',
  novo_para_voce: 'Novo para você: fazer o 1º contato',
  primeiro_contato: '1º contato atrasado',
  contato_vencido: 'Contato pendente',
  lider_sem_contato: 'O líder ainda não falou com a pessoa',
  lider_nao_assumiu: 'Visitou: o líder confirma que assumiu',
  resposta_recebida: 'Respondeu: veja a resposta',
  quase_em_espera: 'Perto de ir para "Pausado": um último contato',
  cuidado: 'Cuidado: acione a liderança e registre',
  voltou: 'Voltou à igreja: a melhor hora para um contato',
  oracao: 'Pedido de oração',
}

// "Ana, Bruno, Carla +2"
function nomes(vs: { nome: string }[], max = 3): string {
  const primeiros = vs.slice(0, max).map((v) => v.nome.trim().split(/\s+/)[0])
  return primeiros.join(', ') + (vs.length > max ? ` +${vs.length - max}` : '')
}

function quando(iso: string): string {
  const d = diasDesde(iso)
  return d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`
}

function Secao({ titulo, acao, extra, classe, children }: {
  titulo: ReactNode; acao?: { rotulo: string; rota: string }; extra?: ReactNode; classe?: string; children: ReactNode
}) {
  return (
    <section className={`painel-secao ${classe ?? ''}`}>
      <div className="painel-secao-cab">
        <h2>{titulo}{extra}</h2>
        {acao && <a href={`#${acao.rota}`}>{acao.rotulo}</a>}
      </div>
      {children}
    </section>
  )
}

// Por onde os visitantes chegam: termômetro dos canais de divulgação
function ComoConheceram({ vs }: { vs: Visitante[] }) {
  const total = vs.length
  const contagem = new Map<string, number>()
  let naoInformado = 0
  for (const v of vs) {
    if (v.comoConheceu) contagem.set(v.comoConheceu, (contagem.get(v.comoConheceu) ?? 0) + 1)
    else naoInformado++
  }
  const linhas = [...contagem.entries()].sort((a, b) => b[1] - a[1])
  const maior = linhas[0]?.[1] ?? 0
  return (
    <div className="card">
      {linhas.length === 0 ? (
        <div className="painel-vazio">O campo "Como conheceu?" do cadastro alimenta este quadro.</div>
      ) : (
        <div className="rel-barlist">
          {linhas.slice(0, 6).map(([canal, n]) => (
            <div className="rel-bar-row" key={canal}>
              <div className="rel-bar-rotulo" title={canal}>{canal}</div>
              <div className="rel-bar-trilho"><div className="rel-bar-fill" style={{ width: `${Math.max((n / maior) * 100, 3)}%` }} /></div>
              <div className="rel-bar-num">{n} <span className="rel-bar-pct">· {total ? Math.round((n / total) * 100) : 0}%</span></div>
            </div>
          ))}
          {naoInformado > 0 && <p className="painel-nota">{naoInformado} sem essa informação.</p>}
        </div>
      )}
    </div>
  )
}

export default function Dashboard() {
  const s = useAppState()
  const eu = usuarioAtual(s, useUsuarioAtualId())
  const vs = visitantesVisiveis(s, eu) // só o que a identidade atual pode ver
  const { ativos: avisos, porVisitante } = useAvisos()

  const porFase = new Map(FASES_DO_CAMINHO.map((f) => [f.id, 0]))
  for (const v of vs) {
    const f = faseDe(v)
    if (porFase.has(f)) porFase.set(f, porFase.get(f)! + 1)
  }
  const integrados = porFase.get('membro') ?? 0
  const emAcompanhamento = (porFase.get('chegou') ?? 0) + (porFase.get('primeira_semana') ?? 0)
  const taxaIntegracao = vs.length ? Math.round((integrados / vs.length) * 100) : 0
  const pendentesAprovacao = podeAcessarRota('/aprovacoes', eu)
    ? s.usuarios.filter((u) => u.statusAcesso === 'pendente_aprovacao')
    : []

  // ---- O que fazer agora: a fila, cada pessoa UMA vez ----
  // Entra quem tem aviso para mim, ação urgente, cuidado (que eu posso ver), está esperando
  // o líder confirmar ou tem um prazo que vence até amanhã.
  type Item = { v: Visitante; acao: AcaoSugerida; aviso?: Alerta; dias: number; vez: Vez; vence?: ReturnType<typeof rotuloPrazo> }
  const itens: Item[] = []
  for (const v of vs) {
    const meus = (porVisitante.get(v.id) ?? []).slice().sort((a, b) => ORDEM_GRAVIDADE[a.gravidade] - ORDEM_GRAVIDADE[b.gravidade])
    const cuidado = v.flagCuidado && podeVerCuidado(s, eu, v)
    if (v.flagCuidado && !cuidado) continue
    const ints = interacoesDe(s, v.id)
    const vez = vezDe(s, v, ints)
    const vence = vez.prazo ? rotuloPrazo(vez.prazo) : undefined
    const acao = proximaAcao(s, v)
    const venceLogo = !!vence && vence.dias <= 1
    if (meus.length === 0 && !acao.urgente && !cuidado && v.status !== 'visitou' && !venceLogo) continue
    if (['integrado', 'encerrado', 'recusou'].includes(v.status) && meus.length === 0) continue
    itens.push({ v, acao, aviso: meus[0], dias: diasSemContatoDe(v, ints), vez, vence })
  }
  // A ordem da fila: 1) cuidado; 2) avisos críticos; 3) prazo vencido ou vencendo hoje (o mais
  // antigo primeiro); 4) os outros avisos; 5) prazos futuros (o mais próximo primeiro); 6) o resto.
  const faixa = (i: Item) =>
    i.v.flagCuidado ? 0
      : i.aviso?.gravidade === 'crit' ? 1
        : i.vence && i.vence.dias <= 0 ? 2
          : i.aviso ? 3
            : i.vence ? 4 : 5
  itens.sort((a, b) =>
    faixa(a) - faixa(b) ||
    compararPrazo(a.vez.prazo, b.vez.prazo) ||
    (a.aviso ? ORDEM_GRAVIDADE[a.aviso.gravidade] : 9) - (b.aviso ? ORDEM_GRAVIDADE[b.aviso.gravidade] : 9) ||
    b.dias - a.dias)
  // Avisos que não são de uma pessoa (equipe parada, culto sem cadastro…) e aprovações
  const daEquipe = avisos.filter((a) => !a.visitanteId)

  // Chegaram nos últimos 7 dias (mais recentes primeiro) — só o número e os nomes:
  // as pessoas em si já estão na lista acima quando há algo a fazer
  const recentes = vs
    .filter((v) => diasDesde(v.dataCadastro) <= 7)
    .sort((a, b) => b.dataCadastro.localeCompare(a.dataCadastro))

  // Batismo: próxima data marcada nas Configurações + quem está nessa fase
  const hoje = new Date().toISOString().slice(0, 10)
  const proximoBatismo = [...(s.config.datasBatismo ?? [])].filter((d) => d >= hoje).sort()[0]
  const noBatismo = porFase.get('caminhando') ?? 0

  const maxFase = Math.max(1, ...FASES_DO_CAMINHO.map((f) => porFase.get(f.id) ?? 0))
  const atalhos = [
    { rota: '/novo', icone: <IcoUserPlus size={20} />, rotulo: 'Novo visitante' },
    { rota: '/jornada', icone: <IcoJornada size={20} />, rotulo: 'Jornada' },
    { rota: '/visitantes', icone: <IcoUsuarios size={20} />, rotulo: 'Visitantes' },
    { rota: '/relatorios', icone: <IcoRelatorios size={20} />, rotulo: 'Relatórios' },
    { rota: '/equipe', icone: <IcoUserCheck size={20} />, rotulo: 'Equipe' },
    { rota: '/config?aba=autocadastro', icone: <IcoQr size={20} />, rotulo: 'QR do cadastro' },
  ].filter((a) => podeAcessarRota(a.rota, eu))

  const MAX_ITENS = 8
  const total = itens.length + daEquipe.length + (pendentesAprovacao.length > 0 ? 1 : 0)

  return (
    <div className="painel">
      <div className="painel-grade">
        <div className="painel-col">
          {/* ---- O que fazer agora: uma lista só, cada pessoa uma vez ---- */}
          <Secao
            titulo="O que fazer agora" extra={<span className="painel-contagem">{total}</span>}
            acao={{ rotulo: 'Ver avisos', rota: '/avisos' }} classe="ordem-atencao"
          >
            <div className="card painel-lista">
              {total === 0 && <div className="painel-vazio">Tudo em dia por aqui. 🎉</div>}
              {pendentesAprovacao.length > 0 && (
                <button type="button" className="painel-linha painel-linha-clicavel" onClick={() => navegar('/aprovacoes')}>
                  <span className="painel-ico painel-ico-acc"><IcoUserCheck size={18} /></span>
                  <span className="painel-linha-txt">
                    <b>{pendentesAprovacao.length} {pendentesAprovacao.length === 1 ? 'conta aguardando' : 'contas aguardando'} aprovação</b>
                    <span>{nomes(pendentesAprovacao)} — integrantes novos pediram acesso</span>
                  </span>
                  <span className="painel-seta"><IcoSeta size={16} /></span>
                </button>
              )}
              {daEquipe.map((a) => {
                const Icone = ICONE_ALERTA[a.tipo]
                return (
                  <button type="button" key={a.chave} className="painel-linha painel-linha-clicavel" onClick={() => navegar(a.rota)}>
                    <span className={`painel-ico painel-ico-${a.gravidade}`}><Icone size={18} /></span>
                    <span className="painel-linha-txt"><b>{a.titulo}</b><span>{a.detalhe}</span></span>
                    <span className="painel-seta"><IcoSeta size={16} /></span>
                  </button>
                )
              })}
              {itens.slice(0, MAX_ITENS).map(({ v, acao, aviso, vez, vence }) => {
                const template = acao.gatilhoTemplate ? s.templates.find((t) => t.gatilho === acao.gatilhoTemplate) : undefined
                const Icone = aviso ? ICONE_ALERTA[aviso.tipo] : undefined
                const nivel = aviso ? textoNivel(aviso) : ''
                return (
                  <div className="painel-linha" key={v.id}>
                    {Icone
                      ? <span className={`painel-ico painel-ico-${aviso!.gravidade}`} title={aviso!.titulo}><Icone size={18} /></span>
                      : <Avatar nome={v.nome} tom={v.flagCuidado ? 'var(--danger)' : undefined} />}
                    <button type="button" className="painel-linha-txt painel-linha-link" onClick={() => navegar(`/visitante/${v.id}`)}>
                      <b>{v.nome}</b>
                      <span className={acao.urgente || aviso?.gravidade === 'crit' ? 'painel-urgente' : ''}>
                        {aviso ? AVISO_CURTO[aviso.tipo] ?? acao.titulo : acao.titulo}
                      </span>
                      {(vence || (vez.quem && vez.quem.id !== eu?.id)) && (
                        <span className="painel-fila-info">
                          {vence && <em className={`painel-prazo painel-prazo-${vence.tom}`}>{vence.texto}</em>}
                          {vence && vez.quem && vez.quem.id !== eu?.id && ' · '}
                          {vez.quem && vez.quem.id !== eu?.id && <>com {vez.quem.nome.trim().split(/\s+/)[0]}{vez.papel === 'Líder' ? ' (líder)' : ''}</>}
                        </span>
                      )}
                    </button>
                    {nivel ? <span className="painel-chip painel-chip-crit painel-nivel">{nivel}</span> : <span className="painel-status"><ChipFase v={v} /></span>}
                    {template && (
                      <a
                        className="btn btn-whats btn-mini painel-whats"
                        href={linkWhatsApp(v.whatsapp, aplicarTemplate(template.texto, v, s))}
                        target="_blank" rel="noreferrer" title="Enviar a mensagem pronta no WhatsApp"
                      ><IcoWhats size={14} /> <span>Enviar</span></a>
                    )}
                  </div>
                )
              })}
              {itens.length > MAX_ITENS && (
                <a className="painel-mais" href="#/visitantes">+ {itens.length - MAX_ITENS} {itens.length - MAX_ITENS === 1 ? 'pessoa' : 'pessoas'} na lista de Visitantes</a>
              )}
            </div>
          </Secao>

          {/* ---- Fases: onde cada pessoa está agora ---- */}
          <Secao titulo="Fases da jornada" acao={{ rotulo: 'Abrir jornada', rota: '/jornada' }} classe="ordem-jornada">
            <div className="card painel-jornada">
              {vs.length === 0 ? (
                <div className="painel-vazio">Nenhum visitante ainda. Cadastre em <a href="#/novo">Novo visitante</a>.</div>
              ) : (
                <>
                  <div className="painel-funil">
                    {FASES_DO_CAMINHO.map((f) => {
                      const n = porFase.get(f.id) ?? 0
                      return (
                        <button type="button" key={f.id} className="painel-etapa" onClick={() => navegar(`/visitantes?grupo=${f.id}`)} title={f.nome}>
                          <span className="painel-etapa-n">{n}</span>
                          <span className="painel-etapa-barra">
                            <i style={{ height: `${n ? 14 + (86 * n) / maxFase : 4}%`, background: f.cor }} />
                          </span>
                          <span className="painel-etapa-rotulo">{f.nome}</span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="painel-jornada-pe">
                    <span>{vs.length} na sua visão · {emAcompanhamento} na primeira semana · {integrados} {integrados === 1 ? 'membro' : 'membros'}</span>
                    <span className="painel-chip painel-chip-ok">{taxaIntegracao}% de conversão</span>
                  </div>
                </>
              )}
            </div>
          </Secao>

          {/* ---- Atalhos ---- */}
          {atalhos.length > 0 && (
            <nav className="painel-atalhos ordem-atalhos" aria-label="Atalhos">
              {atalhos.map((a) => (
                <a key={a.rota} href={`#${a.rota}`} className="painel-atalho">{a.icone}<span>{a.rotulo}</span></a>
              ))}
            </nav>
          )}
        </div>

        <div className="painel-col">
          {/* ---- Chegaram esta semana (só o número; as pessoas estão na lista quando há algo a fazer) ---- */}
          <div className="card painel-destaque ordem-recentes">
            <span className="painel-ico painel-ico-acc"><IcoUserPlus size={18} /></span>
            <span className="painel-linha-txt">
              <b>{recentes.length === 0 ? 'Ninguém chegou esta semana' : `${recentes.length} ${recentes.length === 1 ? 'chegou' : 'chegaram'} esta semana`}</b>
              <span>{recentes.length > 0 ? `${nomes(recentes)} · último cadastro ${quando(recentes[0].dataCadastro)}` : 'Nenhum cadastro nos últimos 7 dias.'}</span>
            </span>
            {recentes.length > 0 && <a className="btn btn-sec btn-mini" href="#/visitantes?grupo=chegou">Ver</a>}
          </div>

          {/* ---- Batismo ---- */}
          {(proximoBatismo || noBatismo > 0) && (
            <div className="card painel-destaque ordem-batismo">
              <span className="painel-ico painel-ico-acc"><IcoGota size={18} /></span>
              <span className="painel-linha-txt">
                <b>
                  {proximoBatismo
                    ? `Próximo batismo · ${new Date(proximoBatismo + 'T12:00:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}`
                    : 'Batismo'}
                </b>
                <span>{noBatismo} {noBatismo === 1 ? 'pessoa caminhando para o batismo' : 'pessoas caminhando para o batismo'}</span>
              </span>
              <a className="btn btn-sec btn-mini" href="#/visitantes?grupo=caminhando">Ver</a>
            </div>
          )}

          {/* ---- Como conheceram ---- */}
          <Secao titulo="Como conheceram a igreja" classe="ordem-canais">
            <ComoConheceram vs={vs} />
          </Secao>
        </div>
      </div>
    </div>
  )
}
