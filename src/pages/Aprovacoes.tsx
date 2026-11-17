import { useState } from 'react'
import { toast } from '../toast'
import { useAppState, usuarioPorId } from '../store'
import { useUsuarioAtualId, usuarioAtual } from '../acesso'
import { aprovarIntegrante, moverPedidoDeIgreja, rejeitarIntegrante } from '../actions'
import { PAPEL_COR, PAPEL_LABEL, rotuloPapel, SITUACAO_CIVIL_LABEL, STATUS_ACESSO_LABEL, type Papel, type Usuario } from '../types'
import { IcoCasa, IcoCheck, IcoEmail, IcoMapa, IcoWhats } from '../icones'
import Avatar from '../Avatar'
import { useCadastroUnico } from '../cadastroUnico'
import { descreverConexao, ESTADO_CIVIL_CU_LABEL, idadeEmAnos } from '../regras-cadastro-unico'
import { igrejaAtivaId } from '../igrejas'
import { useSessaoReal } from '../acesso'
import { confirmar } from '../confirmar'
import { APPS_DAS_IGREJAS, nomeDaIgrejaApp } from '../urlApp'

function idade(dataNascimento?: string): string {
  const anos = idadeEmAnos(dataNascimento)
  return anos !== undefined && anos > 0 ? ` · ${anos} anos` : ''
}

