const token=localStorage.token; const user=JSON.parse(localStorage.user||"null");
const userBox=document.getElementById("userBox"), adminLink=document.getElementById("adminLink");
if(user) {
  userBox.innerHTML='Hi, ' + user.name + ' <button onclick="logout()">Logout</button>';
  if(user.role === "admin" || user.role === "security") {
    adminLink.textContent = user.role === "security" ? "Security" : "Admin";
    adminLink.classList.remove("hidden");
  }
} else {
  userBox.innerHTML='<a href="login.html">Login</a>';
}
function logout(){localStorage.clear();location.reload()}
async function loadItems(){
 const q=document.getElementById("search")?.value||"", type=document.getElementById("type")?.value||"";
 const r=await fetch(`/api/items?search=${encodeURIComponent(q)}&type=${type}`); const a=await r.json();
 const box=document.getElementById("items"); if(!box)return;
 box.innerHTML=a.map(x=>`<div class="card"><div class="top"><span class="badge ${x.type}">${x.type.toUpperCase()}</span><span>${x.status}</span></div>
 ${x.image?`<img class="thumb" src="${x.image}">`:''}<h3>${escapeHtml(x.title)}</h3><p>${escapeHtml(x.description)}</p>
 <p>📍 ${escapeHtml(x.location)} &nbsp; 📅 ${x.event_date}</p><small>Reported by ${escapeHtml(x.reporter)}</small>
 ${user && x.user_id!==user.id && x.status!=='returned' && x.status!=='closed'?`<button onclick="makeClaim(${x.id})">Claim / Identify</button>`:''}</div>`).join('')||'<p>No matching reports.</p>';
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function makeClaim(id){if(!token)return location.href='login.html';let message=prompt("Enter proof/details that help identify this item:");if(!message)return;
let r=await fetch('/api/items/'+id+'/claims',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({message})});
alert((await r.json()).message);loadItems()}
document.getElementById("search")?.addEventListener("input",loadItems);document.getElementById("type")?.addEventListener("change",loadItems);loadItems();
