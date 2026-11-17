// Edge Function: quem entra na igreja do Integrar (vínculo `membros_igreja`).
//
// Por que existe: o vínculo é o que libera a leitura do bloco `estados` (cuidado
// pastoral, crises…). Antes, a função `registrar-membro` ligava QUALQUER conta
// logada do projeto à igreja — inclusive contas do Louvor e do Check-iFE. Agora o
// vínculo só nasce quando a liderança APROVA, e quem confere isso é o servidor.
// Quem está pendente não lê o bloco: vê só a tela "aguardando aprovação", cujo
// status vem daqui e devolve SÓ a situação da própria conta.
//
// Ações (POST/JSON, `acao`), todas exigem o token de uma conta real (não anônima):
//   • status         — situação da própria conta. Se ela já foi aprovada, garante o vínculo.
//                      Também arruma o bloco: une fichas duplicadas da mesma conta e cria a
//                      ficha de pastor de rede (vínculo aqui + pastor aprovado em outra igreja).
//   • solicitar      — cria a ficha PENDENTE da conta (dos metadados do cadastro, ou do
//                      que a pessoa confirmou em "Completar cadastro"). Nunca aprova.
//   • aprovar        — a liderança (pastor/gestão aprovados, conferidos AQUI) libera o
//                      vínculo de outra conta que tem ficha nesta igreja.
//   • revogar        — a liderança retira o vínculo de quem foi DESATIVADO na Equipe (o servidor
//                      marca a ficha como inativa e apaga o vínculo; reativar = `aprovar` de novo).
//   • rede_consultar — (pastor) a que outras igrejas um pastor tem acesso, entre as igrejas em
//                      que QUEM PERGUNTA também é pastor aprovado.
//   • rede_definir   — (pastor) dá ou tira o acesso de um pastor a uma dessas igrejas: cria o
//                      vínculo e a ficha de pastor de rede lá (ou desativa a ficha e tira o vínculo).
//   • mover_pedido   — a liderança daqui manda um pedido EM ANÁLISE para a igreja certa (a pessoa
//                      se cadastrou pelo endereço errado): lá chega pendente, aqui sai, e a conta
//                      passa a dizer a igreja certa. Quem aprova é a liderança de lá.
//   • primeiro_admin — enquanto a igreja não tem nenhum administrador aprovado, a
//                      própria pessoa com ficha pode ativar o seu acesso.
//
// As regras estão em _shared/regras-membros.ts (cópia gerada de src/regras-membros.ts,
// testada). Implantação: `supabase functions deploy acesso-membro` (COM verificação de
// JWT — o padrão). Não usa segredos novos.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  acharFicha, aplicarSolicitacao, chamadorPodeAprovar, contaTemFicha, criarFichaDeRede, existeAdminAprovado,
  comRegistroDeAuditoria, contaJaTemFichaAqui, podeDefinirRede, reativarFichaDeRede,
  fichaDePastorAprovado, fichasDuplicadas, lerSolicitacao, metadadosComIgreja, podeMoverPedido, retirarPedidoMovido, solicitacaoDaFicha, unirFichasDuplicadas, desativarFichaDaConta, deveTerVinculo, ligarFichaAConta, podeRevogarVinculo, podeSerPrimeiroAdmin, statusDaConta, type ContaAuth,
} from '../_shared/regras-membros.ts'
import type { AppState } from '../_shared/types.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const resposta = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const texto = (v: unknown): string | undefined => {
  const t = typeof v === 'string' ? v.trim() : ''
  return t.length > 0 ? t : undefined
}

const URL_SUPABASE = Deno.env.get('SUPABASE_URL') ?? ''
const admin = createClient(URL_SUPABASE, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
  auth: { autoRefreshToken: false, persistSession: false },
})
const PREFIXO_FOTO = `${URL_SUPABASE}/storage/v1/object/public/avatares/`

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

interface Chamador { conta: ContaAuth; metadados: unknown }

