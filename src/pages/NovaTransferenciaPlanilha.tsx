import { useState } from 'react'
import type { BancoEmbrioGestor, Transferencia } from '../types/domain'
import { ClearableDateInput } from '../components/ClearableDateInput'
import { SelecaoTransferencia } from '../components/SelecaoTransferencia'
import { Field } from '../components/CrudUI'
import { handleEnterFlow } from '../components/EnterFlow'
import { touroDoCliente } from '../services/tourosClientes'
import { compararReceptoras, ESTAGIOS, GRAUS, OVARIOS, DIAGNOSTICOS } from '../services/transferenciasEdicao'
import { chaveServicoTE, dataDiagnosticoComum, gerarIdTE, nomeDestinoTE, registrarTransferenciasLote, rotuloEstoqueTE, saldoTE } from '../services/transferenciasLote'
import './Transferencias.css'

const hoje=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
const novaLinha=():Transferencia=>({id:gerarIdTE('TE'),data:'',clienteId:'',doadoraId:'',touroId:'',destino:'Fresco',receptora:'',embriãoEstagio:'',embriãoGrau:'',ovarioCL:'',diagnostico:'',obs:'',profissionalId:''})
export function NovaTransferenciaPlanilha({db,clienteInicial='',dataInicial='',destinoInicial='',onSalvar,onCancelar}:{db:BancoEmbrioGestor;clienteInicial?:string;dataInicial?:string;destinoInicial?:string;onSalvar:(banco:BancoEmbrioGestor,itens:Transferencia[])=>void;onCancelar:()=>void}){
  const [clienteId,setClienteId]=useState(clienteInicial)
  const [data,setData]=useState(dataInicial||hoje())
  const [destinoNome,setDestinoNome]=useState(destinoInicial)
  const [profissionalId,setProfissionalId]=useState('')
  const [diag,setDiag]=useState<string|null>(null)
  const [linhas,setLinhas]=useState<Transferencia[]>(()=>[novaLinha()])
  const [ordem,setOrdem]=useState<string[]|null>(null)
  const [descartes,setDescartes]=useState<Record<string,string>>({})
  const [erro,setErro]=useState('')
  const chave=chaveServicoTE(db,{clienteId,data,clienteDestinoNome:destinoNome})
  const existentes=db.transferencias.filter(t=>chaveServicoTE(db,t)===chave)
  const comum=dataDiagnosticoComum(existentes)
  const dataDG=diag??comum.valor
  const alterou=linhas.some(l=>l.doadoraId||l.touroId||l.estoqueEmbriaoId||l.receptora||l.embriãoEstagio||l.embriãoGrau||l.ovarioCL||l.diagnostico||l.obs||l.profissionalId)||diag!==null
  const opcoesClientes=db.clientes.map(c=>({value:c.id,label:c.nome,search:[c.propriedade,c.municipio,c.cpf].join(' ')}))
  const estoques=db.estoqueEmbrioes.filter(e=>e.clienteId===clienteId&&saldoTE(e,db.transferencias)>0)
  const producoes=db.producoes.filter(p=>p.clienteId===clienteId&&p.data===data&&Number(p.transferidosFresco)>0&&p.touroId)
  const opsSelecionadas=estoques.filter(e=>e.tipo==='VT'&&!e.opsAquecidaEm&&linhas.some(l=>l.estoqueEmbriaoId===e.id&&l.destino==='VT'))

  function trocarCliente(v:string){
    if(v===clienteId)return
    if(alterou&&!confirm('Trocar o cliente e limpar todas as linhas desta planilha?'))return
    setClienteId(v);setDestinoNome('');setDiag(null);setDescartes({});setErro('')
    setLinhas([novaLinha()]);setOrdem(null)
  }
  function alterar(id:string,patch:Partial<Transferencia>){setErro('');setLinhas(x=>x.map(l=>l.id===id?{...l,...patch}:l))}
  function adicionar(){setLinhas(x=>[...x,novaLinha()])}
  function repetir(l:Transferencia){setLinhas(x=>[...x,{...l,id:gerarIdTE('TE'),receptora:'',diagnostico:'',obs:''}])}
  function cancelar(){if(!alterou||confirm('Descartar a planilha de novas transferências?'))onCancelar()}
  function selecionarEstoque(l:Transferencia,v:string){
    const e=estoques.find(e=>e.id===v)
    alterar(l.id,e?{estoqueEmbriaoId:e.id,doadoraId:e.doadoraId,touroId:e.touroId,destino:e.tipo,origemProducaoId:e.origemProducaoId||'',usarDoadoraOutroProdutor:db.doadoras.find(d=>d.id===e.doadoraId)?.clienteId!==clienteId}:{estoqueEmbriaoId:'',origemProducaoId:''})
  }
  function selecionarProducao(l:Transferencia,v:string){
    const p=producoes.find(p=>p.id===v)
    alterar(l.id,p?{origemProducaoId:p.id,doadoraId:p.doadoraId,touroId:p.touroId||'',estoqueEmbriaoId:'',usarDoadoraOutroProdutor:false}:{origemProducaoId:''})
  }
  function salvar(){
    if(!clienteId||!data){setErro('Informe o cliente e a data da transferência.');return}
    if(comum.mista&&diag===null){setErro('O serviço já possui datas de diagnóstico diferentes. Escolha uma data comum ou clique em limpar todas.');return}
    const preenchidas=linhas.filter(l=>l.receptora||l.doadoraId||l.touroId||l.estoqueEmbriaoId||l.origemProducaoId||l.embriãoEstagio||l.embriãoGrau||l.ovarioCL||l.diagnostico||l.obs||l.profissionalId||l.destino!=='Fresco')
    if(!preenchidas.length){setErro('Preencha ao menos uma linha.');return}
    const descartesNumericos=Object.fromEntries(opsSelecionadas.map(e=>[e.id,descartes[e.id]?.trim()?Number(descartes[e.id]):NaN]))
    const items=preenchidas.map(l=>({...l,clienteId,data,clienteDestinoNome:destinoNome,dataDiagnostico:dataDG,profissionalId:l.profissionalId||profissionalId}))
    const result=registrarTransferenciasLote(db,items,descartesNumericos)
    if(result.erro){setErro(result.erro);return}
    if(!confirm('Registrar '+result.registradas!.length+' transferência(s) e aplicar as baixas de estoque correspondentes?'))return
    const banco=result.banco!
    const transferencias=banco.transferencias.map(t=>chaveServicoTE(banco,t)===chave?{...t,dataDiagnostico:dataDG}:t)
    onSalvar({...banco,transferencias},result.registradas!)
  }
  function select(l:Transferencia,campo:'embriãoEstagio'|'embriãoGrau'|'ovarioCL'|'diagnostico',opcoes:readonly string[],placeholder='—'){
    return <select aria-label={campo} value={l[campo]||''} onChange={e=>alterar(l.id,{[campo]:e.target.value})}><option value="">{placeholder}</option>{opcoes.map(v=><option key={v}>{v}</option>)}</select>
  }
  const pos=new Map((ordem||[]).map((id,i)=>[id,i]))
  const visiveis=ordem?[...linhas].sort((a,b)=>(pos.get(a.id)??Number.MAX_SAFE_INTEGER)-(pos.get(b.id)??Number.MAX_SAFE_INTEGER)):linhas
  return <div className="te-nova-planilha">
    <div className="panel-head"><div><h2>Nova transferência — planilha</h2><p>Escolha o cliente, preencha as linhas e salve o serviço de uma vez.</p></div><button type="button" className="btn" onClick={cancelar}>Voltar</button></div>
    <div className="te-servico-campos">
      <Field label="Cliente"><SelecaoTransferencia value={clienteId} onChange={trocarCliente} options={opcoesClientes} placeholder="Digite o nome do cliente"/></Field>
      <Field label="Data da transferência"><ClearableDateInput value={data} onChange={e=>{setData(e.target.value);setDiag(null);setLinhas(x=>x.map(l=>l.destino==='Fresco'?{...l,origemProducaoId:''}:l))}}/></Field>
      <Field label="Fazenda de destino"><input value={destinoNome} onChange={e=>{setDestinoNome(e.target.value);setDiag(null)}} placeholder={nomeDestinoTE(db,{clienteId})} list="te-nova-fazendas"/><datalist id="te-nova-fazendas">{db.clientes.map(c=><option key={c.id} value={c.nome}/>)}</datalist></Field>
      <Field label="Profissional padrão"><select value={profissionalId} onChange={e=>setProfissionalId(e.target.value)}><option value="">—</option>{db.profissionais.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></Field>
      <Field label="Data do diagnóstico (todo o serviço)"><ClearableDateInput value={dataDG} onChange={e=>setDiag(e.target.value)}/>{comum.mista&&diag===null&&<><small>Existem datas diferentes nas transferências desse serviço.</small><button type="button" className="btn small" onClick={()=>setDiag('')}>Limpar data de todas</button></>}</Field>
    </div>
    <div className="te-edicao-barra"><span>{clienteId?estoques.length+' lote(s)/OPS disponíveis para este cliente.':'Selecione o cliente para carregar as opções.'}</span><div className="actions">
      <button type="button" className="btn" onClick={()=>setOrdem([...linhas].sort(compararReceptoras).map(l=>l.id))}>↑ Ordenar receptoras</button>
      <button type="button" className="btn" onClick={()=>setOrdem(null)}>Ordem inicial</button>
      <button type="button" className="btn primary" onClick={adicionar}>+ Adicionar linha</button>
    </div></div>
    <div className="table-wrap te-edicao-wrap" data-enter-flow="true" onKeyDown={e=>{if(e.target instanceof HTMLInputElement&&e.target.type==='text'&&!e.target.closest('.te-selecao'))handleEnterFlow(e)}}>
      <table className="te-edicao-tabela te-nova-tabela"><thead><tr><th>Receptora</th><th>Doadora</th><th>Touro</th><th>Embrião</th><th>Origem / estoque</th><th>Estágio</th><th>Grau D7</th><th>Ovário + CL</th><th>DG</th><th>Profissional</th><th>Observações</th><th>Ações</th></tr></thead>
      <tbody>{visiveis.map(l=>{
        const congelado=l.destino==='DT'||l.destino==='VT'
        const lotes=estoques.filter(e=>e.tipo===l.destino&&(!l.doadoraId||e.doadoraId===l.doadoraId)&&(!l.touroId||e.touroId===l.touroId))
        const doadoras=db.doadoras.filter(d=>d.clienteId===clienteId||l.usarDoadoraOutroProdutor||estoques.some(e=>e.doadoraId===d.id))
        const touros=db.touros.filter(t=>touroDoCliente(t,clienteId)||estoques.some(e=>e.touroId===t.id))
        return <tr key={l.id}>
          <td><input value={l.receptora||''} placeholder="Nº" onChange={e=>alterar(l.id,{receptora:e.target.value})}/></td>
          <td><SelecaoTransferencia label="Doadora" value={l.doadoraId} onChange={v=>alterar(l.id,{doadoraId:v,estoqueEmbriaoId:'',origemProducaoId:''})} options={doadoras.map(d=>({value:d.id,label:d.clienteId===clienteId?d.nome:d.nome+' — '+(db.clientes.find(c=>c.id===d.clienteId)?.nome||'Outro produtor'),search:d.registro}))} placeholder="Digite a doadora" disabled={!clienteId}/><label className="te-outro-produtor"><input type="checkbox" checked={!!l.usarDoadoraOutroProdutor} onChange={e=>alterar(l.id,{usarDoadoraOutroProdutor:e.target.checked,doadoraId:'',estoqueEmbriaoId:'',origemProducaoId:''})}/> Outro produtor</label></td>
          <td><SelecaoTransferencia label="Touro" value={l.touroId} onChange={v=>alterar(l.id,{touroId:v,estoqueEmbriaoId:'',origemProducaoId:''})} options={touros.map(t=>({value:t.id,label:t.nome,search:[t.registro,t.codigo].join(' ')}))} placeholder="Digite o touro" disabled={!clienteId}/></td>
          <td><select aria-label="Tipo do embrião" value={l.destino||'Fresco'} onChange={e=>alterar(l.id,{destino:e.target.value as Transferencia['destino'],estoqueEmbriaoId:'',origemProducaoId:''})}><option value="Fresco">FRESCO</option><option>DT</option><option>VT</option></select></td>
          <td>{congelado?<SelecaoTransferencia label="Lote ou OPS" value={l.estoqueEmbriaoId||''} onChange={v=>selecionarEstoque(l,v)} options={lotes.map(e=>({value:e.id,label:rotuloEstoqueTE(db,e)}))} placeholder="Selecione o congelamento" disabled={!clienteId}/>:<SelecaoTransferencia label="Produção" value={l.origemProducaoId||''} onChange={v=>selecionarProducao(l,v)} options={producoes.filter(p=>(!l.doadoraId||p.doadoraId===l.doadoraId)&&(!l.touroId||p.touroId===l.touroId)).map(p=>({value:p.id,label:(db.doadoras.find(d=>d.id===p.doadoraId)?.nome||'—')+' × '+(db.touros.find(t=>t.id===p.touroId)?.nome||'—')+' — '+p.data.split('-').reverse().join('/')+' — ordem '+(p.ordem??'—')}))} placeholder="Produção ou manual" disabled={!clienteId}/>}</td>
          <td>{select(l,'embriãoEstagio',ESTAGIOS)}</td><td>{select(l,'embriãoGrau',GRAUS)}</td><td>{select(l,'ovarioCL',OVARIOS)}</td><td>{select(l,'diagnostico',DIAGNOSTICOS,'Pendente')}</td>
          <td><select aria-label="Profissional" value={l.profissionalId||''} onChange={e=>alterar(l.id,{profissionalId:e.target.value})}><option value="">Padrão do serviço</option>{db.profissionais.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></td>
          <td><input placeholder="Observação" value={l.obs||''} onChange={e=>alterar(l.id,{obs:e.target.value})}/></td>
          <td><div className="actions"><button type="button" className="btn small" onClick={()=>repetir(l)}>Repetir</button><button type="button" className="btn small danger" onClick={()=>setLinhas(x=>x.length>1?x.filter(y=>y.id!==l.id):[novaLinha()])}>Excluir</button></div></td>
        </tr>
      })}</tbody></table>
    </div>
    {opsSelecionadas.length>0&&<div className="te-ops-box"><strong>Aquecimento de OPS</strong>{opsSelecionadas.map(e=><Field key={e.id} label={rotuloEstoqueTE(db,e)+' • '+linhas.filter(l=>l.estoqueEmbriaoId===e.id&&l.destino==='VT').length+' linha(s) selecionada(s) — Quantos embriões descartados?'}><input type="number" min="0" max={Number(e.quantidade)-1} step="1" placeholder="Informe 0 se nenhum" value={descartes[e.id]??''} onChange={ev=>setDescartes(x=>({...x,[e.id]:ev.target.value}))}/></Field>)}</div>}
    {erro&&<div className="te-erro" role="alert">{erro}</div>}
    <div className="te-edicao-barra te-edicao-rodape"><button type="button" className="btn" onClick={adicionar}>+ Adicionar linha</button><button type="button" className="btn primary" onClick={salvar}>Salvar transferências</button></div>
  </div>
}
