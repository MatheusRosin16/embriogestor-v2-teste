import type { BancoEmbrioGestor, EstoqueEmbriaoItem, Transferencia } from '../types/domain'
import { ESTAGIOS, GRAUS, OVARIOS, normalizarDiagnostico, observacaoTransferencia } from './transferenciasEdicao'
import { touroDoCliente } from './tourosClientes'

export const gerarIdTE=(prefixo:string)=>prefixo+'_'+(globalThis.crypto?.randomUUID?.()||Date.now()+'_'+Math.random().toString(36).slice(2))
export function nomeDestinoTE(db:BancoEmbrioGestor,t:Pick<Transferencia,'clienteId'|'clienteDestinoId'|'clienteDestinoNome'>){
  return t.clienteDestinoNome?.trim()||db.clientes.find(c=>c.id===t.clienteDestinoId)?.nome||db.clientes.find(c=>c.id===t.clienteId)?.nome||'Destino não informado'
}
export function chaveServicoTE(db:BancoEmbrioGestor,t:Pick<Transferencia,'clienteId'|'clienteDestinoId'|'clienteDestinoNome'|'data'>){
  return JSON.stringify([t.clienteId,String(t.data||'').slice(0,10),nomeDestinoTE(db,t)])
}
export function dataDiagnosticoComum(itens:{dataDiagnostico?:string}[]){
  const datas=[...new Set(itens.map(t=>t.dataDiagnostico||''))]
  return {valor:datas.length===1?datas[0]:'',mista:datas.length>1}
}
export function saldoTE(e:EstoqueEmbriaoItem,transferencias:Transferencia[]){
  if(e.entregue)return 0
  if(e.tipo==='VT'){
    if(!e.opsId)return 0
    if(e.opsAquecidaEm)return Math.max(0,Number(e.opsQuantidadeAquecida||0)-Number(e.opsDescartados||0)-transferencias.filter(t=>t.destino==='VT'&&t.estoqueEmbriaoId===e.id).length)
  }
  const quantidade=Number(e.quantidade)
  return Number.isInteger(quantidade)&&quantidade>0?quantidade:0
}
export function rotuloEstoqueTE(db:BancoEmbrioGestor,e:EstoqueEmbriaoItem){
  const d=db.doadoras.find(x=>x.id===e.doadoraId)?.nome||'Doadora não localizada'
  const t=db.touros.find(x=>x.id===e.touroId)?.nome||'Touro não localizado'
  return [e.tipo,e.opsId||'',d+' × '+t,(e.data||'').split('-').reverse().join('/')||'sem data',e.opsAquecidaEm?'OPS aquecida':'estoque','disponíveis: '+saldoTE(e,db.transferencias),[e.botijao,e.caneca,e.raque,e.posicao].filter(Boolean).join('/')].filter(Boolean).join(' — ')
}