// Quem está chamando? Derivado do token, nunca do corpo.
async function chamadorDoToken(req: Request): Promise<Chamador | null> {
  const comUsuario = createClient(URL_SUPABASE, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await comUsuario.auth.getUser()
  const u = data?.user
  if (error || !u || (u as { is_anonymous?: boolean }).is_anonymous) return null
  return {
    conta: { id: u.id, email: u.email ?? undefined, emailConfirmado: !!u.email_confirmed_at },
    metadados: u.user_metadata ?? {},
  }
}

interface Linha { dados: AppState; versao: string }

async function lerEstado(igrejaId: string): Promise<Linha | null> {
  const { data, error } = await admin.from('estados').select('dados, atualizado_em').eq('igreja_id', igrejaId).maybeSingle()
  if (error || !data?.dados) return null
  const d = data.dados as AppState
  return { dados: { ...d, usuarios: d.usuarios ?? [], conexoes: d.conexoes ?? [], auditoria: d.auditoria ?? [] }, versao: data.atualizado_em as string }
}

async function vincular(authUserId: string, igrejaId: string): Promise<string | null> {
  const { error } = await admin.from('membros_igreja').upsert(
    { auth_user_id: authUserId, igreja_id: igrejaId },
    { onConflict: 'auth_user_id,igreja_id', ignoreDuplicates: true },
  )
  return error ? error.message : null
}

async function desvincular(authUserId: string, igrejaId: string): Promise<string | null> {
  const { error } = await admin.from('membros_igreja').delete().eq('auth_user_id', authUserId).eq('igreja_id', igrejaId)
  return error ? error.message : null
}

async function estaVinculado(authUserId: string, igrejaId: string): Promise<boolean> {
  const { data } = await admin.from('membros_igreja').select('igreja_id').eq('auth_user_id', authUserId).eq('igreja_id', igrejaId).maybeSingle()
  return !!data
}

// Leitura + gravação condicional pela versão (como o app faz): se alguém gravou no meio,
// relê e tenta de novo. `alterar` devolve o novo estado, ou null se não há o que gravar.
async function alterarEstado(igrejaId: string, alterar: (e: AppState) => AppState | null): Promise<'gravou' | 'nada' | 'sem_igreja' | 'ocupado' | string> {
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const linha = await lerEstado(igrejaId)
    if (!linha) return 'sem_igreja'
    const novo = alterar(linha.dados)
    if (!novo) return 'nada'
    const { data, error } = await admin
      .from('estados')
      .update({ dados: novo, atualizado_em: new Date().toISOString() })
      .eq('igreja_id', igrejaId)
      .eq('atualizado_em', linha.versao)
      .select('atualizado_em')
    if (error) return error.message
    if (data && data.length > 0) return 'gravou'
  }
  return 'ocupado'
}

// ---- arrumação do bloco (fichas duplicadas, ficha de rede) ----

// Une as fichas duplicadas da mesma conta (ver regras-membros). As inscrições de push
// apontam para o id da ficha: passam para a ficha mantida.
async function unirDuplicadas(igrejaId: string): Promise<void> {
  let unioes: { mantida: string; removidas: string[] }[] = []
  const r = await alterarEstado(igrejaId, (e) => {
    if (fichasDuplicadas(e.usuarios).size === 0) return null
    const u = unirFichasDuplicadas(e, uid)
    unioes = u.unioes
    return u.unioes.length ? u.estado : null
  })
  if (r !== 'gravou') return
  for (const u of unioes) {
    await admin.from('assinaturas_push').update({ usuario_id: u.mantida }).eq('igreja_id', igrejaId).in('usuario_id', u.removidas)
    console.log('fichas unidas', igrejaId, u.mantida, u.removidas.join(','))
  }
}

// Pastor de rede sem ficha nesta igreja: vínculo aqui + pastor aprovado em OUTRA igreja.
async function criarFichaDeRedeSePreciso(c: Chamador, igrejaId: string): Promise<boolean> {
  if (!(await estaVinculado(c.conta.id, igrejaId))) return false
  const { data } = await admin.from('membros_igreja').select('igreja_id').eq('auth_user_id', c.conta.id)
  for (const outra of (data ?? []).map((x) => x.igreja_id as string).filter((x) => x !== igrejaId)) {
    const linhaOutra = await lerEstado(outra)
    const origem = linhaOutra && fichaDePastorAprovado(linhaOutra.dados.usuarios, c.conta.id)
    if (!origem) continue
    const r = await alterarEstado(igrejaId, (e) => criarFichaDeRede(e, c.conta, origem, uid))
    return r === 'gravou'
  }
  return false
}

// ---- status ----

