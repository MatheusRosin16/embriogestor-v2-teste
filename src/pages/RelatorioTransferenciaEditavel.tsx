import { useEffect, useState } from 'react'
import type { BancoEmbrioGestor, LinhaRelatorioTransferenciaEditavel, RelatorioTransferenciaEditavelSalvo, Transferencia } from '../types/domain'
import { ClearableDateInput } from '../components/ClearableDateInput'
import { SelecaoTransferencia } from '../components/SelecaoTransferencia'
import { compararReceptoras, ESTAGIOS, GRAUS, DIAGNOSTICOS, normalizarDiagnostico, observacaoTransferencia } from '../services/transferenciasEdicao'
import { chaveServicoTE, dataDiagnosticoComum, gerarIdTE, nomeDestinoTE, registrarTransferenciasLote, rotuloEstoqueTE, saldoTE } from '../services/transferenciasLote'
import { touroDoCliente } from '../services/tourosClientes'
import { NovaTransferenciaPlanilha } from './NovaTransferenciaPlanilha'
import './Transferencias.css'

type Periodo='dia'|'mes'|'ano'
type Linha=LinhaRelatorioTransferenciaEditavel
const hoje=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
const norm=(v:unknown)=>String(v||'')
const br=(data?:string)=>data?data.split('-').reverse().join('/'):'—'

