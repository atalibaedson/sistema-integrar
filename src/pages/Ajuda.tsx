import { useState, type ReactNode } from 'react'
import { useAppState } from '../store'
import { nomeFase } from '../fases'
import {
  IcoAjuda, IcoAlerta, IcoBusca, IcoCheck, IcoDownload, IcoEditar, IcoLampada, IcoMapa, IcoPainel, IcoUserPlus, IcoUsuarios,
} from '../icones'

// PDF do manual servido como arquivo estático (pasta public/), publicado na raiz.
const URL_MANUAL_PDF = '/Manual-Integracao-iFE.pdf'

// Manual de uso dentro do app (resumo). O manual completo, com imagens, é
// manual/manual.html → PDF em public/ (ver CLAUDE.md).
type Bloco = {
  h?: string // subtítulo dentro da seção (ex.: nome de um papel)
  p?: string
  lista?: string[]
  passos?: string[]
  nota?: { tipo: 'info' | 'ok' | 'warn' | 'crit'; texto: string }
}
type Secao = { id: string; titulo: string; resumo: string; blocos: Bloco[] }

// Ícone de cada seção (fora dos dados: a busca percorre o texto das seções)
const ICONE_SECAO: Record<string, ReactNode> = {
  comecar: <IcoCheck size={18} />,
  areas: <IcoPainel size={18} />,
  jornada: <IcoMapa size={18} />,
  cadastrar: <IcoUserPlus size={18} />,
  registrar: <IcoEditar size={18} />,
  papeis: <IcoUsuarios size={18} />,
  cuidado: <IcoAlerta size={18} />,
  faq: <IcoAjuda size={18} />,
}