async function acaoStatus(c: Chamador, igrejaId: string) {
  await unirDuplicadas(igrejaId)
  let linha = await lerEstado(igrejaId)
  if (!linha) return resposta({ error: 'Igreja não encontrada.' }, 404)
  let fichaCriada = false
  if (!acharFicha(linha.dados.usuarios, c.conta) && (await criarFichaDeRedeSePreciso(c, igrejaId))) {
    fichaCriada = true
    linha = (await lerEstado(igrejaId)) ?? linha
  }
  const usuarios = linha.dados.usuarios
  const ficha = acharFicha(usuarios, c.conta)
  const status = statusDaConta(ficha)

  // Aprovada pela liderança: garante o vínculo (autocorrige quem foi aprovado antes de existir esta regra)
  if (status === 'aprovado') {
    const erro = await vincular(c.conta.id, igrejaId)
    if (erro) return resposta({ error: `Não foi possível liberar o acesso: ${erro}` }, 500)
    // Ficha antiga achada só pelo e-mail: liga à conta (daí em diante o vínculo é por conta)
    if (ficha && !ficha.authUserId) {
      await alterarEstado(igrejaId, (e) => (acharFicha(e.usuarios, c.conta)?.id === ficha.id ? ligarFichaAConta(e, ficha.id, c.conta.id) : null))
    }
  }
  // Desativada na Equipe: não mantém o vínculo (cobre quem foi desativado antes desta regra,
  // ou por um aparelho que não conseguiu avisar o servidor). Ficha só pendente NÃO entra aqui:
  // quem está virando o 1º administrador ainda não foi aprovado no bloco.
  if (ficha && !deveTerVinculo(ficha)) {
    const erro = await desvincular(c.conta.id, igrejaId)
    if (erro) return resposta({ error: `Não foi possível atualizar o acesso: ${erro}` }, 500)
  }
  return resposta({
    ok: true,
    status,
    vinculado: await estaVinculado(c.conta.id, igrejaId),
    nome: ficha?.nome,
    motivo: status === 'rejeitado' ? ficha?.motivoRejeicao : undefined,
    podePrimeiroAdmin: podeSerPrimeiroAdmin(usuarios, c.conta),
    fichaCriada, // o app baixa o bloco de novo para receber a ficha de rede
    // só o necessário para a tela: nada do restante do bloco
  })
}

// ---- solicitar ----

async function acaoSolicitar(c: Chamador, igrejaId: string, corpo: Record<string, unknown>) {
  // `automatico`: o pedido nasce do cadastro feito neste Integrar (metadados da conta).
  // Sem isso, vem da tela "Completar cadastro" (a pessoa confirmou os dados ali).
  const extra = corpo.ficha
  const leitura = lerSolicitacao(c.metadados, extra, {
    igrejaId, prefixoFoto: PREFIXO_FOTO, automatico: corpo.automatico === true || extra === undefined,
  })
  if (!leitura.ok) return resposta({ ok: false, semDados: leitura.semDados === true, error: leitura.erro }, leitura.semDados ? 200 : 400)

  let resultado = 'ja_existe'
  const r = await alterarEstado(igrejaId, (estado) => {
    // a conexão escolhida precisa existir nesta igreja (senão, fica sem)
    const sol = { ...leitura.solicitacao }
    if (sol.conexaoParticipaId && !estado.conexoes.some((x) => x.id === sol.conexaoParticipaId)) sol.conexaoParticipaId = undefined
    const aplicado = aplicarSolicitacao(estado, c.conta, sol, uid)
    resultado = aplicado.resultado
    return aplicado.resultado === 'ja_existe' ? null : aplicado.estado
  })
  if (r === 'sem_igreja') return resposta({ error: 'Igreja não encontrada.' }, 404)
  if (r === 'ocupado') return resposta({ error: 'O sistema está ocupado. Tente de novo em instantes.' }, 409)
  if (r !== 'gravou' && r !== 'nada') return resposta({ error: `Não foi possível registrar o pedido: ${r}` }, 500)
  return resposta({ ok: true, resultado })
}

// ---- aprovar / primeiro_admin ----

async function acaoAprovar(c: Chamador, igrejaId: string, corpo: Record<string, unknown>) {
  const alvo = texto(corpo.authUserId)
  if (!alvo) return resposta({ error: 'Conta não informada.' }, 400)
  const linha = await lerEstado(igrejaId)
  if (!linha) return resposta({ error: 'Igreja não encontrada.' }, 404)
  // Quem aprova é conferido AQUI, pela ficha dele no bloco — não por algo enviado pelo navegador.
  if (!chamadorPodeAprovar(linha.dados.usuarios, c.conta)) {
    return resposta({ error: 'Só Pastores e a Gestão Integração aprovados podem liberar acessos.' }, 403)
  }
  if (!contaTemFicha(linha.dados.usuarios, alvo)) {
    return resposta({ error: 'Essa conta não tem pedido de acesso nesta igreja.' }, 404)
  }
  // O alvo precisa ser uma conta real (não anônima)
  const { data: alvoAuth, error: eAlvo } = await admin.auth.admin.getUserById(alvo)
  if (eAlvo || !alvoAuth?.user || (alvoAuth.user as { is_anonymous?: boolean }).is_anonymous) {
    return resposta({ error: 'Conta não encontrada.' }, 404)
  }
  const erro = await vincular(alvo, igrejaId)
  if (erro) return resposta({ error: `Não foi possível liberar o acesso: ${erro}` }, 500)
  return resposta({ ok: true })
}

