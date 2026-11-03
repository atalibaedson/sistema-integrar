import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppState } from '../store'
import { desenharFluxo, montarFluxo, type CorDesenho, type Desenho, type Forma } from '../fluxoVisitante'
import { baixarFluxoPdf, carregarJsPdf } from '../fluxoPdf'
import { toast } from '../toast'
import { IcoDownload } from '../icones'

const TOKENS: Record<string, string> = {
  superficie: 'var(--surface)', texto: 'var(--text)', texto2: 'var(--text-2)', texto3: 'var(--text-3)',
  borda: 'var(--border-strong)', destaque: 'var(--acento-texto)',
}
const cor = (c: CorDesenho) => (c.startsWith('#') ? c : TOKENS[c])

function DesenhoSvg({ d }: { d: Desenho }) {
  const peca = (f: Forma, i: number) => {
    switch (f.t) {
      case 'ret':
        return f.preenche && f.alfa && f.borda ? (
          <g key={i}>
            <rect x={f.x} y={f.y} width={f.l} height={f.a} rx={f.raio} fill="var(--surface)" />
            <rect x={f.x} y={f.y} width={f.l} height={f.a} rx={f.raio} fill={cor(f.preenche)} fillOpacity={f.alfa} stroke={cor(f.borda)} strokeDasharray={f.tracejado ? '5 4' : undefined} />
          </g>
        ) : (
          <rect key={i} x={f.x} y={f.y} width={f.l} height={f.a} rx={f.raio} fill={f.preenche ? cor(f.preenche) : 'none'} stroke={f.borda ? cor(f.borda) : 'none'} strokeDasharray={f.tracejado ? '5 4' : undefined} />
        )
      case 'circ':
        return <circle key={i} cx={f.cx} cy={f.cy} r={f.r} fill={cor(f.preenche)} />
      case 'linha': {
        // a ponta da seta fica sobre o último ponto
        const fim = f.pontos[f.pontos.length - 1]
        const ant = f.pontos[f.pontos.length - 2]
        const ang = Math.atan2(fim[1] - ant[1], fim[0] - ant[0])
        const ponta = (a: number) => `${fim[0] - 8 * Math.cos(ang + a)},${fim[1] - 8 * Math.sin(ang + a)}`
        return (
          <g key={i}>
            <polyline points={f.pontos.map((p) => p.join(',')).join(' ')} fill="none" stroke={cor(f.cor)} strokeWidth={1.5} strokeDasharray={f.tracejado ? '5 4' : undefined} />
            {f.seta && <polygon points={`${fim[0]},${fim[1]} ${ponta(0.5)} ${ponta(-0.5)}`} fill={cor(f.cor)} />}
          </g>
        )
      }
      case 'texto':
        return (
          <text
            key={i} x={f.x} y={f.y} fontSize={f.tam} fontWeight={f.negrito ? 700 : 400} fill={cor(f.cor)}
            fontFamily={f.serifa ? 'var(--serif)' : undefined} textAnchor={f.ancora === 'meio' ? 'middle' : 'start'}
            transform={f.giro ? `rotate(${f.giro} ${f.x} ${f.y})` : undefined}
          >
            {f.txt}
          </text>
        )
    }
  }
  return (
    <svg viewBox={`0 0 ${d.largura} ${d.altura}`} className="fx-desenho" role="img" aria-label="Desenho do fluxo do visitante, do cadastro até ser recebido como membro; os mesmos passos estão explicados em texto abaixo.">
      {d.formas.map(peca)}
    </svg>
  )
}

// "Fluxo do visitante": o caminho desenhado e cada passo explicado, com os nomes e prazos desta
// igreja, e o mesmo conteúdo em PDF. Só explica: não mostra nem usa dados de pessoas.
export default function FluxoVisitante() {
  const { config } = useAppState()
  const fluxo = useMemo(() => montarFluxo(config), [config])
  const [gerando, setGerando] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  const [estreito, setEstreito] = useState(false)

  useEffect(() => {
    void carregarJsPdf().catch(() => { /* sem rede: tenta de novo no toque */ })
    const el = caixa.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const obs = new ResizeObserver(([e]) => setEstreito(e.contentRect.width < 620))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const desenho = useMemo(() => desenharFluxo(fluxo, estreito ? 360 : 760), [fluxo, estreito])

  async function baixar() {
    setGerando(true)
    try {
      await baixarFluxoPdf(fluxo, config.nomeIgreja)
    } catch {
      toast('Não foi possível gerar o PDF. Confira a internet e tente de novo.', 'erro')
    } finally {
      setGerando(false)
    }
  }

  return (
    <div className="fluxo-visitante">
      <div className="cab-detalhe">
        <div>
          <h1 className="titulo-pagina">Fluxo do visitante</h1>
          <p className="subtitulo">O caminho de cada pessoa que visita a igreja, do cadastro até ser recebida como membro.</p>
        </div>
        <button type="button" className="btn" disabled={gerando} onClick={() => void baixar()}>
          <IcoDownload size={15} /> {gerando ? 'Gerando…' : 'Baixar em PDF'}
        </button>
      </div>

      <div className="card fx-cartao" ref={caixa}>
        <DesenhoSvg d={desenho} />
        <p className="fx-legenda">Linha cheia: o caminho normal. Linha tracejada: saídas e retornos.</p>
      </div>

      <h2 className="fx-titulo">Cada passo, explicado</h2>
      <ol className="fx-passos">
        {fluxo.passos.map((p) => (
          <li key={p.numero} className="card fx-passo">
            <span className="fx-num" style={{ background: p.cor }}>{p.numero}</span>
            <div className="fx-corpo">
              <h3>{p.titulo}{p.opcional && <small> opcional</small>}</h3>
              <dl>
                <dt>Etapa no sistema</dt><dd>{p.etapas}</dd>
                <dt>Quem faz</dt><dd>{p.quem}</dd>
                <dt>O que acontece</dt><dd>{p.oQue}</dd>
                <dt>Como avança</dt><dd>{p.avanca}</dd>
                {p.prazo && <><dt>Prazo</dt><dd>{p.prazo}</dd></>}
              </dl>
            </div>
          </li>
        ))}
      </ol>

      <h2 className="fx-titulo">Fora do caminho</h2>
      <div className="fx-desvios">
        {fluxo.desvios.map((d) => (
          <div key={d.id} className="card fx-desvio" style={{ borderTopColor: d.cor }}>
            <h3>{d.titulo}</h3>
            <dl>
              <dt>Quando</dt><dd>{d.quando}</dd>
              <dt>O que fazer</dt><dd>{d.fazer}</dd>
              <dt>E depois</dt><dd>{d.volta}</dd>
            </dl>
          </div>
        ))}
      </div>

      <h2 className="fx-titulo">Bom saber</h2>
      <ul className="fx-notas">
        <li>{fluxo.retorno}</li>
        {fluxo.escalada && <li>{fluxo.escalada}</li>}
        {fluxo.observacoes.map((o) => <li key={o}>{o}</li>)}
      </ul>
    </div>
  )
}
