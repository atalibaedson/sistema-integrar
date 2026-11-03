// PDF do "Fluxo do visitante", gerado no aparelho: um arquivo de verdade, que baixa também no
// celular, com os nomes e prazos desta igreja. O jsPDF só é carregado nesta tela (arquivo à parte).
// Página 1: o desenho (as mesmas formas da tela). Depois: cada passo explicado.
import type { jsPDF } from 'jspdf'
import { desenharFluxo, type CorDesenho, type Forma, type FluxoVisitante } from './fluxoVisitante'

const LARGURA_A4 = 595.28
const ALTURA_A4 = 841.89
const MARGEM = 40
const TOKENS: Record<string, string> = {
  superficie: '#ffffff', texto: '#1b2733', texto2: '#55636f', texto3: '#7c8894', borda: '#cfd6dd', destaque: '#1f4e79',
}
const hex = (c: CorDesenho) => (c.startsWith('#') ? c : TOKENS[c])

// Sem transparência no PDF: mistura a cor com o branco
function comBranco(c: string, alfa: number): string {
  const n = parseInt(c.slice(1), 16)
  const canal = (v: number) => Math.round(v * alfa + 255 * (1 - alfa)).toString(16).padStart(2, '0')
  return `#${canal((n >> 16) & 255)}${canal((n >> 8) & 255)}${canal(n & 255)}`
}

function seta(doc: jsPDF, de: [number, number], para: [number, number], cor: string, tam: number) {
  const ang = Math.atan2(para[1] - de[1], para[0] - de[0])
  const p = (a: number): [number, number] => [para[0] - tam * Math.cos(ang + a), para[1] - tam * Math.sin(ang + a)]
  const [x1, y1] = p(0.5)
  const [x2, y2] = p(-0.5)
  doc.setFillColor(cor)
  doc.triangle(para[0], para[1], x1, y1, x2, y2, 'F')
}

function desenharForma(doc: jsPDF, f: Forma, ox: number, oy: number, e: number) {
  const X = (v: number) => ox + v * e
  const Y = (v: number) => oy + v * e
  switch (f.t) {
    case 'ret': {
      const fundo = f.preenche ? (f.alfa ? comBranco(hex(f.preenche), f.alfa) : hex(f.preenche)) : null
      if (fundo) doc.setFillColor(fundo)
      if (f.borda) doc.setDrawColor(hex(f.borda))
      doc.setLineWidth(0.7)
      doc.setLineDashPattern(f.tracejado ? [3, 2.5] : [], 0)
      doc.roundedRect(X(f.x), Y(f.y), f.l * e, f.a * e, f.raio * e, f.raio * e, fundo && f.borda ? 'FD' : fundo ? 'F' : 'S')
      doc.setLineDashPattern([], 0)
      break
    }
    case 'circ':
      doc.setFillColor(hex(f.preenche))
      doc.circle(X(f.cx), Y(f.cy), f.r * e, 'F')
      break
    case 'linha': {
      const cor = hex(f.cor)
      doc.setDrawColor(cor)
      doc.setLineWidth(0.9)
      doc.setLineDashPattern(f.tracejado ? [3, 2.5] : [], 0)
      f.pontos.slice(1).forEach((p, i) => doc.line(X(f.pontos[i][0]), Y(f.pontos[i][1]), X(p[0]), Y(p[1])))
      doc.setLineDashPattern([], 0)
      if (f.seta && f.pontos.length >= 2) {
        const a = f.pontos[f.pontos.length - 2]
        const b = f.pontos[f.pontos.length - 1]
        seta(doc, [X(a[0]), Y(a[1])], [X(b[0]), Y(b[1])], cor, 6)
      }
      break
    }
    case 'texto': {
      doc.setFont(f.serifa ? 'times' : 'helvetica', f.negrito ? 'bold' : 'normal')
      doc.setFontSize(f.tam * e * (f.serifa ? 1.08 : 1))
      doc.setTextColor(hex(f.cor))
      const larg = f.ancora === 'meio' ? doc.getTextWidth(f.txt) : 0
      if (f.giro) {
        // no jsPDF o giro é anti-horário; o texto centralizado é calculado à mão
        const ang = -f.giro
        const rad = (ang * Math.PI) / 180
        doc.text(f.txt, X(f.x) - (Math.cos(rad) * larg) / 2, Y(f.y) + (Math.sin(rad) * larg) / 2, { angle: ang })
      } else {
        doc.text(f.txt, X(f.x) - larg / 2, Y(f.y))
      }
      break
    }
  }
}

