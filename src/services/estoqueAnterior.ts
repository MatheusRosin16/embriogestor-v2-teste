import type { BancoEmbrioGestor, EstoqueEmbriaoItem, MovimentacaoItem } from '../types/domain'

type Resultado = { banco: BancoEmbrioGestor; item: EstoqueEmbriaoItem; erro?: never } | { erro: string; banco?: never; item?: never }

/** Entrada independente, sem criar produção, aspiração ou transferência. */
export function registrarEstoqueAnterior(db: BancoEmbrioGestor, entrada: EstoqueEmbriaoItem, criarId: (p:string)=>string, agora=new Date().toISOString()): Resultado {
  if(entrada.id) return {erro:'Use Editar para alterar um lote existente.'}
  if(!db.clientes.some(c=>c.id===entrada.clienteId) || !db.doadoras.some(d=>d.id===entrada.doadoraId&&d.clienteId===entrada.clienteId) || !db.touros.some(t=>t.id===entrada.touroId)) return {erro:'Informe o cliente, uma doadora dele e um touro cadastrado.'}
  const qtd=Number(entrada.quantidade)
  if(!Number.isInteger(qtd)||qtd<=0) return {erro:'Informe a quantidade inteira de embriões ainda em estoque.'}
  const ops=entrada.tipo==='VT'?(entrada.opsId||'').trim():''
  if(entrada.tipo!=='DT'&&entrada.tipo!=='VT') return {erro:'Informe o tipo de congelamento.'}
  if(entrada.tipo==='VT'){
    if(!ops||qtd>5) return {erro:'Para VT, informe a OPS e até 5 embriões por OPS.'}
    if(db.estoqueEmbrioes.some(e=>e.tipo==='VT'&&e.clienteId===entrada.clienteId&&String(e.data||'').slice(0,10)===String(entrada.data||'').slice(0,10)&&e.opsId?.trim().toLowerCase()===ops.toLowerCase())) return {erro:'Já existe uma OPS com esse identificador para o cliente nesta data.'}
  }
  const item:EstoqueEmbriaoItem={...entrada,id:criarId('EMBEST'),quantidade:qtd,opsId:ops,estoqueAnterior:true,origemProducaoId:undefined,entregue:false,entregueEm:undefined,quantidadeEntregue:undefined,opsAquecidaEm:undefined,opsQuantidadeAquecida:undefined,opsDescartados:undefined}
  const mov:MovimentacaoItem={id:criarId('MOV'),data:agora,tipo:'ENTRADA_EMBRIAO',clienteId:item.clienteId,doadoraId:item.doadoraId,touroId:item.touroId,estoqueId:item.id,quantidade:qtd,descricao:'Entrada de estoque anterior — congelamento '+(item.data?item.data.slice(0,10).split('-').reverse().join('/'):'sem data informada')}
  // Não é necessário existir sêmen em estoque para um acasalamento antigo.
  const touros=db.touros.map(t=>t.id===item.touroId?{...t,clienteIds:[...new Set([...(t.clienteIds||[]),...(t.clienteId?[t.clienteId]:[]),item.clienteId])]}:t)
  return {item,banco:{...db,touros,estoqueEmbrioes:[...db.estoqueEmbrioes,item],movimentacoes:[...db.movimentacoes,mov]}}
}
