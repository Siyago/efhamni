const $=id=>document.getElementById(id);
let socket=null,roomCode="",playerName="",isHost=false,playerId="",gameState=null,localDeadline=0,tick=null,lastPhase="",countdownTick=null;
const show=id=>$(id).classList.remove("hidden"),hide=id=>$(id).classList.add("hidden");
const err=(id,msg)=>$(id).textContent=msg||"";
function cleanName(v){return v.trim().slice(0,18)}
async function createRoom(){
 playerName=cleanName($("playerName").value);if(!playerName)return err("homeError","اكتب اسمك أولاً.");
 $("createBtn").disabled=true;err("homeError","");
 try{const r=await fetch("/api/rooms",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:playerName,maxPlayers:+$("maxPlayers").value||4,duration:+$("duration").value||60})});const d=await r.json();if(!r.ok)throw Error(d.error||"تعذر إنشاء الغرفة");roomCode=d.code;isHost=true;connect()}catch(e){err("homeError",e.message)}finally{$("createBtn").disabled=false}
}
async function joinRoom(){
 playerName=cleanName($("playerName").value);roomCode=$("roomCode").value.trim().toUpperCase();if(!playerName)return err("homeError","اكتب اسمك أولاً.");if(!/^[A-Z0-9]{5}$/.test(roomCode))return err("homeError","تأكد من رمز الغرفة، يجب أن يتكون من 5 خانات.");isHost=false;$("joinBtn").disabled=true;err("homeError","");try{const r=await fetch("/api/rooms/"+roomCode);const d=await r.json();if(!r.ok)throw Error(d.error||"الغرفة غير موجودة");if(d.phase!=="lobby")throw Error("بدأت الجولة بالفعل، اطلب من المضيف إنشاء جولة جديدة.");if(d.players>=d.maxPlayers)throw Error("الغرفة مكتملة.");connect()}catch(e){err("homeError",e.message)}finally{$("joinBtn").disabled=false}
}
function connect(){
 err("homeError","");const protocol=location.protocol==="https:"?"wss:":"ws:";socket=new WebSocket(protocol+"//"+location.host+"/room/"+roomCode+"?name="+encodeURIComponent(playerName)+"&host="+(isHost?"1":"0"));
 socket.onopen=()=>{hide("home");show("lobby");$("shownCode").textContent=roomCode;err("lobbyError","")};
 socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.type==="error"){err("lobbyError",m.message);err("gameError",m.message);return}if(m.type==="state"){gameState=m.state;playerId=m.you;render()}};
 socket.onclose=()=>{if(!gameState){show("home");hide("lobby");err("homeError","تعذر الاتصال بالغرفة. تحقق من الرمز وحاول مجدداً.")}else if(!["finished","results"].includes(gameState.phase)){err("gameError","انقطع الاتصال. حدّث الصفحة وحاول الدخول مجدداً.")}};
 socket.onerror=()=>err("lobbyError","حدث خطأ في الاتصال.");
}
function send(type,data={}){if(socket&&socket.readyState===WebSocket.OPEN)socket.send(JSON.stringify({type,...data}))}
function render(){
 const s=gameState;if(!s)return;if(s.phase==="playing"&&lastPhase!=="playing")$("wordInput").value="";lastPhase=s.phase;$("shownCode").textContent=roomCode;
 $("playerCount").textContent=s.players.length+"/"+s.maxPlayers;
 $("players").innerHTML=s.players.map(p=>'<li><span>'+escapeHtml(p.name)+(p.id===s.hostId?' 👑':'')+'</span><span class="player-status">'+(p.ready?'مستعد':'بانتظار')+'</span></li>').join("");
 isHost=playerId===s.hostId;if(isHost){show("hostSettings");$("maxPlayers").value=s.maxPlayers;$("duration").value=s.duration}else hide("hostSettings");
 if(s.phase==="lobby"){show("lobby");hide("game");$("startBtn").classList.toggle("hidden",!isHost||s.players.length<2);$("startBtn").disabled=s.players.length<2;return}
 hide("lobby");show("game");$("roundLabel").textContent="الجولة "+s.round;
 if(s.phase==="playing"){show("wordArea");hide("waitingArea");hide("countdownArea");hide("resultsArea");$("phaseTitle").textContent="اكتب كلمتك";$("phaseHint").textContent="اختر كلمة في بالك، ولا تخلي أحد يشوفها!";$("wordInput").disabled=!!s.players.find(p=>p.id===playerId)?.ready;$("readyBtn").disabled=$("wordInput").disabled;$("readyBtn").textContent=$("wordInput").disabled?"أنت مستعد!":"مستعد!!";localDeadline=s.deadline||0;startTicker();return}
 if(s.phase==="countdown"){hide("wordArea");hide("waitingArea");hide("resultsArea");show("countdownArea");$("phaseTitle").textContent="استعدوا!";$("phaseHint").textContent="";if(countdownTick)clearInterval(countdownTick);const updateCountdown=()=>{$("countdownArea").textContent=Math.max(1,Math.ceil((s.revealAt-Date.now())/1000))};updateCountdown();countdownTick=setInterval(updateCountdown,100);return}
 if(s.phase==="results"){if(countdownTick)clearInterval(countdownTick);hide("wordArea");hide("waitingArea");hide("countdownArea");show("resultsArea");stopTicker();const mine=s.results.find(x=>x.id===playerId);const won=!!(s.match&&mine?.normalized&&s.results.some(x=>x.id!==playerId&&x.normalized===mine.normalized));$("resultMessage").textContent=won?"فزت! تطابقت كلمتك 🎉":s.match?"خسرت هذه الجولة":"ما تطابقت الكلمات هذه المرة";$("resultMessage").classList.toggle("loss",!won);$("roundCount").textContent=s.match?"وجدتم الكلمة بعد "+s.round+" جولات.":"عدد الجولات حتى الآن: "+s.round;$("resultsList").innerHTML=s.results.map(x=>{const winner=!!(x.normalized&&s.results.some(y=>y.id!==x.id&&y.normalized===x.normalized));return '<li><span>'+escapeHtml(x.name)+(winner?" 🏆":"")+(x.id===playerId?" (أنت)":"")+'</span><strong>'+escapeHtml(x.word||"—")+'</strong></li>'}).join("");if(isHost){show("nextBtn");$("nextHint").textContent="ابدأ جولة جديدة عندما تكونون مستعدين."}else{$("nextHint").textContent="بانتظار المضيف لبدء الجولة التالية."}return}
}
function startTicker(){stopTicker();const update=()=>{if(!localDeadline)return;const left=Math.max(0,Math.ceil((localDeadline-Date.now())/1000));$("timer").textContent=String(Math.floor(left/60)).padStart(2,"0")+":"+String(left%60).padStart(2,"0")};update();tick=setInterval(update,250)}
function stopTicker(){if(tick)clearInterval(tick);tick=null}
function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
$("createBtn").onclick=createRoom;$("joinBtn").onclick=joinRoom;
$("copyCode").onclick=async()=>{try{await navigator.clipboard.writeText(roomCode);$("copyCode").textContent="تم النسخ ✓";setTimeout(()=>$("copyCode").textContent="نسخ الرمز",1400)}catch{$("copyCode").textContent=roomCode}};
$("startBtn").onclick=()=>send("start");$("readyBtn").onclick=()=>{const word=$("wordInput").value.trim();if(!word)return err("gameError","اكتب كلمة أولاً.");send("ready",{word});$("wordInput").disabled=true;$("readyBtn").disabled=true};$("nextBtn").onclick=()=>send("next");function leaveRoom(){if(socket)socket.close();location.reload()}
$("leaveBtn").onclick=leaveRoom;$("gameLeaveBtn").onclick=leaveRoom;
$("maxPlayers").onchange=()=>send("settings",{maxPlayers:+$("maxPlayers").value});$("duration").onchange=()=>send("settings",{duration:+$("duration").value});
$("roomCode").addEventListener("input",e=>e.target.value=e.target.value.toUpperCase());