function secoes(termoGrupo: string): Secao[] {
  return [
    {
      id: 'comecar', titulo: 'Começando', resumo: 'Entrar no sistema e deixar com cara de app.',
      blocos: [
        { p: 'O sistema abre no navegador — não precisa instalar nada. Cada pessoa entra com o próprio login (e-mail e senha), e vê apenas o que a sua função permite.' },
        {
          h: 'Primeiro acesso (só uma vez)',
          passos: [
            'Abra o link do sistema e toque em "Criar acesso / Cadastre-se".',
            'Preencha seus dados, seu e-mail e uma senha, e marque a(s) sua(s) função(ões).',
            'Aguarde a Gestão da Integração (ou um pastor) aprovar o seu acesso.',
            'Depois de aprovado, entre em "Entrar" com o seu e-mail e senha.',
          ],
        },
        { nota: { tipo: 'info', texto: 'Esqueceu a senha? Na tela "Entrar", use "Esqueci a senha" para receber um link de redefinição no seu e-mail.' } },
        {
          h: 'Deixar com cara de aplicativo (recomendado)',
          lista: [
            'iPhone (Safari): Compartilhar → Adicionar à Tela de Início',
            'Android (Chrome): menu ⋮ → Adicionar à tela inicial',
          ],
        },
        { nota: { tipo: 'ok', texto: 'Tudo o que você registra é salvo automaticamente na nuvem — o topo mostra "● Sincronizado". Pode fechar e continuar depois em qualquer aparelho: nada se perde.' } },
      ],
    },
    {
      id: 'areas', titulo: 'As áreas do app', resumo: 'O que cada tela do menu faz.',
      blocos: [
        { lista: [
          'Painel — "O que fazer agora" (a fila de trabalho, com o prazo de cada pessoa) e as fases da jornada.',
          'Jornada — quadro visual por fase; arraste o cartão para avançar a pessoa.',
          'Visitantes — lista de todos, filtrada por fase, com a próxima ação e os dias sem contato de cada um.',
          'Novo visitante — cadastro de quem você aborda no culto.',
          'Painel do líder — o que cada líder precisa fazer com quem foi encaminhado a ele.',
          'Relatórios — os números da consolidação (Gestão e pastores).',
          'Equipe — cadastro das pessoas do ministério e suas funções (Gestão e pastores).',
          'Aprovações — liberar o acesso de novos integrantes (Gestão e pastores).',
          'Auditoria — histórico de quem fez o quê (Gestão e pastores).',
          'Configurações — igreja, grupos, cultos, mensagens, QR code, requisitos e backup (Gestão e pastores).',
          'Ajuda — este manual.',
        ] },
        { nota: { tipo: 'info', texto: 'O menu mostra só as áreas da sua função; à vista ficam as do dia a dia, e o resto (Auditoria, Fluxo do visitante, Meu cadastro, Ajuda…) fica em "Mais". Um acolhedor, por exemplo, vê apenas o cadastro de visitante e a Ajuda.' } },
      ],
    },
    {
      id: 'jornada', titulo: 'A jornada do visitante', resumo: 'As 5 fases, do "chegou" ao "virou membro".',
      blocos: [
        { passos: [
          `${nomeFase('chegou')} — a pessoa foi cadastrada no culto (o acolhedor cadastra) ou pelo QR code (ela mesma preenche) e espera o 1º contato.`,
          `${nomeFase('primeira_semana')} — três mensagens em sequência: acolhida, convite ao grupo e convite para a celebração. Sem dia fixo: a ficha mostra até quando fazer o próximo. O texto já vem pronto.`,
          `${nomeFase('com_lider')} — quando a pessoa aceita visitar (com a ${termoGrupo} escolhida), o líder fala com ela ANTES da visita, recebe a pessoa no encontro e confirma que assumiu o acompanhamento. A consolidação fica de apoio.`,
          `${nomeFase('caminhando')} — a caminho do batismo, para quem ainda não é batizado. Quem já chegou batizado pula esta fase.`,
          `${nomeFase('membro')} 🎉 — ser recebido(a) como membro da igreja conclui a jornada.`,
        ] },
        { nota: { tipo: 'info', texto: `O batismo é um passo opcional: muitos já chegam batizados de outra igreja — e ninguém se batiza duas vezes. Por isso quem já é batizado vai direto de "${nomeFase('com_lider')}" para "${nomeFase('membro')}". O que fecha a jornada, nos dois caminhos, é virar membro.` } },
        { nota: { tipo: 'info', texto: `Antes de receber como membro, o líder confirma dois requisitos (configuráveis pela Gestão): estar na ${termoGrupo} há pelo menos 3 meses e ter tido mais de 80% de frequência nesse período. Se faltar tempo, é possível receber como exceção — e isso fica registrado.` } },
        { nota: { tipo: 'info', texto: 'Você não precisa decorar isso: ao registrar cada contato, o sistema move a pessoa para o passo certo sozinho. No topo da ficha, "Agora é com" mostra de quem é a vez, o que fazer e até quando.' } },
        { nota: { tipo: 'warn', texto: 'Marcou a fase errada? Na ficha, no fim do cartão da jornada, use "↩ Voltar para a etapa anterior". Para trocar por qualquer outra, use a aba Acompanhamento → "Marcou errado?".' } },
        { nota: { tipo: 'info', texto: `Fora do caminho: "${nomeFase('pausado')}" (sem resposta por muitos dias, só informativos), "${nomeFase('nao_quer')}" (pediu no cadastro ou depois) e "${nomeFase('encerrado')}" (sem WhatsApp válido ou de passagem). Se a pessoa responder ou voltar à igreja, o caminho reabre.` } },
      ],
    },
    {
      id: 'cadastrar', titulo: 'Cadastrar um visitante', resumo: 'No culto ou pelo QR code.',
      blocos: [
        { h: 'No culto (você cadastra)', passos: [
          'Abra "Novo visitante" no menu.',
          'Preencha nome e WhatsApp, confira o culto (o mais recente já vem escolhido) e se a pessoa quer contato.',
          'Se aparecer aviso de possível duplicado, abra a ficha existente em vez de cadastrar de novo.',
          'Tem tempo? Em "Mais dados (opcional)" vão endereço, como conheceu, fé, pedido de oração e sinalizações — com o bairro, o sistema sugere um grupo. Tudo pode ser completado depois, na ficha. Toque em Cadastrar.',
        ] },
        { h: 'Pelo QR code (a pessoa cadastra)', p: 'Em Configurações → Autocadastro (QR) você imprime o código para deixar nas mesas ou no telão. A pessoa aponta a câmera, preenche sozinha, e o cadastro cai direto no sistema, já com o integrador que está com menos visitantes como responsável.' },
        { h: 'Já visita um grupo? Pedido de oração?', p: 'Quem marca “Já estou visitando uma” ganha na ficha um atalho para escolher o grupo e passar direto ao líder. O pedido de oração aparece no alto da ficha e vira aviso para o responsável durante a semana.' },
      ],
    },
    {
      id: 'registrar', titulo: 'Registrar um contato', resumo: 'O coração do acompanhamento.',
      blocos: [
        { passos: [
          'Abra a ficha da pessoa e, no passo atual, toque em "Enviar mensagem" (texto pronto) e depois em "Registrar o contato".',
          'Responda "Como ela respondeu?": Quer visitar / Respondeu / Não respondeu / Pediu para parar / Cuidado-crise.',
          'Anote em uma linha o que a pessoa disse e o próximo passo. Toque em Salvar registro.',
        ] },
        { nota: { tipo: 'ok', texto: 'O sistema confirma o que aconteceu (ex.: "Maria avançou: Em contato → Encaminhado ao líder") e a fase muda sozinha.' } },
        { nota: { tipo: 'info', texto: 'Princípio da casa: uma consolidação sem registro gera perda de informação importante. Registre sempre — é rápido e protege o cuidado com a pessoa.' } },
      ],
    },
    {
      id: 'papeis', titulo: 'Papéis da equipe — o que cada um faz', resumo: 'A função de cada pessoa e como usar o sistema.',
      blocos: [
        { p: 'Cada pessoa do ministério tem uma ou mais funções, definidas em Equipe e confirmadas na aprovação do acesso. A função decide o que a pessoa vê e faz no sistema.' },

        {
          h: '🌸 Acolhedor — recebe e cadastra no culto',
          p: 'O que faz: é quem recebe o visitante no dia do culto e faz o cadastro na hora. No sistema, tem acesso só ao formulário de cadastro (e a esta Ajuda) — ao entrar, já cai direto na tela de cadastro.',
          passos: [
            'Entre com o seu login — a tela de "Novo visitante" abre sozinha.',
            'Preencha nome e WhatsApp (o mínimo); o resto ajuda, mas é opcional.',
            'Se aparecer aviso de possível duplicado, avise a equipe em vez de recadastrar.',
            'Toque em Cadastrar. Pronto para receber e cadastrar o próximo.',
          ],
        },
        { nota: { tipo: 'info', texto: 'O acompanhamento depois do cadastro é do integrador pós-culto — o acolhedor não precisa voltar à ficha.' } },

        {
          h: '🤲 Integrador pós-culto — acompanha a primeira fase',
          p: 'O que faz: é o "dono" do acompanhamento na primeira semana. Faz os contatos no WhatsApp, registra cada conversa e encaminha ao líder quando a pessoa aceita conhecer o grupo. Vê apenas os visitantes sob a sua responsabilidade.',
          passos: [
            'No Painel, siga "O que fazer agora", de cima para baixo.',
            'Abra a ficha da pessoa; no passo atual, toque em Enviar mensagem e depois em Registrar o contato.',
            'Diga como ela respondeu — o sistema avança a fase sozinho.',
            'Quando ela aceitar visitar, encaminhe ao líder (o sistema guia o handoff).',
            'Registre sempre. Num caso de sofrimento ou urgência, toque em "Sinalizar cuidado" na ficha.',
          ],
        },

        {
          h: `🏠 Líder de ${termoGrupo} — recebe e integra no grupo`,
          p: `O que faz: recebe quem foi encaminhado, faz o contato antes da primeira visita, confirma que assumiu o acompanhamento e cuida da pessoa até o batismo e a recepção como membro. Trabalha pelo Painel do líder.`,
          passos: [
            'Abra o Painel do líder: seus visitantes aparecem na ordem do prazo, com filtros por tarefa (atrasados / falar antes da visita / confirmar que assumiu / acompanhando). Depois da visita, você tem 7 dias (ajustável pela Gestão) para confirmar que assumiu; passou disso, chega um aviso.',
            'Faça o contato pré-visita (mensagem pronta). Quando a pessoa visitar, marque "Visitou".',
            'Confirme que assumiu o acompanhamento.',
            `Registre a data em que ela começou a frequentar a ${termoGrupo}.`,
            'Encaminhe ao batismo (se ainda não é batizada) e, por fim, receba como membro — confirmando os requisitos de tempo e frequência.',
          ],
        },

        {
          h: '🧭 Gestão Integração — coordena tudo',
          p: 'O que faz: enxerga o sistema inteiro. Distribui visitantes, acompanha o funil, resolve pendências, aprova os acessos da equipe, cadastra as pessoas e configura o sistema.',
          passos: [
            'Acompanhe o Painel e a lista completa de Visitantes.',
            'Em Aprovações, libere (ou recuse) os novos acessos que pedem entrada.',
            'Em Equipe, cadastre pessoas, defina funções e a hierarquia (quem supervisiona quem).',
            'Em Configurações, ajuste igreja, grupos, cultos, mensagens, QR code, requisitos de membresia e backup.',
            'Em Relatórios e Auditoria, acompanhe os números e o histórico de ações.',
          ],
        },

        {
          h: '✝️ Pastores e Gestão Ministerial — cobertura pastoral',
          p: 'O que faz: dá cobertura pastoral e enxerga tudo, inclusive os registros sensíveis de cuidado/crise. Participa das aprovações de acesso e acompanha os indicadores.',
          passos: [
            'Seja acionado nos casos 🚨 de cuidado/crise (só pastor e o responsável direto veem esses registros).',
            'Acompanhe os Relatórios da consolidação.',
            'Ajude a liberar novos acessos em Aprovações.',
          ],
        },

        { nota: { tipo: 'info', texto: 'Uma pessoa pode ter mais de uma função ao mesmo tempo (ex.: líder e integrador) — o acesso é a soma das funções. Cada um vê os visitantes sob o seu cuidado (ou de quem supervisiona); Gestão e pastores veem todos.' } },
      ],
    },
    {
      id: 'cuidado', titulo: 'Cuidado & crise', resumo: 'Quando o cuidado vem antes do roteiro.',
      blocos: [
        { p: 'Na ficha, toque em "Sinalizar cuidado" (ou escolha "Situação de cuidado/crise" ao registrar). Isso sinaliza a liderança sem interromper o registro.' },
        { h: 'O que fazer', lista: [
          'Saia do roteiro de consolidação.',
          'Acione a liderança / pastor.',
          'Registre o encaminhamento na ficha.',
          'Nunca prometa nada em nome da igreja, nem aja sozinho.',
          'Havendo risco iminente, oriente também os serviços de emergência.',
        ] },
        { nota: { tipo: 'crit', texto: 'Esses são os registros mais delicados. Só o pastor e o responsável direto os veem. Anote com sobriedade e trate com sigilo.' } },
      ],
    },
    {
      id: 'faq', titulo: 'Perguntas frequentes', resumo: 'As dúvidas mais comuns da equipe.',
      blocos: [
        { p: 'Preciso instalar algo? Não — abre no navegador; opcionalmente "Adicionar à Tela de Início".' },
        { p: 'Como eu entro? Com seu e-mail e senha, depois de aprovado. No primeiro acesso, cadastre-se e aguarde a aprovação da Gestão/pastores.' },
        { p: 'Esqueci a senha. Use "Esqueci a senha" na tela Entrar — chega um link de redefinição no seu e-mail.' },
        { p: 'Cadastrei no meu celular, aparece no de outra pessoa? Sim, tudo sincroniza na nuvem automaticamente.' },
        { p: 'Quem vê os dados? Cada um vê os visitantes sob seu cuidado (ou de quem supervisiona). Gestão e pastores veem todos; os registros de cuidado/crise, só o pastor e o responsável direto.' },
        { p: 'Meus registros podem se perder? Não, desde que apareça "● Sincronizado". Se ficar em erro, verifique a internet e recarregue.' },
        { p: 'Marquei a fase errada? Use "Voltar para a etapa anterior" na ficha, ou a aba Acompanhamento.' },
        { p: 'Cadastrei alguém duas vezes? O sistema avisa ao digitar o WhatsApp; siga com uma ficha só.' },
        { p: 'A pessoa pediu para parar? Registre "Pediu para parar" — a porta segue aberta se ela voltar.' },
      ],
    },
  ]
}

