const $ = id => document.getElementById(id);
const history = [];
let isAdmin = false;
let latest = null;
let toastTimer;

function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}
function addAlert(message, type="") {
  const box = $("alerts"); const item = document.createElement("div");
  item.className = `alert-item ${type}`; item.textContent = `${new Date().toLocaleTimeString()} · ${message}`;
  box.prepend(item); while (box.children.length > 5) box.lastChild.remove();
}
function classify(raw) {
  // Raw resistive readings are not a calibrated moisture percentage.
  if (raw > 950) return ["Very dry", "dry"];
  if (raw > 700) return ["Dry", "dry"];
  if (raw > 400) return ["Moderate", "moderate"];
  return ["Wet", "moist"];
}
function updateSensors(values) {
  let valid = 0;
  values.forEach((raw, index) => {
    if (!Number.isFinite(raw)) return;
    valid++;
    const n=index+1, [label, cls]=classify(raw), card=$(`sensorCard${n}`);
    $(`sensorValue${n}`).innerHTML = `${raw} <small>/ 1023</small>`;
    $(`sensorBar${n}`).style.width = `${Math.max(0,Math.min(100,raw/1023*100))}%`;
    $(`sensorState${n}`).textContent = label;
    card.classList.remove("moist","moderate","dry","stale"); card.classList.add(cls);
  });
  $("activeSensors").textContent = `${valid} / 6`;
  const avg = values.reduce((a,b)=>a+b,0)/values.length;
  $("layer0").textContent = classify(values[0])[0];
  $("layer1").textContent = classify((values[1]+values[2])/2)[0];
  $("layer2").textContent = classify((values[3]+values[4])/2)[0];
  $("waterLabel").textContent = `S6 aquifer-zone reading: ${values[5]}`;
  // Visual is illustrative only; it does not claim to measure water volume.
  $("aquiferWater").style.height = `${70 + Math.max(0,Math.min(40,(1023-values[5])/1023*40))}px`;
}
function updatePump(on) {
  $("pumpStatus").textContent = on ? "RUNNING" : "STOPPED";
  $("pumpTitle").textContent = on ? "PUMP RUNNING" : "PUMP STOPPED";
  $("pumpBig").textContent = on ? "💦" : "💧";
  $("pumpDescription").textContent = on ? "Arduino reports that the pump is ON." : "Arduino reports that the pump is OFF.";
  $("pumpDisplay").classList.toggle("running", !!on);
  $("pumpDisplay").classList.toggle("stopped", !on);
}
function drawHistory() {
  const chart=$("historyChart");
  if (!history.length) { chart.innerHTML='<div class="empty-chart">Waiting for live sensor data…</div>'; return; }
  const w=700,h=145, colors=["#279bd5","#39ad83","#f2a64a"], indices=[0,2,5];
  const lines=indices.map((idx,j)=>{
    const pts=history.map((row,i)=>`${history.length===1?0:i/(history.length-1)*w},${h-(row[idx]/1023*h)}`).join(" ");
    return `<polyline points="${pts}" fill="none" stroke="${colors[j]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  }).join("");
  chart.innerHTML=`<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${lines}</svg>`;
}
function render(data) {
  latest=data;
  const online=!!data.online;
  $("connectionPill").classList.toggle("connected",online);
  $("connectionPill").classList.toggle("offline",!online);
  $("connectionText").textContent=online?"Arduino host online":"Host / Arduino offline";
  $("aquiferStatus").textContent=online?"Connected":"Offline";
  $("aquiferHint").textContent=online?"Live data from host laptop":"Waiting for serial data";
  $("modeValue").textContent=data.mode||"—";
  $("modeHint").textContent=online?"Reported by Arduino":"No Arduino report";
  $("pumpMode").textContent=data.mode||"—";
  $("footerTime").textContent="HOSTED BY THE CONNECTED LAPTOP";
  if (Array.isArray(data.sensors) && data.sensors.length===6) {
    updateSensors(data.sensors);
    if (typeof data.pump==="boolean") updatePump(data.pump);
    history.push(data.sensors); if(history.length>36)history.shift(); drawHistory();
    const stamp=data.last_update?new Date(data.last_update*1000):new Date();
    $("lastUpdate").textContent=`UPDATED ${stamp.toLocaleTimeString()}`;
    $("pumpUpdated").textContent=stamp.toLocaleTimeString();
    if(data.pump===true) $("pumpStatus").textContent="RUNNING";
  } else {
    $("lastUpdate").textContent="NO SENSOR DATA";
    $("pumpStatus").textContent="UNKNOWN";
    $("pumpTitle").textContent="WAITING FOR DATA";
    $("pumpDescription").textContent="No confirmed pump status has been received.";
  }
  const mode=data.mode||"NORMAL";
  $("normalModeBtn").classList.toggle("btn-primary",mode==="NORMAL");
  $("manualModeBtn").classList.toggle("btn-primary",mode==="MANUAL");
  $("startPumpBtn").disabled=!online || mode!=="MANUAL";
  $("stopPumpBtn").disabled=!online;
  $("normalModeBtn").disabled=!online; $("manualModeBtn").disabled=!online;
  if(!online) $("controlMessage").textContent="Host or Arduino is offline. Controls are unavailable.";
}
async function request(url, options={}) {
  const res=await fetch(url,{credentials:"same-origin",headers:{"Content-Type":"application/json"},...options});
  const body=await res.json().catch(()=>({}));
  if(!res.ok) throw new Error(body.error||`Request failed (${res.status})`);
  return body;
}
async function poll() {
  try { render(await request("/api/status")); }
  catch(e) {
    render({online:false,mode:"—"});
  }
}
async function checkAdmin() {
  try { const data=await request("/api/me"); setAdmin(!!data.authenticated); }
  catch { setAdmin(false); }
}
function setAdmin(value) {
  isAdmin=value; $("adminControls").hidden=!value; $("adminLocked").hidden=value;
  $("adminBadge").textContent=value?"ADMIN SESSION":"PUBLIC VIEW";
  $("loginOpenBtn").hidden=value;
}
function showLogin(){ $("loginModal").hidden=false; $("adminPassword").focus(); }
function hideLogin(){ $("loginModal").hidden=true; $("adminPassword").value=""; }
async function control(command) {
  try {
    const result=await request("/api/control",{method:"POST",body:JSON.stringify({command})});
    $("controlMessage").textContent=result.message||"Command sent. Waiting for Arduino status confirmation.";
    toast("Command sent; awaiting Arduino confirmation.");
    setTimeout(poll,500);
  } catch(e) { $("controlMessage").textContent=e.message; toast(e.message); }
}
$("loginOpenBtn").addEventListener("click",showLogin);
$("adminLoginBtn").addEventListener("click",showLogin);
$("loginCloseBtn").addEventListener("click",hideLogin);
$("loginModal").addEventListener("click",e=>{if(e.target===$("loginModal"))hideLogin();});
$("loginForm").addEventListener("submit",async e=>{
  e.preventDefault(); $("loginMessage").textContent="Checking credentials…";
  try { await request("/api/login",{method:"POST",body:JSON.stringify({password:$("adminPassword").value})});
    hideLogin(); setAdmin(true); toast("Administrator signed in.");
  } catch(err) { $("loginMessage").textContent=err.message; }
});
$("logoutBtn").addEventListener("click",async()=>{
  try{await request("/api/logout",{method:"POST"});}catch{}
  setAdmin(false); toast("Logged out.");
});
$("normalModeBtn").addEventListener("click",()=>control("MODE,NORMAL"));
$("manualModeBtn").addEventListener("click",()=>control("MODE,MANUAL"));
$("startPumpBtn").addEventListener("click",()=>control("PUMP,ON"));
$("stopPumpBtn").addEventListener("click",()=>control("PUMP,OFF"));
$("clearHistoryBtn").addEventListener("click",()=>{history.length=0;drawHistory();});
(async()=>{await checkAdmin();await poll();setInterval(poll,1000);})();
