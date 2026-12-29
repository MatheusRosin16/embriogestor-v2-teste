import { useEffect, useState } from 'react'
import type { BancoEmbrioGestor, LinhaRelatorioTransferenciaEditavel, RelatorioTransferenciaEditavelSalvo, Transferencia } from '../types/domain'
import { ClearableDateInput } from '../components/ClearableDateInput'
import { SelecaoTransferencia } from '../components/SelecaoTransferencia'
import { compararReceptoras, ESTAGIOS, GRAUS, OVARIOS, DIAGNOSTICOS, normalizarDiagnostico, observacaoTransferencia } from '../services/transferenciasEdicao'
import { chaveServicoTE, dataDiagnosticoComum, gerarIdTE, nomeDestinoTE, registrarTransferenciasLote, rotuloEstoqueTE, saldoTE } from '../services/transferenciasLote'
import { touroDoCliente } from '../services/tourosClientes'
import { NovaTransferenciaPlanilha } from './NovaTransferenciaPlanilha'
import { linhaSomenteRelatorio, novaLinhaRelatorio, novaTransferenciaOperacional, repetirLinhaRelatorio, validarLinhasCampo } from '../services/relatoriosCampo'
import { handleEnterFlow } from '../components/EnterFlow'
import './Transferencias.css'
import './RelatorioTransferenciaEditavel.css'

type Periodo='dia'|'mes'|'ano'
type Linha=LinhaRelatorioTransferenciaEditavel
const hoje=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
const norm=(v:unknown)=>String(v||'')
const br=(data?:string)=>data?data.split('-').reverse().join('/'):'—'

