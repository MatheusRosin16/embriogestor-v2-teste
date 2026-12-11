import { ClearableDateInput } from '../components/ClearableDateInput'
import { useMemo, useState } from 'react'
import type { Aspiracao, BancoEmbrioGestor, Producao } from '../types/domain'
import { Field, Modal, SearchBar, SearchableSelect } from '../components/CrudUI'
import { handleEnterFlow } from '../components/EnterFlow'

const id=(p:string)=>p+'_'+Date.now()+'_'+Math.random().toString(36).slice(2,6)
const hoje=()=>new Date().toISOString().slice(0,10)
// D7 operacional: oito dias corridos após a OPU, conforme a rotina informada.
const dataFinal=(data:string)=>{const d=new Date(data+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+8);return d.toISOString().slice(0,10)}
const vazio:Aspiracao={id:'',data:hoje(),clienteId:'',doadoraId:'',grau1:0,grau2:0,grau3:0,grau4:0,grau5:0,touroId:'',obs:''}
const n=(v:any)=>Math.max(0,Number(v)||0)
const totalAspiracao=(a:Aspiracao)=>a.geradaPelaProducao?n(a.oocitosTotaisInformados):n(a.grau1)+n(a.grau2)+n(a.grau3)+n(a.grau4)
const viaveisAspiracao=(a:Aspiracao)=>a.geradaPelaProducao?n(a.oocitosViaveisInformados):n(a.grau1)+n(a.grau2)+n(a.grau3)