export function RelatorioTransferenciaEditavel({db,onChange,onPendenciasChange}:{db:BancoEmbrioGestor;onChange:(db:BancoEmbrioGestor)=>void;onPendenciasChange?:(pendente:boolean)=>void}){
  const[clienteId,setClienteId]=useState(db.clientes[0]?.id||'')
  const[nomeRelatorio,setNomeRelatorio]=useState(db.clientes[0]?.nome||'')
  const[tipoPeriodo,setTipoPeriodo]=useState<Periodo>('ano')
  const[periodo,setPeriodo]=useState(String(new Date().getFullYear()))
  const[obs,setObs]=useState('')
  const[linhas,setLinhas]=useState<Linha[]>([])
  const[montado,setMontado]=useState(false)
  const[relatorioId,setRelatorioId]=useState('')
  const[editarNovo,setEditarNovo]=useState(false)
  const[erro,setErro]=useState('')
  const pendente=editarNovo||linhas.some(l=>l.novaTransferencia)
  useEffect(()=>{
    onPendenciasChange?.(pendente)
    if(!pendente)return
    const avisar=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''}
    window.addEventListener('beforeunload',avisar)
    return()=>window.removeEventListener('beforeunload',avisar)
  },[pendente,onPendenciasChange])
  const empresa=db.identidadeEmpresa
  const nomeEmpresa=empresa?.nome||'SÊMINNA – Laboratório de Reprodução Animal'
  const enderecoEmpresa=empresa?.endereco||'AV. General Osório, 797, sala 01, Francisco Beltrão - PR'
  const cliente=db.clientes.find(c=>c.id===clienteId)
  const doadora=(x:string)=>db.doadoras.find(d=>d.id===x)
  const touro=(x:string)=>db.touros.find(t=>t.id===x)
  const racaD=(x:string)=>{const d=doadora(x);return db.racas.find(r=>r.id===d?.racaId)?.abreviatura||d?.raca||''}
  const racaT=(x:string)=>{const t=touro(x);return db.racas.find(r=>r.id===t?.racaId)?.abreviatura||t?.raca||''}
  const bate=(data:string)=>tipoPeriodo==='dia'?data===periodo:tipoPeriodo==='mes'?data.startsWith(periodo):data.startsWith(periodo+'-')
  function mudaTipo(v:Periodo){setTipoPeriodo(v);const h=hoje();setPeriodo(v==='dia'?h:v==='mes'?h.slice(0,7):h.slice(0,4))}
  function selecionarCliente(x:string){
    if(x===clienteId)return
    if(montado&&!confirm('Trocar o cliente e fechar a prévia atual?'))return
    setClienteId(x);setNomeRelatorio(db.clientes.find(c=>c.id===x)?.nome||'');setMontado(false);setLinhas([]);setRelatorioId('')
  }

  function linhaDaTE(t:Transferencia,i:number,base:BancoEmbrioGestor=db):Linha{
    return {id:gerarIdTE('LIN'),transferenciaId:t.id,data:t.data,cliente:nomeRelatorio||cliente?.nome||'',doadoraId:t.doadoraId,touroId:t.touroId,origemProducaoId:t.origemProducaoId,clienteDestinoNome:nomeDestinoTE(base,t),doadora:doadora(t.doadoraId)?.nome||'',racaDoadora:racaD(t.doadoraId),touro:touro(t.touroId)?.nome||'',racaTouro:racaT(t.touroId),receptora:norm(t.receptora),grauD7:norm(t.embriãoGrau),estagioD7:norm(t.embriãoEstagio),ovario:norm(t.ovarioCL).slice(0,2),grauCL:norm(t.ovarioCL).slice(2),clCavitario:'',diagnostico:normalizarDiagnostico(t.diagnostico),dataDiagnostico:norm(t.dataDiagnostico),destino:t.destino||'Fresco',estoqueEmbriaoId:t.estoqueEmbriaoId||'',estoqueBaixado:!!t.id&&(t.destino==='DT'||t.destino==='VT'),profissionalId:t.profissionalId||'',observacao:observacaoTransferencia(t.obs),ordemOriginal:i,novaTransferencia:false}
  }
  function montar(){
    if(!clienteId||!periodo)return alert('Selecione o cliente e o período.')
    if(linhas.some(l=>l.novaTransferencia)&&!confirm('Descartar as novas linhas ainda não registradas e montar outra prévia?'))return
    const itens=db.transferencias.filter(t=>t.clienteId===clienteId&&bate(t.data)).sort((a,b)=>a.data.localeCompare(b.data))
    setLinhas(itens.map((t,i)=>linhaDaTE(t,i)))
    setRelatorioId('');setMontado(true);setErro('')
  }
  function alterar(id:string,patch:Partial<Linha>){setErro('');setLinhas(x=>x.map(l=>l.id===id?{...l,...patch}:l))}
  function destinoLinha(l:Linha){return l.clienteDestinoNome||db.transferencias.find(t=>t.id===l.transferenciaId)?.clienteDestinoNome||cliente?.nome||nomeRelatorio}
  function chaveLinha(l:Linha){return JSON.stringify([l.data,destinoLinha(l)])}
  function adicionar(referencia?:Linha){
    if(!clienteId)return alert('Selecione o cliente.')
    const data=referencia?.data||(tipoPeriodo==='dia'&&periodo?periodo:tipoPeriodo==='mes'&&periodo?periodo+'-01':tipoPeriodo==='ano'&&periodo&&!hoje().startsWith(periodo+'-')?periodo+'-01-01':hoje())
    const destino=referencia?destinoLinha(referencia):cliente?.nome||nomeRelatorio
    const doServico=linhas.filter(l=>l.data===data&&destinoLinha(l)===destino)
    const comum=dataDiagnosticoComum(doServico)
    setLinhas(x=>[...x,{id:gerarIdTE('LIN'),data,cliente:nomeRelatorio,doadora:'',racaDoadora:'',touro:'',racaTouro:'',receptora:'',grauD7:'',estagioD7:'',ovario:'',grauCL:'',clCavitario:'',diagnostico:'',dataDiagnostico:comum.valor,destino:'Fresco',estoqueEmbriaoId:'',estoqueBaixado:false,clienteDestinoNome:destino,profissionalId:'',observacao:'',ordemOriginal:Math.max(-1,...x.map((l,i)=>l.ordemOriginal??i))+1,novaTransferencia:true}])
  }
  function excluir(id:string){setLinhas(x=>x.filter(l=>l.id!==id))}
  function ordenar(original:boolean){
    setLinhas(x=>[...x].sort((a,b)=>a.data.localeCompare(b.data)||(original?(a.ordemOriginal??0)-(b.ordemOriginal??0):compararReceptoras(a,b))))
  }
  function alterarDataGrupo(chave:string,valor:string){setLinhas(x=>x.map(l=>chaveLinha(l)===chave?{...l,dataDiagnostico:valor}:l))}
  function imprimir(){
    const fazenda=(nomeRelatorio||cliente?.propriedade||cliente?.nome||'Fazenda').replace(/[\\/:*?"<>|]/g,'-')
    const tituloAnterior=document.title
    document.title=fazenda+'_'+periodo.replace(/[^0-9-]/g,'-')+'_Transferencia'
    window.addEventListener('afterprint',()=>{document.title=tituloAnterior},{once:true});window.print()
  }
  const estoqueCliente=db.estoqueEmbrioes.filter(e=>e.clienteId===clienteId&&saldoTE(e,db.transferencias)>0)
  const doadorasCliente=db.doadoras.filter(d=>d.clienteId===clienteId||estoqueCliente.some(e=>e.doadoraId===d.id))
  const tourosCliente=db.touros.filter(t=>touroDoCliente(t,clienteId)||estoqueCliente.some(e=>e.touroId===t.id))
  function selecionarDoadora(l:Linha,v:string){
    const d=doadora(v)
    alterar(l.id,{doadoraId:v,doadora:d?.nome||'',racaDoadora:racaD(v),...(l.novaTransferencia?{estoqueEmbriaoId:'',origemProducaoId:''}:{})})
  }
  function selecionarTouro(l:Linha,v:string){
    const t=touro(v)
    alterar(l.id,{touroId:v,touro:t?.nome||'',racaTouro:racaT(v),...(l.novaTransferencia?{estoqueEmbriaoId:'',origemProducaoId:''}:{})})
  }
  function selecionarEstoque(l:Linha,v:string){
    const e=estoqueCliente.find(e=>e.id===v)
    alterar(l.id,e?{estoqueEmbriaoId:e.id,doadoraId:e.doadoraId,doadora:doadora(e.doadoraId)?.nome||'',racaDoadora:racaD(e.doadoraId),touroId:e.touroId,touro:touro(e.touroId)?.nome||'',racaTouro:racaT(e.touroId),origemProducaoId:e.origemProducaoId,destino:e.tipo}:{estoqueEmbriaoId:'',origemProducaoId:''})
  }
  function selecionarProducao(l:Linha,v:string){
    const p=db.producoes.find(p=>p.id===v&&p.clienteId===clienteId&&p.data===l.data)
    alterar(l.id,p?{origemProducaoId:p.id,doadoraId:p.doadoraId,doadora:doadora(p.doadoraId)?.nome||'',racaDoadora:racaD(p.doadoraId),touroId:p.touroId,touro:touro(p.touroId||'')?.nome||'',racaTouro:racaT(p.touroId||'')}:{origemProducaoId:''})
  }
  function salvarRelatorio(){
    if(!clienteId||!periodo)return alert('Selecione o cliente e período.')
    const novas=linhas.filter(l=>l.novaTransferencia&&!l.transferenciaId&&!l.estoqueBaixado)
    let banco=db,linhasSalvas=[...linhas]
    if(novas.length){
      // Só linhas novas explícitas registram transferências reais; as antigas continuam como cópias editáveis do relatório.
      if(!confirm('Além de salvar o relatório, registrar '+novas.length+' nova(s) transferência(s) no módulo e aplicar as baixas de estoque?'))return
      for(const l of novas){
        if(!bate(l.data)){setErro('A data da nova transferência precisa estar dentro do período do relatório.');return}
        const servico=linhas.filter(x=>chaveLinha(x)===chaveLinha(l))
        if(dataDiagnosticoComum(servico).mista){setErro('Defina uma data de diagnóstico comum para o serviço de '+br(l.data)+' antes de registrar novas linhas.');return}
      }
      const descartes:Record<string,number>={}
      const ids=[...new Set(novas.filter(l=>l.destino==='VT').map(l=>l.estoqueEmbriaoId||''))]
      for(const id of ids){
        const e=db.estoqueEmbrioes.find(x=>x.id===id&&x.clienteId===clienteId)
        if(e&&!e.opsAquecidaEm){
          const r=prompt('Aquecimento OPS '+e.opsId+' — '+e.quantidade+' embrião(ões). Quantos descartados?','0')
          if(r===null)return
          descartes[id]=r.trim()?Number(r):NaN
        }
      }
      const items:Transferencia[]=novas.map(l=>({id:gerarIdTE('TE'),data:l.data,clienteId,clienteDestinoNome:destinoLinha(l),doadoraId:l.doadoraId||'',touroId:l.touroId||'',origemProducaoId:l.origemProducaoId||'',estoqueEmbriaoId:l.estoqueEmbriaoId||'',usarDoadoraOutroProdutor:doadora(l.doadoraId||'')?.clienteId!==clienteId,receptora:l.receptora,embriãoEstagio:l.estagioD7 as Transferencia['embriãoEstagio'],embriãoGrau:l.grauD7 as Transferencia['embriãoGrau'],ovarioCL:(l.ovario+l.grauCL) as Transferencia['ovarioCL'],destino:l.destino||'Fresco',diagnostico:l.diagnostico,dataDiagnostico:l.dataDiagnostico,profissionalId:l.profissionalId||'',obs:l.observacao||''}))
      const resultado=registrarTransferenciasLote(db,items,descartes)
      if(resultado.erro){setErro(resultado.erro);return}
      banco=resultado.banco!
      // A data de diagnóstico das novas linhas também é compartilhada pelas transferências do mesmo serviço.
      const datas=new Map(resultado.registradas!.map(t=>[chaveServicoTE(banco,t),t.dataDiagnostico||'']))
      banco={...banco,transferencias:banco.transferencias.map(t=>datas.has(chaveServicoTE(banco,t))?{...t,dataDiagnostico:datas.get(chaveServicoTE(banco,t))}:t)}
      const porLinha=new Map(novas.map((l,i)=>[l.id,resultado.registradas![i]]))
      const reutilizadas=new Set(resultado.registradas!.map(t=>t.id))
      linhasSalvas=linhas.filter(l=>porLinha.has(l.id)||!l.transferenciaId||!reutilizadas.has(l.transferenciaId)).map(l=>{const t=porLinha.get(l.id);return t?{...l,transferenciaId:t.id,estoqueBaixado:t.destino==='DT'||t.destino==='VT',novaTransferencia:false}:l})
    }
    const rid=relatorioId||gerarIdTE('RELTE')
    const salvo:RelatorioTransferenciaEditavelSalvo={id:rid,criadoEm:new Date().toISOString(),clienteId,nomeRelatorio,tipoPeriodo,periodo,obs,linhas:linhasSalvas}
    const atuais=banco.relatoriosTransferenciaEditaveis||[]
    const rels=relatorioId?atuais.map(r=>r.id===rid?salvo:r):[...atuais,salvo]
    onChange({...banco,relatoriosTransferenciaEditaveis:rels})
    setLinhas(linhasSalvas);setRelatorioId(rid);setErro('');alert('Relatório salvo.')
  }
  function abrirSalvo(r:RelatorioTransferenciaEditavelSalvo){
    if(linhas.some(l=>l.novaTransferencia)&&!confirm('Descartar as novas linhas ainda não registradas e abrir o relatório salvo?'))return
    setRelatorioId(r.id);setClienteId(r.clienteId);setNomeRelatorio(r.nomeRelatorio);setTipoPeriodo(r.tipoPeriodo);setPeriodo(r.periodo);setObs(r.obs||'')
    const pos=new Map(db.transferencias.map((t,i)=>[t.id,i]))
    setLinhas(r.linhas.map((l,i)=>{
      const t=db.transferencias.find(t=>t.id===l.transferenciaId)
      return {...l,diagnostico:normalizarDiagnostico(l.diagnostico),ordemOriginal:l.ordemOriginal??(t?pos.get(t.id)??i:db.transferencias.length+i),doadoraId:l.doadoraId||t?.doadoraId,touroId:l.touroId||t?.touroId,clienteDestinoNome:l.clienteDestinoNome||(t?nomeDestinoTE(db,t):r.nomeRelatorio),profissionalId:l.profissionalId??t?.profissionalId??'',observacao:l.observacao??observacaoTransferencia(t?.obs)}
    }))
    setMontado(true);setErro('')
  }
  function excluirSalvo(rid:string){
    if(!confirm('Excluir este relatório salvo? Transferências registradas e baixas de estoque não serão revertidas.'))return
    onChange({...db,relatoriosTransferenciaEditaveis:(db.relatoriosTransferenciaEditaveis||[]).filter(r=>r.id!==rid)})
    if(relatorioId===rid){setRelatorioId('');setMontado(false)}
  }

  function texto(l:Linha,campo:keyof Linha,label:string,tipo='text'){
    return <input aria-label={label} type={tipo} value={String(l[campo]||'')} onChange={e=>alterar(l.id,{[campo]:e.target.value})}/>
  }
  function select(l:Linha,campo:keyof Linha,label:string,opcoes:readonly string[],placeholder='—'){
    const valor=String(l[campo]||'')
    return <><select className="te-screen-input" aria-label={label} value={valor} onChange={e=>alterar(l.id,{[campo]:e.target.value})}><option value="">{placeholder}</option>{valor&&!opcoes.includes(valor)&&<option>{valor}</option>}{opcoes.map(v=><option key={v}>{v}</option>)}</select><span className="te-print-value">{valor||''}</span></>
  }
  const grupos=new Map<string,Linha[]>()
  for(const l of linhas){const chave=chaveLinha(l);grupos.set(chave,[...(grupos.get(chave)||[]),l])}

  if(editarNovo)return <section className="panel transfer-date-design"><NovaTransferenciaPlanilha db={db} clienteInicial={clienteId} dataInicial={tipoPeriodo==='dia'?periodo:undefined} onCancelar={()=>setEditarNovo(false)} onSalvar={(banco,itens)=>{
    onChange(banco);setEditarNovo(false);alert(itens.length+' transferência(s) registrada(s). O estoque já foi atualizado quando aplicável.')
    // Reabra a prévia após o lançamento para não substituir edições de um relatório salvo.
    if(montado)setLinhas(x=>{
      const ja=new Set(x.map(l=>l.transferenciaId))
      const atualizados=x.map(l=>{const registrada=itens.find(t=>t.id===l.transferenciaId);if(registrada)return {...linhaDaTE(registrada,l.ordemOriginal??0,banco),id:l.id};const t=banco.transferencias.find(t=>t.id===l.transferenciaId);return t&&itens.some(i=>chaveServicoTE(banco,i)===chaveServicoTE(banco,t))?{...l,dataDiagnostico:t.dataDiagnostico||''}:l})
      return [...atualizados,...itens.filter(t=>t.clienteId===clienteId&&bate(t.data)&&!ja.has(t.id)).map((t,i)=>linhaDaTE(t,x.length+i,banco))]
    })
  }}/></section>

  return <section className="editable-transfer-report transfer-date-design">
    <div className="panel no-print"><div className="panel-head"><div><h2>Relatório Transferência Editável</h2><p>Monte a prévia, revise, salve e gere o PDF.</p></div><button type="button" className="btn primary" onClick={()=>setEditarNovo(true)}>Nova transferência (planilha)</button></div>
      <div className="editable-report-filter">
        <label><span>Cliente usado para localizar as transferências</span><SelecaoTransferencia value={clienteId} onChange={selecionarCliente} options={db.clientes.map(c=>({value:c.id,label:c.nome,search:[c.propriedade,c.municipio,c.cpf].join(' ')}))} placeholder="Digite o nome do cliente"/></label>
        <label><span>Nome do cliente no relatório</span><input value={nomeRelatorio} onChange={e=>setNomeRelatorio(e.target.value)}/></label>
        <label><span>Período</span><select value={tipoPeriodo} onChange={e=>mudaTipo(e.target.value as Periodo)}><option value="dia">Dia</option><option value="mes">Mês</option><option value="ano">Ano</option></select></label>
        <label><span>{tipoPeriodo==='dia'?'Data':tipoPeriodo==='mes'?'Mês':'Ano'}</span>{tipoPeriodo==='dia'?<ClearableDateInput type="date" value={periodo} onChange={e=>setPeriodo(e.target.value)}/>:tipoPeriodo==='mes'?<ClearableDateInput type="month" value={periodo} onChange={e=>setPeriodo(e.target.value)}/>:<input type="number" min="2000" max="2100" value={periodo} onChange={e=>setPeriodo(e.target.value)}/>}</label>
        <label className="editable-report-obs"><span>Observação geral do relatório</span><textarea value={obs} onChange={e=>setObs(e.target.value)} placeholder="Observação opcional"/></label>
      </div><button className="btn primary" onClick={montar}>Montar prévia</button>
      {!!(db.relatoriosTransferenciaEditaveis||[]).length&&<div className="saved-report-list"><strong>Relatórios salvos</strong>{[...(db.relatoriosTransferenciaEditaveis||[])].sort((a,b)=>b.criadoEm.localeCompare(a.criadoEm)).map(r=><div className="saved-report-item" key={r.id}><div><b>{r.nomeRelatorio}</b><br/><small>{r.periodo} • {r.linhas.length} linha(s) • salvo em {new Date(r.criadoEm).toLocaleString('pt-BR')}</small></div><div className="actions"><button className="btn small" onClick={()=>abrirSalvo(r)}>Abrir</button><button className="btn small danger" onClick={()=>excluirSalvo(r.id)}>Excluir</button></div></div>)}</div>}
    </div>

    {montado&&<div className="panel editable-preview"><div className="editable-preview-head no-print"><div><h3>Prévia editável</h3><span>{linhas.length} transferência(s)</span></div><div className="actions"><button className="btn" onClick={()=>ordenar(false)}>↑ Ordenar receptoras</button><button className="btn" onClick={()=>ordenar(true)}>Ordem inicial das doadoras</button><button className="btn" onClick={()=>adicionar(linhas[0])}>+ Adicionar linha</button><button className="btn primary" onClick={salvarRelatorio}>Salvar relatório</button><button className="btn primary" onClick={imprimir}>Gerar PDF / Imprimir</button></div></div>
      <div className="note-box no-print">A edição de linhas existentes altera apenas o relatório. Linhas novas são registradas no módulo de transferências e baixam o estoque, se necessário, somente após confirmação. Use a data de diagnóstico no cabeçalho de cada serviço.</div>
      {erro&&<div className="te-erro no-print" role="alert">{erro}</div>}
      <div className="editable-transfer-sheet">
        <div className="editable-print-head"><div className="editable-company-brand">{empresa?.logoDataUrl&&<img src={empresa.logoDataUrl} alt="Logo da empresa"/>}<strong>{nomeEmpresa}</strong></div><span>RELATÓRIO DE TRANSFERÊNCIA DE EMBRIÕES</span><small>Cliente: {nomeRelatorio||'—'} • Período: {periodo}</small></div>
        {[...grupos.entries()].map(([chave,itens])=>{
          const primeiro=itens[0],comum=dataDiagnosticoComum(itens)
          return <div key={chave} className="te-relatorio-servico">
            <div className="te-data-servico no-print"><strong>Serviço: {br(primeiro.data)} — {destinoLinha(primeiro)}</strong><label className="field"><span>Data de diagnóstico (todo o serviço)</span><ClearableDateInput value={comum.valor} onChange={e=>alterarDataGrupo(chave,e.target.value)}/></label>{comum.mista&&<div><small>Datas diferentes. Escolha uma data ou limpe todas.</small><button type="button" className="btn small" onClick={()=>alterarDataGrupo(chave,'')}>Limpar data de todas</button></div>}<button className="btn small" onClick={()=>adicionar(primeiro)}>+ Linha neste serviço</button></div>
            <div className="te-print-value te-relatorio-print-head">Serviço: {br(primeiro.data)} — {destinoLinha(primeiro)} • Data do diagnóstico: {comum.mista?[...new Set(itens.map(t=>br(t.dataDiagnostico)))].join(', '):br(comum.valor)}</div>
            <div className="editable-table-wrap te-edicao-wrap"><table className="editable-report-table te-edicao-tabela te-report-table"><thead><tr><th>Receptora</th><th>Doadora</th><th>Raça D.</th><th>Touro</th><th>Raça T.</th><th>Estágio</th><th>Grau D7</th><th>Ovário</th><th>CL</th><th>CL cavitário</th><th>Embrião</th><th>DG</th><th>Profissional</th><th>Observações</th><th className="no-print">Origem / estoque</th><th className="no-print">Ações</th></tr></thead><tbody>
            {itens.map(l=>{
              const novo=!!l.novaTransferencia&&!l.transferenciaId&&!l.estoqueBaixado
              const ds=[...doadorasCliente]
              const ts=[...tourosCliente]
              const d=doadora(l.doadoraId||''),t=touro(l.touroId||'')
              if(d&&!ds.some(x=>x.id===d.id))ds.push(d)
              if(t&&!ts.some(x=>x.id===t.id))ts.push(t)
              const lotes=estoqueCliente.filter(e=>e.tipo===l.destino&&(!l.doadoraId||e.doadoraId===l.doadoraId)&&(!l.touroId||e.touroId===l.touroId))
              const producoes=db.producoes.filter(p=>p.clienteId===clienteId&&p.data===l.data&&Number(p.transferidosFresco)>0&&(!l.doadoraId||l.doadoraId===p.doadoraId)&&(!l.touroId||l.touroId===p.touroId))
              return <tr key={l.id}>
                <td>{texto(l,'receptora','Receptora')}</td>
                <td><div className="te-screen-input">{novo||l.doadoraId?<SelecaoTransferencia value={l.doadoraId||''} onChange={v=>selecionarDoadora(l,v)} options={ds.map(d=>({value:d.id,label:d.nome+(d.clienteId!==clienteId?' — '+(db.clientes.find(c=>c.id===d.clienteId)?.nome||'Outro produtor'):''),search:d.registro}))} placeholder="Digite a doadora"/>:texto(l,'doadora','Doadora')}</div><span className="te-print-value">{l.doadora}</span></td>
                <td>{texto(l,'racaDoadora','Raça doadora')}</td>
                <td><div className="te-screen-input">{novo||l.touroId?<SelecaoTransferencia value={l.touroId||''} onChange={v=>selecionarTouro(l,v)} options={ts.map(t=>({value:t.id,label:t.nome,search:[t.registro,t.codigo].join(' ')}))} placeholder="Digite o touro"/>:texto(l,'touro','Touro')}</div><span className="te-print-value">{l.touro}</span></td>
                <td>{texto(l,'racaTouro','Raça touro')}</td><td>{select(l,'estagioD7','Estágio',ESTAGIOS)}</td><td>{select(l,'grauD7','Grau D7',GRAUS)}</td><td>{select(l,'ovario','Ovário',['OE','OD'])}</td><td>{select(l,'grauCL','Grau CL',['1','2','3'])}</td><td>{select(l,'clCavitario','CL cavitário',['Sim','Não'])}</td>
                <td><select className="te-screen-input" aria-label="Tipo embrião" value={l.destino||'Fresco'} onChange={e=>alterar(l.id,{destino:e.target.value as Linha['destino'],...(novo?{estoqueEmbriaoId:'',origemProducaoId:''}:{})})}><option value="Fresco">FRESCO</option><option>DT</option><option>VT</option></select><span className="te-print-value">{l.destino==='Fresco'?'FRESCO':l.destino}</span></td>
                <td>{select(l,'diagnostico','Diagnóstico',DIAGNOSTICOS,'Pendente')}</td>
                <td><select className="te-screen-input" aria-label="Profissional" value={l.profissionalId||''} onChange={e=>alterar(l.id,{profissionalId:e.target.value})}><option value="">—</option>{db.profissionais.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select><span className="te-print-value">{db.profissionais.find(p=>p.id===l.profissionalId)?.nome||''}</span></td><td>{texto(l,'observacao','Observações')}</td>
                <td className="no-print">{novo?(l.destino==='DT'||l.destino==='VT'?<SelecaoTransferencia value={l.estoqueEmbriaoId||''} onChange={v=>selecionarEstoque(l,v)} options={lotes.map(e=>({value:e.id,label:rotuloEstoqueTE(db,e)}))} placeholder="Lote ou OPS"/>:<SelecaoTransferencia value={l.origemProducaoId||''} onChange={v=>selecionarProducao(l,v)} options={producoes.map(p=>({value:p.id,label:(doadora(p.doadoraId)?.nome||'—')+' × '+(touro(p.touroId||'')?.nome||'—')+' — ordem '+(p.ordem??'—')}))} placeholder="Produção ou manual"/>):l.estoqueBaixado?'Já baixado':l.transferenciaId?'Vinculado':'Somente relatório'}</td>
                <td className="no-print"><button className="btn small danger" onClick={()=>excluir(l.id)}>Excluir linha</button>{novo&&<><small>Nova transferência</small><label className="field"><span>Data da TE</span><ClearableDateInput value={l.data} onChange={e=>alterar(l.id,{data:e.target.value,origemProducaoId:'',dataDiagnostico:dataDiagnosticoComum(linhas.filter(y=>y.id!==l.id&&y.data===e.target.value&&destinoLinha(y)===destinoLinha(l))).valor})}/></label></>}</td>
              </tr>
            })}</tbody></table></div>
          </div>
        })}
        {!linhas.length&&<p className="no-print">Nenhuma transferência nesse período. Adicione uma linha para registrar um novo serviço.</p>}
        {obs&&<div className="editable-print-note"><b>Observação:</b> {obs}</div>}
        <div className="editable-print-footer">{nomeEmpresa}{empresa?.cnpj&&<> • CNPJ {empresa.cnpj}</>} • {enderecoEmpresa}{empresa?.telefone&&<> • {empresa.telefone}</>}{empresa?.email&&<> • {empresa.email}</>}</div>
      </div>
    </div>}
  </section>
}
