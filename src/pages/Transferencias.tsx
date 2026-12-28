import { ClearableDateInput } from '../components/ClearableDateInput'
import { useEffect, useMemo, useState } from 'react'
import type { BancoEmbrioGestor, Transferencia, MovimentacaoItem } from '../types/domain'
import { Field, Modal, SearchBar, SearchableSelect } from '../components/CrudUI'
import { handleEnterFlow } from '../components/EnterFlow'
import { touroDoCliente } from '../services/tourosClientes'
import {
  aplicarEdicaoRapida, compararReceptoras, valorRapido, ESTAGIOS, GRAUS, OVARIOS, DIAGNOSTICOS, normalizarDiagnostico,
  type CampoRapido, type RascunhosTransferencia,
} from '../services/transferenciasEdicao'
import { NovaTransferenciaPlanilha } from './NovaTransferenciaPlanilha'
import { chaveServicoTE, dataDiagnosticoComum, nomeDestinoTE } from '../services/transferenciasLote'
import './Transferencias.css'

const id=(p:string)=>p+'_'+Date.now()+'_'+Math.random().toString(36).slice(2,6)
function nomeTipo(v?:string){
  if(v==='Fresco') return 'FRESCO'
  return v||'—'
}

export function Transferencias({
  db,
  onChange,
  filtroPeriodo,
  onPendenciasChange
}:{
  db:BancoEmbrioGestor
  onChange:(db:BancoEmbrioGestor)=>void
  filtroPeriodo?:{periodo:'ANO'|'MES'|'TODOS',ano:string,mes:string}
  onPendenciasChange?:(temPendencias:boolean)=>void
}){
  const[busca,setBusca]=useState('')
  const[edit,setEdit]=useState<Transferencia|null>(null)
  const[novaPlanilha,setNovaPlanilha]=useState<{clienteInicial?:string;dataInicial?:string;destinoInicial?:string}|null>(null)
  const[clienteAberto,setClienteAberto]=useState<string|null>(null)
  const[dataAberta,setDataAberta]=useState<string|null>(null)

  const [rascunhos,setRascunhos]=useState<RascunhosTransferencia>({})
  // Congela a ordem escolhida durante a digitação, para a linha não mudar de lugar.
  const [ordens,setOrdens]=useState<Record<string,string[]>>({})
  const [mensagem,setMensagem]=useState('')
  const pendencias=Object.keys(rascunhos).length

  useEffect(()=>{
    onPendenciasChange?.(pendencias>0||!!novaPlanilha)
    if(!pendencias&&!novaPlanilha)return
    const avisar=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''}
    window.addEventListener('beforeunload',avisar)
    return()=>window.removeEventListener('beforeunload',avisar)
  },[pendencias,novaPlanilha,onPendenciasChange])

  function alterarCampo<K extends CampoRapido>(t:Transferencia,campo:K,valor:NonNullable<Transferencia[K]>){
    setMensagem('')
    setRascunhos(anteriores=>{
      const original=anteriores[t.id]?.original||t
      const alteracoes={...anteriores[t.id]?.alteracoes}
      if(valor===valorRapido(original,campo))delete alteracoes[campo]
      else Object.assign(alteracoes,{[campo]:valor})
      const proximos={...anteriores}
      if(Object.keys(alteracoes).length)proximos[t.id]={original,alteracoes}
      else delete proximos[t.id]
      return proximos
    })
  }
  function linhaAtual(t:Transferencia){return {...t,...rascunhos[t.id]?.alteracoes}}
  function salvarTabela(){
    if(!pendencias)return
    // Não gravar uma data parcial se a nuvem acrescentou ou moveu linhas enquanto a sessão era editada.
    const datasPendentes=new Map<string,string>()
    for(const r of Object.values(rascunhos))if(r.alteracoes.dataDiagnostico!==undefined)datasPendentes.set(chaveServicoTE(db,r.original),r.alteracoes.dataDiagnostico)
    for(const t of db.transferencias){
      const valor=datasPendentes.get(chaveServicoTE(db,t))
      if(valor!==undefined&&(linhaAtual(t).dataDiagnostico||'')!==valor){
        alert('O serviço mudou durante a edição. Selecione novamente a data de diagnóstico comum e salve.')
        return
      }
    }
    const resultado=aplicarEdicaoRapida(db.transferencias,rascunhos)
    if(resultado.erro){
      alert(resultado.erro+' Revise ou descarte as alterações pendentes antes de tentar novamente.')
      return
    }
    onChange({...db,transferencias:resultado.itens!})
    setRascunhos({});setMensagem('Alterações salvas.')
  }
  function descartarTabela(){
    if(!pendencias||!confirm('Descartar todas as alterações ainda não salvas na tabela?'))return
    setRascunhos({});setOrdens({});setMensagem('Alterações descartadas.')
  }
  function podeAbrirEdicao(){
    if(!pendencias)return true
    alert('Salve ou descarte as alterações da tabela antes de usar a edição completa.')
    return false
  }
  function abrirEdicao(t:Transferencia){if(podeAbrirEdicao())setEdit({...t})}
  function abrirNovaPlanilha(dados:{clienteInicial?:string;dataInicial?:string;destinoInicial?:string}={}){
    if(podeAbrirEdicao())setNovaPlanilha(dados)
  }
  function restaurarOrdem(chave:string){setOrdens(x=>{const novo={...x};delete novo[chave];return novo})}
  function alterarDataServico(itens:Transferencia[],valor:string){
    if(!itens.length)return
    const grupo=chaveServicoTE(db,itens[0])
    // Mesmo que uma pesquisa esteja ativa, a data aplica-se ao serviço inteiro.
    const todos=db.transferencias.filter(t=>chaveServicoTE(db,t)===grupo)
    setMensagem('')
    setRascunhos(anteriores=>{
      const proximos={...anteriores}
      for(const t of todos){
        const original=anteriores[t.id]?.original||t
        const alteracoes={...anteriores[t.id]?.alteracoes}
        if(valor===valorRapido(original,'dataDiagnostico'))delete alteracoes.dataDiagnostico
        else alteracoes.dataDiagnostico=valor
        if(Object.keys(alteracoes).length)proximos[t.id]={original,alteracoes}
        else delete proximos[t.id]
      }
      return proximos
    })
  }
  function ordenarReceptoras(chave:string,itens:Transferencia[]){
    const ids=[...itens].sort((a,b)=>compararReceptoras(linhaAtual(a),linhaAtual(b))).map(t=>t.id)
    setOrdens(anteriores=>({...anteriores,[chave]:ids}))
  }
  function linhasOrdenadas(chave:string,itens:Transferencia[]){
    const ordem=ordens[chave]
    if(!ordem)return itens
    const pos=new Map(ordem.map((id,i)=>[id,i]))
    return [...itens].sort((a,b)=>(pos.get(a.id)??Number.MAX_SAFE_INTEGER)-(pos.get(b.id)??Number.MAX_SAFE_INTEGER))
  }
  function seletorRapido<K extends CampoRapido>(t:Transferencia,campo:K,rotulo:string,opcoes:readonly string[],vazio='—'){
    const valor=valorRapido(linhaAtual(t),campo)
    return <select aria-label={rotulo+' — '+(t.receptora||t.id)} value={valor}
      onChange={e=>alterarCampo(t,campo,e.target.value as NonNullable<Transferencia[K]>)}>
      <option value="">{vazio}</option>
      {!!valor&&!opcoes.includes(valor)&&<option value={valor}>{valor}</option>}
      {opcoes.map(v=><option key={v} value={v}>{v}</option>)}
    </select>
  }

  const grupos=useMemo(()=>db.clientes.map(c=>{
    const itens=db.transferencias
      .filter(t=>t.clienteId===c.id)
      .filter(t=>{const data=String(t.data||'').slice(0,10); return filtroPeriodo?.periodo==='TODOS'||!filtroPeriodo?.ano|| (data.slice(0,4)===filtroPeriodo.ano && (filtroPeriodo.periodo!=='MES'||data.slice(5,7)===filtroPeriodo.mes))})
      .filter(t=>{
        const d=db.doadoras.find(x=>x.id===t.doadoraId)
        const touro=db.touros.find(x=>x.id===t.touroId)
        const q=busca.toLowerCase()
        return !q||String(
          c.nome+' '+d?.nome+' '+touro?.nome+' '+t.receptora+' '+
          t.data+' '+nomeDestino(t)+' '+normalizarDiagnostico(t.diagnostico)+' '+t.embriãoEstagio+' '+t.embriãoGrau
        ).toLowerCase().includes(q)
      })

    return {
      cliente:c,
      itens:itens.sort((a,b)=>b.data.localeCompare(a.data))
    }
  }).filter(g=>g.itens.length>0)
    .sort((a,b)=>a.cliente.nome.localeCompare(b.cliente.nome,'pt-BR')),[db,busca,filtroPeriodo])

  function nomeDestino(t:Transferencia){return nomeDestinoTE(db,t)}

  function estoqueCompativel(t:Transferencia){
    if(t.destino!=='DT'&&t.destino!=='VT') return -1

    if(t.estoqueEmbriaoId){
      return db.estoqueEmbrioes.findIndex(e=>e.id===t.estoqueEmbriaoId&&Number(e.quantidade)>0)
    }
    return -1
  }

  function salvar(t:Transferencia){
    if(!t.data||!t.clienteId||!t.doadoraId||!t.touroId||!t.receptora?.trim()){
      return alert('Informe data, cliente, doadora, touro e receptora.')
    }

    if(!t.embriãoEstagio){
      return alert('Informe o estágio do embrião.')
    }

    if(!t.embriãoGrau){
      return alert('Informe o grau D7.')
    }

    if(!t.ovarioCL){
      return alert('Informe Ovário + CL.')
    }

    const item:Transferencia={...t,diagnostico:normalizarDiagnostico(t.diagnostico),obs:/^Transferência gerada automaticamente|^Transferência a fresco originada da Produção/i.test(t.obs||'')?'':t.obs,clienteDestinoNome:nomeDestino(t),id:t.id||id('TE')}

    let estoqueEmbrioes=[...db.estoqueEmbrioes]
    let movimentacoes=[...db.movimentacoes]

    // Reverter a baixa anterior antes de recalcular a edição (sem descontar duas vezes).
    const anterior=t.id?db.transferencias.find(x=>x.id===t.id):undefined
    if(anterior&&chaveServicoTE(db,anterior)!==chaveServicoTE(db,item)){
      const destino=db.transferencias.filter(x=>x.id!==item.id&&chaveServicoTE(db,x)===chaveServicoTE(db,item))
      const comum=dataDiagnosticoComum(destino)
      if(comum.mista)return alert('O serviço de destino possui datas de diagnóstico diferentes. Uniformize-as antes de mover esta transferência.')
      item.dataDiagnostico=comum.valor
    }
    const congelado=(x?:Transferencia)=>x?.destino==='DT'||x?.destino==='VT'
    if(anterior?.destino==='VT'&&db.estoqueEmbrioes.some(e=>e.id===anterior.estoqueEmbriaoId&&e.opsAquecidaEm)&&(item.destino!=='VT'||item.estoqueEmbriaoId!==anterior.estoqueEmbriaoId))return alert('Não altere a OPS de uma transferência já aquecida. Exclua o lançamento incorreto e registre novamente.')
    if(anterior&&congelado(anterior)&&anterior.estoqueEmbriaoId&& !estoqueEmbrioes.some(e=>e.id===anterior.estoqueEmbriaoId&&e.opsAquecidaEm)){
      const idx=estoqueEmbrioes.findIndex(e=>e.id===anterior.estoqueEmbriaoId)
      if(idx>=0) estoqueEmbrioes[idx]={...estoqueEmbrioes[idx],quantidade:Number(estoqueEmbrioes[idx].quantidade||0)+1}
      movimentacoes=movimentacoes.filter(m=>!(m.tipo==='SAIDA_EMBRIAO'&&m.descricao?.includes(`[TE:${anterior.id}]`)))
    }
    if(congelado(item)){
      const idx=estoqueEmbrioes.findIndex(e=>e.id===item.estoqueEmbriaoId&&e.clienteId===item.clienteId&&e.doadoraId===item.doadoraId&&e.touroId===item.touroId&&e.tipo===item.destino&&(Number(e.quantidade)>0||(item.destino==='VT'&&!!e.opsAquecidaEm)))
      if(idx<0){alert('Selecione um congelamento com saldo disponível para esta doadora, touro e tipo.');return}
      const e=estoqueEmbrioes[idx]
      if(item.destino==='VT'){
        if(!e.opsId)return alert('Identifique a OPS no estoque antes de utilizar.')
        const usadas=db.transferencias.filter(x=>x.id!==item.id&&x.destino==='VT'&&x.estoqueEmbriaoId===e.id).length
        if(e.opsAquecidaEm){
          if(usadas>=Number(e.opsQuantidadeAquecida||0)-Number(e.opsDescartados||0))return alert('OPS sem embriões disponíveis para registrar transferência.')
        }else{
          const qtd=Number(e.quantidade)
          const resposta=prompt(`Aquecimento da OPS ${e.opsId}: ${qtd} embriões sairão do estoque. Quantos foram descartados?`,'0')
          if(resposta===null)return
          const descarte=Number(resposta)
          if(!resposta.trim()||!Number.isInteger(descarte)||descarte<0||descarte>=qtd)return alert('Informe um descarte válido, deixando ao menos um embrião para esta transferência.')
          estoqueEmbrioes[idx]={...e,quantidade:0,opsAquecidaEm:item.data,opsQuantidadeAquecida:qtd,opsDescartados:descarte}
          movimentacoes.push({id:id('MOV'),data:new Date().toISOString(),tipo:'SAIDA_EMBRIAO',clienteId:e.clienteId,doadoraId:e.doadoraId,touroId:e.touroId,estoqueId:e.id,quantidade:qtd,descricao:`Aquecimento OPS ${e.opsId} — descarte ${descarte}`})
        }
      }else{
      estoqueEmbrioes[idx]={...e,quantidade:Number(e.quantidade)-1}
      movimentacoes.push({id:id('MOV'),data:new Date().toISOString(),tipo:'SAIDA_EMBRIAO',clienteId:item.clienteId,doadoraId:item.doadoraId,touroId:item.touroId,estoqueId:e.id,quantidade:1,descricao:`[TE:${item.id}] Transferência ${item.destino} — receptora ${item.receptora}`})
      }
    }

    const transferencias=t.id
      ? db.transferencias.map(x=>x.id===t.id?item:x)
      : [...db.transferencias,item]

    onChange({...db,transferencias,estoqueEmbrioes,movimentacoes})
    setEdit(null)
  }

  function excluirTransferencia(t:Transferencia){
    if(!podeAbrirEdicao())return
    if(t.destino==='VT'&&db.estoqueEmbrioes.some(e=>e.id===t.estoqueEmbriaoId&&e.opsAquecidaEm)){if(confirm('Excluir somente o registro da transferência? A OPS continuará aquecida, sem retorno ao estoque.'))onChange({...db,transferencias:db.transferencias.filter(x=>x.id!==t.id)});return}
    const congelado=t.destino==='DT'||t.destino==='VT'
    const saidas=db.movimentacoes.filter(m=>m.tipo==='SAIDA_EMBRIAO'&&m.descricao?.includes(`[TE:${t.id}]`))
    if(congelado&&t.estoqueEmbriaoId&&saidas.length===0){
      alert('Esta transferência não possui uma baixa identificável. Exclusão bloqueada para evitar divergência de estoque.');return
    }
    const msg=congelado?'Excluir lançamento incorreto e devolver o embrião ao estoque? Só confirme se ele NÃO foi fisicamente descongelado/aquecido.':'Excluir esta transferência?'
    if(!confirm(msg))return
    const estoqueEmbrioes=db.estoqueEmbrioes.map(e=>{
      if(e.id!==t.estoqueEmbriaoId)return e
      return {...e,quantidade:Number(e.quantidade||0)+saidas.reduce((n,m)=>n+Number(m.quantidade||0),0)}
    })
    const estornos:MovimentacaoItem[]=saidas.map(m=>({...m,id:id('MOV'),data:new Date().toISOString(),tipo:'ENTRADA_EMBRIAO',descricao:`[ESTORNO TE:${t.id}] Correção de lançamento — ${m.descricao}`}))
    onChange({...db,transferencias:db.transferencias.filter(x=>x.id!==t.id),estoqueEmbrioes,movimentacoes:[...db.movimentacoes,...estornos]})
  }

  const doadorasCliente=edit
    ? db.doadoras.filter(d=>d.clienteId===edit.clienteId)
    : []

  const doadorasOutros=edit
    ? db.doadoras.filter(d=>d.clienteId!==edit.clienteId)
    : []

  const tourosCliente=edit
    ? db.touros.filter(t=>touroDoCliente(t,edit.clienteId))
    : []

  /*
    Produções exibidas:
    somente do cliente selecionado.
  */
  const producoesCliente=edit
    ? db.producoes.filter(p=>p.clienteId===edit.clienteId)
    : []

  function selecionarProducao(pid:string){
    if(!edit)return

    const p=db.producoes.find(x=>x.id===pid)

    if(!p){
      setEdit({
        ...edit,
        origemProducaoId:''
      })
      return
    }

    setEdit({
      ...edit,
      origemProducaoId:p.id,
      doadoraId:p.doadoraId,
      touroId:p.touroId||'',
      usarDoadoraOutroProdutor:false,
      estoqueEmbriaoId:''
    })
  }

  function trocarCliente(clienteId:string){
    if(!edit)return

    setEdit({
      ...edit,
      clienteId,
      doadoraId:'',
      touroId:'',
      origemProducaoId:'',
      usarDoadoraOutroProdutor:false
    })
  }

  function alternarOutroProdutor(checked:boolean){
    if(!edit)return

    setEdit({
      ...edit,
      usarDoadoraOutroProdutor:checked,
      doadoraId:'',
      origemProducaoId:''
    })
  }

  const estoqueDisponivel=useMemo(()=>{
    if(!edit||edit.destino==='Fresco')return null

    const itens=db.estoqueEmbrioes.filter(e=>
      e.clienteId===edit.clienteId &&
      e.tipo===edit.destino &&
      Number(e.quantidade)>0
    )

    return itens.reduce((s,e)=>s+Number(e.quantidade||0),0)
  },[db.estoqueEmbrioes,edit])

  if(novaPlanilha)return <section className="panel transfer-date-design"><NovaTransferenciaPlanilha db={db} {...novaPlanilha} onCancelar={()=>setNovaPlanilha(null)} onSalvar={(banco,itens)=>{
    onChange(banco)
    setNovaPlanilha(null);setBusca('');setMensagem(itens.length+' transferência(s) registrada(s).')
    const primeiro=itens[0]
    if(primeiro){setClienteAberto(primeiro.clienteId);setDataAberta(chaveServicoTE(banco,primeiro))}
  }}/></section>

  return <section className="panel transfer-date-design">
    <div className="panel-head"><div><h2>Transferência de Embriões</h2><p>Transferências organizadas por cliente e data. Embriões a fresco da Produção geram linhas automaticamente.</p></div><button className="btn primary" onClick={()=>abrirNovaPlanilha()}>Nova transferência</button></div>
    <div className="toolbar donor-search-toolbar"><SearchBar value={busca} onChange={v=>{setBusca(v);if(v){setClienteAberto(null);setDataAberta(null)}}} placeholder="Pesquisar cliente, doadora, touro, receptora, estágio ou diagnóstico"/></div>

    {(pendencias>0||mensagem)&&<div className="te-edicao-status" role="status">
      <span>{pendencias?pendencias+' transferência(s) com alterações não salvas.':mensagem}</span>
      {pendencias>0&&<div className="actions"><button type="button" className="btn" onClick={descartarTabela}>Descartar</button><button type="button" className="btn primary" onClick={salvarTabela}>Salvar todas as alterações</button></div>}
    </div>}

    <div className={`donor-folders ${clienteAberto&&!busca.trim()?'has-open':''}`}>
      {grupos.map(g=>{const aberto=clienteAberto===g.cliente.id;if(clienteAberto&&!aberto)return null;const datas=[...new Set(g.itens.map(t=>chaveServicoTE(db,t)))].sort((a,b)=>b.localeCompare(a));return <div className={`donor-client-card ${aberto?'is-open':''}`} key={g.cliente.id}>
        <button type="button" className="donor-client-button" onClick={()=>{setClienteAberto(aberto?null:g.cliente.id);setDataAberta(null);if(!aberto)setBusca('')}}><span className="donor-folder-icon">▰</span><span className="donor-client-main"><strong>{g.cliente.nome}</strong><small>{g.cliente.propriedade||g.cliente.municipio||'Cliente'}</small></span><span className="donor-folder-count">{datas.length} data(s)</span></button>
        {aberto&&<div className="donor-open-content"><div className="donor-open-head"><div><strong>{g.cliente.nome}</strong><span>{g.itens.length} transferência(s) em {datas.length} data(s)</span></div><div className="actions"><button className="btn small" onClick={()=>{setClienteAberto(null);setDataAberta(null);setBusca('')}}>Voltar aos clientes</button><button className="btn primary small" onClick={()=>abrirNovaPlanilha({clienteInicial:g.cliente.id})}>+ Nova transferência</button></div></div>
        <div className="date-folder-grid">{datas.map(grupo=>{const [,data,destinoNome]=JSON.parse(grupo) as [string,string,string];const itensData=g.itens.filter(t=>String(t.data||'').slice(0,10)===data&&nomeDestino(t)===destinoNome);const chave=grupo;const dataOpen=dataAberta===chave;const todosServico=db.transferencias.filter(t=>t.clienteId===g.cliente.id&&String(t.data||'').slice(0,10)===data&&nomeDestino(t)===destinoNome);const comum=dataDiagnosticoComum(todosServico.map(linhaAtual));return <div className={`date-folder-card ${dataOpen?'is-open':''}`} key={chave}>
          <button className="date-folder-button" onClick={()=>setDataAberta(dataOpen?null:chave)}><span className="date-folder-icon">▰</span><span><strong>{data.split('-').reverse().join('/')} — {destinoNome}</strong><small>{itensData.length} transferência(s)</small></span></button>
          {dataOpen&&<div className="date-folder-content"><div className="date-folder-head"><strong>Transferências de {data.split('-').reverse().join('/')} — {destinoNome}</strong><button className="btn small" onClick={()=>setDataAberta(null)}>Fechar data</button></div>
          <div className="te-data-servico">
            <Field label="Data de diagnóstico — todo o serviço"><ClearableDateInput value={comum.valor} onChange={e=>alterarDataServico(todosServico,e.target.value)}/></Field>
            {comum.mista&&<div><small>O serviço possui datas de diagnóstico diferentes. Escolha uma data comum ou limpe as datas.</small><button type="button" className="btn small" onClick={()=>alterarDataServico(todosServico,'')}>Limpar data de todas</button></div>}
          </div>
          <div className="te-edicao-barra">
            <span>Edite diretamente na tabela. Deslize para ver os demais campos.</span>
            <div className="actions">
              <button type="button" className="btn small" onClick={()=>ordenarReceptoras(chave,itensData)}>↑ Ordenar receptoras</button>
              <button type="button" className="btn small" onClick={()=>restaurarOrdem(chave)}>Ordem inicial das doadoras</button>
              <button type="button" className="btn small" onClick={()=>abrirNovaPlanilha({clienteInicial:g.cliente.id,dataInicial:data,destinoInicial:destinoNome})}>+ Adicionar transferências</button>
              <button type="button" className="btn primary small" disabled={!pendencias} onClick={salvarTabela}>Salvar todas as alterações</button>
            </div>
          </div>
          <div className="table-wrap te-edicao-wrap" data-enter-flow="true" onKeyDown={e=>{
            // Enter avança nos campos de texto, mas não interfere no menu nativo dos selects.
            if(e.target instanceof HTMLInputElement&&e.target.type==='text')handleEnterFlow(e)
          }}>
          <table className="te-edicao-tabela"><thead><tr><th>Receptora</th><th>Doadora</th><th>Touro</th><th>Estágio</th><th>Grau D7</th><th>Ovário + CL</th><th>Embrião</th><th>DG</th><th>Profissional</th><th>Observações</th><th>Ações</th></tr></thead><tbody>
          {linhasOrdenadas(chave,itensData).map(t=>{
            const d=db.doadoras.find(x=>x.id===t.doadoraId)
            const touro=db.touros.find(x=>x.id===t.touroId)
            const donoDoadora=db.clientes.find(x=>x.id===d?.clienteId)
            const linha=linhaAtual(t)
            const rotulo=linha.receptora||t.id
            return <tr key={t.id} className={rascunhos[t.id]?'te-linha-pendente':''}>
              <td><input className="te-receptora" type="text" aria-label={'Receptora — '+(d?.nome||t.id)} value={linha.receptora||''} placeholder="Nº" onChange={e=>alterarCampo(t,'receptora',e.target.value)}/>{t.geradaPelaProducao&&!linha.receptora&&<small className="auto-opu-badge">A preencher</small>}</td>
              <td>{d?.nome||'—'}{d?.clienteId!==t.clienteId&&<small className="sub-info">Outro produtor: {donoDoadora?.nome||'—'}</small>}</td>
              <td>{touro?.nome||'—'}</td>
              <td>{seletorRapido(t,'embriãoEstagio','Estágio',ESTAGIOS)}</td>
              <td>{seletorRapido(t,'embriãoGrau','Grau D7',GRAUS)}</td>
              <td>{seletorRapido(t,'ovarioCL','Ovário + CL',OVARIOS)}</td>
              <td><button type="button" className="btn small te-tipo" title="Alterar tipo/origem com validação do estoque" onClick={()=>abrirEdicao(t)}>{nomeTipo(t.destino)}</button></td>
              <td>{seletorRapido(t,'diagnostico','Diagnóstico',DIAGNOSTICOS,'Pendente')}</td>
              <td><select aria-label={'Profissional — '+rotulo} value={linha.profissionalId||''} onChange={e=>alterarCampo(t,'profissionalId',e.target.value)}><option value="">—</option>{!!linha.profissionalId&&!db.profissionais.some(p=>p.id===linha.profissionalId)&&<option value={linha.profissionalId}>Não localizado</option>}{db.profissionais.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></td>
              <td><input type="text" aria-label={'Observações — '+rotulo} value={valorRapido(linha,'obs')} onChange={e=>alterarCampo(t,'obs',e.target.value)} placeholder="Observação"/></td>
              <td><div className="actions"><button type="button" className="btn small" onClick={()=>abrirEdicao(t)}>Editar</button><button type="button" className="btn small danger" onClick={()=>excluirTransferencia(t)}>Excluir</button></div></td>
            </tr>
          })}
          </tbody></table></div>
          <div className="te-edicao-barra te-edicao-rodape"><span>{itensData.length} transferência(s) • receptoras sem número ficam no final ao ordenar.</span><button type="button" className="btn primary" disabled={!pendencias} onClick={salvarTabela}>Salvar todas as alterações</button></div>
          </div>}
        </div>})}</div></div>}
      </div>})}
      {!grupos.length&&<div className="note-box">Nenhuma transferência cadastrada.</div>}
    </div>

    {edit&&
      <Modal
        title={edit.id?'Editar transferência':'Nova transferência'}
        onClose={()=>setEdit(null)}
      >
        <div className="form-grid" onKeyDown={handleEnterFlow}>
          <Field label="Data da transferência">
            <ClearableDateInput
              type="date"
              value={edit.data}
              onChange={e=>setEdit({...edit,data:e.target.value})}
            />
          </Field>

          <Field label="Cliente"><SearchableSelect value={edit.clienteId} onChange={trocarCliente} options={db.clientes.map(c=>({value:c.id,label:c.nome,search:[c.propriedade,c.municipio,c.cpf].join(' ')}))} placeholder="Digite o nome do cliente"/></Field>

          <Field label="Origem / Produção do cliente">
            <select
              value={edit.origemProducaoId||''}
              onChange={e=>selecionarProducao(e.target.value)}
            >
              <option value="">Selecionar manualmente...</option>

              {producoesCliente.map(p=>{
                const d=db.doadoras.find(x=>x.id===p.doadoraId)
                const touro=db.touros.find(x=>x.id===p.touroId)

                return <option key={p.id} value={p.id}>
                  {p.data.split('-').reverse().join('/')} — {d?.nome} × {touro?.nome||'sem touro'}
                </option>
              })}
            </select>
          </Field>

          <div className="field check-field">
            <span>Doadora</span>

            <label className="check-line">
              <input
                type="checkbox"
                checked={!!edit.usarDoadoraOutroProdutor}
                onChange={e=>alternarOutroProdutor(e.target.checked)}
              />
              Usar doadora de outro produtor
            </label>
          </div>

          <Field label={edit.usarDoadoraOutroProdutor?'Doadora de outro produtor':'Doadora do cliente'}><SearchableSelect value={edit.doadoraId} onChange={v=>setEdit({...edit,doadoraId:v,estoqueEmbriaoId:''})} options={(edit.usarDoadoraOutroProdutor?doadorasOutros:doadorasCliente).map(d=>{const dono=db.clientes.find(c=>c.id===d.clienteId);return {value:d.id,label:edit.usarDoadoraOutroProdutor?`${dono?.nome||'Outro produtor'} — ${d.nome}`:d.nome,search:[d.registro,d.raca].join(' ')}})} placeholder="Digite o número/nome da doadora"/></Field>

          <Field label="Touro do cliente"><SearchableSelect value={edit.touroId} onChange={v=>setEdit({...edit,touroId:v,estoqueEmbriaoId:''})} options={tourosCliente.map(t=>({value:t.id,label:t.nome,search:[t.registro,t.codigo,t.tipoSemen].join(' ')}))} placeholder="Digite o nome do touro"/></Field>

          <Field label="Cliente/Fazenda de destino da transferência">
            <input list="clientes-destino-te" value={edit.clienteDestinoNome??db.clientes.find(c=>c.id===edit.clienteDestinoId)?.nome??''} onChange={e=>setEdit({...edit,clienteDestinoNome:e.target.value,clienteDestinoId:undefined})} placeholder="Digite qualquer nome de cliente ou fazenda"/><datalist id="clientes-destino-te">{db.clientes.map(c=><option key={c.id} value={c.nome}/>)}</datalist>
          </Field>

          <Field label="Receptora">
            <input
              value={edit.receptora||''}
              onChange={e=>setEdit({...edit,receptora:e.target.value})}
            />
          </Field>

          <Field label="Estágio">
            <select
              value={edit.embriãoEstagio||''}
              onChange={e=>setEdit({
                ...edit,
                embriãoEstagio:e.target.value as Transferencia['embriãoEstagio']
              })}
            >
              <option value="">Selecione...</option>
              <option value="MO">MO</option>
              <option value="BI">BI</option>
              <option value="BL">BL</option>
              <option value="BX">BX</option>
              <option value="BN">BN</option>
              <option value="BE">BE</option>
            </select>
          </Field>

          <Field label="Grau D7">
            <select
              value={edit.embriãoGrau||''}
              onChange={e=>setEdit({
                ...edit,
                embriãoGrau:e.target.value as Transferencia['embriãoGrau']
              })}
            >
              <option value="">Selecione...</option>
              <option value="G1">G1</option>
              <option value="G2">G2</option>
              <option value="G3">G3</option>
            </select>
          </Field>

          <Field label="Ovário + CL">
            <select
              value={edit.ovarioCL||''}
              onChange={e=>setEdit({
                ...edit,
                ovarioCL:e.target.value as Transferencia['ovarioCL']
              })}
            >
              <option value="">Selecione...</option>
              <option value="OE1">OE1</option>
              <option value="OE2">OE2</option>
              <option value="OE3">OE3</option>
              <option value="OD1">OD1</option>
              <option value="OD2">OD2</option>
              <option value="OD3">OD3</option>
            </select>
          </Field>

          <Field label="Embrião">
            <select
              value={edit.destino||'Fresco'}
              onChange={e=>setEdit({
                ...edit,
                destino:e.target.value as Transferencia['destino'],
                estoqueEmbriaoId:''
              })}
            >
              <option value="Fresco">FRESCO</option>
              <option value="DT">DT</option>
              <option value="VT">VT</option>
            </select>
          </Field>

          {(edit.destino==='DT'||edit.destino==='VT')&&<Field label="Data/origem do congelamento">
            <select value={edit.estoqueEmbriaoId||''} onChange={e=>setEdit({...edit,estoqueEmbriaoId:e.target.value})}>
              <option value="">Selecione a data do congelamento...</option>
              {db.estoqueEmbrioes.filter(e=>e.clienteId===edit.clienteId&&e.doadoraId===edit.doadoraId&&e.touroId===edit.touroId&&e.tipo===edit.destino&&(Number(e.quantidade)>0||e.id===edit.estoqueEmbriaoId||(e.tipo==='VT'&&!!e.opsAquecidaEm&&Number(e.opsQuantidadeAquecida||0)-Number(e.opsDescartados||0)>db.transferencias.filter(t=>t.destino==='VT'&&t.estoqueEmbriaoId===e.id).length))).sort((a,b)=>String(b.data||'').localeCompare(String(a.data||''))).map(e=><option key={e.id} value={e.id}>{e.data?e.data.split('-').reverse().join('/'):'Sem data'} — {e.tipo} {e.opsId||''} — {e.opsAquecidaEm?'Aquecida: registrar transferência':'saldo '+e.quantidade} — {e.botijao||'sem botijão'}/{e.caneca||'sem caneca'}</option>)}
            </select>
          </Field>}

          <Field label="Profissional">
            <select
              value={edit.profissionalId||''}
              onChange={e=>setEdit({...edit,profissionalId:e.target.value})}
            >
              <option value="">Selecione...</option>
              {db.profissionais.map(p=>
                <option key={p.id} value={p.id}>{p.nome}</option>
              )}
            </select>
          </Field>

          <Field label="Diagnóstico">
            <select
              value={normalizarDiagnostico(edit.diagnostico)}
              onChange={e=>setEdit({...edit,diagnostico:e.target.value})}
            >
              <option value="">Pendente</option>
              <option>Prenha</option>
              <option>Vazia</option>
              <option>Reabsorção</option>
              <option>Aborto</option>
            </select>
          </Field>


          <Field label="Observações">
            <input
              value={edit.obs||''}
              onChange={e=>setEdit({...edit,obs:e.target.value})}
            />
          </Field>
        </div>

        {(edit.destino==='DT'||edit.destino==='VT')&&
          <div className="stock-warning">
            <strong>Estoque {edit.destino} do cliente:</strong>{' '}
            {estoqueDisponivel??0} embrião(ões) disponível(is).
            <br/>
            Selecione acima a data/origem do congelamento. Ao salvar uma nova transferência, 1 embrião será retirado exatamente desse lote.
          </div>
        }

        <div className="modal-actions">
          <button className="btn" onClick={()=>setEdit(null)}>
            Cancelar
          </button>

          <button
            className="btn primary"
            data-enter-final="true"
            onClick={()=>salvar(edit)}
          >
            Salvar transferência
          </button>
        </div>
      </Modal>
    }
  </section>
}