export function Aspiracoes({db,onChange,filtroPeriodo}:{db:BancoEmbrioGestor,onChange:(db:BancoEmbrioGestor)=>void,filtroPeriodo?:{periodo:'ANO'|'MES'|'TODOS',ano:string,mes:string}}){
  const[busca,setBusca]=useState('')
  const[edit,setEdit]=useState<Aspiracao|null>(null)
  const[sessao,setSessao]=useState<{clienteId:string,data:string,itens:Aspiracao[]}|null>(null)
  const[ultimaSessao,setUltimaSessao]=useState<{clienteId:string,data:string}|null>(null)
  const[clienteAberto,setClienteAberto]=useState<string|null>(null)
  const[dataAberta,setDataAberta]=useState<string|null>(null)

  const grupos=useMemo(()=>{
    const porCliente=new Map<string,Aspiracao[]>()
    for(const a of db.aspiracoes){
      const data=String(a.data||'').slice(0,10)
      if(filtroPeriodo?.periodo!=='TODOS' && filtroPeriodo?.ano && data.slice(0,4)!==filtroPeriodo.ano)continue
      if(filtroPeriodo?.periodo==='MES' && data.slice(5,7)!==filtroPeriodo.mes)continue
      const c=db.clientes.find(x=>x.id===a.clienteId)
      const d=db.doadoras.find(x=>x.id===a.doadoraId)
      const q=busca.toLowerCase()
      if(q&&!String(c?.nome+' '+d?.nome+' '+a.data).toLowerCase().includes(q))continue
      if(!porCliente.has(a.clienteId))porCliente.set(a.clienteId,[])
      porCliente.get(a.clienteId)!.push(a)
    }
    return [...porCliente.entries()].map(([clienteId,itens])=>({
      cliente:db.clientes.find(c=>c.id===clienteId),
      itens:itens.sort((a,b)=>b.data.localeCompare(a.data))
    })).filter(g=>g.cliente).sort((a,b)=>a.cliente!.nome.localeCompare(b.cliente!.nome,'pt-BR'))
  },[db,busca,filtroPeriodo])

  // A OPU é o registro original dos oócitos. A divisão entre touros
  // acontece somente nas produções e nunca altera os números da aspiração.
  function criarOuAtualizarProducao(base:BancoEmbrioGestor,a:Aspiracao){
    const total=totalAspiracao(a)
    const viaveis=viaveisAspiracao(a)

    // Todas as linhas divididas continuam vinculadas à mesma OPU.
    const vinculadas=base.producoes.filter(p=>p.origemAspiracaoId===a.id)
    if(vinculadas.length>0){
      // Não redistribuir oócitos automaticamente: isso apagaria a divisão
      // realizada na Produção e poderia alterar os valores das linhas.
      return base.producoes
    }

    // Compatibilidade com produções antigas sem ID de origem.
    const correspondente=base.producoes.find(p=>
      !p.origemAspiracaoId &&
      p.clienteId===a.clienteId &&
      p.doadoraId===a.doadoraId &&
      p.data===dataFinal(a.data)
    )
    if(correspondente){
      return base.producoes.map(p=>p.id===correspondente.id
        ? {...p,origemAspiracaoId:a.id}
        : p
      )
    }

    // Somente uma OPU ainda sem produção gera a primeira linha D7.
    const prod:Producao={
      id:id('PROD'),data:dataFinal(a.data),clienteId:a.clienteId,doadoraId:a.doadoraId,
      touroId:'',oocitos:total,oocitosViaveis:viaveis,clivados:0,embriõesD7:0,
      transferidosFresco:0,congeladosDT:0,congeladosVT:0,
      origemAspiracaoId:a.id,obs:''
    }
    return [...base.producoes,prod]
  }

  function resolverDoadora(base:BancoEmbrioGestor, clienteId:string, valor:string){
    if(!valor.startsWith('nova:')) return {base,doadoraId:valor}
    const nome=valor.slice(5).trim()
    const existente=base.doadoras.find(d=>d.clienteId===clienteId&&d.nome.trim().toLowerCase()===nome.toLowerCase())
    if(existente)return {base,doadoraId:existente.id}
    const doadoraId=id('DOA')
    return {base:{...base,doadoras:[...base.doadoras,{id:doadoraId,clienteId,nome,status:'Ativo' as const}]},doadoraId}
  }
  function salvar(a:Aspiracao){
    if(!a.clienteId||!a.doadoraId||!a.data)return alert('Informe data, cliente e doadora.')
    const resolvida=resolverDoadora(db,a.clienteId,a.doadoraId)
    a={...a,doadoraId:resolvida.doadoraId}
    const temClassificacao=n(a.grau1)+n(a.grau2)+n(a.grau3)+n(a.grau4)+n(a.grau5)>0
    const item={...a,
      grau1:n(a.grau1),grau2:n(a.grau2),grau3:n(a.grau3),grau4:n(a.grau4),grau5:n(a.grau5),
      geradaPelaProducao:a.geradaPelaProducao&&!temClassificacao
    }
    if(!item.id)item.id=id('ASP')
    const aspiracoes=a.id?db.aspiracoes.map(x=>x.id===a.id?item:x):[...db.aspiracoes,item]
    const base={...resolvida.base,aspiracoes}
    const producoes=criarOuAtualizarProducao(base,item)
    onChange({...base,producoes})
    setUltimaSessao({clienteId:item.clienteId,data:item.data})
    setEdit(null)
  }

  function salvarSessao(){
    if(!sessao?.clienteId||!sessao.data)return alert('Informe o cliente e a data da aspiração.')
    if(!sessao.itens.length||sessao.itens.some(a=>!a.doadoraId))return alert('Selecione uma doadora em cada linha.')
    let base={...db,aspiracoes:[...db.aspiracoes],producoes:[...db.producoes]}
    for(const a of sessao.itens){
      const resolvida=resolverDoadora(base,sessao.clienteId,a.doadoraId)
      base=resolvida.base
      const item={...a,doadoraId:resolvida.doadoraId,id:id('ASP'),clienteId:sessao.clienteId,data:sessao.data,grau1:n(a.grau1),grau2:n(a.grau2),grau3:n(a.grau3),grau4:n(a.grau4),grau5:n(a.grau5),geradaPelaProducao:false}
      base.aspiracoes.push(item)
      base={...base,producoes:criarOuAtualizarProducao(base,item)}
    }
    onChange(base)
    setUltimaSessao({clienteId:sessao.clienteId,data:sessao.data})
    setSessao(null)
    setClienteAberto(sessao.clienteId)
    setDataAberta(sessao.clienteId+'|'+sessao.data)
  }
  function abrirSessao(clienteId='',data=hoje()){
    setSessao({clienteId,data,itens:[{...vazio,id:'',clienteId,data}]})
  }

  function excluir(a:Aspiracao){
    if(!confirm('Excluir esta aspiração? A produção automática vazia vinculada também será removida.'))return
    const prod=db.producoes.find(p=>p.origemAspiracaoId===a.id)
    const producoes=prod && !prod.touroId && !prod.clivados && !prod.embriõesD7 && !prod.transferidosFresco && !prod.congeladosDT && !prod.congeladosVT
      ? db.producoes.filter(p=>p.id!==prod.id)
      : db.producoes
    onChange({...db,aspiracoes:db.aspiracoes.filter(x=>x.id!==a.id),producoes})
  }

  const doadorasCliente=edit?db.doadoras.filter(d=>d.clienteId===edit.clienteId):[]

  return <section className="panel opu-date-design">
    <div className="panel-head"><div><h2>Aspiração de Oócitos</h2><p>Aspirações organizadas por cliente e, dentro de cada cliente, por data.</p></div><button className="btn primary" onClick={()=>abrirSessao(ultimaSessao?.clienteId||'',ultimaSessao?.data||hoje())}>Nova aspiração</button></div>
    <div className="toolbar donor-search-toolbar"><SearchBar value={busca} onChange={v=>{setBusca(v);if(v){setClienteAberto(null);setDataAberta(null)}}} placeholder="Pesquisar cliente, doadora ou data"/></div>

    <div className={`donor-folders ${clienteAberto&&!busca.trim()?'has-open':''}`}>
      {grupos.map(g=>{
        const aberto=clienteAberto===g.cliente!.id
        if(clienteAberto&&!aberto)return null
        const datas=[...new Set(g.itens.map(a=>String(a.data||'').slice(0,10)))].sort((a,b)=>b.localeCompare(a))
        return <div className={`donor-client-card ${aberto?'is-open':''}`} key={g.cliente!.id}>
          <button type="button" className="donor-client-button" onClick={()=>{setClienteAberto(aberto?null:g.cliente!.id);setDataAberta(null);if(!aberto)setBusca('')}}>
            <span className="donor-folder-icon">▰</span><span className="donor-client-main"><strong>{g.cliente!.nome}</strong><small>{g.cliente!.propriedade||g.cliente!.municipio||'Cliente'}</small></span><span className="donor-folder-count">{datas.length} data(s)</span>
          </button>
          {aberto&&<div className="donor-open-content">
            <div className="donor-open-head"><div><strong>{g.cliente!.nome}</strong><span>{g.itens.length} aspiração(ões) em {datas.length} data(s)</span></div><div className="actions"><button className="btn small" onClick={()=>{setClienteAberto(null);setDataAberta(null);setBusca('')}}>Voltar aos clientes</button><button className="btn primary small" onClick={()=>abrirSessao(g.cliente!.id,ultimaSessao?.clienteId===g.cliente!.id?ultimaSessao.data:hoje())}>+ Nova aspiração</button></div></div>
            <div className="date-folder-grid">{datas.map(data=>{
              const itensData=g.itens.filter(a=>String(a.data||'').slice(0,10)===data)
              const chave=g.cliente!.id+'|'+data
              const dataOpen=dataAberta===chave
              return <div className={`date-folder-card ${dataOpen?'is-open':''}`} key={chave}>
                <button className="date-folder-button" onClick={()=>setDataAberta(dataOpen?null:chave)}><span className="date-folder-icon">▰</span><span><strong>{data.split('-').reverse().join('/')}</strong><small>{itensData.length} aspiração(ões)</small></span></button>
                {dataOpen&&<div className="date-folder-content"><div className="date-folder-head"><strong>Aspirações de {data.split('-').reverse().join('/')}</strong><button className="btn small" onClick={()=>setDataAberta(null)}>Fechar data</button></div>
                <div className="table-wrap"><table><thead><tr><th>Doadora</th><th>Raça</th><th>G1</th><th>G2</th><th>G3</th><th>Desnudos</th><th>Atrésicos</th><th>Total</th><th>Viáveis</th><th>Ações</th></tr></thead><tbody>
                {itensData.map(a=>{const d=db.doadoras.find(x=>x.id===a.doadoraId);const r=db.racas.find(x=>x.id===d?.racaId);return <tr key={a.id}><td><strong>{d?.nome}</strong>{a.geradaPelaProducao&&<small className="auto-opu-badge">Automática</small>}</td><td>{r?.abreviatura||d?.raca}</td><td>{a.grau1}</td><td>{a.grau2}</td><td>{a.grau3}</td><td>{a.grau4}</td><td>{a.grau5}</td><td><strong>{totalAspiracao(a)}</strong></td><td><strong>{viaveisAspiracao(a)}</strong></td><td><div className="actions"><button className="btn small" onClick={()=>setEdit({...a})}>Editar</button><button className="btn small danger" onClick={()=>excluir(a)}>Excluir</button></div></td></tr>})}
                </tbody><tfoot><tr><th>TOTAL DA OPU</th><th>—</th><th>{itensData.reduce((v,a)=>v+n(a.grau1),0)}</th><th>{itensData.reduce((v,a)=>v+n(a.grau2),0)}</th><th>{itensData.reduce((v,a)=>v+n(a.grau3),0)}</th><th>{itensData.reduce((v,a)=>v+n(a.grau4),0)}</th><th>{itensData.reduce((v,a)=>v+n(a.grau5),0)}</th><th>{itensData.reduce((v,a)=>v+totalAspiracao(a),0)}</th><th>{itensData.reduce((v,a)=>v+viaveisAspiracao(a),0)}</th><th>—</th></tr></tfoot></table></div></div>}
              </div>
            })}</div>
          </div>}
        </div>
      })}
      {!grupos.length&&<div className="note-box">Nenhuma aspiração cadastrada.</div>}
    </div>

    {sessao&&<Modal title="Nova sessão de aspiração — várias doadoras" onClose={()=>setSessao(null)}>
      <p>Informe cliente e data uma única vez. Adicione quantas doadoras precisar.</p>
      <div className="form-grid">
        <Field label="Data da OPU"><ClearableDateInput type="date" value={sessao.data} onChange={e=>setSessao({...sessao,data:e.target.value})}/></Field>
        <Field label="Cliente"><SearchableSelect value={sessao.clienteId} onChange={v=>setSessao({...sessao,clienteId:v,itens:sessao.itens.map(a=>({...a,doadoraId:''}))})} options={db.clientes.map(c=>({value:c.id,label:c.nome}))} placeholder="Selecione o cliente"/></Field>
      </div>
      {sessao.itens.map((a,i)=><div key={i} className="calc-box" style={{marginTop:12}}>
        <div className="actions"><strong>Doadora {i+1}</strong><button className="btn small danger" disabled={sessao.itens.length===1} onClick={()=>setSessao({...sessao,itens:sessao.itens.filter((_,j)=>j!==i)})}>Remover</button></div>
        <div className="form-grid">
          <Field label="Doadora"><SearchableSelect value={a.doadoraId} onChange={v=>setSessao({...sessao,itens:sessao.itens.map((x,j)=>j===i?{...x,doadoraId:v}:x)})} options={db.doadoras.filter(d=>d.clienteId===sessao.clienteId).map(d=>({value:d.id,label:d.nome}))} placeholder="Selecione a doadora"/><button type="button" className="btn small" disabled={!sessao.clienteId} onClick={()=>{const nome=prompt("Número da nova doadora")?.trim();if(nome)setSessao({...sessao,itens:sessao.itens.map((x,j)=>j===i?{...x,doadoraId:"nova:"+nome}:x)})}}>+ Nova doadora</button>{a.doadoraId.startsWith("nova:")&&<small>{a.doadoraId.slice(5)} — será cadastrada ao salvar</small>}</Field>
          {(['grau1','grau2','grau3','grau4','grau5'] as const).map((campo,j)=><Field key={campo} label={['G1','G2','G3','Desnudos','Atrésicos'][j]}><input type="number" min="0" value={a[campo]} onChange={e=>setSessao({...sessao,itens:sessao.itens.map((x,k)=>k===i?{...x,[campo]:n(e.target.value)}:x)})}/></Field>)}
        </div>
        <small>Total: {totalAspiracao(a)} | Viáveis: {viaveisAspiracao(a)}</small>
      </div>)}
      <div className="calc-box"><strong>Totais da sessão:</strong> {sessao.itens.reduce((v,a)=>v+totalAspiracao(a),0)} oócitos; {sessao.itens.reduce((v,a)=>v+viaveisAspiracao(a),0)} viáveis.</div>
      <div className="modal-actions"><button className="btn" onClick={()=>setSessao({...sessao,itens:[...sessao.itens,{...vazio,id:'',clienteId:sessao.clienteId,data:sessao.data}]})}>+ Adicionar doadora</button><button className="btn primary" onClick={salvarSessao}>Salvar sessão e gerar produções D7</button></div>
    </Modal>}

    {edit&&<Modal title={edit.id?'Editar aspiração':'Nova aspiração'} onClose={()=>setEdit(null)}>
      <div className="form-grid" onKeyDown={handleEnterFlow}>
        <Field label="Data"><ClearableDateInput type="date" value={edit.data} onChange={e=>setEdit({...edit,data:e.target.value})}/></Field>
        <Field label="Cliente"><SearchableSelect value={edit.clienteId} onChange={v=>setEdit({...edit,clienteId:v,doadoraId:''})} options={db.clientes.map(c=>({value:c.id,label:c.nome,search:[c.propriedade,c.municipio,c.cpf].join(' ')}))} placeholder="Digite o nome do cliente"/></Field>
        <Field label="Doadora"><SearchableSelect value={edit.doadoraId} onChange={v=>setEdit({...edit,doadoraId:v})} options={doadorasCliente.map(d=>({value:d.id,label:d.nome,search:[d.registro,d.raca,d.categoria].join(' ')}))} placeholder="Digite o número/nome da doadora"/><button type="button" className="btn small" disabled={!edit.clienteId} onClick={()=>{const nome=prompt("Número da nova doadora")?.trim();if(nome)setEdit({...edit,doadoraId:"nova:"+nome})}}>+ Nova doadora</button>{edit.doadoraId.startsWith("nova:")&&<small>{edit.doadoraId.slice(5)} — será cadastrada ao salvar</small>}</Field>
        <Field label="G1"><input type="number" min="0" value={edit.grau1} onChange={e=>setEdit({...edit,grau1:n(e.target.value)})}/></Field>
        <Field label="G2"><input type="number" min="0" value={edit.grau2} onChange={e=>setEdit({...edit,grau2:n(e.target.value)})}/></Field>
        <Field label="G3"><input type="number" min="0" value={edit.grau3} onChange={e=>setEdit({...edit,grau3:n(e.target.value)})}/></Field>
        <Field label="Desnudos"><input type="number" min="0" value={edit.grau4} onChange={e=>setEdit({...edit,grau4:n(e.target.value)})}/></Field>
        <Field label="Atrésicos"><input type="number" min="0" value={edit.grau5} onChange={e=>setEdit({...edit,grau5:n(e.target.value)})}/></Field>
        <Field label="Observações"><input value={edit.obs||''} onChange={e=>setEdit({...edit,obs:e.target.value})}/></Field>
      </div>
      <div className="calc-box">{edit.geradaPelaProducao
        ? <>OPU automática — Oócitos totais: <strong>{totalAspiracao(edit)}</strong> &nbsp; • &nbsp; Viáveis: <strong>{viaveisAspiracao(edit)}</strong> &nbsp; • &nbsp; Classificações permanecem 0 até classificação manual.</>
        : <>Oócitos totais para Produção: <strong>{totalAspiracao(edit)}</strong> &nbsp; • &nbsp; Viáveis: <strong>{viaveisAspiracao(edit)}</strong></>}</div>
      <div className="modal-actions"><button className="btn" onClick={()=>setEdit(null)}>Cancelar</button><button className="btn primary" data-enter-final="true" onClick={()=>salvar(edit)}>Salvar e gerar produção (D7)</button></div>
    </Modal>}
  </section>
}
