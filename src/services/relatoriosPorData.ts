import type { BancoEmbrioGestor, Cliente, Producao, Transferencia, RelatorioTransferenciaEditavelSalvo } from '../types/domain'
import { relatoriosSalvosPorDia, type RelatorioSalvoDia } from './relatoriosCampo'

export type TipoPeriodoRelatorio='dia'|'mes'|'ano'
export type TipoRelatorioDiario='producao'|'congelamento'|'transferencia'
export type RelatoriosDia={data:string;prods:Producao[];tes:Transferencia[];salvos:RelatorioSalvoDia[]}

const n=(v:unknown)=>Math.max(0,Number(v)||0)
export const dataRelatorio=(data?:string)=>String(data||'').slice(0,10)
function noPeriodo(data:string,tipo:TipoPeriodoRelatorio,valor:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(data)||!valor)return false
  return tipo==='dia'?data===valor: data.startsWith(valor+'-')
}

export function quantidadeRelatorios(dia:RelatoriosDia){
  return Number(dia.prods.length>0)+Number(dia.prods.some(p=>n(p.congeladosDT)+n(p.congeladosVT)>0))+Number(dia.tes.length>0)+dia.salvos.length
}

/** Chave apenas visual para fichas livres: não cria um cliente no banco. */
export function chaveClienteRelatorioSalvo(db:BancoEmbrioGestor,r:RelatorioTransferenciaEditavelSalvo){
  if(r.clienteId)return r.clienteId
  const nome=String(r.nomeRelatorio||'').trim().toLocaleLowerCase('pt-BR')
  if(!nome)return ''
  let chave=JSON.stringify(['relatorio-campo',nome])
  while(db.clientes.some(c=>c.id===chave))chave=':'+chave
  return chave
}
export function clientesDosRelatorios(db:BancoEmbrioGestor): (Cliente&{campoAvulso?:boolean})[]{
  const clientes:Map<string,Cliente&{campoAvulso?:boolean}>=new Map(db.clientes.map(c=>[c.id,c]))
  for(const r of db.relatoriosTransferenciaEditaveis||[]){
    if(r.clienteId)continue
    const chave=chaveClienteRelatorioSalvo(db,r)
    if(chave&&!clientes.has(chave))clientes.set(chave,{id:chave,nome:r.nomeRelatorio.trim(),campoAvulso:true})
  }
  return [...clientes.values()].sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'))
}

/** Indexa os relatórios por cliente e data do serviço, sem modificar o banco. */
export function relatoriosPorData(db:BancoEmbrioGestor,tipo:TipoPeriodoRelatorio,periodo:string){
  const clientes=new Map<string,Map<string,RelatoriosDia>>()
  const frescosExistentes=new Map<string,number>()
  const ordemProducao=new Map(db.producoes.map(p=>[p.id,n(p.ordem)]))
  function obter(clienteId:string,data:string){
    let dias=clientes.get(clienteId)
    if(!dias){dias=new Map();clientes.set(clienteId,dias)}
    let dia=dias.get(data)
    if(!dia){dia={data,prods:[],tes:[],salvos:[]};dias.set(data,dia)}
    return dia
  }
  for(const t of db.transferencias){
    // Contar vínculos mesmo fora do período para não recriar uma TE já registrada.
    if(t.origemProducaoId&&t.destino==='Fresco'){
      const chave=JSON.stringify([t.clienteId,t.origemProducaoId])
      frescosExistentes.set(chave,(frescosExistentes.get(chave)||0)+1)
    }
    const data=dataRelatorio(t.data)
    if(noPeriodo(data,tipo,periodo))obter(t.clienteId,data).tes.push(t)
  }
  for(const p of db.producoes){
    const data=dataRelatorio(p.data)
    if(!noPeriodo(data,tipo,periodo))continue
    const dia=obter(p.clienteId,data)
    dia.prods.push(p)
    // Complemento apenas visual de registros antigos: preserva o ID de cada
    // acasalamento, inclusive doadoras divididas. Não grava nem baixa estoque.
    const existentes=frescosExistentes.get(JSON.stringify([p.clienteId,p.id]))||0
    for(let i=existentes;i<n(p.transferidosFresco);i++)dia.tes.push({
      id:`REL_AUTO_${p.id}_${i}`,data,clienteId:p.clienteId,doadoraId:p.doadoraId,touroId:p.touroId||'',
      origemProducaoId:p.id,receptora:'',embriãoEstagio:'',embriãoGrau:'',ovarioCL:'',destino:'Fresco',diagnostico:'',
      obs:'',geradaPelaProducao:true
    })
  }
  // As cópias editáveis são consultadas separadamente das TEs operacionais.
  // Um relatório com vários dias aparece em cada pasta com suas próprias linhas.
  for(const relatorio of db.relatoriosTransferenciaEditaveis||[]){
    const chave=chaveClienteRelatorioSalvo(db,relatorio)
    if(!chave)continue
    for(const [data,linhas] of relatoriosSalvosPorDia(relatorio)){
      if(noPeriodo(data,tipo,periodo))obter(chave,data).salvos.push({relatorio,linhas})
    }
  }
  return new Map([...clientes].map(([id,dias])=>{
    const lista=[...dias.values()].sort((a,b)=>b.data.localeCompare(a.data))
    for(const dia of lista)dia.salvos.sort((a,b)=>String(b.relatorio.criadoEm||'').localeCompare(String(a.relatorio.criadoEm||'')))
    for(const dia of lista)dia.tes.sort((a,b)=>(ordemProducao.get(a.origemProducaoId||'')||0)-(ordemProducao.get(b.origemProducaoId||'')||0)||String(a.id).localeCompare(String(b.id)))
    return [id,lista] as const
  }))
}