type Resultado={banco:BancoEmbrioGestor;registradas:Transferencia[];erro?:never}|{erro:string;banco?:never;registradas?:never}
/** Todas as linhas são validadas e computadas em cópias; o chamador grava uma única vez. */
export function registrarTransferenciasLote(db:BancoEmbrioGestor,linhas:Transferencia[],descartes:Record<string,number>,criarId=gerarIdTE):Resultado{
  if(!linhas.length)return {erro:'Adicione pelo menos uma transferência.'}
  let transferencias=[...db.transferencias]
  const estoqueEmbrioes=[...db.estoqueEmbrioes]
  const movimentacoes=[...db.movimentacoes]
  const registradas:Transferencia[]=[]
  for(let i=0;i<linhas.length;i++){
    const linha=linhas[i], erro=(s:string):Resultado=>({erro:'Linha '+(i+1)+': '+s})
    const cliente=db.clientes.find(c=>c.id===linha.clienteId)
    const d=db.doadoras.find(d=>d.id===linha.doadoraId),t=db.touros.find(t=>t.id===linha.touroId)
    if(!cliente||!linha.data||!d||!t||!linha.receptora?.trim())return erro('Informe cliente, data, doadora, touro e receptora.')
    if(!ESTAGIOS.includes(linha.embriãoEstagio as typeof ESTAGIOS[number])||!GRAUS.includes(linha.embriãoGrau as typeof GRAUS[number])||!OVARIOS.includes(linha.ovarioCL as typeof OVARIOS[number]))return erro('Informe estágio, grau D7 e ovário + CL.')
    const destino=linha.destino||'Fresco'
    if(!['Fresco','DT','VT'].includes(destino))return erro('Tipo de embrião inválido.')
    let item:Transferencia={...linha,diagnostico:normalizarDiagnostico(linha.diagnostico),id:linha.id||criarId('TE'),destino,receptora:linha.receptora.trim(),obs:observacaoTransferencia(linha.obs),clienteDestinoNome:nomeDestinoTE(db,linha),clienteDestinoId:linha.clienteDestinoId,usarDoadoraOutroProdutor:d.clienteId!==linha.clienteId,geradaPelaProducao:false}
    if(transferencias.some(t=>t.id===item.id))return erro('Esta linha já foi registrada. Abra o serviço para editar.')
    if(destino==='Fresco'){
      if(!touroDoCliente(t,item.clienteId))return erro('O touro não está vinculado ao cliente.')
      if(!linha.usarDoadoraOutroProdutor&&d.clienteId!==item.clienteId)return erro('Doadora não vinculada ao cliente.')
      item={...item,estoqueEmbriaoId:''}
      const prods=db.producoes.filter(p=>p.clienteId===item.clienteId&&p.data===item.data&&p.doadoraId===item.doadoraId&&p.touroId===item.touroId&&Number(p.transferidosFresco)>0)
      if(item.origemProducaoId){
        const p=prods.find(p=>p.id===item.origemProducaoId)
        if(!p)return erro('A produção selecionada não corresponde à data ou ao acasalamento.')
        const existentes=transferencias.filter(x=>x.origemProducaoId===p.id&&x.destino==='Fresco')
        const emAberto=existentes.find(x=>!x.receptora?.trim())
        if(emAberto){
          // Reutiliza uma transferência criada automaticamente, sem duplicar nem mudar a ordem original.
          item={...emAberto,...item,id:emAberto.id,geradaPelaProducao:true,obs:item.obs||emAberto.obs||'',profissionalId:item.profissionalId||emAberto.profissionalId||''}
          transferencias=transferencias.map(x=>x.id===item.id?item:x)
          registradas.push(item)
          continue
        }
        if(existentes.length>=Number(p.transferidosFresco))return erro('Todas as transferências a fresco desta produção já foram registradas.')
        item.geradaPelaProducao=true
      }else if(prods.length){
        return erro('Existe produção a fresco nessa data/acasalamento. Selecione a produção para reutilizar a linha automática, evitando duplicação.')
      }
    }else{
      const idx=estoqueEmbrioes.findIndex(e=>e.id===item.estoqueEmbriaoId&&e.clienteId===item.clienteId&&e.tipo===destino&&e.doadoraId===item.doadoraId&&e.touroId===item.touroId)
      if(idx<0)return erro('Selecione um congelamento do próprio cliente compatível com a doadora, touro e tipo.')
      const e=estoqueEmbrioes[idx],saldo=saldoTE(e,transferencias)
      if(!saldo)return erro('O estoque ou a OPS selecionada não tem saldo disponível.')
      item={...item,origemProducaoId:e.origemProducaoId||'',geradaPelaProducao:false}
      if(destino==='VT'){
        if(!e.opsAquecidaEm){
          const qtd=Number(e.quantidade),descarte=descartes[e.id]
          if(!Number.isInteger(qtd)||qtd<=0||!Number.isInteger(descarte)||descarte<0||descarte>=qtd)return erro('Informe um descarte válido para a OPS '+e.opsId+', deixando ao menos um embrião para transferência.')
          estoqueEmbrioes[idx]={...e,quantidade:0,opsAquecidaEm:item.data,opsQuantidadeAquecida:qtd,opsDescartados:descarte}
          movimentacoes.push({id:criarId('MOV'),data:new Date().toISOString(),tipo:'SAIDA_EMBRIAO',clienteId:e.clienteId,doadoraId:e.doadoraId,touroId:e.touroId,estoqueId:e.id,quantidade:qtd,descricao:'Aquecimento OPS '+e.opsId+' — descarte '+descarte})
        }
      }else{
        estoqueEmbrioes[idx]={...e,quantidade:Number(e.quantidade)-1}
        movimentacoes.push({id:criarId('MOV'),data:new Date().toISOString(),tipo:'SAIDA_EMBRIAO',clienteId:e.clienteId,doadoraId:e.doadoraId,touroId:e.touroId,estoqueId:e.id,quantidade:1,descricao:'[TE:'+item.id+'] Transferência DT — receptora '+item.receptora})
      }
    }
    transferencias.push(item);registradas.push(item)
  }
  return {banco:{...db,transferencias,estoqueEmbrioes,movimentacoes},registradas}
}
