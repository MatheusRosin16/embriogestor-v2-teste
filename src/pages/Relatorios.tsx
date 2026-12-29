import { normalizarDiagnostico, diagnosticoPrenha, diagnosticoVazia } from '../services/transferenciasEdicao'
import { compararReceptoras } from '../services/transferenciasEdicao'
import { chaveServicoTE, nomeDestinoTE, dataDiagnosticoComum } from '../services/transferenciasLote'
import { ClearableDateInput } from '../components/ClearableDateInput'
import { useMemo, useState } from 'react'
import type { BancoEmbrioGestor, Transferencia, LinhaRelatorioTransferenciaEditavel } from '../types/domain'
import { Modal, SearchBar } from '../components/CrudUI'
import { dataRelatorio, quantidadeRelatorios, relatoriosPorData, clientesDosRelatorios } from '../services/relatoriosPorData'
import type { TipoPeriodoRelatorio as TipoPeriodo, TipoRelatorioDiario } from '../services/relatoriosPorData'
import { linhaSomenteRelatorio } from '../services/relatoriosCampo'
import './Relatorios.css'

type RelatorioSelecionado={clienteId:string;tipo:TipoRelatorioDiario;data:string}|{clienteId:string;tipo:'estoques'}|{clienteId:string;tipo:'salvo';data:string;salvoId:string}

const n=(v:any)=>Math.max(0,Number(v)||0)
const br=(d?:string)=>d?dataRelatorio(d).split('-').reverse().join('/'):'—'
const pct=(a:number,b:number)=>b?Math.round(a/b*100)+'%':'0%'

function periodoPadrao(tipo:TipoPeriodo){
  const h=new Date()
  const y=h.getFullYear(), m=String(h.getMonth()+1).padStart(2,'0'), d=String(h.getDate()).padStart(2,'0')
  return tipo==='dia'?`${y}-${m}-${d}`:tipo==='mes'?`${y}-${m}`:String(y)
}

