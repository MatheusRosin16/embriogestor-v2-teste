import type { LinhaRelatorioTransferenciaEditavel as Linha, RelatorioTransferenciaEditavelSalvo } from '../types/domain'

/** Linha livre é um registro documental: nunca é uma TE operacional. */
export function linhaSomenteRelatorio(l:Linha){
  return !l.novaTransferencia&&!l.transferenciaId&&!l.estoqueBaixado
}
export function novaLinhaRelatorio({id,data,cliente,destino,dataDiagnostico,ordem,livre}:{
  id:string;data:string;cliente:string;destino:string;dataDiagnostico:string;ordem:number;livre:boolean
}):Linha{
  return {id,data,cliente,doadora:'',racaDoadora:'',touro:'',racaTouro:'',receptora:'',grauD7:'',estagioD7:'',ovario:'',grauCL:'',clCavitario:'',diagnostico:'',dataDiagnostico,destino:'Fresco',estoqueEmbriaoId:'',estoqueBaixado:false,clienteDestinoNome:destino,profissionalId:'',observacao:'',ordemOriginal:ordem,novaTransferencia:!livre}
}
export function novaTransferenciaOperacional(l:Linha){
  return !!l.novaTransferencia&&!l.transferenciaId&&!l.estoqueBaixado
}
export function validarLinhasCampo(linhas:Linha[],bate:(data:string)=>boolean,anteriores:Linha[]=[]){
  const anterior=new Map(anteriores.map(l=>[l.id,l]))
  for(const l of linhas.filter(linhaSomenteRelatorio)){
    const antiga=anterior.get(l.id)
    // Não bloquear a regravação de fichas antigas sem os campos recém-exigidos.
    if(antiga&&antiga.data===l.data&&antiga.doadora===l.doadora&&antiga.touro===l.touro)continue
    if(!/^\d{4}-\d{2}-\d{2}$/.test(l.data)||!bate(l.data))return 'Informe uma data válida, dentro do período, para cada acasalamento livre.'
    if(!l.doadora?.trim()||!l.touro?.trim())return 'Informe a doadora e o touro em cada acasalamento livre.'
  }
  return ''
}
export type RelatorioSalvoDia={relatorio:RelatorioTransferenciaEditavelSalvo;linhas:Linha[]}
/** O relatório original continua intacto; a consulta diária mostra só as suas linhas daquela data. */
export function relatoriosSalvosPorDia(relatorio:RelatorioTransferenciaEditavelSalvo){
  const mapa=new Map<string,Linha[]>()
  for(const l of relatorio.linhas||[]){
    const data=String(l.data||'').slice(0,10)
    // Relatórios legados de um único dia podem não ter data na linha.
    const chave=data||(relatorio.tipoPeriodo==='dia'?relatorio.periodo:'')
    if(!/^\d{4}-\d{2}-\d{2}$/.test(chave))continue
    const linhas=mapa.get(chave)||[]
    linhas.push(l);mapa.set(chave,linhas)
  }
  return mapa
}

/** Repetir acasalamento nunca repete uma TE já efetuada nem reaplica sua baixa. */
export function repetirLinhaRelatorio(l:Linha,id:string,ordem:number):Linha{
  const operacional=novaTransferenciaOperacional(l)
  return {
    ...l,id,ordemOriginal:ordem,receptora:'',diagnostico:'',observacao:'',
    novaTransferencia:operacional,transferenciaId:undefined,estoqueBaixado:false,
    ...(operacional?{}:{doadoraId:undefined,touroId:undefined,origemProducaoId:undefined,estoqueEmbriaoId:''})
  }
}
