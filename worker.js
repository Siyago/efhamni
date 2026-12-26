export class GameRoom {
 constructor(ctx,env){this.ctx=ctx;this.env=env;this.room=null;this.sockets=new Map();this.timer=null;this.ready=ctx.storage.get("room").then(room=>{this.room=room||null;if(this.room?.phase==="playing")this.setTimer(Math.max(0,this.room.deadline-Date.now()),()=>this.reveal());if(this.room?.phase==="countdown")this.setTimer(Math.max(0,this.room.revealAt-Date.now()),()=>this.reveal())})}
 async fetch(request){
  await this.ready;
  const url=new URL(request.url);
  if(url.pathname==="/init"&&request.method==="POST"){if(this.room)return Response.json({error:"الغرفة موجودة بالفعل"},{status:409});const b=await request.json();this.room={code:b.code,hostId:null,maxPlayers:b.maxPlayers,duration:b.duration,players:[],phase:"lobby",round:0,deadline:0,revealAt:0,results:[],match:false};await this.ctx.storage.put("room",this.room);return Response.json({ok:true})}
  if(url.pathname==="/state")return this.room?Response.json(this.publicState()):new Response("Empty",{status:404});
  if(url.pathname==="/ws"&&request.headers.get("Upgrade")==="websocket")return this.join(url);
  return new Response("Not found",{status:404});
 }
 async join(url){
  if(!this.room)return Response.json({error:"الغرفة غير موجودة"},{status:404});
  const name=(url.searchParams.get("name")||"لاعب").trim().slice(0,18);
  const wantsHost=url.searchParams.get("host")==="1";
  if(!name)return Response.json({error:"اكتب اسم اللاعب"},{status:400});
  if(this.room.phase!=="lobby")return Response.json({error:"لا يمكن دخول الغرفة بعد بدء الجولة"},{status:410});
  if(this.room.players.length>=this.room.maxPlayers)return Response.json({error:"الغرفة مكتملة"},{status:409});
  if(wantsHost&&this.room.hostId)return Response.json({error:"المضيف موجود بالفعل"},{status:409});
  const pair=new WebSocketPair(),client=pair[0],server=pair[1];server.accept();
  const id=crypto.randomUUID();this.sockets.set(server,id);
  this.room.players.push({id,name,ready:false,word:""});
  if(wantsHost||!this.room.hostId)this.room.hostId=id;
  await this.ctx.storage.put("room",this.room);
  server.addEventListener("message",e=>this.message(server,e.data));
  server.addEventListener("close",()=>this.disconnect(server));
  server.addEventListener("error",()=>this.disconnect(server));
  this.broadcast();
  server.send(JSON.stringify({type:"state",you:id,state:this.publicState()}));
  return new Response(null,{status:101,webSocket:client});
 }
 async message(ws,raw){
  let m;try{m=JSON.parse(raw)}catch{return}
  const id=this.sockets.get(ws),r=this.room;if(!id||!r)return;
  const p=r.players.find(x=>x.id===id);if(!p)return;
  if(m.type==="settings"&&id===r.hostId&&r.phase==="lobby"){
   if([2,3,4].includes(m.maxPlayers)&&m.maxPlayers>=r.players.length)r.maxPlayers=m.maxPlayers;
   if([30,60,120,300].includes(m.duration))r.duration=m.duration;
  }
  if(m.type==="start"&&id===r.hostId&&r.phase==="lobby"&&r.players.length>=2){
   r.phase="playing";r.round++;r.players.forEach(x=>{x.ready=false;x.word=""});r.deadline=Date.now()+r.duration*1000;this.setTimer(r.duration*1000,()=>this.reveal());
  }
  if(m.type==="ready"&&r.phase==="playing"&&!p.ready){
   const word=String(m.word||"").trim().slice(0,30);if(!word){this.send(ws,{type:"error",message:"اكتب كلمة أولاً"});return}
   p.word=word;p.ready=true;
   if(r.players.every(x=>x.ready)){this.clearTimer();r.phase="countdown";r.revealAt=Date.now()+3000;this.broadcast();this.setTimer(3000,()=>this.reveal())}
  }
  if(m.type==="next"&&id===r.hostId&&r.phase==="results"){
   r.phase="playing";r.round++;r.results=[];r.match=false;r.revealAt=0;
   r.players.forEach(x=>{x.ready=false;x.word=""});
   r.deadline=Date.now()+r.duration*1000;
   this.setTimer(r.duration*1000,()=>this.reveal());
  }
  if(m.type==="restart"&&id===r.hostId&&r.phase==="results"){
   this.clearTimer();r.phase="playing";r.round=1;r.results=[];r.match=false;r.revealAt=0;
   r.players.forEach(x=>{x.ready=false;x.word=""});
   r.deadline=Date.now()+r.duration*1000;
   this.setTimer(r.duration*1000,()=>this.reveal());
  }
  await this.ctx.storage.put("room",r);
  this.broadcast();
 }
 normalize(s){return String(s||"").replace(/أ/g,"ا").replace(/ة/g,"ه").trim().replace(/\s+/g," ")}
 async reveal(){
  const r=this.room;if(!r||r.phase!=="playing"&&r.phase!=="countdown")return;
  this.clearTimer();r.phase="results";
  r.results=r.players.map(p=>({id:p.id,name:p.name,word:p.word,normalized:this.normalize(p.word)}));
  r.match=r.results.length===r.players.length&&r.results.length>=2&&r.results.every(x=>!!x.normalized&&x.normalized===r.results[0].normalized);
  r.deadline=0;r.revealAt=0;await this.ctx.storage.put("room",r);this.broadcast();
 }
 setTimer(ms,fn){this.clearTimer();this.timer=setTimeout(fn,ms)}
 clearTimer(){if(this.timer)clearTimeout(this.timer);this.timer=null}
 async disconnect(ws){const id=this.sockets.get(ws);this.sockets.delete(ws);if(!this.room||!id)return;this.room.players=this.room.players.filter(p=>p.id!==id);if(this.room.hostId===id){this.room.hostId=this.room.players[0]?.id||null}if(!this.room.players.length){this.clearTimer();this.room=null;await this.ctx.storage.delete("room");return}await this.ctx.storage.put("room",this.room);this.broadcast()}
 publicState(){if(!this.room)return null;const r=this.room;return {code:r.code,hostId:r.hostId,maxPlayers:r.maxPlayers,duration:r.duration,phase:r.phase,round:r.round,deadline:r.deadline,revealAt:r.revealAt,match:r.match,players:r.players.map(p=>({id:p.id,name:p.name,ready:p.ready})),results:r.results}}
 send(ws,data){try{ws.send(JSON.stringify(data))}catch{}}
 broadcast(){if(!this.room)return;const state=this.publicState();for(const [ws,id] of this.sockets)this.send(ws,{type:"state",you:id,state})}
}
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  const roomLookup=url.pathname.match(/^\/api\/rooms\/([A-Z0-9]{5})$/);
  if(roomLookup&&request.method==="GET"){const stub=env.ROOMS.get(env.ROOMS.idFromName(roomLookup[1]));const state=await stub.fetch("https://room/state");if(!state.ok)return Response.json({error:"الغرفة غير موجودة"},{status:404});const s=await state.json();return Response.json({code:s.code,players:s.players.length,maxPlayers:s.maxPlayers,phase:s.phase})}
  if(url.pathname==="/api/rooms"&&request.method==="POST"){
   let b;try{b=await request.json()}catch{return Response.json({error:"طلب غير صالح"},{status:400})}
   const name=String(b.name||"").trim().slice(0,18),maxPlayers=Number(b.maxPlayers),duration=Number(b.duration);
   if(!name||![2,3,4].includes(maxPlayers)||![30,60,120,300].includes(duration))return Response.json({error:"تحقق من الاسم والإعدادات"},{status:400});
   let code;for(let i=0;i<8;i++){code=Math.random().toString(36).slice(2,7).toUpperCase();const id=env.ROOMS.idFromName(code);const stub=env.ROOMS.get(id);const check=await stub.fetch("https://room/state");if(check.status===404)break;code=null}
   if(!code)return Response.json({error:"تعذر إنشاء رمز، حاول مجدداً"},{status:503});
   const stub=env.ROOMS.get(env.ROOMS.idFromName(code));await stub.fetch("https://room/init",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({code,maxPlayers,duration,name})});
   return Response.json({code});
  }
  const match=url.pathname.match(/^\/room\/([A-Z0-9]{5})$/);
  if(match){const stub=env.ROOMS.get(env.ROOMS.idFromName(match[1]));return stub.fetch(new Request("https://room/ws"+url.search,{headers:request.headers}))}
  return env.ASSETS.fetch(request);
 }
};