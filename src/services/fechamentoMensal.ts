import type { Producao } from '../types/domain'

const n = (v: unknown) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

export function somarProducao(itens: readonly Producao[]) {
  let d7=0, fresco=0, dt=0, vt=0, viaveis=0, clivados=0
  const servicos = new Set<string>()
  for (const p of itens) {
    d7 += n(p.embriõesD7)
    fresco += n(p.transferidosFresco)
    dt += n(p.congeladosDT)
    vt += n(p.congeladosVT)
    viaveis += n(p.oocitosViaveis)
    clivados += n(p.clivados)
    servicos.add(JSON.stringify([p.clienteId,String(p.data||'').slice(0,10)]))
  }
  return {d7,fresco,dt,vt,congelados:dt+vt,transferidosECongelados:fresco+dt+vt,viaveis,clivados,servicos:servicos.size}
}

// O mês é sempre o da produção D7, nunca a data de aspiração, entrada ou uso do estoque.
export function fecharMes(producoes: readonly Producao[], ano: string, mes: string) {
  const prefixo = ano+'-'+mes+'-'
  const itens = producoes.filter(p=>String(p.data||'').startsWith(prefixo))
  const grupos = new Map<string,Producao[]>()
  for(const p of itens){
    const grupo = grupos.get(p.clienteId)||[]
    grupo.push(p); grupos.set(p.clienteId,grupo)
  }
  return {total:somarProducao(itens),clientes:[...grupos.entries()].map(([clienteId,linhas])=>({clienteId,...somarProducao(linhas)}))}
}
