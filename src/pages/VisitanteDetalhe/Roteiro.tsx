import { useState } from 'react'
import { getEstado, interacoesDe, templatesPorEtapa, useAppState, usuarioPorId } from '../../store'
import {
  estiloStatus, GRAU_LABEL, JA_VISITA_CONEXAO, rotuloStatus, rotuloTipoInteracao, TIPO_INTERACAO_LABEL,
  type EtapaFluxo, type GrauAbertura, type Status, type TipoInteracao, type Visitante,
} from '../../types'
import {
  aplicarTemplate, atualizarVisitante, desfazerUltimaMudanca, encaminharParaBatismo, encaminharQuemJaFrequenta, linkWhatsApp, mudarStatus,
  proximoTipoContato, registrarBatismoRealizado, registrarInteracao, type Classificacao,
} from '../../actions'
import { IcoAlerta, IcoCasa, IcoCheck, IcoDesfazer, IcoEditar, IcoGota, IcoMensagem, IcoRelogio, IcoWhats, IcoX } from '../../icones'
import { retornoRecente } from '../../retornos'
import { defFase, faseDe, FASES_DO_CAMINHO, FASES_FORA, nomeFase } from '../../fases'
import { toast } from '../../toast'
import { confirmar } from '../../confirmar'
import { BotaoVirarMembro, CampoInicioConexao, fmt, fmtDia, SeletorData } from './comum'

// Passo ATUAL de cada situação. "Visitou" já está no passo do líder: a visita aconteceu
// (passo 4 feito) e o que falta é o líder assumir — antes, a ficha mostrava "Visita" como
// atual com o botão de outro passo.
const PASSO_DO_STATUS: Record<Status, number> = {
  novo: 2, em_contato: 2, aguardando_resposta: 2, em_espera: 2, recusou: 2, encerrado: 2,
  encaminhado_lider: 3, visitou: 5, transferido: 5, batismo: 6, integrado: 7,
}