// Fila de aprovação de acesso: novos integrantes que confirmaram o e-mail e
// aguardam liberação. Restrita a Pastores/Gestão Ministerial e Gestão Integração.
export default function Aprovacoes() {
  const s = useAppState()
  const eu = usuarioAtual(s, useUsuarioAtualId())
  const [rejeitando, setRejeitando] = useState('') // id do usuário com o campo de motivo aberto
  const [motivo, setMotivo] = useState('')
  const [aprovando, setAprovando] = useState('') // id de quem está sendo liberado (o servidor confere e libera o acesso)
  // Funções ajustadas pela liderança, por usuário (partem do que a pessoa pediu)
  const [papeisEdit, setPapeisEdit] = useState<Record<string, Papel[]>>({})
  const papeisDe = (u: Usuario): Papel[] => papeisEdit[u.id] ?? u.papeis
  // De que igreja são estes pedidos — quem atende duas igrejas precisa ver antes de aprovar
  const igrejaId = igrejaAtivaId()
  const nomeIgreja = nomeDaIgrejaApp(igrejaId, s.config.nomeIgreja)
  const outrasIgrejas = Object.entries(APPS_DAS_IGREJAS).filter(([id]) => id !== igrejaId)
  const [escolhendoIgreja, setEscolhendoIgreja] = useState('') // id do pedido com a lista de igrejas aberta
  const [movendo, setMovendo] = useState('')

  async function aprovar(u: Usuario) {
    const ok = await confirmar({
      titulo: 'Aprovar acesso',
      mensagem: `Liberar o acesso de ${u.nome} à ${nomeIgreja}? Se a pessoa é de outra igreja, use "É de outra igreja".`,
      confirmar: `Aprovar na ${nomeIgreja}`,
    })
    if (!ok) return
    setAprovando(u.id)
    const r = await aprovarIntegrante(u.id, eu?.id, papeisDe(u))
    setAprovando('')
    if (!r.ok) toast(r.erro ?? 'Não foi possível liberar o acesso. Tente de novo.', 'erro')
    else toast(`Acesso de ${u.nome} liberado`)
  }
  async function mover(u: Usuario, destino: string) {
    const nomeDestino = nomeDaIgrejaApp(destino)
    const ok = await confirmar({
      titulo: 'Mover pedido',
      mensagem: `O pedido de ${u.nome} sai da ${nomeIgreja} e vai para a ${nomeDestino}, onde a liderança de lá aprova. A pessoa não precisa refazer o cadastro.`,
      confirmar: `Mover para a ${nomeDestino}`,
    })
    if (!ok) return
    setMovendo(u.id)
    const r = await moverPedidoDeIgreja(u.id, destino)
    setMovendo('')
    if (!r.ok) { toast(r.erro ?? 'Não foi possível mover o pedido. Tente de novo.', 'erro'); return }
    setEscolhendoIgreja('')
    toast(r.aviso ?? `Pedido de ${u.nome} enviado para a ${nomeDestino}`, r.aviso ? 'info' : undefined)
  }
  function alternarPapel(u: Usuario, p: Papel) {
    const atual = papeisDe(u)
    const novo = atual.includes(p) ? atual.filter((x) => x !== p) : [...atual, p]
    setPapeisEdit((m) => ({ ...m, [u.id]: novo }))
  }

  const pendentes = s.usuarios.filter((u) => u.statusAcesso === 'pendente_aprovacao')
  const aindaSemEmail = s.usuarios.filter((u) => u.statusAcesso === 'pendente_confirmacao_email')
  const decididos = s.usuarios
    .filter((u) => u.statusAcesso === 'aprovado' || u.statusAcesso === 'rejeitado')
    .filter((u) => u.aprovadoEm || u.rejeitadoEm)
    .sort((a, b) => (b.aprovadoEm ?? b.rejeitadoEm ?? '').localeCompare(a.aprovadoEm ?? a.rejeitadoEm ?? ''))
    .slice(0, 10)
  // Cadastro único (Check-iFE): idade, estado civil e conexão vêm de lá; a ficha é a reserva
  const sessao = useSessaoReal()
  const cu = useCadastroUnico([...pendentes, ...decididos].map((u) => u.authUserId), sessao?.userId)
  const termoGrupo = s.config.termoGrupo?.trim() || 'Conexão'

  function Cartao({ u, acoes }: { u: Usuario; acoes: boolean }) {
    const p = u.authUserId ? cu.pessoas.get(u.authUserId) : undefined
    const estadoCivil = p?.estadoCivil ? ESTADO_CIVIL_CU_LABEL[p.estadoCivil] : u.situacaoCivil ? SITUACAO_CIVIL_LABEL[u.situacaoCivil] : ''
    const conexao = p ? descreverConexao(p, igrejaAtivaId(), s.conexoes, termoGrupo) : null
    return (
      <div className={`card aprov-cartao ${acoes ? 'aprov-pendente' : ''}`}>
        <Avatar nome={u.nome} tom={PAPEL_COR[u.papeis[0]]} foto={u.fotoUrl} />
        <div className="aprov-corpo">
          <div className="pessoa-nome">{u.nome}<span className="aprov-idade">{idade(p?.dataNascimento ?? u.dataNascimento)}</span></div>
          {acoes && <div className="aprov-para"><IcoCasa size={12} /> Pedido para: <b>{nomeIgreja}</b></div>}
          {acoes ? (
            <div className="aprov-funcoes">
              <span>Funções (confirme ou ajuste antes de liberar):</span>
              <div>
                {(Object.keys(PAPEL_LABEL) as Papel[]).map((p) => (
                  <label key={p} className="check">
                    <input type="checkbox" checked={papeisDe(u).includes(p)} onChange={() => alternarPapel(u, p)} />
                    {rotuloPapel(p)}
                  </label>
                ))}
              </div>
            </div>
          ) : (
            <div className="cartao-tags">
              {u.papeis.map((p) => (
                <span key={p} className="tag" style={{ background: PAPEL_COR[p] + '18', borderColor: PAPEL_COR[p] + '40', color: PAPEL_COR[p] }}>{rotuloPapel(p)}</span>
              ))}
            </div>
          )}
          <div className="pessoa-sub cartao-sub">
            <span><IcoWhats size={12} /> {u.whatsapp}</span>
            {u.email && <span><IcoEmail size={12} /> {u.email}</span>}
            {u.bairro && <span><IcoMapa size={12} /> {u.bairro}</span>}
            {estadoCivil && <span>{estadoCivil}</span>}
          </div>
          {conexao && <div className="pessoa-sub">{termoGrupo}: <b className={`cu-${conexao.tom}`}>{conexao.texto}</b></div>}
          {u.comoConheceu && <div className="pessoa-sub">Chegou por: {u.comoConheceu}</div>}
          <div className="aprov-status">
            {STATUS_ACESSO_LABEL[u.statusAcesso]}
            {u.statusAcesso === 'aprovado' && u.aprovadoPorId && <> por <b>{usuarioPorId(s, u.aprovadoPorId)?.nome ?? '?'}</b></>}
            {u.statusAcesso === 'rejeitado' && (
              <> por <b>{usuarioPorId(s, u.rejeitadoPorId)?.nome ?? '?'}</b>{u.motivoRejeicao && <> — {u.motivoRejeicao}</>}</>
            )}
          </div>
        </div>
        {acoes && (
          <div className="aprov-acoes">
            <button
              className="btn"
              disabled={papeisDe(u).length === 0 || aprovando === u.id}
              title={papeisDe(u).length === 0 ? 'Marque ao menos uma função' : undefined}
              onClick={() => void aprovar(u)}
            >
              <IcoCheck size={14} /> {aprovando === u.id ? 'Liberando…' : 'Aprovar acesso'}
            </button>
            {rejeitando === u.id ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <input
                  type="text" value={motivo} autoFocus placeholder="Motivo (fica registrado)"
                  onChange={(e) => setMotivo(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="btn btn-perigo"
                    onClick={() => { rejeitarIntegrante(u.id, eu?.id, motivo.trim()); setRejeitando(''); setMotivo('') }}
                  >
                    Confirmar rejeição
                  </button>
                  <button className="btn btn-sec" onClick={() => { setRejeitando(''); setMotivo('') }}>Cancelar</button>
                </div>
              </div>
            ) : (
              <button className="btn btn-sec" onClick={() => { setRejeitando(u.id); setMotivo('') }}>Rejeitar…</button>
            )}
            {u.authUserId && outrasIgrejas.length > 0 && (escolhendoIgreja === u.id ? (
              <div className="aprov-mover">
                <span>A pessoa é de qual igreja?</span>
                {outrasIgrejas.map(([id, a]) => (
                  <button key={id} className="btn btn-sec btn-mini" disabled={movendo === u.id} onClick={() => void mover(u, id)}>
                    {movendo === u.id ? 'Movendo…' : `Mover para ${a.nome}`}
                  </button>
                ))}
                <button className="aprov-link" onClick={() => setEscolhendoIgreja('')}>Cancelar</button>
              </div>
            ) : (
              <button className="aprov-link" onClick={() => setEscolhendoIgreja(u.id)}>É de outra igreja…</button>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div>
      <h1 className="titulo-pagina">Aprovações de acesso</h1>
      <p className="subtitulo">
        Novos integrantes que criaram conta e aguardam liberação. Somente Pastores e Gestão
        Ministerial ou Gestão Integração podem aprovar.
      </p>
      <p className="ac-igreja aprov-igreja">
        <IcoCasa size={14} /> Pedidos para a <b>{nomeIgreja}</b>
        {outrasIgrejas.length > 0 && <span> · pedido de quem é de outra igreja? Use "É de outra igreja" no cartão — não rejeite.</span>}
      </p>

      <div className="painel-secao-cab"><h2>Aguardando aprovação <span className="painel-contagem">{pendentes.length}</span></h2></div>
      {pendentes.length === 0 && <div className="card"><div className="painel-vazio">Ninguém aguardando aprovação no momento.</div></div>}
      {pendentes.map((u) => <Cartao key={u.id} u={u} acoes />)}

      {aindaSemEmail.length > 0 && (
        <>
          <div className="painel-secao-cab aprov-secao"><h2>Ainda confirmando o e-mail <span className="painel-contagem">{aindaSemEmail.length}</span></h2></div>
          <p className="descricao-secao" style={{ marginTop: -4 }}>
            Estas pessoas se cadastraram mas ainda não clicaram no link de confirmação — a aprovação
            libera quando confirmarem.
          </p>
          {aindaSemEmail.map((u) => <Cartao key={u.id} u={u} acoes={false} />)}
        </>
      )}

      {decididos.length > 0 && (
        <>
          <div className="painel-secao-cab aprov-secao"><h2>Decisões recentes</h2></div>
          {decididos.map((u) => <Cartao key={u.id} u={u} acoes={false} />)}
        </>
      )}
    </div>
  )
}
