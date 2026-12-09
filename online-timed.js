/* Two-player online mode. Board eliminations stay private on this device. */
(()=>{
'use strict';
const SESSION='caracara.illustrated.online.timed.room', NAME='caracara.illustrated.online.name', alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const el=id=>document.getElementById(id);
const read=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}};
const write=(k,v)=>{try{if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(v))}catch{}};
let db,api,uid,connection,code='',room=null,unsubscribe=null,busy=false,live=false,roundKey='',loadingSecret='',resolving=false,epoch=0,localMode=false,resultKey='',advancing=false,lastAdvance=0;
const lobby=el('online-lobby'), form=el('online-form'), waiting=el('online-wait'), status=el('online-status'), action=el('online-action'), modal=el('online-dialog');
const roomRef=(c=code)=>api.doc(db,'caraCaraTimedRooms',c);
const secretRef=(c=code)=>api.doc(db,'caraCaraTimedRooms',c,'secrets',uid);
const other=r=>r.ids.find(id=>id!==uid);
const rnd=()=> 'FX'+Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>alphabet[n%alphabet.length]).join('');
const message=(s='')=>{el('online-error').textContent=s;el('online-error').hidden=!s;el('online-board-error').textContent=s;el('online-board-error').hidden=!s;el('online-modal-error').textContent=s;el('online-modal-error').hidden=!s};
function error(e){console.error(e);message(e.code==='permission-denied'?'Acesso negado. Confira se as regras do Firebase foram publicadas.':e.code==='unavailable'?'Sem conexão. Tente novamente.':e.message||'Não foi possível concluir.')}
async function connect(){
 if(!connection)connection=(async()=>{
  const {firebaseConfig}=await import('./firebase-config.js');
  const base='https://www.gstatic.com/firebasejs/13.4.0/';
  const [a,b,c]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);
  const app=a.initializeApp(firebaseConfig),auth=b.getAuth(app);await auth.authStateReady();if(!auth.currentUser)await b.signInAnonymously(auth);
  uid=auth.currentUser.uid;api=c;db=c.getFirestore(app);
 })().catch(e=>{connection=null;throw e});
 return connection;
}
function name(){const n=el('online-name').value.trim();if(!n||n.length>24)throw Error('Informe um nome de até 24 caracteres.');write(NAME,n);return n}
function initial(n){return {host:uid,ids:[uid],players:{[uid]:n},phase:'lobby',round:1,ready:{},guesser:'',guess:-1,winner:'',revealed:-1,deck:[],turn:'',turnStarted:null}}
async function transaction(fn,c=code){return api.runTransaction(db,async tx=>{const ref=roomRef(c),s=await tx.get(ref);if(!s.exists())throw Error('Sala encerrada.');const r=s.data();if(!r.ids.includes(uid))throw Error('Você não pertence a esta sala.');return fn(tx,ref,r)})}
async function act(fn){if(busy)return;busy=true;message();render();try{await fn()}catch(e){error(e)}finally{busy=false;render()}}
async function create(){const n=name();await connect();for(let i=0;i<5;i++){const c=rnd(),ok=await api.runTransaction(db,async tx=>{const ref=roomRef(c),s=await tx.get(ref);if(s.exists())return false;tx.set(ref,initial(n));return true});if(ok){attach(c);return}}throw Error('Não foi possível criar a sala.')}
async function join(){const n=name(),c=el('online-code').value.trim().toUpperCase();if(!/^FX[A-HJ-NP-Z2-9]{6}$/.test(c))throw Error('Código inválido para esta edição.');await connect();await api.runTransaction(db,async tx=>{const ref=roomRef(c),s=await tx.get(ref);if(!s.exists())throw Error('Sala não encontrada.');const r=s.data();if(r.ids.includes(uid))return;if(r.ids.length>=2||r.phase!=='lobby')throw Error('Sala cheia.');tx.update(ref,{ids:[...r.ids,uid],players:{...r.players,[uid]:n},phase:'setup',deck:randomDeck()})});attach(c)}
function boardKey(r){return ['caracara.illustrated.online.timed.board',uid,code,r.round].join(':')}
function loadBoard(r){const k=boardKey(r);if(roundKey===k)return;roundKey=k;loadingSecret='';const saved=read(k);KEY=k;state={deck:r.deck,chosen:null,hidden:!!saved?.hidden,flipped:Array.isArray(saved?.flipped)?saved.flipped.filter(i=>r.deck.includes(i)):[]};updateBoard();updateSecret();if(modal.open)modal.close();if(el('result-dialog').open)el('result-dialog').close()}
function attach(c){
 unsubscribe?.();const token=++epoch;code=c;room=null;live=false;roundKey='';localMode=false;resultKey='';write(SESSION,c);render();
 unsubscribe=api.onSnapshot(roomRef(c),{includeMetadataChanges:true},snap=>{
  if(token!==epoch)return;
  if(!snap.exists()){if(!snap.metadata.fromCache)detach('Sala encerrada.');return}
  const next=snap.data();if(!next.ids.includes(uid)){detach('Você não pertence a esta sala.');return}
  room=next;live=!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites;
  if(room.phase!=='lobby')loadBoard(room);
  if(live&&room.phase!=='lobby'&&(room.phase!=='setup'||room.ready[uid])&&state.chosen===null)loadSecret(token,room.round);
  render();
  if(live&&room.phase==='guess'&&room.guesser!==uid)resolveGuess(token,room.round);
 },e=>{if(token===epoch){live=false;error(e);render()}});
}
async function loadSecret(token,round){const key=token+':'+round;if(loadingSecret===key)return;loadingSecret=key;try{const s=await api.getDocFromServer(secretRef());if(token!==epoch||room?.round!==round)return;if(s.exists()&&s.data().round===round){state.chosen=s.data().card;updateSecret();save();render()}}catch(e){if(token===epoch){loadingSecret='';error(e)}}}
function detach(msg=''){++epoch;unsubscribe?.();unsubscribe=null;code='';room=null;live=false;roundKey='';loadingSecret='';resolving=false;write(SESSION,null);if(modal.open)modal.close();if(el('result-dialog').open)el('result-dialog').close();render();message(msg)}
async function leave(){if(!code){detach();return}if(!confirm('Encerrar esta sala para os dois jogadores?'))return;await transaction((tx,ref)=>tx.delete(ref));detach('Sala encerrada.')}
async function draw(){const card=room.deck[randomBelow(room.deck.length)];await transaction((tx,ref,r)=>{if(r.phase!=='setup'||r.ready[uid])return;const ready={...r.ready,[uid]:true},both=Object.keys(ready).length===2;tx.set(secretRef(),{round:r.round,card});tx.update(ref,{ready,phase:both?'playing':'setup',turn:both?r.ids[(r.round-1)%2]:'',turnStarted:both?api.serverTimestamp():null})})}
async function guess(card){if(!Number.isInteger(card)||!people[card])throw Error('Escolha um personagem.');await transaction((tx,ref,r)=>{if(r.phase!=='playing'||!r.deck.includes(card))throw Error('Chute indisponível.');tx.update(ref,{phase:'guess',guess:card,guesser:uid})})}
async function resolveGuess(token,round){
 if(resolving)return;resolving=true;
 try{await transaction(async(tx,ref,r)=>{if(token!==epoch||r.round!==round||r.phase!=='guess'||r.guesser===uid)return;const s=await tx.get(secretRef());if(!s.exists()||s.data().round!==r.round)throw Error('Personagem indisponível.');const card=s.data().card;tx.update(ref,{phase:'finished',winner:r.guess===card?r.guesser:uid,revealed:card,ready:{}})})}
 catch(e){if(token===epoch)error(e)}finally{resolving=false}
}
async function rematch(){await transaction((tx,ref,r)=>{if(r.phase!=='finished'||r.ready[uid])return;if(Object.keys(r.ready).length===1)tx.update(ref,{ready:{},phase:'setup',round:r.round+1,guesser:'',guess:-1,winner:'',revealed:-1,deck:randomDeck(r.deck),turn:'',turnStarted:null});else tx.update(ref,{ready:{[uid]:true}})})}
function openActions(){if(!room||!live||busy||room.phase!=='playing')return;const select=el('online-guess');select.replaceChildren(new Option('Escolher personagem',''));for(const p of room.deck.map(i=>people[i]).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')))select.add(new Option(p.name,p.id));modal.showModal()}
function render(){
 const inBoard=!!room&&room.phase!=='lobby';document.body.classList.toggle('online-active',inBoard);document.body.classList.toggle('local-active',localMode);
 lobby.hidden=inBoard||localMode;form.hidden=!!code;waiting.hidden=!code;el('room-code').textContent=code;el('room-players').textContent=room?Object.values(room.players).join('  ·  ')+'  ('+room.ids.length+'/2)':'Conectando…';
 el('create-room').disabled=busy;el('join-room').disabled=busy;el('leave-wait').disabled=busy;el('copy-room').disabled=!code;el('local-play').disabled=busy;
 if(!inBoard){el('turn-clock').hidden=true;el('turn-progress').hidden=true;return;}
 const r=room,op=r.players[other(r)]||'Oponente';
 for(const b of modal.querySelectorAll('button:not(#online-close)'))b.disabled=busy||!live;
 el('online-room-label').textContent='Sala '+code;el('online-leave').disabled=busy||!live;el('online-round').textContent='Rodada '+r.round+' · '+op;
 let line='',detail='',label='',enabled=false;
 if(r.phase==='setup'){line=r.ready[uid]?'Aguardando '+op:'Sorteie seu personagem';detail=Object.keys(r.ready).length+'/2 prontos'}
 if(r.phase==='playing'){line='Agora é a vez de '+r.players[r.turn]+' perguntar.';label='Chutar';enabled=true}
 if(r.phase==='guess'){line='Verificando chute…';detail=people[r.guess]?.name||''}
 if(r.phase==='finished'){line=r.winner===uid?'Você venceu!':'Você perdeu!';detail='Chute: '+people[r.guess]?.name+' · Personagem: '+people[r.revealed]?.name;label=r.ready[uid]?'Aguardando oponente':'Jogar novamente';enabled=!r.ready[uid]}
 status.textContent=live?line:'Reconectando…';el('online-detail').textContent=detail;action.textContent=label||'Aguarde';action.hidden=!label;action.disabled=!enabled||!live||busy;
 el('draw').disabled=r.phase!=='setup'||!!r.ready[uid]||!live||busy;el('draw').textContent=r.ready[uid]&&r.phase==='setup'?'Personagem sorteado':state.chosen!==null?'Personagem sorteado':'Sortear personagem';
 el('visibility').disabled=state.chosen===null;el('new-game').hidden=true;
 el('result-rematch').disabled=busy||!live||r.phase!=='finished'||!!r.ready[uid];el('result-rematch').textContent=r.ready[uid]?'Aguardando oponente':'Jogar novamente';
 if(live&&r.phase==='finished')showResult(r);
 tick();
}
function tick(){
 const clock=el('turn-clock'),bar=el('turn-progress');
 const running=room?.phase==='playing'&&!!room.turnStarted?.toMillis;
 clock.hidden=!running;bar.hidden=!running;
 if(!running)return;
 const start=room.turnStarted.toMillis(),remaining=Math.max(0,Math.min(60,Math.ceil((start+60000-Date.now())/1000)));
 clock.textContent='0'+Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
 clock.classList.toggle('urgent',remaining<=10);bar.style.setProperty('--remaining',remaining/60*100+'%');bar.classList.toggle('urgent',remaining<=10);
 if(remaining===0&&live&&!advancing&&Date.now()-lastAdvance>=1800)advanceTurn(start,room.round,epoch);
}
async function advanceTurn(start,round,token){
 advancing=true;lastAdvance=Date.now();
 try{await transaction((tx,ref,r)=>{
  if(token!==epoch||r.phase!=='playing'||r.round!==round||r.turnStarted?.toMillis()!==start)return;
  tx.update(ref,{turn:r.ids.find(id=>id!==r.turn),turnStarted:api.serverTimestamp()});
 })}catch(e){if(e.code!=='permission-denied'&&token===epoch)console.warn('Turno:',e)}finally{advancing=false}
}
setInterval(tick,250);
document.addEventListener('visibilitychange',tick);
function showResult(r){
 const k=code+':'+r.round;if(resultKey===k)return;resultKey=k;
 if(modal.open)modal.close();
 const won=r.winner===uid,d=el('result-dialog'),field=el('result-confetti');
 d.classList.toggle('victory',won);d.classList.toggle('defeat',!won);
 el('result-symbol').textContent=won?'★':'×';el('result-title').textContent=won?'Você venceu!':'Você perdeu!';
 el('result-person').textContent=people[r.revealed]?.name||'';
 el('result-caption').textContent=r.guess===r.revealed?'Personagem descoberto':'O personagem correto era';
 field.replaceChildren();
 if(won&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
  const colors=['#f2c879','#ffe3a1','#55d6a1','#6ba8ff','#ff88a7','#f5f1e9'];
  for(let i=0;i<75;i++){const p=document.createElement('i');p.style.setProperty('--x',Math.round(Math.random()*100)+'%');p.style.setProperty('--drift',(Math.random()*200-100)+'px');p.style.setProperty('--spin',(Math.random()*1080-540)+'deg');p.style.setProperty('--duration',(1.7+Math.random()*1.8)+'s');p.style.setProperty('--delay',(Math.random()*.55)+'s');p.style.background=colors[i%colors.length];field.append(p)}
 }
 if(!d.open)d.showModal();
}
el('result-close').onclick=()=>el('result-dialog').close();
el('result-rematch').onclick=()=>act(rematch);
function copyCode(){if(navigator.clipboard?.writeText)navigator.clipboard.writeText(code).then(()=>{el('copy-room').textContent='Copiado';setTimeout(()=>el('copy-room').textContent='Copiar',1300)}).catch(()=>prompt('Código da sala:',code));else prompt('Código da sala:',code)}
el('online-name').value=read(NAME)||'';el('online-code').value=new URLSearchParams(location.search).get('sala')||'';
el('create-room').onclick=()=>act(create);el('join-room').onclick=()=>act(join);el('copy-room').onclick=copyCode;el('leave-wait').onclick=()=>act(leave);el('online-leave').onclick=()=>act(leave);
el('local-play').onclick=()=>{localMode=true;KEY='cara-a-cara-ilustrado-v1';state=localBoard(read(KEY));save();updateBoard();updateSecret();el('new-game').hidden=false;render()};
el('online-back').onclick=()=>{localMode=false;render()};
el('draw').addEventListener('click',e=>{if(localMode)return;e.stopImmediatePropagation();if(room)act(draw)},true);
el('new-game').addEventListener('click',e=>{if(localMode)return;e.stopImmediatePropagation()},true);
action.onclick=()=>{if(room?.phase==='finished')act(rematch);else openActions()};
el('online-close').onclick=()=>modal.close();
el('online-submit-guess').onclick=()=>act(async()=>{const v=el('online-guess').value;if(v==='')throw Error('Escolha um personagem.');if(!confirm('Se errar, o adversário vence. Confirmar chute?'))return;await guess(Number(v));if(modal.open)modal.close()});
window.addEventListener('offline',()=>{live=false;render()});
render();const saved=read(SESSION);if(typeof saved==='string'&&/^FX[A-HJ-NP-Z2-9]{6}$/.test(saved))act(async()=>{await connect();attach(saved)});
})();
