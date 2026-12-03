import type { Visitante } from './types'
import { defFase, detalheDaFase, estiloFase, faseDe } from './fases'

// Selo da fase da jornada (fases.ts) — o mesmo em todas as telas. Com `detalhe`,
// mostra também a situação exata ("Com o líder · antes da visita").
export default function ChipFase({ v, detalhe }: { v: Visitante; detalhe?: boolean }) {
  const f = faseDe(v)
  const nome = defFase(f).nome
  const det = detalheDaFase(v)
  return (
    <span className="chip-etapa" style={estiloFase(f)} title={`${nome} · ${det}`}>
      {nome}{detalhe && <span className="chip-etapa-det"> · {det}</span>}
    </span>
  )
}