/** Monta o documento. Recebe a classe do jsPDF para o módulo não pesar nas outras telas. */
export function montarFluxoPdf(Doc: typeof jsPDF, f: FluxoVisitante, igreja: string, hoje = new Date()): jsPDF {
  const doc = new Doc({ unit: 'pt', format: 'a4' })
  const largura = LARGURA_A4 - MARGEM * 2
  doc.setProperties({ title: `Fluxo do visitante — ${igreja}`, subject: 'Fluxo do visitante na igreja', creator: 'Sistema Integrar' })

  // ---- Página 1: o desenho ----
  doc.setFont('times', 'bold'); doc.setFontSize(25); doc.setTextColor(TOKENS.texto)
  doc.text('Fluxo do visitante', MARGEM, 62)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(TOKENS.texto2)
  doc.text(igreja, MARGEM, 80)
  const intro = doc.splitTextToSize('O caminho de cada pessoa que visita a igreja, do cadastro até ser recebida como membro.', largura) as string[]
  doc.text(intro, MARGEM, 96)
  const topo = 96 + intro.length * 14 + 6
  const desenho = desenharFluxo(f, 760)
  const escala = Math.min(largura / desenho.largura, (ALTURA_A4 - topo - 44) / desenho.altura)
  const ox = MARGEM + (largura - desenho.largura * escala) / 2
  for (const forma of desenho.formas) desenharForma(doc, forma, ox, topo, escala)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(TOKENS.texto3)
  doc.text('Linha cheia: o caminho normal. Linha tracejada: saídas e retornos. Nas próximas páginas, cada passo explicado.', MARGEM, topo + desenho.altura * escala + 18)

  // ---- Depois: cada passo explicado ----
  let y = ALTURA_A4 // força a primeira quebra de página
  const novaPagina = () => { doc.addPage(); y = 56 }
  const garantir = (a: number) => { if (y + a > ALTURA_A4 - 50) novaPagina() }
  const titulo = (t: string) => {
    garantir(60)
    doc.setFont('times', 'bold'); doc.setFontSize(18); doc.setTextColor(TOKENS.texto)
    doc.text(t, MARGEM, y)
    y += 20
  }
  // "Rótulo: texto", com o rótulo em negrito e o texto quebrado na largura
  const campo = (rotulo: string, texto: string, x: number, l: number) => {
    doc.setFontSize(10.5)
    doc.setFont('helvetica', 'bold'); doc.setTextColor(TOKENS.texto)
    const r = `${rotulo}: `
    const wr = doc.getTextWidth(r)
    doc.setFont('helvetica', 'normal')
    const espaco = doc.getTextWidth(' ')
    const recuo = ' '.repeat(Math.ceil(wr / espaco))
    const linhas = doc.splitTextToSize(recuo + texto, l) as string[]
    doc.setFont('helvetica', 'bold')
    doc.text(r, x, y)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(TOKENS.texto2)
    linhas.forEach((ln, i) => doc.text(ln, x, y + i * 14))
    y += linhas.length * 14 + 3
  }
  const paragrafo = (t: string) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(TOKENS.texto2)
    const linhas = doc.splitTextToSize(t, largura) as string[]
    garantir(linhas.length * 14 + 6)
    doc.text(linhas, MARGEM, y)
    y += linhas.length * 14 + 8
  }

  novaPagina()
  titulo('Cada passo, explicado')
  for (const p of f.passos) {
    const xT = MARGEM + 34
    const lT = largura - 34
    garantir(110)
    doc.setFillColor(p.cor)
    doc.circle(MARGEM + 12, y - 4 + 8, 12, 'F')
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor('#ffffff')
    doc.text(String(p.numero), MARGEM + 12 - doc.getTextWidth(String(p.numero)) / 2, y + 8)
    doc.setFont('times', 'bold'); doc.setFontSize(14); doc.setTextColor(TOKENS.texto)
    doc.text(p.opcional ? `${p.titulo} (opcional)` : p.titulo, xT, y + 8)
    y += 25
    campo('Etapa no sistema', p.etapas, xT, lT)
    campo('Quem faz', p.quem, xT, lT)
    campo('O que acontece', p.oQue, xT, lT)
    campo('Como avança', p.avanca, xT, lT)
    if (p.prazo) campo('Prazo', p.prazo, xT, lT)
    y += 12
  }

  y += 4
  titulo('Fora do caminho')
  for (const d of f.desvios) {
    garantir(90)
    doc.setFillColor(d.cor)
    doc.circle(MARGEM + 5, y - 3, 4, 'F')
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(TOKENS.texto)
    doc.text(d.titulo, MARGEM + 16, y)
    y += 17
    campo('Quando', d.quando, MARGEM + 16, largura - 16)
    campo('O que fazer', d.fazer, MARGEM + 16, largura - 16)
    campo('E depois', d.volta, MARGEM + 16, largura - 16)
    y += 10
  }

  y += 4
  titulo('Bom saber')
  paragrafo(f.retorno)
  if (f.escalada) paragrafo(f.escalada)
  f.observacoes.forEach(paragrafo)

  // ---- Rodapé em todas as páginas ----
  const total = doc.getNumberOfPages()
  for (let i = 1; i <= total; i++) {
    doc.setPage(i)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(TOKENS.texto3)
    doc.text(`${igreja} · Fluxo do visitante · ${hoje.toLocaleDateString('pt-BR')}`, MARGEM, ALTURA_A4 - 26)
    const pg = `${i} de ${total}`
    doc.text(pg, LARGURA_A4 - MARGEM - doc.getTextWidth(pg), ALTURA_A4 - 26)
  }
  return doc
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '')
export const nomeDoArquivo = (igreja: string) =>
  `Fluxo-do-visitante-${semAcento(igreja).replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')}.pdf`

/** Carrega o jsPDF antes do toque (no iPhone, o compartilhar só funciona logo após o toque). */
export const carregarJsPdf = () => import('jspdf')

/** Gera e entrega o arquivo. No iPhone/iPad usa a folha de compartilhar (o app instalado não baixa por link). */
export async function baixarFluxoPdf(f: FluxoVisitante, igreja: string): Promise<void> {
  const { jsPDF } = await carregarJsPdf()
  const doc = montarFluxoPdf(jsPDF, f, igreja)
  const nome = nomeDoArquivo(igreja)
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  if (ios && typeof navigator.canShare === 'function') {
    const arquivo = new File([doc.output('blob')], nome, { type: 'application/pdf' })
    if (navigator.canShare({ files: [arquivo] })) {
      try {
        await navigator.share({ files: [arquivo], title: 'Fluxo do visitante' })
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return // a pessoa fechou a folha
      }
    }
  }
  doc.save(nome)
}