export default function Roteiro({ v }: { v: Visitante }) {
  const s = useAppState()
  const passoAtual = PASSO_DO_STATUS[v.status]
  const concluido = v.status === 'integrado'
  const dataDe = (para: Status) => v.historicoStatus.find((h) => h.para === para)?.data
  // A entrega se conclui quando o líder fala com a pessoa (registro do líder depois do
  // encaminhamento); sem esse registro, na visita. Antes, a 1ª semana e a entrega
  // mostravam a mesma data.
  const encaminhadoEm = dataDe('encaminhado_lider')
  const liderFalouEm = encaminhadoEm
    ? interacoesDe(s, v.id).filter((i) => i.data >= encaminhadoEm && (i.autorPapel === 'lider' || (!!v.liderConexaoId && i.autorId === v.liderConexaoId)))
      .map((i) => i.data).sort()[0]
    : undefined

  const passos = [
    { n: 1, label: 'Cadastro', titulo: 'Cadastro realizado', quandoFeito: v.dataCadastro },
    { n: 2, label: '1ª semana', titulo: 'Primeira semana de contatos', quandoFeito: encaminhadoEm },
    { n: 3, label: 'Entrega', titulo: 'Entrega ao líder do grupo', quandoFeito: liderFalouEm ?? dataDe('visitou') },
    { n: 4, label: 'Visita', titulo: 'Visita ao grupo', quandoFeito: dataDe('visitou') },
    { n: 5, label: 'Líder assume', titulo: 'Líder assume o acompanhamento', quandoFeito: dataDe('transferido') },
    {
      n: 6,
      label: v.situacaoBatismo === 'ja_batizado' ? 'Batismo ✓' : 'Batismo',
      titulo: v.situacaoBatismo === 'ja_batizado' ? 'Batismo · dispensado' : 'Batismo',
      quandoFeito: v.dataBatismo ?? dataDe('batismo'),
    },
    { n: 7, label: 'Membro', titulo: 'Membro', quandoFeito: v.dataMembresia ?? dataDe('integrado') },
  ]

  const feito = (n: number) => concluido || n < passoAtual
  const passoAtualObj = passos[passoAtual - 1]
  // A barra mostra as 5 FASES (fases.ts), os mesmos nomes da Jornada e da lista; os 7
  // passos continuam no histórico abaixo e na lógica do cartão. Quem acabou de chegar já
  // está na Primeira semana (o cadastro foi feito); fora do caminho, também.
  const faseV = faseDe(v)
  const idxFase = concluido ? FASES_DO_CAMINHO.length
    : faseV === 'chegou' || FASES_FORA.some((f) => f.id === faseV) ? 1
      : FASES_DO_CAMINHO.findIndex((f) => f.id === faseV)
  const faseDoCard = FASES_DO_CAMINHO[Math.min(idxFase, FASES_DO_CAMINHO.length - 1)]
  // No passo 5 há dois momentos: esperando o líder assumir (visitou) e o líder acompanhando
  const tituloAtual = v.status === 'visitou' ? `${v.nome.split(' ')[0]} visitou o grupo: falta o líder assumir`
    : v.status === 'transferido' ? `O líder acompanha ${v.nome.split(' ')[0]}`
      : passoAtualObj?.titulo
  const voltou = retornoRecente(v, 30)

  const podeVoltar = (concluido || passoAtual > 2) && v.historicoStatus.length > 1
  const statusAnterior = v.historicoStatus[v.historicoStatus.length - 2]?.para

  return (
    <div className="card jornada-card">
      {/* Cabeçalho */}
      <div className="jornada-cab">
        <h3>Jornada de integração</h3>
        {concluido && <span className="chip-etapa" style={estiloStatus('integrado')}>Concluída</span>}
      </div>

      {/* Voltou à igreja (cadastrou-se de novo): a melhor hora para um contato */}
      {voltou && (
        <div className="alerta alerta-ok" style={{ marginBottom: 14 }}>
          <IcoDesfazer size={16} />
          <div><b>{v.nome.split(' ')[0]} voltou à igreja</b> em {fmtDia(voltou.em)}{voltou.culto ? ` (${voltou.culto})` : ''}{voltou.origem === 'qr_code' ? ', pelo QR code' : ''}. É a melhor hora para um contato.</div>
        </div>
      )}

      {/* Aviso de data de membresia faltando */}
      {concluido && !v.dataMembresia && (
        <div className="alerta alerta-warn" style={{ marginBottom: 14 }}>
          <IcoAlerta size={16} /><div>Falta a <b>data em que {v.nome.split(' ')[0]} virou membro</b> — preencha em Dados abaixo.</div>
        </div>
      )}

      {/* Fases da jornada */}
      <div className="stepper" style={{ padding: '8px 0 4px' }}>
        {FASES_DO_CAMINHO.map((f, i) => {
          const pulou = f.id === 'caminhando' && v.situacaoBatismo === 'ja_batizado' && i < idxFase
          return (
            <div key={f.id} className={`step ${i < idxFase ? 'feito' : ''} ${i === idxFase ? 'atual' : ''}`}>
              <div className="step-bola">{i < idxFase ? <IcoCheck size={13} /> : i + 1}</div>
              <div className="step-rotulo">{f.nome}{pulou ? ' ✓' : ''}</div>
              {i < FASES_DO_CAMINHO.length - 1 && <div className="step-linha" />}
            </div>
          )
        })}
      </div>

      {/* Card da ação atual */}
      {!concluido && passoAtualObj && (
        <div className="jornada-acao-card">
          <div className="jornada-acao-etapa">
            Fase {idxFase + 1} de {FASES_DO_CAMINHO.length} · {faseDoCard.nome}
            {FASES_FORA.some((f) => f.id === faseV) && <> · <b>{defFase(faseV).nome}</b></>}
          </div>
          <h4 className="jornada-acao-titulo">{tituloAtual}</h4>
          {faseV === 'com_lider' && <PassosDoLider v={v} liderFalouEm={liderFalouEm} visitouEm={dataDe('visitou')} />}
          <PassoAtual v={v} passo={passoAtual} />
        </div>
      )}

      {/* Histórico de conclusão dos passos */}
      {passos.some((p) => feito(p.n) && p.quandoFeito) && (
        <div className="jornada-historico">
          {passos.filter((p) => feito(p.n) && p.quandoFeito).map((p) => (
            <div key={p.n} className="jornada-hist-item">
              <IcoCheck size={11} style={{ color: 'var(--ok)', flexShrink: 0 }} />
              <span>{p.titulo}</span>
              <span className="jornada-hist-data">{fmtDia(p.quandoFeito!)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Voltar etapa */}
      {podeVoltar && statusAnterior && (
        <button
          className="rot-voltar"
          onClick={async () => {
            if (await confirmar({
              mensagem: `Voltar ${v.nome.split(' ')[0]} para a etapa anterior ("${rotuloStatus(statusAnterior)}")?`,
              confirmar: 'Voltar etapa',
            })) {
              desfazerUltimaMudanca(v.id)
            }
          }}
        >
          <IcoDesfazer size={13} /> Voltar para a etapa anterior ({rotuloStatus(statusAnterior)})
        </button>
      )}
    </div>
  )
}

/* ================= Os 3 passos da fase "Com o líder" ================= */
// Como os 3 contatos da primeira semana: o que já aconteceu fica com ✓.
function PassosDoLider({ v, liderFalouEm, visitouEm }: { v: Visitante; liderFalouEm?: string; visitouEm?: string }) {
  const visitou = !!visitouEm || v.status === 'visitou' || v.status === 'transferido'
  const itens = [
    { rotulo: 'O líder fala com a pessoa', feito: !!liderFalouEm || visitou },
    { rotulo: 'Visita ao grupo', feito: visitou },
    { rotulo: 'O líder assume', feito: v.status === 'transferido' },
  ]
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
      {itens.map((it, i) => (
        <span key={it.rotulo} className={`chip-num ${it.feito ? 'feito' : ''}`}><span className="n">{it.feito ? '✓' : i + 1}</span>{it.rotulo}</span>
      ))}
    </div>
  )
}

/* ================= Conteúdo do passo atual ================= */
function PassoAtual({ v, passo }: { v: Visitante; passo: number }) {
  const s = useAppState()
  const [registrando, setRegistrando] = useState(false)
  const [dataBatismo, setDataBatismo] = useState('')
  const [msgIdx, setMsgIdx] = useState(0)
  const [avisoIdx, setAvisoIdx] = useState(0)
  const [aguardando, setAguardando] = useState(false)
  const [motivoEspera, setMotivoEspera] = useState('')
  const [parou, setParou] = useState(false)
  const [motivoParou, setMotivoParou] = useState('')
  const lider = usuarioPorId(s, v.liderConexaoId)
  const primeiroNome = v.nome.split(' ')[0]
  const ints = interacoesDe(s, v.id)
  const fez = (t: TipoInteracao) => ints.some((i) => i.tipo === t)

  // Passo 2 — semana de contatos
  if (passo === 2) {
    const tipoSugerido = proximoTipoContato(s, v)
    const etapa: EtapaFluxo = tipoSugerido === 'aproximacao' ? 'aproximacao' : tipoSugerido === 'conexao' ? 'conexao' : tipoSugerido === 'celebracao' ? 'celebracao' : 'conexao'
    const candidatos = templatesPorEtapa(s, etapa)
    const idxAtual = Math.min(msgIdx, Math.max(candidatos.length - 1, 0))
    const template = candidatos[idxAtual]
    const texto = template ? aplicarTemplate(template.texto, v, s) : undefined

    if (v.status === 'encerrado') {
      return <div className="rot-sub">Cadastro encerrado na triagem — sem ações. Reative pela aba Acompanhamento se for engano.</div>
    }

    return (
      <div>
        {/* Os 3 contatos, em sequência (sem dia da semana fixo: contam a partir do cadastro) */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          <span className={`chip-num ${fez('aproximacao') ? 'feito' : ''}`}><span className="n">{fez('aproximacao') ? '✓' : '1'}</span>Acolhida</span>
          <span className={`chip-num ${fez('conexao') ? 'feito' : ''}`}><span className="n">{fez('conexao') ? '✓' : '2'}</span>Convite para a {s.config.termoGrupo?.trim() || 'Conexão'}</span>
          <span className={`chip-num ${fez('celebracao') ? 'feito' : ''}`}><span className="n">{fez('celebracao') ? '✓' : '3'}</span>Convite para a celebração</span>
        </div>
        {v.desejaConexao === JA_VISITA_CONEXAO && ['novo', 'em_contato', 'aguardando_resposta'].includes(v.status) && (
          <JaFrequenta v={v} />
        )}

        {v.status === 'em_espera' && (
          <div className="alerta alerta-warn" style={{ marginBottom: 10 }}>
            <IcoRelogio size={16} /><div>
              {v.desejaContato === false && ints.length === 0
                ? <>Pediu no cadastro para <b>não receber contato</b>. Envie só informativos (convite para a celebração); se procurar a igreja, registre o contato.</>
                : <><b>{nomeFase('pausado')}</b>: {s.config.prazoEsperaDias} dias sem resposta. Envie só informativos; ao responder, registre o contato.</>}
            </div>
          </div>
        )}
        {v.status !== 'em_espera' && v.desejaContato === false && ints.length === 0 && (
          <div className="alerta alerta-warn" style={{ marginBottom: 10 }}>
            <IcoAlerta size={16} /><div>Pediu no cadastro para <b>não receber contato</b>. Prefira só informativos e respeite o tempo da pessoa.</div>
          </div>
        )}
        {v.status === 'recusou' && (
          <div className="alerta alerta-warn" style={{ marginBottom: 10 }}>
            <IcoAlerta size={16} /><div>Pediu para não ser contatada. Se ela retornar, registre o contato.</div>
          </div>
        )}

        {!registrando && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {candidatos.length > 1 && v.status !== 'recusou' && (
              <select value={idxAtual} onChange={(e) => setMsgIdx(Number(e.target.value))} style={{ fontSize: 12.5, padding: '5px 8px', width: 'auto' }}>
                {candidatos.map((t, i) => <option key={t.id} value={i}>{t.titulo}</option>)}
              </select>
            )}
            {texto && v.status !== 'recusou' && <div className="msg-pronta">"{texto}"</div>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {texto && v.status !== 'recusou' && (
                <a className="btn btn-whats" href={linkWhatsApp(v.whatsapp, texto)} target="_blank" rel="noreferrer">
                  <IcoWhats size={15} /> 1. Enviar mensagem
                </a>
              )}
              <button className="btn" onClick={() => setRegistrando(true)}>
                <IcoEditar size={14} /> {v.status === 'recusou' ? 'Ela respondeu — registrar' : '2. Registrar o contato'}
              </button>
            </div>
          </div>
        )}
        {registrando && <RegistroGuiado v={v} onFechar={() => setRegistrando(false)} />}
      </div>
    )
  }

  // Passo 3 — entrega ao líder
  if (passo === 3) {
    const candidatosAviso = templatesPorEtapa(s, 'aviso_lider')
    const idxAviso = Math.min(avisoIdx, Math.max(candidatosAviso.length - 1, 0))
    const avisoLider = candidatosAviso[idxAviso]
    const termo = s.config.termoGrupo?.trim() || 'Conexão'
    // Sem grupo não há líder para quem passar o contato: escolher o grupo é o 1º passo
    if (!v.conexaoId) {
      return (
        <div>
          <p className="rot-sub" style={{ marginBottom: 12 }}>
            {primeiroNome} aceitou o convite, mas ainda <b>não tem {termo}</b>. Escolha o grupo para o líder receber o contato.
          </p>
          <EscolherConexao v={v} />
        </div>
      )
    }
    const conexao = s.conexoes.find((c) => c.id === v.conexaoId)
    return (
      <div>
        <p className="rot-sub" style={{ marginBottom: 12 }}>
          {primeiroNome} aceitou o convite! Agora o líder {lider ? <b>{lider.nome}</b> : 'do grupo'} fala com ela <b>antes</b> da visita, para ela chegar esperada.
        </p>
        {!lider && (
          <div className="alerta alerta-warn" style={{ marginBottom: 10 }}>
            <IcoAlerta size={16} /><div>A {termo} <b>{conexao?.nome ?? 'escolhida'}</b> está sem líder cadastrado. Defina o líder em Configurações → Grupos, ou troque o grupo em “Quem acompanha”.</div>
          </div>
        )}
        {candidatosAviso.length > 1 && (
          <select value={idxAviso} onChange={(e) => setAvisoIdx(Number(e.target.value))} style={{ marginBottom: 8, fontSize: 12.5, padding: '5px 8px', width: 'auto' }}>
            {candidatosAviso.map((t, i) => <option key={t.id} value={i}>{t.titulo}</option>)}
          </select>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {lider && (
            <a
              className="btn btn-whats"
              href={linkWhatsApp(lider.whatsapp, (avisoLider ? aplicarTemplate(avisoLider.texto, v, s) : `Encaminhando o contato de ${v.nome}.`) + ` WhatsApp: ${v.whatsapp}`)}
              target="_blank" rel="noreferrer"
            ><IcoWhats size={15} /> 1. Passar contato ao líder</a>
          )}
          <button className="btn" onClick={() => mudarStatus(v.id, 'visitou', 'Compareceu ao grupo')}>
            <IcoCheck size={14} /> {lider ? '2. ' : ''}{primeiroNome} visitou o grupo
          </button>
        </div>
        <BlocoAcompanhamento v={v} tipo="lider_pre_visita" />
      </div>
    )
  }

  // Passo 5, 1º momento — visitou: o líder confirma que assumiu
  if (v.status === 'visitou') {
    return (
      <div>
        <p className="rot-sub" style={{ marginBottom: 12 }}>
          A visita aconteceu. Agora o líder confirma que assumiu o acompanhamento — ou avisa que ainda está aguardando.
        </p>
        {!aguardando && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" onClick={() => mudarStatus(v.id, 'transferido', 'Líder confirmou que assumiu o acompanhamento')}>
              <IcoCheck size={14} /> O líder confirmou que assumiu
            </button>
            <button className="btn btn-sec" onClick={() => setAguardando(true)}>
              <IcoRelogio size={14} /> Ainda não assumiu — aguardando
            </button>
          </div>
        )}
        {aguardando && (
          <div>
            <label className="campo" style={{ marginBottom: 8 }}>
              <span>Por que ainda está aguardando? *</span>
              <textarea rows={2} value={motivoEspera} onChange={(e) => setMotivoEspera(e.target.value)}
                placeholder="Ex.: visitou mas foi convidada para outras conexões, não retornou e não respondeu às mensagens."
                autoFocus />
            </label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn" disabled={!motivoEspera.trim()}
                onClick={() => mudarStatus(v.id, 'em_espera', `Aguardando (líder): ${motivoEspera.trim()}`)}>
                <IcoCheck size={14} /> Marcar como aguardando
              </button>
              <button className="btn btn-sec" onClick={() => { setAguardando(false); setMotivoEspera('') }}>Cancelar</button>
            </div>
            <p className="rot-sub" style={{ marginTop: 8 }}>
              A pessoa vai para <b>{nomeFase('pausado')}</b> e volta para o acompanhamento leve do time, com esse motivo salvo no histórico.
            </p>
          </div>
        )}
        <BlocoAcompanhamento v={v} tipo="livre" />
      </div>
    )
  }

  // Passo 5, 2º momento — o líder acompanha
  if (v.status === 'transferido') {
    const jaBatizado = v.situacaoBatismo === 'ja_batizado' || v.situacaoBatismo === 'batizado_aqui'
    const receberComoMembro = <BotaoVirarMembro v={v} primaria={jaBatizado} />
    const encaminharBatismo = (
      <button className={jaBatizado ? 'btn btn-sec' : 'btn'} onClick={() => encaminharParaBatismo(v.id)}>
        <IcoGota size={14} /> Encaminhar {primeiroNome} para o batismo
      </button>
    )

    return (
      <div>
        <p className="rot-sub" style={{ marginBottom: 12 }}>
          O líder cuida de {primeiroNome}; a consolidação fica de apoio.{' '}
          {jaBatizado
            ? <>Como {primeiroNome} <b>já é batizado(a)</b>, o próximo marco é ser recebido(a) como membro.</>
            : v.situacaoBatismo === 'nao_batizado'
              ? <>{primeiroNome} <b>ainda não é batizado(a)</b> — o próximo marco costuma ser o batismo.</>
              : <>Ainda <b>não sabemos</b> se {primeiroNome} é batizado(a). Vale perguntar: é isso que define o próximo passo.</>}
        </p>
        <div style={{ marginBottom: 12 }}>
          <CampoInicioConexao v={v} />
        </div>
        {jaBatizado ? receberComoMembro : encaminharBatismo}
        <div className="rot-ou">ou</div>
        {jaBatizado ? encaminharBatismo : receberComoMembro}
        <div className="rot-ou">ou</div>
        {!parou ? (
          <button className="btn btn-sec" onClick={() => setParou(true)}>
            <IcoDesfazer size={14} /> {primeiroNome} parou de frequentar
          </button>
        ) : (
          <div>
            <label className="campo" style={{ marginBottom: 8 }}>
              <span>O que aconteceu? <em className="campo-dica">(opcional)</em></span>
              <textarea rows={2} value={motivoParou} onChange={(e) => setMotivoParou(e.target.value)}
                placeholder="Ex.: deixou de aparecer nos encontros e não respondeu aos contatos do líder."
                autoFocus />
            </label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn"
                onClick={() => mudarStatus(v.id, 'em_contato', motivoParou.trim() ? `Parou de frequentar: ${motivoParou.trim()}` : 'Parou de frequentar — o time retoma o contato')}>
                <IcoCheck size={14} /> Voltar ao time para retomar o contato
              </button>
              <button className="btn btn-sec" onClick={() => { setParou(false); setMotivoParou('') }}>Cancelar</button>
            </div>
          </div>
        )}
        <BlocoAcompanhamento v={v} tipo="livre" />
      </div>
    )
  }

  // Passo 6 — batismo
  if (passo === 6) {
    const batizado = v.situacaoBatismo === 'batizado_aqui' || v.situacaoBatismo === 'ja_batizado'
    return (
      <div>
        {!batizado ? (
          <>
            <p className="rot-sub" style={{ marginBottom: 12 }}>
              {primeiroNome} está encaminhado(a) para o batismo. Quando acontecer, registre a data aqui.
            </p>
            <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
              <SeletorData datas={s.config.datasBatismo} valor={dataBatismo} onMudar={setDataBatismo} rotulo="Data do batismo" />
              <button className="btn" disabled={!dataBatismo} onClick={() => registrarBatismoRealizado(v.id, dataBatismo)}>
                <IcoGota size={14} /> Batizado(a)!
              </button>
            </div>
            <div className="rot-ou">ou</div>
          </>
        ) : (
          <p className="rot-sub" style={{ marginBottom: 12 }}>
            <IcoCheck size={13} className="rot-ok" /> Batismo registrado{v.dataBatismo ? ` em ${fmtDia(v.dataBatismo)}` : ''}. Falta receber {primeiroNome} como membro.
          </p>
        )}
        <BotaoVirarMembro v={v} primaria={batizado} />
        <div className="rot-ou">ou</div>
        <button className="btn btn-sec"
          onClick={() => mudarStatus(v.id, 'transferido', batizado ? 'Membresia adiada — segue com o líder' : 'Batismo adiado — segue com o líder')}>
          <IcoDesfazer size={14} />{' '}
          {batizado ? 'Membresia vai demorar — volta ao acompanhamento do líder' : 'Adiou o batismo — volta ao acompanhamento do líder'}
        </button>
        <BlocoAcompanhamento v={v} tipo="livre" />
      </div>
    )
  }

  return null
}

/* ================= Registro de acompanhamento (etapas com o líder) ================= */
// Depois do handoff, quem conversa com a pessoa é o líder — e o que ele
// descobre ("ainda não visitou: estão com um bebê recém-nascido") precisa ficar
// na ficha. Antes, essas etapas só tinham os botões de avançar/voltar: a
// informação ficava no WhatsApp da equipe e a ficha parecia parada.
function BlocoAcompanhamento({ v, tipo }: { v: Visitante; tipo: TipoInteracao }) {
  const s = useAppState()
  const [aberto, setAberto] = useState(false)
  const [autor, setAutor] = useState<'lider' | 'consolidador'>('lider')
  const [respondeu, setRespondeu] = useState(true)
  const [resumo, setResumo] = useState('')
  const [proximo, setProximo] = useState('')
  const [cuidado, setCuidado] = useState(false)
  const primeiroNome = v.nome.split(' ')[0]
  const ultimos = interacoesDe(s, v.id).slice(0, 2)

  function limpar() {
    setAberto(false); setResumo(''); setProximo(''); setCuidado(false); setRespondeu(true); setAutor('lider')
  }

  function salvar() {
    if (!resumo.trim()) return
    // Nestas etapas o registro NÃO muda o status (a máquina só reage às
    // classificações nas etapas do time); só alimenta o histórico e o alerta
    // de "sem atualização". "Cuidado" liga a sinalização, como sempre.
    registrarInteracao({
      visitanteId: v.id, tipo, autorPapel: autor,
      respondeu,
      grauAbertura: respondeu ? 'medio' : 'sem_resposta',
      retornoResumo: resumo, proximosPassos: proximo, encaminhamentos: '',
      classificacao: cuidado ? 'cuidado' : respondeu ? 'respondeu' : 'silencio',
    })
    toast('Acompanhamento registrado')
    limpar()
  }

  return (
    <div className="rot-acomp">
      {ultimos.length > 0 && (
        <div className="rot-acomp-ultimos">
          {ultimos.map((i) => (
            <div key={i.id} className="rot-acomp-item">
              <span className="rot-acomp-data">{fmt(i.data)} · {i.autorPapel === 'lider' ? 'líder' : 'integrador(a)'}</span>
              <span>{!i.respondeu && i.retornoResumo && <b className="rot-silencio">Sem resposta · </b>}{i.retornoResumo || (i.respondeu ? 'Respondeu' : 'Sem resposta')}</span>
              {i.proximosPassos && <span className="rot-acomp-prox">→ {i.proximosPassos}</span>}
            </div>
          ))}
        </div>
      )}

      {!aberto ? (
        <button className="btn btn-sec" onClick={() => setAberto(true)}>
          <IcoEditar size={14} /> Registrar contato / novidade sobre {primeiroNome}
        </button>
      ) : (
        <div className="rot-acomp-form">
          <p className="pergunta" style={{ marginTop: 0 }}>O que aconteceu com {primeiroNome}?</p>
          <label className="campo">
            <textarea
              rows={3} value={resumo} autoFocus
              onChange={(e) => setResumo(e.target.value)}
              placeholder="Ex.: o líder conversou com ela; ainda não visitou o grupo porque estão com um bebê recém-nascido. Combinaram de ir em duas semanas."
            />
          </label>
          <div className="linha-campos">
            <label className="campo"><span>Quem fez o contato</span>
              <select value={autor} onChange={(e) => setAutor(e.target.value as 'lider' | 'consolidador')}>
                <option value="lider">Líder do grupo</option>
                <option value="consolidador">Integrador(a) pós-culto</option>
              </select>
            </label>
            <label className="campo"><span>{primeiroNome} respondeu?</span>
              <select value={respondeu ? 'sim' : 'nao'} onChange={(e) => setRespondeu(e.target.value === 'sim')}>
                <option value="sim">Sim, conversaram</option>
                <option value="nao">Não respondeu</option>
              </select>
            </label>
          </div>
          <label className="campo"><span>Próximo passo combinado <em className="campo-dica">(opcional)</em></span>
            <input type="text" value={proximo} onChange={(e) => setProximo(e.target.value)} placeholder="ex.: visita ao grupo daqui a duas semanas" />
          </label>
          <label className="check">
            <input type="checkbox" checked={cuidado} onChange={(e) => setCuidado(e.target.checked)} />
            Situação de cuidado/crise — sinalizar a liderança
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" disabled={!resumo.trim()} onClick={salvar}><IcoCheck size={14} /> Salvar registro</button>
            <button className="btn btn-sec" onClick={limpar}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  )
}

/* ================= Assistente de registro de contato ================= */
function RegistroGuiado({ v, onFechar }: { v: Visitante; onFechar: () => void }) {
  const s = useAppState()
  const [classif, setClassif] = useState<Classificacao | null>(null)
  // "Quer visitar o grupo!" leva ao líder — sem grupo escolhido, não há líder: pede aqui
  const [conexaoEscolhida, setConexaoEscolhida] = useState('')
  const precisaGrupo = classif === 'pronto' && !v.conexaoId
  const [retorno, setRetorno] = useState('')
  const [grau, setGrau] = useState<GrauAbertura>('medio')
  const [passos, setPassos] = useState('')
  const [encam, setEncam] = useState('')
  const [tipo, setTipo] = useState<TipoInteracao>(proximoTipoContato(s, v))
  const [autor, setAutor] = useState<'consolidador' | 'lider'>('consolidador')
  const [resultado, setResultado] = useState('')
  const primeiroNome = v.nome.split(' ')[0]

  function salvar(cl: Classificacao) {
    if (cl === 'pronto' && !v.conexaoId) {
      const cx = s.conexoes.find((c) => c.id === conexaoEscolhida)
      if (!cx) return
      atualizarVisitante(v.id, { conexaoId: cx.id, liderConexaoId: cx.liderId })
    }
    const antes = v.status
    registrarInteracao({
      visitanteId: v.id, tipo, autorPapel: autor,
      respondeu: cl !== 'silencio',
      grauAbertura: cl === 'silencio' ? 'sem_resposta' : grau,
      retornoResumo: retorno, proximosPassos: passos, encaminhamentos: encam,
      classificacao: cl,
    })
    const depois = getEstado().visitantes.find((x) => x.id === v.id)!.status
    setResultado(
      antes !== depois
        ? `Registrado! ${primeiroNome} avançou: ${rotuloStatus(antes)} → ${rotuloStatus(depois)}.`
        : cl === 'cuidado'
          ? 'Registrado. Sinal de cuidado ativado — acione a liderança.'
          : 'Contato registrado no histórico.',
    )
  }

  if (resultado) {
    return (
      <div className="registro-ok">
        <IcoCheck size={18} /> <span style={{ flex: 1 }}>{resultado}</span>
        <button className="btn btn-sec btn-mini" onClick={onFechar}>Fechar</button>
      </div>
    )
  }

  if (!classif) {
    return (
      <div>
        <p className="pergunta">Como {primeiroNome} respondeu?</p>
        <div className="opcoes-grandes">
          <button className="opcao-grande" onClick={() => setClassif('pronto')}>
            <span className="op-ico op-ok"><IcoCheck size={18} /></span>
            <span><span className="op-titulo">Quer visitar o grupo!</span>
            <div className="op-desc">Vai direto para o líder, que fala com ela antes da visita</div></span>
          </button>
          <button className="opcao-grande" onClick={() => setClassif('respondeu')}>
            <span className="op-ico op-acc"><IcoMensagem size={18} /></span>
            <span><span className="op-titulo">Respondeu, a conversa continua</span>
            <div className="op-desc">Segue no fluxo da semana normalmente</div></span>
          </button>
          <button className="opcao-grande" onClick={() => salvar('silencio')}>
            <span className="op-ico op-neutro"><IcoRelogio size={18} /></span>
            <span><span className="op-titulo">Não respondeu</span>
            <div className="op-desc">Registra a tentativa; tente de novo no próximo contato</div></span>
          </button>
          <button className="opcao-grande" onClick={() => setClassif('recusa')}>
            <span className="op-ico op-warn"><IcoX size={18} /></span>
            <span><span className="op-titulo">Pediu para parar</span>
            <div className="op-desc">Encerra os contatos com gentileza — a porta segue aberta</div></span>
          </button>
          <button className="opcao-grande" onClick={() => setClassif('cuidado')}>
            <span className="op-ico op-crit"><IcoAlerta size={18} /></span>
            <span><span className="op-titulo">Situação de cuidado/crise</span>
            <div className="op-desc">Sinaliza a liderança sem interromper o registro</div></span>
          </button>
        </div>
        <button className="btn btn-sec btn-mini" onClick={onFechar}>Cancelar</button>
      </div>
    )
  }

  return (
    <div>
      <p className="pergunta">
        {classif === 'recusa' ? 'Quer anotar algo sobre a recusa? (opcional)' : `O que ${primeiroNome} disse?`}
      </p>
      {precisaGrupo && (
        <label className="campo">
          <span>Qual {s.config.termoGrupo?.trim() || 'Conexão'} {primeiroNome} vai visitar? *</span>
          <SelectConexao valor={conexaoEscolhida} onMudar={setConexaoEscolhida} />
        </label>
      )}
      <label className="campo">
        <textarea value={retorno} onChange={(e) => setRetorno(e.target.value)} placeholder="Resumo da conversa…" autoFocus={!precisaGrupo} />
      </label>
      {classif !== 'recusa' && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12.5, color: 'var(--text-2)', fontWeight: 600 }}>Abertura:</span>
          {(['alto', 'medio', 'baixo'] as GrauAbertura[]).map((g) => (
            <button key={g} type="button" className={`pilula pilula-simples ${grau === g ? 'sel' : ''}`} onClick={() => setGrau(g)}>{GRAU_LABEL[g]}</button>
          ))}
        </div>
      )}
      <label className="campo">
        <span>Próximo passo combinado (opcional)</span>
        <input type="text" value={passos} onChange={(e) => setPassos(e.target.value)} placeholder="ex.: vai pensar e responde depois do culto" />
      </label>
      <details style={{ marginBottom: 12 }}>
        <summary>Mais campos (encaminhamentos, tipo, quem fez)</summary>
        <div className="linha-campos" style={{ marginTop: 10 }}>
          <label className="campo"><span>Encaminhamentos realizados</span>
            <input type="text" value={encam} onChange={(e) => setEncam(e.target.value)} />
          </label>
          <label className="campo"><span>Tipo de contato</span>
            <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoInteracao)}>
              {(Object.keys(TIPO_INTERACAO_LABEL) as TipoInteracao[]).map((k) => <option key={k} value={k}>{rotuloTipoInteracao(k)}</option>)}
            </select>
          </label>
        </div>
        <label className="campo"><span>Quem fez o contato</span>
          <select value={autor} onChange={(e) => setAutor(e.target.value as 'consolidador' | 'lider')}>
            <option value="consolidador">Integrador(a) pós-culto</option>
            <option value="lider">Líder do grupo</option>
          </select>
        </label>
      </details>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn" disabled={precisaGrupo && !conexaoEscolhida} title={precisaGrupo && !conexaoEscolhida ? 'Escolha o grupo' : undefined} onClick={() => salvar(classif)}><IcoCheck size={14} /> Salvar registro</button>
        <button className="btn btn-sec" onClick={() => setClassif(null)}>← Voltar</button>
      </div>
    </div>
  )
}

/* ================= Grupo (Conexão) — escolher quando falta ================= */
// Agrupado por bairro, como em "Quem acompanha"
function SelectConexao({ valor, onMudar }: { valor: string; onMudar: (id: string) => void }) {
  const s = useAppState()
  const ordenadas = [...s.conexoes].sort((a, b) =>
    (a.bairro ?? '').localeCompare(b.bairro ?? '', 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'))
  return (
    <select value={valor} onChange={(e) => onMudar(e.target.value)}>
      <option value="">— escolher —</option>
      {ordenadas.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.bairro ? ` · ${c.bairro}` : ''}</option>)}
    </select>
  )
}

function EscolherConexao({ v }: { v: Visitante }) {
  const s = useAppState()
  const [id, setId] = useState('')
  const termo = s.config.termoGrupo?.trim() || 'Conexão'
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
      <label className="campo" style={{ marginBottom: 0, minWidth: 220 }}><span>{termo}</span>
        <SelectConexao valor={id} onMudar={setId} />
      </label>
      <button className="btn" disabled={!id} onClick={() => {
        const cx = s.conexoes.find((c) => c.id === id)
        if (cx) atualizarVisitante(v.id, { conexaoId: cx.id, liderConexaoId: cx.liderId })
      }}><IcoCheck size={14} /> Usar esta {termo}</button>
    </div>
  )
}

/* ================= Já visita uma Conexão: direto ao líder ================= */
// Quem marcou no cadastro "Já estou visitando uma" não precisa dos convites da semana:
// confirma o grupo (o sugerido vem marcado) e passa direto ao líder.
function JaFrequenta({ v }: { v: Visitante }) {
  const s = useAppState()
  const [id, setId] = useState(v.conexaoId ?? '')
  const termo = s.config.termoGrupo?.trim() || 'Conexão'
  const primeiroNome = v.nome.split(' ')[0]
  return (
    <div className="alerta alerta-info rot-ja-frequenta">
      <IcoCasa size={16} />
      <div>
        <div><b>{primeiroNome} disse que já visita uma {termo}.</b> Confirme qual e passe direto ao líder, sem a sequência de convites.</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap', marginTop: 8 }}>
          <label className="campo" style={{ marginBottom: 0, minWidth: 220 }}><span>Qual {termo}?</span>
            <SelectConexao valor={id} onMudar={setId} />
          </label>
          <button className="btn" disabled={!id} onClick={() => {
            encaminharQuemJaFrequenta(v.id, id)
            toast(`${primeiroNome} foi passado(a) ao líder`)
          }}><IcoCheck size={14} /> Passar ao líder</button>
        </div>
      </div>
    </div>
  )
}