// ---- revogar ----

async function acaoRevogar(c: Chamador, igrejaId: string, corpo: Record<string, unknown>) {
  const alvo = texto(corpo.authUserId)
  if (!alvo) return resposta({ error: 'Conta não informada.' }, 400)
  const linha = await lerEstado(igrejaId)
  if (!linha) return resposta({ error: 'Igreja não encontrada.' }, 404)
  const pode = podeRevogarVinculo(linha.dados.usuarios, c.conta, alvo)
  if (!pode.ok) return resposta({ error: pode.erro }, 403)
  // 1º marca a ficha como inativa no servidor: sem isso, se o aparelho da pessoa consultasse o
  // status antes de a desativação chegar na nuvem, o vínculo seria recriado.
  const r = await alterarEstado(igrejaId, (e) => desativarFichaDaConta(e, alvo))
  if (r === 'ocupado') return resposta({ error: 'O sistema está ocupado. Tente de novo em instantes.' }, 409)
  if (r !== 'gravou' && r !== 'nada') return resposta({ error: `Não foi possível retirar o acesso: ${r}` }, 500)
  const erro = await desvincular(alvo, igrejaId)
  if (erro) return resposta({ error: `Não foi possível retirar o acesso: ${erro}` }, 500)
  return resposta({ ok: true })
}

// ---- acesso de pastor a outras igrejas ----

// Igrejas (≠ desta) em que a conta é pastor aprovado e ativo — o universo que ela pode conceder.
async function igrejasOndeEhPastor(authUserId: string, exceto: string): Promise<string[]> {
  const { data } = await admin.from('membros_igreja').select('igreja_id').eq('auth_user_id', authUserId)
  const ids: string[] = []
  for (const id of (data ?? []).map((x) => x.igreja_id as string)) {
    if (id === exceto || ids.includes(id)) continue
    const l = await lerEstado(id)
    if (l && fichaDePastorAprovado(l.dados.usuarios, authUserId)) ids.push(id)
  }
  return ids
}

async function acaoRedeConsultar(c: Chamador, igrejaId: string, corpo: Record<string, unknown>) {
  const alvo = texto(corpo.authUserId)
  if (!alvo) return resposta({ error: 'Conta não informada.' }, 400)
  const linha = await lerEstado(igrejaId)
  if (!linha) return resposta({ error: 'Igreja não encontrada.' }, 404)
  if (!fichaDePastorAprovado(linha.dados.usuarios, c.conta.id)) return resposta({ error: 'Só pastores aprovados desta igreja consultam isso.' }, 403)
  const igrejas = await igrejasOndeEhPastor(c.conta.id, igrejaId)
  const lista = []
  for (const id of igrejas) lista.push({ id, temAcesso: await estaVinculado(alvo, id) })
  return resposta({ ok: true, igrejas: lista })
}

