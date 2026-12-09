'use strict';
// Retratos vetoriais locais. Os IDs são estáveis entre dispositivos.
const men = ['Miguel','Kenji','Malik','Ravi','Tomás','Omar','Davi','Noah','Tariq','Gabriel','Iuri','Hugo','Caio','André','Akira','Samuel'];
const women = ['Amara','Mei','Helena','Aisha','Sofia','Priya','Yara','Luna','Inês','Zuri','Maya','Clara','Leila','Isabel','Hana','Valentina'];
const people = men.flatMap((m,i)=> i%2===0?[[m,'m',i],[women[i],'f',i]]:[[women[i],'f',i],[m,'m',i]]).map(([name,gender,i],id)=>({id,name,gender,file:`personagens/${gender}${String(i+1).padStart(2,'0')}.svg`,position:'50% 35%'}));
const $ = id=>document.getElementById(id);
let KEY='cara-a-cara-ilustrado-v1';
function randomBelow(n){const a=new Uint32Array(1),max=4294967296-(4294967296%n);do{crypto.getRandomValues(a)}while(a[0]>=max);return a[0]%n}
function randomDeck(previous=[]){
 let d;do{d=people.map(p=>p.id);for(let i=d.length-1;i>0;i--){const k=randomBelow(i+1);[d[i],d[k]]=[d[k],d[i]]}d=d.slice(0,16).sort((a,b)=>a-b)}while(d.length===previous.length&&d.every(x=>previous.includes(x)));return d;
}
function validDeck(d){return Array.isArray(d)&&d.length===16&&new Set(d).size===16&&d.every(i=>Number.isInteger(i)&&!!people[i])}
function localBoard(saved){const deck=validDeck(saved?.deck)?saved.deck:randomDeck();return {deck,chosen:deck.includes(saved?.chosen)?saved.chosen:null,hidden:!!saved?.hidden,flipped:Array.isArray(saved?.flipped)?[...new Set(saved.flipped.filter(i=>deck.includes(i)))]:[]}}
let state=localBoard(null);
try{state=localBoard(JSON.parse(localStorage.getItem(KEY)))}catch{}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));}catch(e){}}
function loadPortrait(img,p,onFail=()=>{}){
 img.onerror=null;img.onload=null;img.style.objectPosition=p.position;img.alt=p.name;img.hidden=false;
 img.onerror=()=>{img.hidden=true;onFail();};img.src=p.file;
}
const buttons=[];
people.forEach(p=>{
 const btn=document.createElement('button');btn.type='button';btn.className='card';
 const inner=document.createElement('span');inner.className='card-inner';
 const front=document.createElement('span');front.className='face front';
 const portrait=document.createElement('span');portrait.className='portrait';
 const initials=document.createElement('span');initials.className='initials';initials.textContent=p.name.split(/\s+/).slice(0,2).map(v=>v[0]).join('');initials.setAttribute('aria-hidden','true');
 const img=document.createElement('img');img.decoding='async';img.draggable=false;loadPortrait(img,p);portrait.append(initials,img);
 const name=document.createElement('span');name.className='name';name.textContent=p.name;
 front.append(portrait,name);
 const back=document.createElement('span');back.className='face back';back.setAttribute('aria-hidden','true');
 const mark=document.createElement('span');mark.className='back-mark';mark.textContent='?';
 const label=document.createElement('small');label.textContent='VIRADA';back.append(mark,label);inner.append(front,back);btn.append(inner);
 btn.addEventListener('click',()=>{const idx=state.flipped.indexOf(p.id);if(idx===-1)state.flipped.push(p.id);else state.flipped.splice(idx,1);updateBoard();save();});
 $('cards').append(btn);buttons.push({btn,front,back});
 const link=document.createElement('a');link.textContent=p.name;link.href=p.file;link.target='_blank';link.rel='noopener noreferrer';$('credit-list').append(link);
});
function updateBoard(){const flipped=new Set(state.flipped);buttons.forEach(({btn,front,back},i)=>{btn.hidden=!state.deck.includes(i);const off=flipped.has(i);btn.classList.toggle('flipped',off);btn.setAttribute('aria-pressed',String(off));btn.setAttribute('aria-label',off?'Carta virada — toque para reabrir':`${people[i].name} — toque para virar`);front.setAttribute('aria-hidden',String(off));back.setAttribute('aria-hidden',String(!off));});$('remaining').textContent=state.deck.filter(i=>!flipped.has(i)).length;}
let secretLoaded=null;
function updateSecret(){
 const p=people[state.chosen];const visible=!!p&&!state.hidden;
 const secret=$('secret'),img=$('secret-image'),name=$('secret-name');
 $('draw').disabled=!!p;$('draw').textContent=p?'Personagem sorteado':'Sortear personagem';
 $('visibility').disabled=!p;$('visibility').textContent=state.hidden&&p?'Revelar personagem':'Ocultar personagem';
 secret.classList.toggle('has-image',visible);name.hidden=!visible;
 if(visible){name.textContent=p.name;if(secretLoaded!==p.id){secretLoaded=p.id;loadPortrait(img,p,()=>{secret.classList.remove('has-image');$('placeholder-text').textContent='Retrato indisponível';});}else if(img.getAttribute('src')){img.hidden=false;}}
 else {img.onerror=null;img.onload=null;img.hidden=true;img.removeAttribute('src');img.alt='';secretLoaded=null;name.textContent='';$('placeholder-text').textContent=p?'Personagem oculto':'Sorteie uma carta';}
}
$('draw').addEventListener('click',()=>{if(state.chosen!==null)return;state.chosen=state.deck[randomBelow(state.deck.length)];state.hidden=false;updateSecret();save();});
$('visibility').addEventListener('click',()=>{if(state.chosen===null)return;state.hidden=!state.hidden;updateSecret();save();});
$('reset-board').addEventListener('click',()=>{state.flipped=[];updateBoard();save();});
$('new-game').addEventListener('click',()=>{if((state.chosen!==null||state.flipped.length)&&!window.confirm('Iniciar uma nova partida? O personagem e as cartas atuais serão reiniciados.'))return;state={deck:randomDeck(state.deck),chosen:null,hidden:false,flipped:[]};updateBoard();updateSecret();save();});
$('show-credits').addEventListener('click',e=>{e.preventDefault();$('creditos').showModal();});$('close-credits').addEventListener('click',()=>$('creditos').close());
updateBoard();updateSecret();save();
