import { useEffect, useState } from 'react'
import type { BancoEmbrioGestor, Producao } from '../types/domain'
import { fecharMes } from '../services/fechamentoMensal'
import './FechamentoMensal.css'

const meses=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']

export function FechamentoMensal({db,producoes,anoInicial,mesInicial,anos,profissional}:{db:BancoEmbrioGestor;producoes:Producao[];anoInicial:string;mesInicial:string;anos:string[];profissional:string}){
  const [ano,setAno]=useState(anoInicial)
  const [mes,setMes]=useState(mesInicial)
  const {total,clientes}=fecharMes(producoes,ano,mes)
  const nome=(id:string)=>db.clientes.find(c=>c.id===id)?.nome||'Cliente não identificado'
  const empresa=db.identidadeEmpresa
  const anosOpcoes=[...new Set([...anos,anoInicial,String(new Date().getFullYear())])].filter(Boolean).sort((a,b)=>b.localeCompare(a))
  const titulo=meses[Number(mes)-1]+' de '+ano
  const itens=[
    ['Total produzido (D7)',total.d7],
    ['Transferidos a fresco',total.fresco],
    ['Total transferidos + congelados',total.transferidosECongelados],
    ['Congelados DT',total.dt],
    ['Congelados VT',total.vt],
  ] as const
  useEffect(()=>()=>{
    document.body.classList.remove('fechamento-mensal-print')
  },[])
  function imprimir(){
    const anterior=document.title
    document.title='Fechamento_'+ano+'-'+mes
    document.body.classList.add('fechamento-mensal-print')
    const restaurar=()=>{
      document.body.classList.remove('fechamento-mensal-print')
      document.title=anterior
      window.removeEventListener('afterprint',restaurar)
    }
    window.addEventListener('afterprint',restaurar,{once:true})
    try {window.print()} catch {restaurar()}
  }
  return <section className="panel dashboard-fechamento">
    <div className="dashboard-section-head">
      <div><h2>Fechamento mensal de embriões</h2><p>Produções D7 do mês selecionado • {profissional}</p></div>
    </div>
    <div className="fechamento-controles no-print">
      <label className="field"><span>Ano</span><select value={ano} onChange={e=>setAno(e.target.value)}>{anosOpcoes.map(a=><option key={a}>{a}</option>)}</select></label>
      <label className="field"><span>Mês do fechamento</span><select value={mes} onChange={e=>setMes(e.target.value)}>{meses.map((m,i)=><option key={m} value={String(i+1).padStart(2,'0')}>{m}</option>)}</select></label>
      <button type="button" className="btn primary" onClick={imprimir}>Imprimir / PDF</button>
    </div>
    <div className="fechamento-relatorio">
      <div className="fechamento-titulo">
        {empresa?.logoDataUrl&&<img src={empresa.logoDataUrl} alt=""/>}
        <div><strong>{empresa?.nome||'SÊMINNA – Laboratório de Reprodução Animal'}</strong><h3>Fechamento mensal — {titulo}</h3><span>{profissional} • {total.servicos} serviço(s)</span></div>
      </div>
      <div className="fechamento-kpis">{itens.map(([label,valor])=><div key={label}><span>{label}</span><strong>{valor.toLocaleString('pt-BR')}</strong></div>)}</div>
      <div className="table-wrap fechamento-tabela"><table><thead><tr><th>Cliente</th><th>Serviços</th><th>Embriões D7</th><th>A fresco</th><th>DT</th><th>VT</th><th>Transferidos + congelados</th></tr></thead>
        <tbody>{[...clientes].sort((a,b)=>nome(a.clienteId).localeCompare(nome(b.clienteId),'pt-BR')).map(c=><tr key={c.clienteId}><td>{nome(c.clienteId)}</td><td>{c.servicos}</td><td>{c.d7}</td><td>{c.fresco}</td><td>{c.dt}</td><td>{c.vt}</td><td>{c.transferidosECongelados}</td></tr>)}
        {!clientes.length&&<tr><td colSpan={7}>Nenhuma produção registrada neste mês.</td></tr>}</tbody>
        <tfoot><tr><th>TOTAL</th><th>{total.servicos}</th><th>{total.d7}</th><th>{total.fresco}</th><th>{total.dt}</th><th>{total.vt}</th><th>{total.transferidosECongelados}</th></tr></tfoot>
      </table></div>
      <p className="fechamento-nota">Os valores são os registrados nas produções pela data D7. O estoque anterior e a utilização posterior de congelados não alteram o fechamento. O total transferidos + congelados corresponde a transferidos a fresco + DT + VT, sem contar novamente transferências de congelados.</p>
    </div>
  </section>
}