async function acaoRedeDefinir(c: Chamador, igrejaId: string, corpo: Record<string, unknown>) {
  const alvo = texto(corpo.authUserId)
  const destino = texto(corpo.igrejaDestino)
  const conceder = corpo.conceder === true
  if (!alvo || !destino) return resposta({ error: 'Dados incompletos.' }, 400)
  if (destino === igrejaId) return resposta({ error: 'Escolha outra igreja.' }, 400)
  const [aqui, la] = [await lerEstado(igrejaId), await lerEstado(destino)]
  if (!aqui || !la) return resposta({ error: 'Igreja não encontrada.' }, 404)
  const pode = podeDefinirRede(aqui.dados.usuarios, la.dados.usuarios, c.conta, alvo)
  if (!pode.ok) return resposta({ error: pode.erro }, 403)
  const origem = pode.origem
  const quem = fichaDePastorAprovado(aqui.dados.usuarios, c.conta.id)?.nome ?? 'Pastor'
  const agora = new Date().toISOString()

  if (conceder) {
    const { data: alvoAuth } = await admin.auth.admin.getUserById(alvo)
    const u = alvoAuth?.user
    if (!u || (u as { is_anonymous?: boolean }).is_anonymous) return resposta({ error: 'Conta não encontrada.' }, 404)
    const contaAlvo = { id: alvo, email: u.email ?? undefined, emailConfirmado: !!u.email_confirmed_at }
    const r = await alterarEstado(destino, (e) => {
      if (!contaJaTemFichaAqui(e.usuarios, contaAlvo)) return criarFichaDeRede(e, contaAlvo, origem, uid)
      if (fichaDePastorAprovado(e.usuarios, alvo)) return null // já é pastor aprovado lá: só falta o vínculo
      return reativarFichaDeRede(e, alvo) // null = outra ficha (pendente/desativada): recusado abaixo
    })
    if (r !== 'gravou' && r !== 'nada') return resposta({ error: `Não foi possível dar o acesso: ${r}` }, 500)
    const depois = await lerEstado(destino)
    if (!depois || !fichaDePastorAprovado(depois.dados.usuarios, alvo)) {
      return resposta({ error: 'Essa pessoa já tem um cadastro nessa igreja que não está aprovado. Resolva pela Equipe ou Aprovações de lá.' }, 409)
    }
    const erro = await vincular(alvo, destino)
    if (erro) return resposta({ error: `Não foi possível dar o acesso: ${erro}` }, 500)
  } else {
    const r = await alterarEstado(destino, (e) => (e.usuarios.some((u) => u.authUserId === alvo) ? desativarFichaDaConta(e, alvo) : null))
    if (r !== 'gravou' && r !== 'nada') return resposta({ error: `Não foi possível tirar o acesso: ${r}` }, 500)
    const erro = await desvincular(alvo, destino)
    if (erro) return resposta({ error: `Não foi possível tirar o acesso: ${erro}` }, 500)
  }

  // rastro nas duas igrejas
  const acao = conceder ? '🌐 Deu acesso a outra igreja' : '🌐 Tirou acesso a outra igreja'
  for (const [igreja, detalhe] of [[igrejaId, `Igreja: ${destino}`], [destino, `Definido a partir de: ${igrejaId}`]]) {
    await alterarEstado(igreja, (e) => comRegistroDeAuditoria(e, {
      id: uid(), data: agora, usuarioNome: quem, acao, detalhe,
      alvoTipo: 'usuario', alvoId: origem.id, alvoNome: origem.nome,
    }))
  }
  return resposta({ ok: true })
}

// ---- mover pedido para outra igreja ----

const nomeDaIgreja = (l: Linha, id: string): string => {
  const c = l.dados.config as { nomeIgreja?: string; cidade?: string } | undefined
  const nome = c?.nomeIgreja?.trim() || id
  return c?.cidade?.trim() ? `${nome} (${c.cidade.trim()})` : nome
}