export function Relatorios({db,filtroPeriodo}:{db:BancoEmbrioGestor,filtroPeriodo?:{periodo:'ANO'|'MES'|'TODOS',ano:string,mes:string}}){
  const tipoInicial:TipoPeriodo=filtroPeriodo?.periodo==='MES'?'mes':'ano'
  const periodoInicial=filtroPeriodo?.periodo==='MES'?`${filtroPeriodo.ano}-${filtroPeriodo.mes}`:(filtroPeriodo?.ano||periodoPadrao('ano'))
  const[tipoPeriodo,setTipoPeriodo]=useState<TipoPeriodo>(tipoInicial)
  const[periodo,setPeriodo]=useState(periodoInicial)
  const[obsRelatorio,setObsRelatorio]=useState('')
  const[nomeClienteRelatorio,setNomeClienteRelatorio]=useState('')
  const[relatorio,setRelatorio]=useState<RelatorioSelecionado|null>(null)
  const[busca,setBusca]=useState('')
  const[clienteAberto,setClienteAberto]=useState<string|null>(null)
  const[dataAberta,setDataAberta]=useState<{clienteId:string;data:string}|null>(null)
  const porCliente=useMemo(()=>relatoriosPorData(db,tipoPeriodo,periodo),[db,tipoPeriodo,periodo])
  const empresa=db.identidadeEmpresa
  const nomeEmpresa=(empresa?.nome||'SÊMINNA - LABORATÓRIO DE REPRODUÇÃO ANIMAL').toUpperCase().replace(/[–—]/g,'-')
  const fantasia=empresa?.nomeFantasia||nomeEmpresa
  const enderecoEmpresa=empresa?.endereco||'AV. General Osório, 797, sala 01, Francisco Beltrão - PR'

  const clientes=clientesDosRelatorios(db)

  function mudarTipo(v:TipoPeriodo){
    setTipoPeriodo(v)
    setPeriodo(periodoPadrao(v))
    setDataAberta(null)
  }

  function clienteNome(id:string){return clientes.find(c=>c.id===id)?.nome||'—'}
  function doadora(id:string){return db.doadoras.find(d=>d.id===id)}
  function touro(id?:string){return db.touros.find(t=>t.id===id)}
  function racaD(id:string){
    const d=doadora(id), r=db.racas.find(x=>x.id===d?.racaId)
    return r?.abreviatura||d?.raca||''
  }
  function racaT(id?:string){
    const t=touro(id), r=db.racas.find(x=>x.id===t?.racaId)
    return r?.abreviatura||t?.raca||''
  }

  function contagensCliente(clienteId:string){
    const dias=porCliente.get(clienteId)||[]
    const temEstoque=!clientes.find(c=>c.id===clienteId)?.campoAvulso&&(db.estoque.some(x=>x.clienteId===clienteId)||db.estoqueEmbrioes.some(x=>x.clienteId===clienteId&&n(x.quantidade)>0))
    return {dias,estoques:temEstoque?1:0,total:dias.reduce((s,d)=>s+quantidadeRelatorios(d),0)+(temEstoque?1:0)}
  }
  function secaoProducao(clienteId:string,data:string){
    const ano=String(data||'').slice(0,4)
    if(!ano)return ''
    const mapa=new Map<string,{clienteId:string;data:string}>()
    // A sessão reinicia para cada cliente em cada ano. Todas as linhas do mesmo
    // cliente na mesma data (inclusive doadoras divididas) pertencem à mesma sessão.
    db.producoes.filter(p=>p.clienteId===clienteId&&String(p.data||'').startsWith(ano+'-')).forEach(p=>{
      const d=String(p.data||'').slice(0,10), chave=d
      if(d&&!mapa.has(chave))mapa.set(chave,{clienteId:p.clienteId,data:d})
    })
    const servicos=[...mapa.values()].sort((a,b)=>a.data.localeCompare(b.data))
    const idx=servicos.findIndex(x=>x.data===String(data).slice(0,10))
    return idx>=0?`SESSÃO ${idx+1}/${ano}`:`SESSÃO —/${ano}`
  }

  const dados=relatorio&&relatorio.tipo!=='estoques'
    ? (porCliente.get(relatorio.clienteId)?.find(d=>d.data===relatorio.data)||{data:relatorio.data,prods:[],tes:[],salvos:[]})
    : relatorio?{data:'',prods:[],tes:[],salvos:[]}:null

  const salvoSelecionado=relatorio?.tipo==='salvo'?dados?.salvos.find(s=>s.relatorio.id===relatorio.salvoId):undefined

  function agruparData<T extends {data:string;ordem?:number}>(itens:T[]){
    const mp=new Map<string,T[]>()
    ;[...itens].sort((a,b)=>a.data.localeCompare(b.data)||(n(a.ordem)-n(b.ordem))||itens.indexOf(a)-itens.indexOf(b)).forEach(x=>{
      const data=dataRelatorio(x.data),arr=mp.get(data)||[];arr.push(x);mp.set(data,arr)
    })
    return [...mp.entries()]
  }

  function imprimir(){
    const cliente=clientes.find(c=>c.id===relatorio?.clienteId);const fazenda=(nomeClienteRelatorio||cliente?.propriedade||cliente?.nome||'Fazenda').replace(/[\\/:*?"<>|]/g,'-');const data=(relatorio&&relatorio.tipo!=='estoques'?relatorio.data:periodoPadrao('dia')).replace(/[^0-9-]/g,'-');const tituloAnterior=document.title;document.title=`${fazenda}_${data}_${relatorio?.tipo==='salvo'?'Transferencia_Salva':relatorio?.tipo||'Relatorio'}`;window.addEventListener('afterprint',()=>{document.title=tituloAnterior},{once:true});
    window.print()
  }

  function RelatorioConteudo(){
    if(!relatorio||!dados)return null
    const cliente=clientes.find(c=>c.id===relatorio.clienteId)
    if(!cliente)return null

    const dataSelecionada=relatorio.tipo!=='estoques'?relatorio.data:''
    const dataProducao=relatorio.tipo==='producao'?dataSelecionada:''
    const head=<>
      <div className="legacy-report-header modern-report-header">
        <div className="legacy-report-brand">{empresa?.logoDataUrl&&<img src={empresa.logoDataUrl} alt="Logo da empresa"/>}</div>
        <div className="modern-report-heading">
          <h1>{nomeEmpresa}</h1>
          <div className="legacy-report-meta modern-report-meta">
            <div className="report-meta-row report-meta-client"><b>CLIENTE:</b><span>{nomeClienteRelatorio||cliente.nome}</span></div>
            {cliente.propriedade&&<div className="report-meta-row"><b>PROPRIEDADE:</b><span>{cliente.propriedade}</span></div>}
            {cliente.municipio&&<div className="report-meta-row"><b>MUNICÍPIO:</b><span>{cliente.municipio}</span></div>}
            {relatorio.tipo==='producao'&&dataProducao&&<div className="report-meta-row report-meta-production"><b>DATA:</b><span>{br(dataProducao)}</span><b>SESSÃO:</b><span>{secaoProducao(cliente.id,dataProducao).replace('SESSÃO ','')}</span></div>}
            {relatorio.tipo!=='producao'&&<div className="report-meta-row"><b>{relatorio.tipo==='estoques'?'POSIÇÃO ATUAL:':'DATA:'}</b><span>{br(dataSelecionada||periodoPadrao('dia'))}</span></div>}
          </div>
        </div>
      </div>
    </>

    if(relatorio.tipo==='producao'){
      const grupos=agruparData(dados.prods)
      const geral=dados.prods.reduce((a,p)=>({
        o:a.o+n(p.oocitos),v:a.v+n(p.oocitosViaveis),c:a.c+n(p.clivados),e:a.e+n(p.embriõesD7),
        f:a.f+n(p.transferidosFresco),dt:a.dt+n(p.congeladosDT),vt:a.vt+n(p.congeladosVT)
      }),{o:0,v:0,c:0,e:0,f:0,dt:0,vt:0})

      return <div className="legacy-report-sheet">
        {head}<h2 className="legacy-report-title">RELATÓRIO PRODUÇÃO IN VITRO DE EMBRIÕES</h2>
        {!grupos.length&&<p>Nenhuma produção cadastrada neste período.</p>}
        {grupos.map(([data,itens])=>{
          const t=itens.reduce((a,p)=>({o:a.o+n(p.oocitos),v:a.v+n(p.oocitosViaveis),c:a.c+n(p.clivados),e:a.e+n(p.embriõesD7),f:a.f+n(p.transferidosFresco),dt:a.dt+n(p.congeladosDT),vt:a.vt+n(p.congeladosVT)}),{o:0,v:0,c:0,e:0,f:0,dt:0,vt:0})
          const semen=db.servicosSemen.filter(s=>s.clienteId===cliente.id&&dataRelatorio(s.data)===data)
          return <div key={data}>
            <div className="legacy-date-title"><span>PRODUÇÃO</span></div>
            <table className="legacy-table"><thead><tr>
              <th>Nº</th><th>DOADORA</th><th>RAÇA</th><th>TOURO</th><th>RAÇA</th>
              <th>OÓCITOS TOTAIS</th><th>OÓCITOS VIÁVEIS</th><th>CLIVAGEM</th><th>%CLIV</th>
              <th>EMB. VIÁVEIS D7</th><th>%PROD</th><th>FRESCO</th><th>DT</th><th>VT</th><th>OBSERVAÇÕES</th>
            </tr></thead><tbody>
              {itens.map((p,i)=><tr key={p.id}>
                <td>{i+1}</td><td>{doadora(p.doadoraId)?.nome}</td><td>{racaD(p.doadoraId)}</td>
                <td>{touro(p.touroId)?.nome||''}</td><td>{racaT(p.touroId)}</td>
                <td>{p.oocitos}</td><td>{p.oocitosViaveis}</td><td>{p.clivados}</td><td>{pct(n(p.clivados),n(p.oocitosViaveis))}</td>
                <td>{p.embriõesD7}</td><td>{pct(n(p.embriõesD7),n(p.oocitosViaveis))}</td>
                <td>{p.transferidosFresco}</td><td>{p.congeladosDT}</td><td>{p.congeladosVT}</td><td>{p.obs||''}</td>
              </tr>)}
              <tr className="legacy-total"><td colSpan={5}>TOTAL DO DIA</td><td>{t.o}</td><td>{t.v}</td><td>{t.c}</td><td>{pct(t.c,t.v)}</td><td>{t.e}</td><td>{pct(t.e,t.v)}</td><td>{t.f}</td><td>{t.dt}</td><td>{t.vt}</td><td></td></tr>
            </tbody></table>
            {!!semen.length&&<div className="legacy-semen">
              <b>SÊMEN UTILIZADO NO SERVIÇO</b>
              <table className="legacy-table small"><thead><tr><th>TOURO</th><th>RAÇA</th><th>PARTIDA</th><th>DOSES</th><th>TIPO DE SÊMEN</th><th>PRODUÇÃO % (EMBRIÕES/OÓCITOS VIÁVEIS)</th></tr></thead>
              <tbody>{semen.map(s=>{const lp=itens.filter(p=>p.touroId===s.touroId);const vv=lp.reduce((a,p)=>a+n(p.oocitosViaveis),0),ee=lp.reduce((a,p)=>a+n(p.embriõesD7),0);return <tr key={s.id}><td>{touro(s.touroId)?.nome}</td><td>{racaT(s.touroId)}</td><td>{s.partida||''}</td><td>{s.doses}</td><td>{touro(s.touroId)?.tipoSemen||''}</td><td>{pct(ee,vv)}</td></tr>})}
              <tr className="legacy-total"><td colSpan={5}>TOTAL</td><td>{pct(t.e,t.v)}</td></tr></tbody></table>
            </div>}
          </div>
        })}
        {!!dados.prods.length&&<div className="legacy-grand"><b>TOTAL DO SERVIÇO:</b> Oócitos totais {geral.o} | Viáveis {geral.v} | Clivados {geral.c} | Embriões D7 {geral.e} | Fresco {geral.f} | DT {geral.dt} | VT {geral.vt} | Total congelado {geral.dt+geral.vt}</div>}
        {obsRelatorio&&<div className="legacy-note"><b>OBSERVAÇÃO DO RELATÓRIO:</b> {obsRelatorio}</div>}
        <Rodape/>
      </div>
    }

    if(relatorio.tipo==='congelamento'){
      const prods=dados.prods.filter(p=>n(p.congeladosDT)+n(p.congeladosVT)>0)
      const grupos=agruparData(prods.filter(p=>n(p.congeladosDT)>0))
      const g=prods.reduce((a,p)=>({dt:a.dt+n(p.congeladosDT),vt:a.vt+n(p.congeladosVT)}),{dt:0,vt:0})
      return <div className="legacy-report-sheet">{head}<h2 className="legacy-report-title">RELATÓRIO DE CONGELAMENTO DE EMBRIÕES</h2>
        {!prods.length&&<p>Nenhum congelamento cadastrado neste período.</p>}
        {grupos.map(([data,itens])=>{
          let dt=0,vt=0
          return <div key={data}><div className="legacy-date-title">DATA: {br(data)}</div>
            <table className="legacy-table"><thead><tr><th>Nº</th><th>DOADORA</th><th>RAÇA DOADORA</th><th>TOURO</th><th>RAÇA TOURO</th><th>DT</th><th>VT</th><th>TOTAL</th><th>OBS</th></tr></thead>
            <tbody>{itens.map((p,i)=>{dt+=n(p.congeladosDT);return <tr key={p.id}><td>{i+1}</td><td>{doadora(p.doadoraId)?.nome}</td><td>{racaD(p.doadoraId)}</td><td>{touro(p.touroId)?.nome}</td><td>{racaT(p.touroId)}</td><td>{p.congeladosDT}</td><td>—</td><td>{n(p.congeladosDT)}</td><td>{p.obs||''}</td></tr>})}
            <tr className="legacy-total"><td colSpan={5}>TOTAL DO DIA</td><td>{dt}</td><td>{vt}</td><td>{dt+vt}</td><td></td></tr></tbody></table>
          </div>
        })}
        <h3>Congelamento VT por OPS</h3>
        <table className="legacy-table"><thead><tr><th>DATA</th><th>DOADORA</th><th>TOURO</th><th>OPS</th><th>CONG.</th><th>AQUEC.</th><th>TE</th><th>DESC.</th><th>PEND.</th><th>SALDO</th></tr></thead><tbody>{prods.filter(p=>n(p.congeladosVT)>0).flatMap(p=>{const itens=db.estoqueEmbrioes.filter(e=>e.tipo==='VT'&&e.origemProducaoId===p.id);return itens.length?itens.map(e=>{const te=db.transferencias.filter(t=>t.destino==='VT'&&t.estoqueEmbriaoId===e.id).length;const aquec=n(e.opsQuantidadeAquecida);const desc=n(e.opsDescartados);return <tr key={e.id}><td>{br(p.data)}</td><td>{doadora(p.doadoraId)?.nome}</td><td>{touro(p.touroId)?.nome}</td><td>{e.opsId||'Não identificada'}</td><td>{n(e.quantidade)+aquec+n(e.quantidadeEntregue)+(e.opsAquecidaEm?0:te)}</td><td>{e.opsAquecidaEm?br(e.opsAquecidaEm):'—'}</td><td>{te}</td><td>{desc}</td><td>{Math.max(0,aquec-desc-te)}</td><td>{e.quantidade}</td></tr>}):[<tr key={p.id}><td>{br(p.data)}</td><td>{doadora(p.doadoraId)?.nome}</td><td>{touro(p.touroId)?.nome}</td><td>Sem OPS vinculada</td><td>{p.congeladosVT}</td><td colSpan={5}>Histórico não identificado</td></tr>]})}</tbody></table>
        {!!prods.length&&<div className="legacy-grand"><b>TOTAL DO SERVIÇO:</b> DT {g.dt} | VT {g.vt} | Total {g.dt+g.vt}</div>}
        {obsRelatorio&&<div className="legacy-note"><b>OBSERVAÇÃO DO RELATÓRIO:</b> {obsRelatorio}</div>}<div className="client-signature"><span></span><b>ASSINATURA DO CLIENTE</b></div><Rodape/>
      </div>
    }

    if(relatorio.tipo==='salvo'){
      if(!salvoSelecionado)return <div className="note-box">Relatório salvo não localizado nesta data.</div>
      const {relatorio:salvo,linhas}=salvoSelecionado
      const grupos=new Map<string,LinhaRelatorioTransferenciaEditavel[]>()
      for(const l of linhas){
        const destino=l.clienteDestinoNome||salvo.nomeRelatorio||cliente.nome
        const itens=grupos.get(destino)||[];itens.push(l);grupos.set(destino,itens)
      }
      const prenhas=linhas.filter(l=>diagnosticoPrenha(l.diagnostico)).length
      const vazias=linhas.filter(l=>diagnosticoVazia(l.diagnostico)).length
      const livres=linhas.filter(linhaSomenteRelatorio).length
      return <div className="legacy-report-sheet">{head}<h2 className="legacy-report-title">RELATÓRIO DE TRANSFERÊNCIA DE EMBRIÕES</h2>
        {livres>0&&<div className="legacy-note">Controle de campo: {livres} linha(s) de acasalamento livre, sem movimentação de estoque.</div>}
        {[...grupos.entries()].map(([destino,itens])=>{
          const dg=dataDiagnosticoComum(itens)
          return <div key={destino}><div className="legacy-date-title">DESTINO: {destino} | DIAGNÓSTICO: {dg.mista?[...new Set(itens.map(l=>br(l.dataDiagnostico)))].join(', '):br(dg.valor)}</div>
            <table className="legacy-table"><thead><tr><th>Nº</th><th>RECEPTORA</th><th>DOADORA</th><th>RAÇA D.</th><th>TOURO</th><th>RAÇA T.</th><th>ESTÁGIO</th><th>GRAU D7</th><th>OVÁRIO + CL</th><th>CL CAV.</th><th>EMBRIÃO</th><th>DG</th><th>PROFISSIONAL</th><th>OBSERVAÇÕES</th></tr></thead>
              <tbody>{itens.map((l,i)=><tr key={l.id}><td>{i+1}</td><td>{l.receptora}</td><td>{l.doadora}</td><td>{l.racaDoadora}</td><td>{l.touro}</td><td>{l.racaTouro}</td><td>{l.estagioD7}</td><td>{l.grauD7}</td><td>{l.ovario}{l.grauCL}</td><td>{l.clCavitario}</td><td>{l.destino==='Fresco'?'FRESCO':l.destino}</td><td>{normalizarDiagnostico(l.diagnostico)||'Pendente'}</td><td>{db.profissionais.find(p=>p.id===l.profissionalId)?.nome||''}</td><td>{l.observacao||''}</td></tr>)}</tbody></table>
          </div>
        })}
        <div className="legacy-grand"><b>TOTAL DE LINHAS DO RELATÓRIO:</b> {linhas.length} | {prenhas} prenhas | {vazias} vazias | {pct(prenhas,prenhas+vazias)} prenhez</div>
        {salvo.obs&&<div className="legacy-note"><b>OBSERVAÇÃO DO RELATÓRIO SALVO:</b> {salvo.obs}</div>}
        {obsRelatorio&&<div className="legacy-note"><b>OBSERVAÇÃO ADICIONAL:</b> {obsRelatorio}</div>}
        <Rodape/>
      </div>
    }

    if(relatorio.tipo==='transferencia'){
      const porServico=new Map<string,{data:string;destino:string;itens:Transferencia[]}>()
      for(const t of dados.tes as Transferencia[]){
        const chave=chaveServicoTE(db,t)
        const grupo=porServico.get(chave)||{data:dataRelatorio(t.data),destino:nomeDestinoTE(db,t),itens:[]}
        grupo.itens.push(t);porServico.set(chave,grupo)
      }
      const grupos=[...porServico.entries()].sort((a,b)=>a[1].data.localeCompare(b[1].data)||a[1].destino.localeCompare(b[1].destino,'pt-BR'))
      const diagOk=(x:any)=>diagnosticoPrenha(x.diagnostico)
      const diagNeg=(x:any)=>diagnosticoVazia(x.diagnostico)
      const prenhes=dados.tes.filter(diagOk).length,vazias=dados.tes.filter(diagNeg).length
      const avaliadas=prenhes+vazias
      return <div className="legacy-report-sheet">{head}<h2 className="legacy-report-title">PLANILHA DE TRANSFERÊNCIA DE EMBRIÕES</h2>
        {!grupos.length&&<p>Nenhuma transferência cadastrada neste período.</p>}
        {grupos.map(([chave,{data,destino,itens}])=>{
          const p=itens.filter(diagOk).length,v=itens.filter(diagNeg).length,av=p+v
          const dg=dataDiagnosticoComum(itens)
          return <div key={chave}><div className="legacy-date-title">DATA: {br(data)} — {destino} | DIAGNÓSTICO: {dg.mista?[...new Set(itens.map(t=>br(t.dataDiagnostico)))].join(', '):br(dg.valor)}</div>
          <table className="legacy-table"><thead><tr><th>Nº</th><th>DOADORA</th><th>RAÇA DOADORA</th><th>TOURO</th><th>RAÇA TOURO</th><th>ESTÁGIO D7</th><th>GRAU D7</th><th>RECEPTORA</th><th>OVÁRIO + CL</th><th>EMBRIÃO</th><th>DIAGNÓSTICO</th><th>OBSERVAÇÕES</th></tr></thead>
          <tbody>{[...itens].sort(compararReceptoras).map((t,i)=><tr key={t.id}><td>{i+1}</td><td>{doadora(t.doadoraId)?.nome}</td><td>{racaD(t.doadoraId)}</td><td>{touro(t.touroId)?.nome}</td><td>{racaT(t.touroId)}</td><td>{t.embriãoEstagio}</td><td>{t.embriãoGrau}</td><td>{t.receptora}</td><td>{t.ovarioCL}</td><td>{t.destino==='Fresco'?'FRESCO':t.destino}</td><td>{normalizarDiagnostico(t.diagnostico)||'Pendente'}</td><td>{/^Transferência gerada automaticamente|^Transferência a fresco originada da Produção/i.test(t.obs||'')?'':t.obs||''}</td></tr>)}</tbody></table>
          <table className="legacy-table legacy-summary"><tbody><tr><th>TOTAL</th><th>PRENHAS</th><th>VAZIAS</th><th>% PRENHEZ</th></tr><tr><td>{itens.length}</td><td>{p}</td><td>{v}</td><td>{pct(p,av)}</td></tr></tbody></table>
          </div>
        })}
        {!!dados.tes.length&&<div className="legacy-grand"><b>TOTAL DO SERVIÇO:</b> {dados.tes.length} transferências | {prenhes} prenhas | {vazias} vazias | {pct(prenhes,avaliadas)} prenhez</div>}
        {obsRelatorio&&<div className="legacy-note"><b>OBSERVAÇÃO DO RELATÓRIO:</b> {obsRelatorio}</div>}<Rodape/>
      </div>
    }

    const sem=db.estoque.filter(x=>x.clienteId===cliente.id)
    const emb=db.estoqueEmbrioes.filter(x=>x.clienteId===cliente.id&&n(x.quantidade)>0)
    return <div className="legacy-report-sheet">{head}<h2 className="legacy-report-title">POSIÇÃO DE ESTOQUES</h2>
      <h3>ESTOQUE DE SÊMEN</h3>
      <table className="legacy-table"><thead><tr><th>TOURO</th><th>RAÇA</th><th>PARTIDA</th><th>ENTRADA</th><th>USADAS</th><th>SALDO</th><th>RECIPIENTE</th></tr></thead>
      <tbody>{sem.map(x=><tr key={x.id}><td>{touro(x.touroId)?.nome}</td><td>{racaT(x.touroId)}</td><td>{x.partida}</td><td>{x.quantidade}</td><td>{x.usadas}</td><td>{x.saldo}</td><td>{x.recipienteTipo} {x.recipiente}</td></tr>)}</tbody></table>
      <h3>ESTOQUE DE EMBRIÕES</h3>
      <table className="legacy-table"><thead><tr><th>TIPO</th><th>DOADORA</th><th>RAÇA</th><th>TOURO</th><th>RAÇA</th><th>QUANTIDADE</th><th>BOTIJÃO</th><th>CANECA</th><th>RAQUE</th><th>POSIÇÃO</th></tr></thead>
      <tbody>{emb.map(x=><tr key={x.id}><td>{x.tipo}</td><td>{doadora(x.doadoraId)?.nome}</td><td>{racaD(x.doadoraId)}</td><td>{touro(x.touroId)?.nome}</td><td>{racaT(x.touroId)}</td><td>{x.quantidade}</td><td>{x.botijao}</td><td>{x.caneca}</td><td>{x.raque}</td><td>{x.posicao}</td></tr>)}</tbody></table>
      {obsRelatorio&&<div className="legacy-note"><b>OBSERVAÇÃO DO RELATÓRIO:</b> {obsRelatorio}</div>}<Rodape/>
    </div>
  }

  function Rodape(){
    return <div className="legacy-footer"><b>{nomeEmpresa}</b>{empresa?.cnpj&&<> • CNPJ {empresa.cnpj}</>}<br/>{enderecoEmpresa}{empresa?.telefone&&<> • {empresa.telefone}</>}{empresa?.email&&<> • {empresa.email}</>}</div>
  }

  const q=busca.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  const clientesVisiveis=clientes.filter(c=>{
    const cont=contagensCliente(c.id)
    const txt=`${c.nome} ${c.propriedade||''} ${c.municipio||''} produção congelamento transferência campo relatório salvo estoques ${cont.total}`.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    return !q||txt.includes(q)
  })

  const categorias:{tipo:TipoRelatorioDiario;nome:string;descricao:string}[]=[
    {tipo:'producao',nome:'Produção',descricao:'Produção in vitro de embriões'},
    {tipo:'congelamento',nome:'Congelamento',descricao:'Embriões DT e VT'},
    {tipo:'transferencia',nome:'Transferência',descricao:'Transferências e diagnóstico'},
  ]

  return <section className="reports-donor-design">
    <div className="panel">
      <div className="panel-head"><div><h2>Relatórios</h2><p>Abra o cliente e escolha a data do serviço.</p></div></div>
      <div className="toolbar"><SearchBar value={busca} onChange={setBusca} placeholder="Pesquisar cliente ou categoria de relatório"/></div>

      <div className="legacy-filter-row report-period-controls">
        <label><span>Tipo de período</span><select value={tipoPeriodo} onChange={e=>mudarTipo(e.target.value as TipoPeriodo)}><option value="dia">Dia</option><option value="mes">Mês</option><option value="ano">Ano</option></select></label>
        <label><span>Período</span>{tipoPeriodo==='dia'&&<ClearableDateInput type="date" value={periodo} onChange={e=>{setPeriodo(e.target.value);setDataAberta(null)}}/>} {tipoPeriodo==='mes'&&<ClearableDateInput type="month" value={periodo} onChange={e=>{setPeriodo(e.target.value);setDataAberta(null)}}/>} {tipoPeriodo==='ano'&&<input type="number" min="2000" max="2100" value={periodo} onChange={e=>{setPeriodo(e.target.value);setDataAberta(null)}}/>}</label>
        <label className="legacy-obs"><span>Observação do relatório (opcional)</span><input value={obsRelatorio} onChange={e=>setObsRelatorio(e.target.value)} placeholder="Texto que aparecerá no relatório gerado."/></label>
      </div>

      <div className={`donor-folders ${clienteAberto&&!busca?'has-open':''}`}>
        {clientesVisiveis.map(c=>{
          const aberto=busca?true:clienteAberto===c.id
          if(clienteAberto&&!busca&&!aberto)return null
          const cont=contagensCliente(c.id)
          return <div className={`donor-client-card ${aberto?'is-open':''}`} key={c.id}>
            <button className="donor-client-button" onClick={()=>{if(!busca){setClienteAberto(aberto?null:c.id);setDataAberta(null)}}}>
              <span className="donor-folder-icon">▰</span><span className="donor-client-main"><strong>{c.nome}</strong><small>{c.campoAvulso?'Relatórios de campo — sem cadastro':c.propriedade||c.municipio||'Cliente'}</small></span><span className="donor-folder-count">{cont.total}</span>
            </button>
            {aberto&&<div className="donor-open-content"><div className="donor-open-head"><div><strong>{c.nome}</strong><span>{cont.total} relatório(s) disponível(is)</span></div>{!busca&&<button className="btn small" onClick={()=>{setClienteAberto(null);setDataAberta(null)}}>Voltar aos clientes</button>}</div>
              <div className="report-date-folders">
                {!cont.dias.length&&<div className="note-box">Nenhum serviço neste período.</div>}
                {cont.dias.map(dia=>{
                  const aberta=dataAberta?.clienteId===c.id&&dataAberta.data===dia.data
                  const congelados=dia.prods.reduce((s,p)=>s+n(p.congeladosDT)+n(p.congeladosVT),0)
                  const disponiveis={producao:dia.prods.length>0,congelamento:congelados>0,transferencia:dia.tes.length>0}
                  return <div className="report-date-folder" key={dia.data}>
                    <button type="button" className="donor-client-button" aria-expanded={aberta} onClick={()=>setDataAberta(aberta?null:{clienteId:c.id,data:dia.data})}>
                      <span className="donor-folder-icon" aria-hidden="true">▰</span>
                      <span className="donor-client-main"><strong>{br(dia.data)}</strong><small>{[...categorias.filter(cat=>disponiveis[cat.tipo]).map(cat=>cat.nome),...(dia.salvos.length?['Relatórios salvos']:[])].join(' · ')}</small></span>
                      <span className="donor-folder-count">{quantidadeRelatorios(dia)}</span>
                      <span className="report-date-chevron" aria-hidden="true">{aberta?'▴':'▾'}</span>
                    </button>
                    {aberta&&<div className="report-category-grid">{categorias.filter(cat=>disponiveis[cat.tipo]).map(cat=>
                      <button type="button" key={cat.tipo} className="report-category-card" onClick={()=>{setNomeClienteRelatorio(c.nome);setRelatorio({clienteId:c.id,tipo:cat.tipo,data:dia.data})}}>
                        <span className="report-category-icon" aria-hidden="true">▰</span><span className="report-category-main"><strong>{cat.nome}</strong><small>{cat.descricao}</small></span>
                      </button>
                    )}
                    {dia.salvos.map(({relatorio:salvo,linhas})=><button type="button" key={salvo.id} className="report-category-card" onClick={()=>{setNomeClienteRelatorio(salvo.nomeRelatorio||c.nome);setRelatorio({clienteId:c.id,tipo:'salvo',data:dia.data,salvoId:salvo.id})}}>
                      <span className="report-category-icon" aria-hidden="true">▰</span><span className="report-category-main"><strong>{linhas.some(linhaSomenteRelatorio)?'Transferência de campo (salvo)':'Transferência editável (salvo)'}</strong><small>{salvo.nomeRelatorio} · {linhas.length} linha(s) · salvo em {new Date(salvo.criadoEm).toLocaleDateString('pt-BR')}</small></span>
                    </button>)}</div>}

                  </div>
                })}
                {!c.campoAvulso&&<button type="button" className="report-category-card report-current-stock" onClick={()=>{setNomeClienteRelatorio(c.nome);setRelatorio({clienteId:c.id,tipo:'estoques'})}}>
                  <span className="report-category-icon" aria-hidden="true">▰</span><span className="report-category-main"><strong>Estoques atuais</strong><small>Sêmen e embriões disponíveis (independente da data)</small></span><span className="donor-folder-count">{cont.estoques}</span>
                </button>}
              </div>
            </div>}
          </div>
        })}
      </div>
      {!clientesVisiveis.length&&<div className="note-box">Nenhum cliente encontrado.</div>}
    </div>

    {relatorio&&<Modal title={`Relatório — ${clienteNome(relatorio.clienteId)} — ${relatorio.tipo==='estoques'?'Estoque atual':br(relatorio.data)}`} onClose={()=>setRelatorio(null)}>
      <div className="legacy-filter-row no-print">
        <label><span>{clientes.find(c=>c.id===relatorio.clienteId)?.campoAvulso?"Nome informado (relatório de campo)":"Cliente cadastrado (fonte dos dados)"}</span><input value={clienteNome(relatorio.clienteId)} disabled/></label>
        <label><span>Nome do cliente que aparecerá no relatório</span><input value={nomeClienteRelatorio} onChange={e=>setNomeClienteRelatorio(e.target.value)}/></label>
      </div>
      <div className="legacy-report-actions no-print"><button className="btn primary" onClick={imprimir}>Exportar em PDF / Imprimir</button></div>
      <RelatorioConteudo/>
    </Modal>}
  </section>
}
