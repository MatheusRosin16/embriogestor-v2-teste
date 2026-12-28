import type { Transferencia } from '../types/domain'

// As identificações são texto: números com zero inicial nunca são convertidos.
const comparador = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })
export function compararReceptoras(a: { receptora?: string }, b: { receptora?: string }) {
  const x = (a.receptora || '').trim()
  const y = (b.receptora || '').trim()
  if (!x || !y) return x ? -1 : y ? 1 : 0
  return comparador.compare(x, y)
}
export function compararDataReceptora(a: { data: string; receptora?: string }, b: { data: string; receptora?: string }) {
  return (a.data || '').localeCompare(b.data || '') || compararReceptoras(a, b)
}

export const ESTAGIOS = ['MO', 'BI', 'BL', 'BX', 'BN', 'BE'] as const
export const GRAUS = ['G1', 'G2', 'G3'] as const
export const OVARIOS = ['OE1', 'OE2', 'OE3', 'OD1', 'OD2', 'OD3'] as const
export const DIAGNOSTICOS = ['Prenha', 'Vazia', 'Reabsorção', 'Aborto'] as const
// Compatibilidade com os diagnósticos já registrados em versões anteriores.
export function normalizarDiagnostico(valor?: string): string {
  const original = String(valor || '').trim()
  const chave = original.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (['positiva', 'positivo', 'prenhe', 'prenha'].includes(chave)) return 'Prenha'
  if (['negativa', 'negativo', 'vazia', 'vazio'].includes(chave)) return 'Vazia'
  if (chave === 'pendente') return 'Pendente'
  if (chave === 'reabsorcao') return 'Reabsorção'
  if (chave === 'aborto') return 'Aborto'
  return original
}
export const diagnosticoPrenha = (valor?: string) => normalizarDiagnostico(valor) === 'Prenha'
export const diagnosticoVazia = (valor?: string) => normalizarDiagnostico(valor) === 'Vazia'
export const camposRapidos = ['receptora', 'embriãoEstagio', 'embriãoGrau', 'ovarioCL', 'diagnostico', 'dataDiagnostico', 'profissionalId', 'obs'] as const
export type CampoRapido = typeof camposRapidos[number]
export type AlteracoesRapidas = Partial<Pick<Transferencia, CampoRapido>>
export interface RascunhoTransferencia {
  original: Transferencia
  alteracoes: AlteracoesRapidas
}
export type RascunhosTransferencia = Record<string, RascunhoTransferencia>

export function observacaoTransferencia(valor?: string) {
  return /^Transferência gerada automaticamente|^Transferência a fresco originada da Produção/i.test(valor || '') ? '' : valor || ''
}

export function valorRapido(t: Transferencia, campo: CampoRapido) {
  return campo === 'obs' ? observacaoTransferencia(t.obs) : campo === 'diagnostico' ? normalizarDiagnostico(t.diagnostico) : t[campo] || ''
}

// Salva apenas os campos de rotina, sobre os registros atuais, sem gerar/estornar baixas.
// Conflitos no mesmo campo ou alterações de acasalamento/origem são bloqueados.
export function aplicarEdicaoRapida(itens: Transferencia[], rascunhos: RascunhosTransferencia):
  { itens: Transferencia[]; erro?: never } | { itens?: never; erro: string } {
  const porId = new Map(itens.map(t => [t.id, t]))
  const atualizados = new Map<string, Transferencia>()
  for (const [id, rascunho] of Object.entries(rascunhos)) {
    const atual = porId.get(id)
    const original = rascunho.original
    if (!atual) return { erro: 'Uma transferência editada foi excluída em outro dispositivo.' }
    const referencia = atual.receptora || original.receptora || 'sem número'
    if (atual.clienteId !== original.clienteId || atual.doadoraId !== original.doadoraId ||
        atual.touroId !== original.touroId || atual.destino !== original.destino ||
        atual.origemProducaoId !== original.origemProducaoId || atual.estoqueEmbriaoId !== original.estoqueEmbriaoId)
      return { erro: 'O acasalamento, tipo ou origem da receptora ' + referencia + ' mudou durante a edição.' }
    if (rascunho.alteracoes.dataDiagnostico !== undefined &&
        (atual.data !== original.data || atual.clienteDestinoNome !== original.clienteDestinoNome || atual.clienteDestinoId !== original.clienteDestinoId))
      return { erro: 'O serviço da receptora ' + referencia + ' mudou durante a edição da data de diagnóstico.' }
    for (const campo of camposRapidos) {
      const novo = rascunho.alteracoes[campo]
      if (novo === undefined) continue
      if (valorRapido(atual, campo) !== valorRapido(original, campo) && valorRapido(atual, campo) !== novo)
        return { erro: 'Os dados da receptora ' + referencia + ' foram alterados em outro dispositivo.' }
    }
    const alteracoes: AlteracoesRapidas = {}
    for (const campo of camposRapidos) {
      if (rascunho.alteracoes[campo] !== undefined) Object.assign(alteracoes, { [campo]: rascunho.alteracoes[campo] })
    }
    if (alteracoes.diagnostico !== undefined) alteracoes.diagnostico = normalizarDiagnostico(alteracoes.diagnostico)
    if (alteracoes.receptora !== undefined) alteracoes.receptora = alteracoes.receptora.trim()
    atualizados.set(id, { ...atual, ...alteracoes })
  }
  return { itens: itens.map(t => atualizados.get(t.id) || t) }
}