export function RelatorioTransferenciaEditavel({db,onChange,onPendenciasChange}:{db:BancoEmbrioGestor;onChange:(db:BancoEmbrioGestor)=>void;onPendenciasChange?:(pendente:boolean)=>void}){
  const[clienteId,setClienteId]=useState('')
  const[nomeRelatorio,setNomeRelatorio]=useState('')
  const[tipoPeriodo,setTipoPeriodo]=useState<Periodo>('ano')
  const[periodo,setPeriodo]=useState(String(new Date().getFullYear()))
  const[obs,setObs]=useState('')
  const[linhas,setLinhas]=useState<Linha[]>([])
  const[montado,setMontado]=useState(false)
  const[relatorioId,setRelatorioId]=useState('')
  const[editarNovo,setEditarNovo]=useState(false)
  const[erro,setErro]=useState('')
  const[alterado,setAlterado]=useState(false)
  const[camposExtras,setCamposExtras]=useState(false)
  const pendente=editarNovo||alterado||linhas.some(novaTransferenciaOperacional)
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
  function mudaTipo(v:Periodo){if(montado)setAlterado(true);setTipoPeriodo(v);const h=hoje();setPeriodo(v==='dia'?h:v==='mes'?h.slice(0,7):h.slice(0,4))}
  function selecionarCliente(x:string){
    if(x===clienteId)return
    if(montado&&!confirm('Trocar o cliente e fechar a prévia atual?'))return
    setClienteId(x)
    // Nome livre não é o valor do seletor de cadastro.
    if(!nomeRelatorio.trim()||nomeRelatorio===cliente?.nome)setNomeRelatorio(db.clientes.find(c=>c.id===x)?.nome||'')
    setMontado(false);setLinhas([]);setRelatorioId('');setAlterado(false);setErro('')
  }
  function alterarNome(nome:string){
    const anterior=nomeRelatorio.trim()
    setNomeRelatorio(nome)
    if(montado){
      setAlterado(true)
      // Renomear destino padrão somente nas linhas livres, preservando TEs vinculadas.
      setLinhas(x=>x.map(l=>linhaSomenteRelatorio(l)?{
        ...l,cliente:nome,
        clienteDestinoNome:!l.clienteDestinoNome||l.clienteDestinoNome===anterior||l.clienteDestinoNome===cliente?.nome?nome.trim():l.clienteDestinoNome
      }:l))
    }
  }

  function linhaDaTE(t:Transferencia,i:number,base:BancoEmbrioGestor=db):Linha{
    return {id:gerarIdTE('LIN'),transferenciaId:t.id,data:t.data,cliente:nomeRelatorio||cliente?.nome||'',doadoraId:t.doadoraId,touroId:t.touroId,origemProducaoId:t.origemProducaoId,clienteDestinoNome:nomeDestinoTE(base,t),doadora:doadora(t.doadoraId)?.nome||'',racaDoadora:racaD(t.doadoraId),touro:touro(t.touroId)?.nome||'',racaTouro:racaT(t.touroId),receptora:norm(t.receptora),grauD7:norm(t.embriãoGrau),estagioD7:norm(t.embriãoEstagio),ovario:norm(t.ovarioCL).slice(0,2),grauCL:norm(t.ovarioCL).slice(2),clCavitario:'',diagnostico:normalizarDiagnostico(t.diagnostico),dataDiagnostico:norm(t.dataDiagnostico),destino:t.destino||'Fresco',estoqueEmbriaoId:t.estoqueEmbriaoId||'',estoqueBaixado:!!t.id&&(t.destino==='DT'||t.destino==='VT'),profissionalId:t.profissionalId||'',observacao:observacaoTransferencia(t.obs),ordemOriginal:i,novaTransferencia:false}
  }
  function montar(){
    if(!cliente||!periodo)return alert('Selecione um cliente cadastrado e o período para localizar as transferências.')
    if(pendente&&!confirm('Descartar as alterações ainda não salvas e montar outra prévia?'))return
    const itens=db.transferencias.filter(t=>t.clienteId===clienteId&&bate(t.data)).sort((a,b)=>a.data.localeCompare(b.data))
    setLinhas(itens.map((t,i)=>linhaDaTE(t,i)))
    setRelatorioId('');setMontado(true);setErro('');setAlterado(false)
  }
  function alterar(id:string,patch:Partial<Linha>){setAlterado(true);setErro('');setLinhas(x=>x.map(l=>l.id===id?{...l,...patch}:l))}
  function destinoLinha(l:Linha){return l.clienteDestinoNome||db.transferencias.find(t=>t.id===l.transferenciaId)?.clienteDestinoNome||(linhaSomenteRelatorio(l)?nomeRelatorio.trim():cliente?.nome)||nomeRelatorio.trim()}
  function chaveLinha(l:Linha){return JSON.stringify([l.data,destinoLinha(l)])}
  function dataInicialLinha(){
    const h=hoje()
    return bate(h)?h:(tipoPeriodo==='dia'?periodo:tipoPeriodo==='mes'?periodo+'-01':periodo+'-01-01')
  }
  function adicionar(referencia?:Linha,livre=false){
    if(!nomeRelatorio.trim()||!periodo)return alert('Informe o nome e o período.')
    if(!livre&&!cliente)return alert('Selecione um cliente cadastrado para registrar transferências no sistema.')
    const data=referencia?.data||dataInicialLinha()
    const destino=referencia?destinoLinha(referencia):(livre?nomeRelatorio.trim():cliente?.nome||nomeRelatorio.trim())
    const doServico=linhas.filter(l=>l.data===data&&destinoLinha(l)===destino)
    const comum=dataDiagnosticoComum(doServico)
    const profissionais=[...new Set(doServico.map(l=>l.profissionalId||''))]
    setLinhas(x=>[...x,{...novaLinhaRelatorio({id:gerarIdTE('LIN'),data,cliente:nomeRelatorio,destino,dataDiagnostico:comum.valor,ordem:Math.max(-1,...x.map((l,i)=>l.ordemOriginal??i))+1,livre}),profissionalId:profissionais.length===1?profissionais[0]:''}])
    setAlterado(true);setErro('')
  }
  function novoCampo(){
    if(!nomeRelatorio.trim()||!periodo)return alert('Informe o nome e o período.')
    if(pendente&&!confirm('Descartar as alterações ainda não salvas e iniciar um relatório de campo?'))return
    const data=dataInicialLinha()
    setLinhas([novaLinhaRelatorio({id:gerarIdTE('LIN'),data,cliente:nomeRelatorio,destino:nomeRelatorio.trim(),dataDiagnostico:'',ordem:0,livre:true})])
    setAlterado(true);setMontado(true);setRelatorioId('');setObs('');setErro('')
  }
  function converterEmLivre(l:Linha){
    if(!novaTransferenciaOperacional(l))return
    alterar(l.id,{novaTransferencia:false,transferenciaId:undefined,doadoraId:undefined,touroId:undefined,origemProducaoId:undefined,estoqueEmbriaoId:'',estoqueBaixado:false})
  }
  function repetir(l:Linha){
    setAlterado(true);setErro('')
    setLinhas(x=>[...x,repetirLinhaRelatorio(l,gerarIdTE('LIN'),Math.max(-1,...x.map((y,i)=>y.ordemOriginal??i))+1)])
  }
  function excluir(id:string){setAlterado(true);setLinhas(x=>x.filter(l=>l.id!==id))}
  function ordenar(original:boolean){
    setAlterado(true)
    setLinhas(x=>[...x].sort((a,b)=>a.data.localeCompare(b.data)||(original?(a.ordemOriginal??0)-(b.ordemOriginal??0):compararReceptoras(a,b))))
  }
  function alterarDataGrupo(chave:string,valor:string){setAlterado(true);setLinhas(x=>x.map(l=>chaveLinha(l)===chave?{...l,dataDiagnostico:valor}:l))}
  function alterarProfissionalGrupo(chave:string,valor:string){setAlterado(true);setLinhas(x=>x.map(l=>chaveLinha(l)===chave?{...l,profissionalId:valor}:l))}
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
    const nome=nomeRelatorio.trim()
    if(!nome||!periodo)return alert('Informe o nome e o período.')
    if(!cliente&&linhas.some(l=>!linhaSomenteRelatorio(l))){setErro('Selecione um cliente cadastrado para salvar linhas vinculadas.');return}
    if(clienteId&&!cliente){setErro('O cliente vinculado não foi localizado. Selecione um cliente válido.');return}
    const anteriores=(db.relatoriosTransferenciaEditaveis||[]).find(r=>r.id===relatorioId)?.linhas||[]
    const erroCampo=validarLinhasCampo(linhas,bate,anteriores)
    if(erroCampo){setErro(erroCampo);return}
    const novas=linhas.filter(novaTransferenciaOperacional)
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
    const salvo:RelatorioTransferenciaEditavelSalvo={id:rid,criadoEm:new Date().toISOString(),clienteId:cliente?.id||'',nomeRelatorio:nome,tipoPeriodo,periodo,obs,linhas:linhasSalvas}
    const atuais=banco.relatoriosTransferenciaEditaveis||[]
    const rels=relatorioId?atuais.map(r=>r.id===rid?salvo:r):[...atuais,salvo]
    onChange({...banco,relatoriosTransferenciaEditaveis:rels})
    setLinhas(linhasSalvas);setRelatorioId(rid);setErro('');setAlterado(false);alert(cliente?'Relatório salvo no histórico do cliente.':'Relatório de campo salvo por nome e data.')
  }
  function abrirSalvo(r:RelatorioTransferenciaEditavelSalvo){
    if(pendente&&!confirm('Descartar as alterações ainda não salvas e abrir o relatório salvo?'))return
    setRelatorioId(r.id);setClienteId(r.clienteId);setNomeRelatorio(r.nomeRelatorio);setTipoPeriodo(r.tipoPeriodo);setPeriodo(r.periodo);setObs(r.obs||'')
    const pos=new Map(db.transferencias.map((t,i)=>[t.id,i]))
    setLinhas(r.linhas.map((l,i)=>{
      const t=db.transferencias.find(t=>t.id===l.transferenciaId)
      return {...l,diagnostico:normalizarDiagnostico(l.diagnostico),ordemOriginal:l.ordemOriginal??(t?pos.get(t.id)??i:db.transferencias.length+i),doadoraId:l.doadoraId||t?.doadoraId,touroId:l.touroId||t?.touroId,clienteDestinoNome:l.clienteDestinoNome||(t?nomeDestinoTE(db,t):r.nomeRelatorio),profissionalId:l.profissionalId??t?.profissionalId??'',observacao:l.observacao??observacaoTransferencia(t?.obs)}
    }))
    setMontado(true);setErro('');setAlterado(false)
  }
  function excluirSalvo(rid:string){
    if(!confirm('Excluir este relatório salvo? Transferências registradas e baixas de estoque não serão revertidas.'))return
    onChange({...db,relatoriosTransferenciaEditaveis:(db.relatoriosTransferenciaEditaveis||[]).filter(r=>r.id!==rid)})
    if(relatorioId===rid){setRelatorioId('');setMontado(false);setLinhas([]);setAlterado(false)}
  }

  function texto(l:Linha,campo:keyof Linha,label:string,placeholder=label){
    const valor=String(l[campo]||'')
    return <><input className="te-screen-input" aria-label={label} placeholder={placeholder} type="text" value={valor} onChange={e=>alterar(l.id,{[campo]:e.target.value})}/><span className="te-print-value">{valor}</span></>
  }
  function select(l:Linha,campo:keyof Linha,label:string,opcoes:readonly string[],placeholder='—'){
    const valor=String(l[campo]||'')
    return <><select className="te-screen-input" aria-label={label} value={valor} onChange={e=>alterar(l.id,{[campo]:e.target.value})}><option value="">{placeholder}</option>{valor&&!opcoes.includes(valor)&&<option>{valor}</option>}{opcoes.map(v=><option key={v}>{v}</option>)}</select><span className="te-print-value">{valor||''}</span></>
  }
  function ovarioCL(l:Linha){
    const valor=(l.ovario||'')+(l.grauCL||'')
    return <><select className="te-screen-input" aria-label="Ovário + CL" value={valor} onChange={e=>{const v=e.target.value;alterar(l.id,{ovario:v.slice(0,2),grauCL:v.slice(2)})}}><option value="">—</option>{valor&&!OVARIOS.includes(valor as typeof OVARIOS[number])&&<option value={valor}>{valor}</option>}{OVARIOS.map(v=><option key={v}>{v}</option>)}</select><span className="te-print-value">{valor}</span></>
  }
  const grupos=new Map<string,Linha[]>()
  for(const l of linhas){const chave=chaveLinha(l);grupos.set(chave,[...(grupos.get(chave)||[]),l])}

  if(editarNovo)return <section className="panel transfer-date-design"><NovaTransferenciaPlanilha db={db} clienteInicial={clienteId} dataInicial={tipoPeriodo==='dia'?periodo:undefined} onCancelar={()=>setEditarNovo(false)} onSalvar={(banco,itens)=>{
    onChange(banco);setEditarNovo(false);alert(itens.length+' transferência(s) registrada(s). O estoque já foi atualizado quando aplicável.')
    // Reabra a prévia após o lançamento para não substituir edições de um relatório salvo.
    if(montado){setAlterado(true);setLinhas(x=>{
      const ja=new Set(x.map(l=>l.transferenciaId))
      const atualizados=x.map(l=>{const registrada=itens.find(t=>t.id===l.transferenciaId);if(registrada)return {...linhaDaTE(registrada,l.ordemOriginal??0,banco),id:l.id};const t=banco.transferencias.find(t=>t.id===l.transferenciaId);return t&&itens.some(i=>chaveServicoTE(banco,i)===chaveServicoTE(banco,t))?{...l,dataDiagnostico:t.dataDiagnostico||''}:l})
      return [...atualizados,...itens.filter(t=>t.clienteId===clienteId&&bate(t.data)&&!ja.has(t.id)).map((t,i)=>linhaDaTE(t,x.length+i,banco))]
    })}
  }}/></section>

  return <section className="editable-transfer-report transfer-date-design">
    <div className="panel no-print"><div className="panel-head"><div><h2>Relatório Transferência Editável</h2><p>Monte a prévia, revise, salve e gere o PDF.</p></div><div className="actions"><button type="button" className="btn" onClick={novoCampo}>Novo relatório de campo</button><button type="button" className="btn primary" onClick={()=>setEditarNovo(true)}>Nova transferência (planilha)</button></div></div>
      <div className="editable-report-filter">
        <label className="te-nome-livre"><span>Nome</span><input aria-label="Nome" type="text" name="nomeRelatorioCampo" autoComplete="off" autoCorrect="off" autoCapitalize="words" inputMode="text" placeholder="Digite qualquer nome" value={nomeRelatorio} onChange={e=>alterarNome(e.target.value)}/></label>
        <div className="te-cliente-vinculo"><label className="te-cliente-desktop"><span>Cliente cadastrado (opcional para relatório de campo)</span><SelecaoTransferencia value={clienteId} onChange={selecionarCliente} options={db.clientes.map(c=>({value:c.id,label:c.nome,search:[c.propriedade,c.municipio,c.cpf].join(' ')}))} placeholder="Localizar cliente cadastrado"/></label>
        <label className="te-cliente-mobile"><span>Cliente cadastrado (opcional para relatório de campo)</span><select aria-label="Cliente cadastrado" value={clienteId} onChange={e=>selecionarCliente(e.target.value)}><option value="">Sem vínculo — relatório de campo</option>{[...db.clientes].sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR')).map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select></label></div>
        <label><span>Período</span><select value={tipoPeriodo} onChange={e=>mudaTipo(e.target.value as Periodo)}><option value="dia">Dia</option><option value="mes">Mês</option><option value="ano">Ano</option></select></label>
        <label><span>{tipoPeriodo==='dia'?'Data':tipoPeriodo==='mes'?'Mês':'Ano'}</span>{tipoPeriodo==='dia'?<ClearableDateInput type="date" value={periodo} onChange={e=>{setPeriodo(e.target.value);if(montado)setAlterado(true)}}/>:tipoPeriodo==='mes'?<ClearableDateInput type="month" value={periodo} onChange={e=>{setPeriodo(e.target.value);if(montado)setAlterado(true)}}/>:<input type="number" min="2000" max="2100" value={periodo} onChange={e=>{setPeriodo(e.target.value);if(montado)setAlterado(true)}}/>}</label>
        <label className="editable-report-obs"><span>Observação geral do relatório</span><textarea value={obs} onChange={e=>{setObs(e.target.value);if(montado)setAlterado(true)}} placeholder="Observação opcional"/></label>
      </div><button className="btn primary" onClick={montar} disabled={!cliente}>Montar prévia</button>
      {!!(db.relatoriosTransferenciaEditaveis||[]).some(r=>!clienteId||r.clienteId===clienteId)&&<div className="saved-report-list"><strong>Relatórios salvos</strong>{(db.relatoriosTransferenciaEditaveis||[]).filter(r=>!clienteId||r.clienteId===clienteId).sort((a,b)=>b.criadoEm.localeCompare(a.criadoEm)).map(r=><div className="saved-report-item" key={r.id}><div><b>{r.nomeRelatorio}</b><br/><small>{r.periodo} • {r.linhas.length} linha(s) • salvo em {new Date(r.criadoEm).toLocaleString('pt-BR')}</small></div><div className="actions"><button className="btn small" onClick={()=>abrirSalvo(r)}>Abrir</button><button className="btn small danger" onClick={()=>excluirSalvo(r.id)}>Excluir</button></div></div>)}</div>}
    </div>

    {montado&&<div className="panel editable-preview"><div className="editable-preview-head no-print"><div><h3>Prévia editável</h3><span>{linhas.length} transferência(s)</span></div><div className="actions"><button className="btn" onClick={()=>ordenar(false)}>↑ Ordenar receptoras</button><button className="btn" onClick={()=>ordenar(true)}>Ordem inicial</button><button className="btn" disabled={!cliente} onClick={()=>adicionar(linhas[0])}>+ Linha vinculada</button><button className="btn" onClick={()=>adicionar(linhas[0],true)}>+ Acasalamento livre</button><button type="button" className="btn" aria-pressed={camposExtras} onClick={()=>setCamposExtras(v=>!v)}>{camposExtras?"Ocultar campos adicionais":"Campos adicionais"}</button><button className="btn primary" onClick={salvarRelatorio}>Salvar relatório</button><button className="btn primary" onClick={imprimir}>Gerar PDF / Imprimir</button></div></div>
      <div className="note-box no-print">Acasalamento livre: digite doadora e touro sem cadastro, apenas para o relatório de campo (sem baixa de estoque). Linha vinculada: registra a transferência no sistema após confirmação. A edição de linhas existentes altera apenas o relatório.</div>
      {erro&&<div className="te-erro no-print" role="alert">{erro}</div>}
      <div className="editable-transfer-sheet">
        <div className="editable-print-head"><div className="editable-company-brand">{empresa?.logoDataUrl&&<img src={empresa.logoDataUrl} alt="Logo da empresa"/>}<strong>{nomeEmpresa}</strong></div><span>RELATÓRIO DE TRANSFERÊNCIA DE EMBRIÕES</span><small>Cliente: {nomeRelatorio||'—'} • Período: {periodo}</small></div>
        {[...grupos.entries()].map(([chave,itens])=>{
          const primeiro=itens[0],comum=dataDiagnosticoComum(itens),profissionais=[...new Set(itens.map(l=>l.profissionalId||''))]
          return <div key={chave} className="te-relatorio-servico">
            <div className="te-data-servico no-print"><strong>Serviço: {br(primeiro.data)} — {destinoLinha(primeiro)}</strong><label className="field"><span>Data de diagnóstico (todo o serviço)</span><ClearableDateInput value={comum.valor} onChange={e=>alterarDataGrupo(chave,e.target.value)}/></label>{comum.mista&&<div><small>Datas diferentes. Escolha uma data ou limpe todas.</small><button type="button" className="btn small" onClick={()=>alterarDataGrupo(chave,'')}>Limpar data de todas</button></div>}<label className="field te-profissional-servico"><span>Profissional do serviço</span><select aria-label="Profissional do serviço" value={profissionais.length===1?profissionais[0]:'__MISTOS__'} onChange={e=>alterarProfissionalGrupo(chave,e.target.value)}>{profissionais.length>1&&<option value="__MISTOS__" disabled>Profissionais diferentes</option>}<option value="">—</option>{db.profissionais.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></label><button className="btn small" disabled={!cliente} onClick={()=>adicionar(primeiro)}>+ Linha vinculada</button><button className="btn small" onClick={()=>adicionar(primeiro,true)}>+ Acasalamento livre</button></div>
            <div className="te-print-value te-relatorio-print-head">Serviço: {br(primeiro.data)} — {destinoLinha(primeiro)} • Data do diagnóstico: {comum.mista?[...new Set(itens.map(t=>br(t.dataDiagnostico)))].join(', '):br(comum.valor)}</div>
            <div className="editable-table-wrap te-edicao-wrap" data-enter-flow="true" onKeyDown={e=>{if(e.target instanceof HTMLInputElement&&e.target.type==='text'&&!e.target.closest('.te-selecao'))handleEnterFlow(e)}}><table className={'editable-report-table te-edicao-tabela te-report-table te-campo-compacta'+(camposExtras?' te-campo-extras-abertos':'')}><thead><tr><th>Receptora</th><th>Doadora</th><th>Touro</th><th>Embrião</th><th className="no-print">Origem / estoque</th><th>Estágio</th><th>Grau D7</th><th>Ovário + CL</th><th>DG</th><th>Profissional</th><th>Observações</th><th className="no-print">Ações</th><th className="te-campo-extra">Raça D.</th><th className="te-campo-extra">Raça T.</th><th className="te-campo-extra">CL cavitário</th></tr></thead><tbody>
            {itens.map(l=>{
              const novo=novaTransferenciaOperacional(l),livre=linhaSomenteRelatorio(l)
              const ds=[...doadorasCliente]
              const ts=[...tourosCliente]
              const d=doadora(l.doadoraId||''),t=touro(l.touroId||'')
              if(d&&!ds.some(x=>x.id===d.id))ds.push(d)
              if(t&&!ts.some(x=>x.id===t.id))ts.push(t)
              const lotes=estoqueCliente.filter(e=>e.tipo===l.destino&&(!l.doadoraId||e.doadoraId===l.doadoraId)&&(!l.touroId||e.touroId===l.touroId))
              const producoes=db.producoes.filter(p=>p.clienteId===clienteId&&p.data===l.data&&Number(p.transferidosFresco)>0&&(!l.doadoraId||l.doadoraId===p.doadoraId)&&(!l.touroId||l.touroId===p.touroId))
              return <tr key={l.id}>
                <td>{texto(l,'receptora','Receptora','Nº')}</td>
                <td><div className="te-screen-input">{!livre&&(novo||l.doadoraId)?<SelecaoTransferencia value={l.doadoraId||''} onChange={v=>selecionarDoadora(l,v)} options={ds.map(d=>({value:d.id,label:d.nome+(d.clienteId!==clienteId?' — '+(db.clientes.find(c=>c.id===d.clienteId)?.nome||'Outro produtor'):''),search:d.registro}))} placeholder="Digite a doadora"/>:texto(l,'doadora','Doadora','Digite a doadora')}</div><span className="te-print-value">{l.doadora}</span></td>
                <td><div className="te-screen-input">{!livre&&(novo||l.touroId)?<SelecaoTransferencia value={l.touroId||''} onChange={v=>selecionarTouro(l,v)} options={ts.map(t=>({value:t.id,label:t.nome,search:[t.registro,t.codigo].join(' ')}))} placeholder="Digite o touro"/>:texto(l,'touro','Touro','Digite o touro')}</div><span className="te-print-value">{l.touro}</span></td>
                <td><select className="te-screen-input" aria-label="Tipo embrião" value={l.destino||'Fresco'} onChange={e=>alterar(l.id,{destino:e.target.value as Linha['destino'],...(novo?{estoqueEmbriaoId:'',origemProducaoId:''}:{})})}><option value="Fresco">FRESCO</option><option>DT</option><option>VT</option></select><span className="te-print-value">{(l.destino||'Fresco')==='Fresco'?'FRESCO':l.destino}</span></td>
                <td className="no-print">{novo?(l.destino==='DT'||l.destino==='VT'?<SelecaoTransferencia value={l.estoqueEmbriaoId||''} onChange={v=>selecionarEstoque(l,v)} options={lotes.map(e=>({value:e.id,label:rotuloEstoqueTE(db,e)}))} placeholder="Lote ou OPS"/>:<SelecaoTransferencia value={l.origemProducaoId||''} onChange={v=>selecionarProducao(l,v)} options={producoes.map(p=>({value:p.id,label:(doadora(p.doadoraId)?.nome||'—')+' × '+(touro(p.touroId||'')?.nome||'—')+' — ordem '+(p.ordem??'—')}))} placeholder="Produção ou manual"/>):<span className="te-campo-origem">{l.estoqueBaixado?'Já baixado':l.transferenciaId?'Vinculado':'Livre — somente relatório'}</span>}</td>
                <td>{select(l,'estagioD7','Estágio',ESTAGIOS)}</td><td>{select(l,'grauD7','Grau D7',GRAUS)}</td><td>{ovarioCL(l)}</td>
                <td>{select(l,'diagnostico','Diagnóstico',DIAGNOSTICOS,'Pendente')}</td>
                <td><select className="te-screen-input" aria-label="Profissional" value={l.profissionalId||''} onChange={e=>alterar(l.id,{profissionalId:e.target.value})}><option value="">—</option>{db.profissionais.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select><span className="te-print-value">{db.profissionais.find(p=>p.id===l.profissionalId)?.nome||''}</span></td>
                <td>{texto(l,'observacao','Observações','Observação')}</td>
                <td className="no-print"><div className="te-campo-acoes"><button type="button" className="btn small" title={novo?'Repetir linha vinculada ainda não registrada':'Repetir acasalamento como linha livre, sem repetir baixa'} onClick={()=>repetir(l)}>Repetir</button><button type="button" className="btn small danger" onClick={()=>excluir(l.id)}>Excluir</button></div>{(novo||livre)&&<details className="te-campo-mais"><summary>Mais opções</summary>{novo&&<button type="button" className="btn small" onClick={()=>converterEmLivre(l)}>Usar acasalamento livre</button>}<label className="field"><span>Data da TE</span><ClearableDateInput value={l.data} onChange={e=>alterar(l.id,{data:e.target.value,origemProducaoId:'',dataDiagnostico:dataDiagnosticoComum(linhas.filter(y=>y.id!==l.id&&y.data===e.target.value&&destinoLinha(y)===destinoLinha(l))).valor})}/></label></details>}</td>
                <td className="te-campo-extra">{texto(l,'racaDoadora','Raça doadora','Raça')}</td><td className="te-campo-extra">{texto(l,'racaTouro','Raça touro','Raça')}</td><td className="te-campo-extra">{select(l,'clCavitario','CL cavitário',['Sim','Não'])}</td>
              </tr>
            })}</tbody></table></div>
          </div>
        })}
        {!linhas.length&&<p className="no-print">Nenhuma transferência nesse período. Adicione um acasalamento livre ou uma linha vinculada.</p>}
        {obs&&<div className="editable-print-note"><b>Observação:</b> {obs}</div>}
        <div className="editable-print-footer">{nomeEmpresa}{empresa?.cnpj&&<> • CNPJ {empresa.cnpj}</>} • {enderecoEmpresa}{empresa?.telefone&&<> • {empresa.telefone}</>}{empresa?.email&&<> • {empresa.email}</>}</div>
      </div>
    </div>}
  </section>
}
