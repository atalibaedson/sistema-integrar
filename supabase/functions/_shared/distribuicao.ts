// ⚠️ CÓPIA GERADA de src/distribuicao.ts — NÃO edite aqui. Mude a fonte e rode: npm run sincronizar:servidor
// Quem recebe um visitante novo — regra PURA (sem navegador), usada pelo app (cadastro
// pela equipe) e pelo servidor (cadastro pelo QR code, função `cadastrar-visitante`).
//
// Antes, o responsável automático era sempre o PRIMEIRO integrador ativo da lista (quando
// quem cadastrava não era integrador), o que sobrecarregava uma pessoa só, e o cadastro
// pelo QR entrava sem responsável, esperando a Gestão distribuir. Agora a ficha vai para
// quem está com MENOS fichas em andamento na primeira parte da jornada.
import type { Status, Usuario, Visitante } from './types.ts'

/** Etapas em que a ficha ainda pesa para o integrador (da chegada até o líder assumir). */
export const STATUS_CARGA: Status[] = ['novo', 'em_contato', 'aguardando_resposta', 'encaminhado_lider', 'visitou']

const CONTA_SEM_ACESSO = ['pendente_confirmacao_email', 'pendente_aprovacao', 'rejeitado']

/** Pode receber visitantes: ativo, com a função, e sem conta parada esperando aprovação. */
function disponivel(u: Usuario, papel: Usuario['papeis'][number]): boolean {
  return u.ativo && u.papeis.includes(papel) && !CONTA_SEM_ACESSO.includes(u.statusAcesso ?? '')
}

/** Quantas fichas em andamento (STATUS_CARGA) a pessoa acompanha. */
export function cargaDe(visitantes: Visitante[], usuarioId: string): number {
  return visitantes.filter((v) => v.responsavelId === usuarioId && STATUS_CARGA.includes(v.status)).length
}

/**
 * O integrador pós-culto com menos fichas em andamento (empate: ordem alfabética, para
 * todos os aparelhos e o servidor chegarem à mesma pessoa). Sem integrador, a Gestão
 * Integração com menos fichas. Sem ninguém, undefined — a Gestão é avisada.
 */
export function responsavelComMenosFichas(s: { usuarios: Usuario[]; visitantes: Visitante[] }): Usuario | undefined {
  const integradores = s.usuarios.filter((u) => disponivel(u, 'consolidador'))
  const candidatos = integradores.length > 0 ? integradores : s.usuarios.filter((u) => disponivel(u, 'coordenacao'))
  return candidatos
    .map((u) => ({ u, carga: cargaDe(s.visitantes, u.id) }))
    .sort((a, b) => a.carga - b.carga || a.u.nome.localeCompare(b.u.nome, 'pt-BR'))[0]?.u
}
