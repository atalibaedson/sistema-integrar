import { useState } from 'react'
import { buscarDuplicado, cadastrarVisitante, sugerirConexao } from '../actions'
import { useAppState } from '../store'
import { ocorrenciasParaVisitante } from '../cultos'
import {
  HORARIO_CONTATO_LABEL, OPCOES_DESEJA_CONEXAO, SITUACAO_BATISMO_CURTO, SITUACAO_CIVIL_LABEL,
  rotuloStatus, type HorarioContato, type SituacaoBatismo, type SituacaoCivil,
} from '../types'
import { Escolha, SeletorData, SIM_NAO } from '../campos'
import { soAcolhedor, useUsuarioAtualId, usuarioAtual } from '../acesso'
import { navegar } from '../router'
import { toast } from '../toast'
import {
  IcoAlerta, IcoCadeado, IcoCheck, IcoCoracao, IcoIgreja, IcoLampada, IcoMais, IcoMapa, IcoMensagem, IcoQr, IcoUsuario,
} from '../icones'

// Cadastro feito pela equipe (abordagem no culto). Segue o MESMO padrão do
// autocadastro — seções, pílulas de escolha e os mesmos campos — para que as
// duas portas de entrada gerem fichas comparáveis. O que é exclusivo daqui:
// o culto da 1ª visita, as sinalizações de triagem e as observações da equipe.
export default function NovoVisitante() {
  const s = useAppState()
  const eu = usuarioAtual(s, useUsuarioAtualId())
  const [nome, setNome] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [email, setEmail] = useState('')
  const [dataNascimento, setDataNascimento] = useState('')
  const [situacao, setSituacao] = useState<SituacaoCivil | ''>('')
  const [cep, setCep] = useState('')
  const [buscandoCep, setBuscandoCep] = useState(false)
  const [numero, setNumero] = useState('')
  const [endereco, setEndereco] = useState('')
  const [bairro, setBairro] = useState('')
  const [cidade, setCidade] = useState('')
  // Culto e data juntos: valor "data|culto" (ocorrência dos últimos 7 dias)
  // ou "|culto" (outra data — abre o campo de data manual)
  const ocorrencias = ocorrenciasParaVisitante(s.config.cultosDef)
  // Já vem marcado o culto mais recente (quase sempre é o de hoje): um toque a menos na porta
  const cultoPadrao = ocorrencias[0] ? `${ocorrencias[0].data}|${ocorrencias[0].culto}` : ''
  const [cultoSel, setCultoSel] = useState(cultoPadrao)
  const [outroCulto, setOutroCulto] = useState(false) // abriu a lista completa de cultos/datas
  const [maisDados, setMaisDados] = useState(false) // o resto do cadastro (opcional)
  const [dataManual, setDataManual] = useState('')
  const [primeiraVez, setPrimeiraVez] = useState('')
  const [membroOutra, setMembroOutra] = useState('')
  const [batismo, setBatismo] = useState('')
  const [comoConheceu, setComoConheceu] = useState('')
  const [desejaConexao, setDesejaConexao] = useState('')
  const [desejaContato, setDesejaContato] = useState('')
  const [horario, setHorario] = useState('')
  const [pedidoOracao, setPedidoOracao] = useState('')
  const [menor, setMenor] = useState(false)
  const [outraCidade, setOutraCidade] = useState(false)
  const [obs, setObs] = useState('')
  const [consentimento, setConsentimento] = useState(false)
  const [avisos, setAvisos] = useState<string[]>([])
  const [sucesso, setSucesso] = useState<string | null>(null) // nome do último cadastrado (acolhedor)
  const [notaSucesso, setNotaSucesso] = useState('') // a pessoa já tinha ficha (voltou / mesmo culto)

  async function buscarCep(nums: string) {
    setBuscandoCep(true)
    try {
      const r = await fetch(`https://viacep.com.br/ws/${nums}/json/`)
      const d = await r.json()
      if (!d.erro) {
        setEndereco(d.logradouro || '')
        setBairro(d.bairro || '')
        setCidade(d.localidade || '')
      }
    } catch {}
    setBuscandoCep(false)
  }

  function limparForm() {
    setNome(''); setWhatsapp(''); setEmail(''); setDataNascimento(''); setSituacao('')
    setCep(''); setNumero(''); setEndereco(''); setBairro(''); setCidade(''); setCultoSel(cultoPadrao); setOutroCulto(false); setDataManual('')
    setPrimeiraVez(''); setMembroOutra(''); setBatismo(''); setComoConheceu('')
    setDesejaConexao(''); setDesejaContato(''); setHorario(''); setPedidoOracao('')
    setMenor(false); setOutraCidade(false); setObs(''); setConsentimento(false); setAvisos([]); setMaisDados(false)
  }

  const conexaoSugerida = sugerirConexao(s, bairro, situacao || undefined, menor)
  // Alerta de duplicado em tempo real, enquanto digita (WhatsApp ou e-mail)
  const duplicado = buscarDuplicado(s, whatsapp, email)

  const [dataVisitaSel, cultoNome] = [
    cultoSel.slice(0, cultoSel.indexOf('|')),
    cultoSel.slice(cultoSel.indexOf('|') + 1),
  ]

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (!nome.trim() || !whatsapp.trim()) {
      setAvisos(['Nome e WhatsApp são obrigatórios.'])
      return
    }
    if (!consentimento) {
      setAvisos(['Confirme que a pessoa autorizou o uso dos dados antes de cadastrar.'])
      return
    }
    const r = cadastrarVisitante({
      nome, whatsapp, email: email || undefined,
      origem: 'culto',
      cultoPrimeiraVisita: cultoNome || undefined,
      dataPrimeiraVisita: dataVisitaSel || dataManual || undefined,
      comoConheceu: comoConheceu || undefined,
      situacaoCivil: situacao || undefined,
      dataNascimento: dataNascimento || undefined,
      endereco: endereco ? `${endereco}${numero ? ', ' + numero : ''}` : undefined,
      bairro: bairro || undefined,
      cidade: cidade || undefined,
      primeiraVez: primeiraVez ? primeiraVez === 'sim' : undefined,
      membroOutraIgreja: membroOutra ? membroOutra === 'sim' : undefined,
      situacaoBatismo: (batismo || undefined) as SituacaoBatismo | undefined,
      desejaConexao: desejaConexao || undefined,
      desejaContato: desejaContato ? desejaContato === 'sim' : undefined,
      melhorHorarioContato: (horario || undefined) as HorarioContato | undefined,
      pedidoOracao: pedidoOracao || undefined,
      flagMenorIdade: menor,
      flagOutraCidade: outraCidade,
      observacoes: obs || undefined,
      consentimentoLgpd: consentimento,
    })
    // Acolhedor não abre a ficha (não tem acesso): mostra confirmação e limpa o
    // formulário para o próximo cadastro. Os demais vão direto para a ficha.
    if (soAcolhedor(eu)) {
      const nomeCad = r.visitante.nome
      limparForm()
      setSucesso(nomeCad)
      setNotaSucesso(r.jaTinhaFicha ? r.avisos[0] ?? '' : '')
      return
    }
    // já tinha ficha: abre a que existe (com o retorno anotado), não uma nova
    if (r.jaTinhaFicha) toast(r.avisos[0] ?? 'Esta pessoa já tinha ficha.', 'info')
    navegar(`/visitante/${r.visitante.id}`)
  }

  if (sucesso) {
    return (
      <div>
        <h1 className="titulo-pagina">Novo visitante</h1>
        <div className="card" style={{ maxWidth: 640, textAlign: 'center', padding: '32px 24px' }}>
          <div className="sucesso-selo"><IcoCheck size={28} /></div>
          <h3 style={{ fontSize: 18 }}>{notaSucesso ? `${sucesso} já tinha cadastro` : `${sucesso} foi cadastrado(a)!`}</h3>
          <p style={{ color: 'var(--text-2)', maxWidth: 380, margin: '6px auto 20px' }}>
            {notaSucesso || 'Prontinho — a equipe de consolidação assume daqui e faz o primeiro contato. Obrigado por acolher!'}
          </p>
          <button className="btn" onClick={() => setSucesso(null)}>Cadastrar outro visitante</button>
        </div>
      </div>
    )
  }

  return (
    <div>
      <h1 className="titulo-pagina">Novo visitante</h1>
      <p className="subtitulo">Na porta do culto, basta o essencial. O resto dá para completar depois, na ficha.</p>

      {avisos.map((a, i) => (
        <div className="alerta alerta-warn" key={i}><IcoAlerta size={16} /><div>{a}</div></div>
      ))}

      <div className="novo-grade">
      <form onSubmit={enviar} className="card novo-form">
        {/* ---------- Dados da pessoa ---------- */}
        <div className="ac-secao">
          <div className="ac-secao-titulo"><IcoUsuario size={18} /> O essencial</div>
          <label className="campo"><span>Nome *</span>
            <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome completo" autoFocus />
          </label>
          <label className="campo"><span>WhatsApp *</span>
            <input type="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="(00) 90000-0000" />
          </label>
          {duplicado && (
            <div className="alerta alerta-warn">
              <IcoAlerta size={16} /><div>
                <b>Já existe um cadastro com esse {duplicado.whatsapp.replace(/\D/g, '') === whatsapp.replace(/\D/g, '') ? 'WhatsApp' : 'e-mail'}:</b>{' '}
                {duplicado.nome} (status: {rotuloStatus(duplicado.status)}).{' '}
                <a href={`#/visitante/${duplicado.id}`} style={{ color: 'inherit', fontWeight: 700 }}>Abrir a ficha existente</a>.
                Se cadastrar assim mesmo, não nasce outra ficha: o sistema anota na que existe que a pessoa voltou à igreja.
              </div>
            </div>
          )}
          <label className="campo"><span>Em qual culto?</span>
            <select
              value={outroCulto ? '__outro' : cultoSel}
              onChange={(e) => {
                if (e.target.value === '__outro') { setOutroCulto(true); setCultoSel('') } else { setOutroCulto(false); setCultoSel(e.target.value) }
                setDataManual('')
              }}
            >
              <option value="">— selecionar —</option>
              {ocorrencias.slice(0, 2).map((o) => (
                <option key={`${o.data}|${o.culto}`} value={`${o.data}|${o.culto}`}>{o.rotulo}</option>
              ))}
              <option value="__outro">Outro culto ou data…</option>
            </select>
          </label>
          {outroCulto && (
            <div className="ac-grupo">
              <label className="campo"><span>Qual culto?</span>
                <select value={cultoSel} onChange={(e) => { setCultoSel(e.target.value); setDataManual('') }}>
                  <option value="">— selecionar —</option>
                  {ocorrencias.length > 0 && (
                    <optgroup label="Cultos desta semana">
                      {ocorrencias.map((o) => (
                        <option key={`${o.data}|${o.culto}`} value={`${o.data}|${o.culto}`}>{o.rotulo}</option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Outra data (informar ao lado)">
                    {s.config.cultosDef.map((c) => <option key={`|${c.nome}`} value={`|${c.nome}`}>{c.nome}{c.horario ? ` · ${c.horario}` : ''}</option>)}
                  </optgroup>
                </select>
              </label>
              {cultoSel !== '' && !dataVisitaSel && (
                <div className="campo"><span>Data da visita</span>
                  <SeletorData value={dataManual} onChange={setDataManual} max={new Date().toISOString().slice(0, 10)} />
                </div>
              )}
            </div>
          )}
          <div className="campo"><span>Quer que alguém da equipe entre em contato?</span>
            <Escolha valor={desejaContato} opcoes={SIM_NAO} onEscolher={setDesejaContato} />
          </div>
        </div>

        {/* ---------- Mais dados (opcional): o resto completa-se depois, na ficha ---------- */}
        <button type="button" className="novo-mais" aria-expanded={maisDados} onClick={() => setMaisDados(!maisDados)}>
          <IcoMais size={15} /> {maisDados ? 'Esconder os outros dados' : 'Mais dados (opcional)'}
          <span>nascimento, endereço, como conheceu, grupo, fé, pedido de oração, sinalizações</span>
        </button>
        {maisDados && (
          <>
        <div className="ac-secao">
          <div className="ac-secao-titulo"><IcoUsuario size={18} /> Dados da pessoa</div>
          <div className="ac-grupo">
            <div className="campo"><span>Data de nascimento</span>
              <SeletorData value={dataNascimento} onChange={setDataNascimento} max={new Date().toISOString().slice(0, 10)} />
            </div>
            <label className="campo"><span>E-mail</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="pessoa@exemplo.com" />
            </label>
          </div>
          <label className="campo"><span>Estado civil</span>
            <select value={situacao} onChange={(e) => setSituacao(e.target.value as SituacaoCivil | '')}>
              <option value="">— selecionar —</option>
              {Object.entries(SITUACAO_CIVIL_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
        </div>

        {/* ---------- Onde mora ---------- */}
        <div className="ac-secao">
          <div className="ac-secao-titulo"><IcoMapa size={18} /> Onde mora</div>
          <div className="ac-grupo">
            <label className="campo">
              <span>CEP <em className="campo-dica">(preenche o endereço automaticamente)</em></span>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  value={cep}
                  maxLength={9}
                  placeholder="00000-000"
                  onChange={(e) => {
                    const nums = e.target.value.replace(/\D/g, '').slice(0, 8)
                    const fmt = nums.length > 5 ? `${nums.slice(0, 5)}-${nums.slice(5)}` : nums
                    setCep(fmt)
                    if (nums.length === 8) buscarCep(nums)
                  }}
                />
                {buscandoCep && (
                  <span style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 12, color: 'var(--text-3)', pointerEvents: 'none' }}>
                    buscando…
                  </span>
                )}
              </div>
            </label>
            <div />
          </div>
          <div className="ac-grupo">
            <label className="campo"><span>Endereço <em className="campo-dica">(opcional)</em></span>
              <input type="text" value={endereco} onChange={(e) => setEndereco(e.target.value)} placeholder="Rua, avenida..." />
            </label>
            <label className="campo" style={{ maxWidth: 160 }}><span>Número <em className="campo-dica">(opcional)</em></span>
              <input type="text" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="123, apto 4" />
            </label>
          </div>
          <div className="ac-grupo">
            <label className="campo"><span>Bairro</span>
              <input type="text" value={bairro} onChange={(e) => setBairro(e.target.value)} placeholder="Usado para sugerir a Conexão" />
            </label>
            <label className="campo"><span>Cidade</span>
              <input type="text" value={cidade} onChange={(e) => setCidade(e.target.value)} />
            </label>
          </div>
        </div>

        <div className="ac-secao">
          <div className="ac-secao-titulo"><IcoIgreja size={18} /> Sobre a visita</div>
          <div className="campo"><span>É a primeira vez na {s.config.nomeIgreja}?</span>
            <Escolha valor={primeiraVez} opcoes={SIM_NAO} onEscolher={setPrimeiraVez} />
          </div>
          <div className="campo"><span>Como conheceu a {s.config.nomeIgreja}?</span>
            <Escolha
              valor={comoConheceu}
              opcoes={s.config.comoConheceuOpcoes.map((o) => ({ v: o, rotulo: o }))}
              onEscolher={setComoConheceu}
            />
          </div>
          <div className="campo"><span>Quer fazer parte de uma {s.config.termoGrupo || 'Conexão'}?</span>
            <Escolha
              valor={desejaConexao}
              opcoes={OPCOES_DESEJA_CONEXAO.map((o) => ({ v: o, rotulo: o }))}
              onEscolher={setDesejaConexao}
            />
          </div>
          {conexaoSugerida && (
            <div className="alerta alerta-info" style={{ marginTop: 4 }}>
              <IcoLampada size={16} /><div>{s.config.termoGrupo} sugerida (proximidade + situação civil): <b>{conexaoSugerida.nome}</b>{[conexaoSugerida.bairro, conexaoSugerida.cidade, conexaoSugerida.perfil].filter(Boolean).length > 0 && <> — {[[conexaoSugerida.bairro, conexaoSugerida.cidade].filter(Boolean).join(' · '), conexaoSugerida.perfil].filter(Boolean).join(', ')}</>}</div>
            </div>
          )}
        </div>

        {/* ---------- Caminhada de fé ---------- */}
        <div className="ac-secao">
          <div className="ac-secao-titulo"><IcoCoracao size={18} /> Caminhada de fé</div>
          <div className="campo"><span>É membro de outra igreja?</span>
            <Escolha valor={membroOutra} opcoes={SIM_NAO} onEscolher={setMembroOutra} />
          </div>
          <div className="campo">
            <span>Já é batizado(a)? <em className="campo-dica">(se souber — dá para registrar depois)</em></span>
            <Escolha
              valor={batismo}
              opcoes={[
                { v: 'ja_batizado', rotulo: SITUACAO_BATISMO_CURTO.ja_batizado },
                { v: 'nao_batizado', rotulo: SITUACAO_BATISMO_CURTO.nao_batizado },
              ]}
              onEscolher={setBatismo}
            />
          </div>
        </div>

        {/* ---------- Contato e oração ---------- */}
        <div className="ac-secao">
          <div className="ac-secao-titulo"><IcoMensagem size={18} /> Contato e oração</div>
          {desejaContato === 'sim' && (
            <div className="campo"><span>Qual o melhor horário?</span>
              <Escolha
                valor={horario}
                opcoes={(Object.keys(HORARIO_CONTATO_LABEL) as HorarioContato[]).map((h) => ({ v: h, rotulo: HORARIO_CONTATO_LABEL[h] }))}
                onEscolher={setHorario}
              />
            </div>
          )}
          <label className="campo"><span>Pedido de oração <em className="campo-dica">(opcional)</em></span>
            <textarea rows={2} value={pedidoOracao} onChange={(e) => setPedidoOracao(e.target.value)} placeholder="O que a pessoa pediu para orarmos." />
          </label>
        </div>

        {/* ---------- Sinalizações (só no cadastro da equipe) ---------- */}
        <div className="ac-secao">
          <div className="ac-secao-titulo"><IcoAlerta size={18} /> Sinalizações</div>
          <label className="check">
            <input type="checkbox" checked={menor} onChange={(e) => setMenor(e.target.checked)} />
            Menor de idade (contato será com o responsável)
          </label>
          <label className="check">
            <input type="checkbox" checked={outraCidade} onChange={(e) => setOutraCidade(e.target.checked)} />
            De outra cidade / visitante de passagem
          </label>
          <label className="campo" style={{ marginTop: 12 }}><span>Observações da equipe <em className="campo-dica">(opcional)</em></span>
            <input type="text" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Algo que ajude quem for fazer o contato." />
          </label>
        </div>

          </>
        )}

        {/* ---------- Consentimento ---------- */}
        <div className="ac-secao">
          <div className="ac-lgpd">
            <IcoCadeado size={15} /> Os dados são usados apenas para que a equipe entre em contato e acompanhe a pessoa
            nessa jornada de acolhimento. Não são compartilhados com terceiros.
          </div>
          <label className="check">
            <input type="checkbox" checked={consentimento} onChange={(e) => setConsentimento(e.target.checked)} />
            Expliquei que os dados são usados só para este acompanhamento, e a pessoa autorizou. *
          </label>
        </div>

        <button className="btn ac-btn-enviar" type="submit">Cadastrar visitante</button>
      </form>

      <aside className="novo-lado">
        <div className="card painel-destaque">
          <span className="painel-ico painel-ico-acc"><IcoQr size={18} /></span>
          <span className="painel-linha-txt">
            <b>Autocadastro por QR code</b>
            <span className="novo-lado-txt">Os visitantes podem se cadastrar sozinhos no culto. O código e o link para impressão ficam nas Configurações.</span>
          </span>
        </div>
        <a className="btn btn-sec novo-lado-btn" href="#/config?aba=autocadastro"><IcoQr size={15} /> Abrir o QR code</a>
        <p className="painel-nota novo-lado-nota">
          Ao cadastrar, o sistema confere o WhatsApp, avisa se já existe cadastro e sugere a {s.config.termoGrupo || 'Conexão'} pelo bairro.
        </p>
      </aside>
      </div>
    </div>
  )
}