function Nota({ tipo, texto }: { tipo: 'info' | 'ok' | 'warn' | 'crit'; texto: string }) {
  const classe = tipo === 'ok' ? 'alerta-info' : tipo === 'warn' ? 'alerta-warn' : tipo === 'crit' ? 'alerta-perigo' : 'alerta-info'
  const icone = tipo === 'ok' ? <IcoCheck size={16} /> : tipo === 'warn' || tipo === 'crit' ? <IcoAlerta size={16} /> : <IcoLampada size={16} />
  return <div className={`alerta ${classe}`} style={{ marginTop: 10 }}>{icone}<div>{texto}</div></div>
}

export default function Ajuda() {
  const s = useAppState()
  const [busca, setBusca] = useState('')
  const [aberta, setAberta] = useState<string | null>('comecar')

  const todas = secoes(s.config.termoGrupo)
  const b = busca.trim().toLowerCase()
  const lista = b
    ? todas.filter((sec) => JSON.stringify(sec).toLowerCase().includes(b))
    : todas

  return (
    <div style={{ maxWidth: 780 }}>
      <h1 className="titulo-pagina">Ajuda — Manual de uso</h1>
      <p className="subtitulo">Como usar o sistema de consolidação, passo a passo — para quem nunca usou.</p>

      <a
        className="btn btn-sec"
        href={URL_MANUAL_PDF}
        download
        target="_blank"
        rel="noreferrer"
        style={{ marginBottom: 14 }}
      >
        <IcoDownload size={15} /> Baixar manual (PDF)
      </a>
      <a className="btn btn-sec" href="#/fluxo" style={{ marginBottom: 14, marginLeft: 8 }}>
        <IcoMapa size={15} /> Ver o fluxo do visitante
      </a>

      <div className="filter-bar">
        <div className="search-box" style={{ flex: 1, maxWidth: 360 }}>
          <span className="search-icon"><IcoBusca /></span>
          <input type="text" placeholder="Buscar na ajuda…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      </div>

      {lista.length === 0 && <div className="vazio">Nada encontrado para "{busca}".</div>}

      {lista.map((sec) => {
        const abertoAgora = b !== '' || aberta === sec.id
        return (
          <div className="card" key={sec.id} style={{ marginBottom: 10 }}>
            <div
              className="card-cab"
              style={{ marginBottom: abertoAgora ? 12 : 0, cursor: 'pointer' }}
              onClick={() => setAberta(aberta === sec.id ? null : sec.id)}
            >
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="painel-ico painel-ico-acc">{ICONE_SECAO[sec.id]}</span> {sec.titulo}
              </h3>
              {!abertoAgora && <span style={{ fontSize: 12.5, color: 'var(--text-3)' }}>{sec.resumo}</span>}
            </div>
            {abertoAgora && sec.blocos.map((bl, i) => (
              <div key={i}>
                {bl.h && <h4 style={{ margin: '16px 0 6px', fontSize: 15, fontWeight: 700 }}>{bl.h}</h4>}
                {bl.p && <p style={{ margin: '0 0 10px', fontSize: 14.5, color: 'var(--text-2)' }}>{bl.p}</p>}
                {bl.lista && (
                  <ul style={{ margin: '0 0 10px', paddingLeft: 20, fontSize: 14.5, color: 'var(--text-2)', lineHeight: 1.7 }}>
                    {bl.lista.map((it, j) => <li key={j}>{it}</li>)}
                  </ul>
                )}
                {bl.passos && (
                  <ol style={{ margin: '0 0 10px', paddingLeft: 20, fontSize: 14.5, color: 'var(--text-2)', lineHeight: 1.7 }}>
                    {bl.passos.map((it, j) => <li key={j} style={{ marginBottom: 4 }}>{it}</li>)}
                  </ol>
                )}
                {bl.nota && <Nota tipo={bl.nota.tipo} texto={bl.nota.texto} />}
              </div>
            ))}
          </div>
        )
      })}

      <p style={{ textAlign: 'center', color: 'var(--text-3)', fontSize: 13.5, marginTop: 30, fontStyle: 'italic' }}>
        "Não estamos falando de um produto, e sim de pessoas."
      </p>
    </div>
  )
}
