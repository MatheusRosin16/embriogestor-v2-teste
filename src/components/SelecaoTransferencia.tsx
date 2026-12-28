import { useId, useState } from 'react'
import type { SearchOption } from './CrudUI'
/** Campo pesquisável por ID, com opções reais no celular (não depende de datalist do Safari). */
export function SelecaoTransferencia({value,onChange,options,placeholder,disabled=false,label}:{value:string;onChange:(v:string)=>void;options:SearchOption[];placeholder:string;disabled?:boolean;label?:string}){
  const listId=useId()
  const [aberto,setAberto]=useState(false)
  const [busca,setBusca]=useState('')
  const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR')
  const atual=options.find(o=>o.value===value)
  const filtradas=options.filter(o=>norm(o.label+' '+(o.search||'')).includes(norm(busca)))
  return <div className="te-selecao" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node)){if(aberto&&busca.trim()){const exata=filtradas.filter(o=>norm(o.label)===norm(busca));const escolhida=exata.length===1?exata[0]:filtradas.length===1?filtradas[0]:undefined;if(escolhida&&escolhida.value!==value)onChange(escolhida.value)}setAberto(false)}}}>
    <input aria-label={label||placeholder} aria-expanded={aberto} aria-controls={listId} autoComplete="off" disabled={disabled} placeholder={placeholder}
      value={aberto?busca:atual?.label||(value?'Não localizado':'')}
      onFocus={()=>{setBusca(atual?.label||'');setAberto(true)}}
      onChange={e=>{setBusca(e.target.value);setAberto(true)}}
      onClick={e=>e.currentTarget.select()}
      onKeyDown={e=>{
        if(e.key==='Escape'){setAberto(false);e.stopPropagation()}
        if(e.key==='Enter'&&aberto){e.preventDefault();e.stopPropagation();const exata=filtradas.filter(o=>norm(o.label)===norm(busca));const escolhida=exata.length===1?exata[0]:filtradas.length===1?filtradas[0]:undefined;if(escolhida){onChange(escolhida.value);setAberto(false)}}
      }}/>
    {aberto&&!disabled&&<div className="te-selecao-lista" id={listId}>
      {value&&<button type="button" onPointerDown={e=>e.preventDefault()} onClick={()=>{onChange('');setBusca('');setAberto(false)}}>Limpar seleção</button>}
      {filtradas.slice(0,60).map(o=><button type="button" key={o.value} onPointerDown={e=>e.preventDefault()} onClick={()=>{onChange(o.value);setAberto(false)}}>{o.label}</button>)}
      {!filtradas.length&&<span>Nenhum resultado.</span>}
      {filtradas.length>60&&<span>Digite mais caracteres para refinar a busca.</span>}
    </div>}
  </div>
}