async function acaoMoverPedido(c: Chamador, igrejaId: string, corpo: Record<string, unknown>) {
  const alvo = texto(corpo.authUserId)
  const destino = texto(corpo.igrejaDestino)
  if (!alvo || !destino) return resposta({ error: 'Conta ou igreja não informada.' }, 400)
  if (destino === igrejaId) return resposta({ error: 'Escolha outra igreja.' }, 400)
  const [aqui, la] = [await lerEstado(igrejaId), await lerEstado(destino)]
  if (!aqui || !la) return resposta({ error: 'Igreja não encontrada.' }, 404)
  // quem move é conferido AQUI, pela ficha dele no bloco
  const pode = podeMoverPedido(aqui.dados.usuarios, c.conta, alvo)
  if (!pode.ok) return resposta({ error: pode.erro }, 403)
  const ficha = pode.ficha
  const { data: alvoAuth, error: eAlvo } = await admin.auth.admin.getUserById(alvo)
  const conta = alvoAuth?.user
  if (eAlvo || !conta || (conta as { is_anonymous?: boolean }).is_anonymous) return resposta({ error: 'Conta não encontrada.' }, 404)
  const quem = acharFicha(aqui.dados.usuarios, c.conta)?.nome ?? 'Liderança'
  const nomeAqui = nomeDaIgreja(aqui, igrejaId)
  const nomeLa = nomeDaIgreja(la, destino)

  // 1º lá (o pedido nunca fica sem igreja): chega PENDENTE, como se a pessoa tivesse pedido lá
  let resultado = 'ja_existe'
  const contaAlvo = { id: alvo, email: conta.email ?? undefined, emailConfirmado: !!conta.email_confirmed_at }
  const rLa = await alterarEstado(destino, (e) => {
    const aplicado = aplicarSolicitacao(e, contaAlvo, solicitacaoDaFicha(ficha), uid)
    resultado = aplicado.resultado
    if (aplicado.resultado === 'ja_existe') return null
    return comRegistroDeAuditoria(aplicado.estado, {
      id: uid(), data: new Date().toISOString(), usuarioNome: quem,
      acao: '📦 Pedido de acesso veio de outra igreja',
      detalhe: `De: ${nomeAqui} · a pessoa se cadastrou pelo endereço de lá`,
      alvoTipo: 'usuario', alvoId: aplicado.usuarioId, alvoNome: ficha.nome,
    })
  })
  if (rLa === 'ocupado') return resposta({ error: 'O sistema está ocupado. Tente de novo em instantes.' }, 409)
  if (rLa !== 'gravou' && rLa !== 'nada') return resposta({ error: `Não foi possível mover o pedido: ${rLa}` }, 500)
  if (resultado === 'ja_existe') {
    return resposta({ error: `Essa pessoa já tem cadastro em ${nomeLa}. Resolva por lá; aqui, rejeite o pedido.` }, 409)
  }

  // 2º a conta passa a dizer a igreja certa (senão o próximo acesso por aqui pediria de novo)
  const { error: eMeta } = await admin.auth.admin.updateUserById(alvo, { user_metadata: metadadosComIgreja(conta.user_metadata, destino) })
  if (eMeta) console.error('mover_pedido: metadados não atualizados', alvo, eMeta.message)

  // 3º sai daqui (com lápide) e sem vínculo
  const rAqui = await alterarEstado(igrejaId, (e) => retirarPedidoMovido(e, ficha.id, nomeLa, quem, uid))
  if (rAqui !== 'gravou' && rAqui !== 'nada') {
    return resposta({ ok: true, aviso: `O pedido chegou em ${nomeLa}, mas não saiu daqui: rejeite-o nesta igreja.` })
  }
  await desvincular(alvo, igrejaId)
  return resposta({ ok: true })
}

async function acaoPrimeiroAdmin(c: Chamador, igrejaId: string) {
  const linha = await lerEstado(igrejaId)
  if (!linha) return resposta({ error: 'Igreja não encontrada.' }, 404)
  if (existeAdminAprovado(linha.dados.usuarios)) {
    return resposta({ error: 'Esta igreja já tem administrador. Peça a aprovação à liderança.' }, 403)
  }
  if (!podeSerPrimeiroAdmin(linha.dados.usuarios, c.conta)) {
    return resposta({ error: 'Não foi possível confirmar o seu pedido de acesso.' }, 403)
  }
  const erro = await vincular(c.conta.id, igrejaId)
  if (erro) return resposta({ error: `Não foi possível liberar o acesso: ${erro}` }, 500)
  return resposta({ ok: true })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return resposta({ error: 'Método não permitido' }, 405)

  let corpo: Record<string, unknown>
  try {
    corpo = await req.json()
  } catch {
    return resposta({ error: 'Requisição inválida' }, 400)
  }
  const igrejaId = texto(corpo.igrejaId)
  if (!igrejaId) return resposta({ error: 'Igreja não identificada.' }, 400)

  const chamador = await chamadorDoToken(req)
  if (!chamador) return resposta({ error: 'Sessão inválida.' }, 401)

  try {
    switch (texto(corpo.acao)) {
      case 'status': return await acaoStatus(chamador, igrejaId)
      case 'solicitar': return await acaoSolicitar(chamador, igrejaId, corpo)
      case 'aprovar': return await acaoAprovar(chamador, igrejaId, corpo)
      case 'revogar': return await acaoRevogar(chamador, igrejaId, corpo)
      case 'rede_consultar': return await acaoRedeConsultar(chamador, igrejaId, corpo)
      case 'rede_definir': return await acaoRedeDefinir(chamador, igrejaId, corpo)
      case 'mover_pedido': return await acaoMoverPedido(chamador, igrejaId, corpo)
      case 'primeiro_admin': return await acaoPrimeiroAdmin(chamador, igrejaId)
      default: return resposta({ error: 'Ação desconhecida.' }, 400)
    }
  } catch (e) {
    console.error('erro inesperado', (e as Error).message)
    return resposta({ error: 'Erro inesperado no servidor.' }, 500)
  }
})
