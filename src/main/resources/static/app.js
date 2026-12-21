const $=id=>document.getElementById(id);
const show=(id,yes)=>$(id).hidden=!yes;
const say=message=>$('error').textContent=message;
async function api(path,body){
  const r=await fetch('/api/'+path,body===undefined?{}:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  if(!r.ok) throw Object.assign(new Error(r.status===403?'This room is full or access was denied.':r.status===404?'This room has closed.':'Request failed. Try again.'),{status:r.status});
  return r.json();
}
function on(id,fn){
  $(id).onclick=async()=>{say('');try{await fn()}catch(e){say(e.message)}};
}
let profiles=[],state={history:[],matches:[]};
async function choose(id,like=false){
  state=await api('deck',{id,like});
  draw();
}
function draw(){
  const hit=profiles.findIndex((p,i)=>(!$('filter').value||p.tags.includes($('filter').value))&&!state.history.some(c=>c.id===i));
  const card=$('card'),p=profiles[hit];
  $('matches').replaceChildren();
  if(!state.matches.length)$('matches').textContent='Like a profile to discover a mutual match.';
  for(const i of state.matches){
    const row=document.createElement('div');row.className='person';
    row.textContent='♥  '+profiles[i].name+' · '+profiles[i].city;
    $('matches').append(row);
  }
  if(p){
    const colors=[['#ed936d','#ad5261'],['#9bc6c8','#337b7a'],['#bcb1ee','#756da8']][hit%3];
    card.style.setProperty('--sky',colors[0]);card.style.setProperty('--hill',colors[1]);
    card.innerHTML='<div class="art"><div class="sun"></div><span></span><i></i></div><div class="pad"><h2></h2><p></p><div class="row tags"></div><div class="row actions"><button id="pass">Pass</button><button id="undo">↶ Undo</button><button class="hot" id="heart">♡ Like</button></div></div>';
    for(const [selector,value] of Object.entries({'span':p.city,'i':p.name[0],'h2':p.name+', '+p.age,'p':p.bio}))card.querySelector(selector).textContent=value;
    for(const tag of p.tags){const x=document.createElement('span');x.className='tag';x.textContent=tag;card.querySelector('.tags').append(x)}
    on('pass',()=>choose(hit));on('heart',()=>choose(hit,true));
  }else{
    card.innerHTML='<div class="pad"><h2>You’re caught up.</h2><p>Try another interest or undo your last choice.</p><button id="undo">↶ Undo</button> <button id="all">All interests</button></div>';
    on('all',()=>{$('filter').value='';draw()});
  }
  $('undo').disabled=!state.history.length;
  on('undo',()=>choose(-2));
}
$('filter').onchange=draw;
let room='',host=false,timer,pc,mic,display,sender,ready=false,candidates=[],negotiating=false;
const send=(type,data='')=>api('rooms/'+room,{type,data});
function roomView(){
  show('discover',false);show('room',true);show('home',false);show('open',false);
}
async function start(){
  room=await api('rooms',{});location.hash=room;roomView();
  $('link').value=location.href;poll();
}
on('invite',start);on('open',start);
on('copy',async()=>{await navigator.clipboard.writeText($('link').value);$('copy').textContent='Copied ✓'});
on('join',async()=>{await send('join');show('join',false);poll()});
$('intro').onsubmit=async e=>{
  e.preventDefault();
  try{
    const res=await fetch('/api/rooms/'+room+'/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:$('nickname').value.trim(),age:Number($('age').value),bio:$('bio').value.trim()})});
    if(!res.ok)throw Error('Check your profile details. Both participants must be 18 or older.');
    show('intro',false);say('');
  }catch(err){say(err.message)}
};
on('like',async()=>{await send('like');show('like',false)});
on('leave',async()=>{
  clearTimeout(timer);stop();
  if(room && $('join').hidden)await send('leave').catch(()=>{});
  location.replace(location.pathname);
});
function line(who,text){
  const p=document.createElement('p');p.textContent=who+' · '+text;$('log').append(p);
  if($('log').childElementCount>100)$('log').firstChild.remove();
  $('log').scrollTop=$('log').scrollHeight;
}
$('form').onsubmit=async e=>{
  e.preventDefault();const text=$('msg').value.trim();if(!text)return;
  try{await send('chat',text);line('You',text);$('msg').value=''}catch(err){say(err.message)}
};
async function poll(){
  try{
    const r=await send('poll');host=r.host;
    const other=r.other;
    $('status').textContent=r.matched?'♥ It’s a match! Say hello or start a voice date.':!r.introduced?'Create your 18+ dating profile to begin.':!r.joined?'Share your invite with one person.':!other?'Waiting for your date’s profile…':r.liked?'Like sent. Chat unlocks if they like you back.':'See a spark? Like their profile or end the introduction.';
    show('intro',!r.introduced);
    show('sharing',host&&r.introduced&&!r.joined);
    show('date',!!other&&r.introduced);
    if(other){
      $('theirName').textContent=other.name+', '+other.age;
      $('theirBio').textContent='My ideal first date: '+other.bio;
    }
    show('like',!!other&&r.introduced&&!r.liked);show('paired',r.matched);
    $('leave').textContent=r.matched?'Unmatch':other?'Pass & leave':'End introduction';
    for(const event of r.events)await receive(event);
  }catch(e){
    if([403,404].includes(e.status)){stop();show('date',false);show('intro',false);show('paired',false);show('sharing',false);show('like',false);$('status').textContent=e.message;return}
    say(e.message);
  }
  timer=setTimeout(poll,1200);
}
function stopShare(){
  display?.getTracks().forEach(t=>t.stop());display=null;
  sender?.replaceTrack(null).catch(()=>{});show('preview',false);$('preview').srcObject=null;
  $('screen').textContent='Share screen';
}
function stop(){
  stopShare();pc?.close();pc=null;sender=null;
  mic?.getTracks().forEach(t=>t.stop());mic=null;ready=false;negotiating=false;candidates=[];
  for(const id of ['remote','sound']){$(id).srcObject=null;show(id,false)}
  for(const id of ['end','screen','mute'])show(id,false);
  $('mute').textContent='Mute';show('call',true);$('connection').textContent='Call ended.';
}
function wire(type,value){return send(type,JSON.stringify(value))}
async function offer(){
  if(!host||!ready||!pc||negotiating)return;
  negotiating=true;
  await pc.setLocalDescription(await pc.createOffer());
  await wire('offer',pc.localDescription);
}
on('call',async()=>{
  if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw Error('Use a browser with WebRTC and microphone support.');
  $('call').disabled=true;
  try{
    mic=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    const peer=pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
    setTimeout(()=>{if(pc===peer && peer.connectionState!=='connected') $('connection').textContent='Still waiting. Check that both people joined audio. If both joined, end the call and try another network.'},25000);
    peer.addTrack(mic.getAudioTracks()[0],mic);
    if(host)sender=peer.addTransceiver('video',{direction:'sendrecv'}).sender;
    peer.onicecandidate=e=>{if(e.candidate&&peer===pc)wire('ice',e.candidate).catch(err=>say(err.message))};
    peer.ontrack=({track})=>{
      const id=track.kind==='audio'?'sound':'remote',el=$(id);
      el.srcObject=new MediaStream([track]);
      const play=()=>{show(id,true);el.play().catch(()=>say('Press play to start incoming media.'))};
      track.onunmute=play;track.onmute=()=>show(id,false);
      if(!track.muted)play();
    };
    peer.onconnectionstatechange=()=>{
      if(peer!==pc)return;
      const s=peer.connectionState;
      $('connection').textContent=s==='failed'?'Connection failed. End the call and retry on another network.':'Audio · '+s;
      show('screen',s==='connected');
    };
    $('connection').textContent='Waiting for the other person to join audio…';
    show('call',false);show('mute',true);show('end',true);
    if(host)await offer();else await send('ready');
  }catch(e){stop();throw e}finally{$('call').disabled=false}
});
async function receive({type,data}){
  if(type==='chat')return line($('theirName').textContent,data);
  if(type==='hangup')return stop();
  if(type==='ready'&&host){ready=true;return offer()}
  if(!pc)return;
  const value=JSON.parse(data);
  if(type==='ice'){
    if(pc.remoteDescription)await pc.addIceCandidate(value);else candidates.push(value);
    return;
  }
  if((type==='offer'&&!host)||(type==='answer'&&host)){
    await pc.setRemoteDescription(value);
    if(!host){
      const video=pc.getTransceivers().find(t=>t.receiver.track.kind==='video');
      video.direction='sendrecv';sender=video.sender;
      await pc.setLocalDescription(await pc.createAnswer());await wire('answer',pc.localDescription);
    }
    for(const c of candidates)await pc.addIceCandidate(c);
    candidates=[];
  }
}
on('mute',()=>{const t=mic.getAudioTracks()[0];t.enabled=!t.enabled;$('mute').textContent=t.enabled?'Mute':'Unmute'});
on('end',async()=>{stop();await send('hangup')});
on('screen',async()=>{
  if(display)return stopShare();
  if(!navigator.mediaDevices.getDisplayMedia)throw Error('Use a desktop browser to share a screen.');
  const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
  display=stream;
  try{
    const t=stream.getVideoTracks()[0];t.onended=stopShare;
    await sender.replaceTrack(t);$('preview').srcObject=stream;
    show('preview',true);$('screen').textContent='Stop sharing';
  }catch(e){stopShare();throw e}
});
window.addEventListener('pagehide',()=>{clearTimeout(timer);stop()});
async function init(){
  const token=location.hash.slice(1);
  if(/^[a-f0-9-]{36}$/.test(token)){
    room=token;roomView();show('join',true);
    $('status').textContent='You have a dating invitation. Adults only. Join only if you trust the sender. No microphone or screen is shared when joining.';
    return;
  }
  profiles=await api('profiles');
  for(const tag of [...new Set(profiles.flatMap(p=>p.tags))].sort())$('filter').add(new Option(tag,tag));
  await choose(-1);
}
init().catch(e=>say(e.message));
