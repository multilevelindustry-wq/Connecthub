import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, collection, getDocs, addDoc, query, where, orderBy, limit, serverTimestamp, runTransaction, deleteDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const $ = id => document.getElementById(id);
const app = initializeApp(firebaseConfig), auth = getAuth(app), db = getFirestore(app);
let currentUser = null, profile = null;
let contacts = [], groups = [], socials = [], saved = new Set(), activePlatform = "";
const isConfigured = !firebaseConfig.apiKey.startsWith("YOUR_");
const safeText = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const initials = n => (n||"?").trim().split(/\s+/).slice(0,2).map(x=>x[0]?.toUpperCase()||"").join("");
const toast = msg => { const t=$("toast"); t.textContent=msg; t.classList.add("show"); setTimeout(()=>t.classList.remove("show"),2800); };
const validUrl = value => { try { const u=new URL(value); return ["http:","https:"].includes(u.protocol); } catch { return false; } };
const dateText = v => v?.toDate ? v.toDate().toLocaleDateString() : "Recently";
function showAuth(){ $("authModal").classList.remove("hidden"); }
function hideAuth(){ $("authModal").classList.add("hidden"); }
function go(view){ document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id==="view-"+view)); document.querySelectorAll(".nav-item[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===view)); $("crumb").textContent=({overview:"Overview",contacts:"WhatsApp contacts",groups:"WhatsApp groups",social:"Social promotion",saved:"Saved items",profile:"My profile"})[view]||"Overview"; document.querySelector(".sidebar").classList.remove("open"); if(view==="saved") renderSaved(); if(view==="profile") fillProfile(); }
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.view)));
document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.go)));
$("menuBtn").addEventListener("click",()=>document.querySelector(".sidebar").classList.toggle("open"));
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>b.closest(".modal-backdrop").classList.add("hidden")));
$("year").textContent=new Date().getFullYear(); $("todayLabel").textContent=new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"});
if(!isConfigured){ toast("Add your Firebase configuration to firebase-config.js to activate the website."); showAuth(); }

$("sendCode").addEventListener("click",async()=>{
  const name=$("authName").value.trim(), phone=$("authPhone").value.trim();
  if(!name || name.length<2) return toast("Enter your name.");
  if(!/^\+[1-9]\d{7,14}$/.test(phone)) return toast("Use international format, e.g. +2348012345678.");
  try {
    $("sendCode").disabled=true;
    // Create a Firebase UID without SMS; save the supplied WhatsApp number as profile data.
    const credential=await signInAnonymously(auth);
    const u=credential.user;
    const userProfile={uid:u.uid,name,phone,phoneKey:phone.replace(/\D/g,""),country:"Nigeria",bio:"",discoverable:false,phoneVerified:false,createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
    await saveUniqueProfile(u.uid,userProfile);
    profile=userProfile; hideAuth(); toast("Your account has been created and saved.");
  } catch(e) {
    if(e.code==="phone-already-registered") {
      await signOut(auth);
      showAuth();
      toast("This WhatsApp number already has an account. Use the original account/device to access it.");
    } else toast(e.message||"Could not create account. Check Anonymous Authentication and Firestore rules.");
  } finally {$("sendCode").disabled=false;}
});
// Atomically reserve each WhatsApp number so two accounts cannot claim it.
// Anonymous Firebase accounts cannot be recovered on a different device without
// adding a sign-in credential; a duplicate is therefore blocked, not impersonated.
async function saveUniqueProfile(uid,nextProfile){
  const newKey=String(nextProfile.phone||"").replace(/\D/g,"");
  if(!newKey) throw new Error("A WhatsApp number is required.");
  const userRef=doc(db,"users",uid), newPhoneRef=doc(db,"phoneRegistry",newKey);
  await runTransaction(db,async tx=>{
    const newPhoneSnap=await tx.get(newPhoneRef);
    if(newPhoneSnap.exists() && newPhoneSnap.data().ownerUid!==uid){
      const err=new Error("This WhatsApp number already has an account.");
      err.code="phone-already-registered";
      throw err;
    }
    const oldUserSnap=await tx.get(userRef);
    const oldKey=oldUserSnap.exists()?String(oldUserSnap.data().phoneKey||oldUserSnap.data().phone||"").replace(/\D/g,""):"";
    let oldPhoneSnap=null, oldPhoneRef=null;
    if(oldKey && oldKey!==newKey){
      oldPhoneRef=doc(db,"phoneRegistry",oldKey);
      oldPhoneSnap=await tx.get(oldPhoneRef);
    }
    tx.set(newPhoneRef,{ownerUid:uid,phoneKey:newKey,createdAt:newPhoneSnap.exists()?(newPhoneSnap.data().createdAt||serverTimestamp()):serverTimestamp()},{merge:true});
    tx.set(userRef,{...nextProfile,phoneKey:newKey},{merge:true});
    if(oldPhoneSnap?.exists() && oldPhoneSnap.data().ownerUid===uid) tx.delete(oldPhoneRef);
  });
}

onAuthStateChanged(auth,async user=>{
  currentUser=user;
  if(user){ hideAuth(); try{const s=await getDoc(doc(db,"users",user.uid)); profile=s.exists()?s.data():{uid:user.uid,name:"Member",phone:user.phoneNumber,discoverable:false,country:"Nigeria",bio:""}; if(!s.exists()) { profile={uid:user.uid,name:"Member",phone:"",country:"Nigeria",bio:"",discoverable:false,phoneVerified:false}; } if(profile.phone){ await saveUniqueProfile(user.uid,{...profile,phoneKey:String(profile.phone).replace(/\D/g,"")}); } $("topAvatar").textContent=initials(profile.name); await refreshAll();}catch(e){toast("Could not load your profile. Check Firestore rules.");} }
  else { profile=null; if(isConfigured) showAuth(); }
});
$("signoutBtn").addEventListener("click",()=>signOut(auth));

async function refreshAll(){
  await Promise.all([loadContacts(),loadGroups(),loadSocials()]);
  $("statContacts").textContent=contacts.length; $("statGroups").textContent=groups.length; $("statSocial").textContent=socials.length;
}
async function loadContacts(){
  const snap=await getDocs(query(collection(db,"users"),where("discoverable","==",true),limit(250)));
  contacts=snap.docs.map(d=>d.data()).filter(x=>x.uid!==currentUser?.uid);
  renderContacts();
}
async function loadGroups(){
  const snap=await getDocs(query(collection(db,"groups"),orderBy("createdAt","desc"),limit(100)));
  groups=snap.docs.map(d=>({id:d.id,...d.data()})); renderGroups();
}
async function loadSocials(){
  const snap=await getDocs(query(collection(db,"socialPosts"),orderBy("createdAt","desc"),limit(100)));
  socials=snap.docs.map(d=>({id:d.id,...d.data()})); renderSocials();
}
function renderContacts(){
  const term=$("contactSearch").value.toLowerCase(), country=$("contactCountry").value;
  const list=contacts.filter(x=>(`${x.name} ${x.country} ${x.bio}`.toLowerCase().includes(term))&&(!country||x.country===country));
  $("contactCount").textContent=`${list.length} member${list.length===1?"":"s"}`;
  $("contactsList").innerHTML=list.length?list.map(x=>`<article class="person-card"><div class="person-avatar">${safeText(initials(x.name))}</div><div class="person-info"><b>${safeText(x.name)}</b><small>${safeText(x.country||"Community member")}${x.bio?" · "+safeText(x.bio.slice(0,45)):""}</small></div><div class="person-actions"><button class="mini-btn" data-copy="${safeText(x.phone)}">Copy</button><a class="mini-btn" href="https://wa.me/${encodeURIComponent((x.phone||"").replace(/\D/g,""))}" target="_blank" rel="noopener">Chat</a></div></article>`).join(""):'<div class="empty-state">No matching members yet. Try another search.</div>';
  $("contactsList").querySelectorAll("[data-copy]").forEach(b=>b.onclick=()=>navigator.clipboard.writeText(b.dataset.copy).then(()=>toast("Number copied.")));
}
$("contactSearch").addEventListener("input",renderContacts); $("contactCountry").addEventListener("change",renderContacts);
$("downloadContacts").addEventListener("click",()=>{
  if(!contacts.length) return toast("There are no public contacts to download.");
  const rows=[["Name","WhatsApp number","Country"],...contacts.map(x=>[x.name,x.phone,x.country||""])];
  const csv=rows.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\n");
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download="connecthub-public-contacts.csv";a.click();URL.revokeObjectURL(a.href);
});
function renderGroups(){
  const term=$("groupSearch").value.toLowerCase(), cat=$("groupCategory").value;
  const list=groups.filter(x=>(`${x.name} ${x.description} ${x.category}`.toLowerCase().includes(term))&&(!cat||x.category===cat));
  $("groupsList").innerHTML=list.length?list.map(x=>`<article class="content-card"><div class="card-meta"><span class="category-pill">${safeText(x.category||"Community")}</span><button class="save-btn ${saved.has("group:"+x.id)?"saved":""}" data-save="group:${x.id}">♡</button></div><h3>${safeText(x.name)}</h3><p>${safeText(x.description||"Join this WhatsApp community.")}</p><div class="card-footer"><span>By <b>${safeText(x.ownerName||"Member")}</b></span><a class="join-btn" href="${safeText(x.link)}" target="_blank" rel="noopener noreferrer">Join group ↗</a></div></article>`).join(""):'<div class="empty-state">No groups found. Be the first to share one.</div>';
  bindSaves();
}
$("groupSearch").addEventListener("input",renderGroups); $("groupCategory").addEventListener("change",renderGroups);
$("openGroupForm").onclick=()=>currentUser?$("groupModal").classList.remove("hidden"):showAuth();
$("groupForm").addEventListener("submit",async e=>{e.preventDefault();const link=$("gLink").value.trim();if(!validUrl(link)||!new URL(link).hostname.endsWith("whatsapp.com"))return toast("Enter a valid WhatsApp invitation URL.");try{await addDoc(collection(db,"groups"),{name:$("gName").value.trim(),link,category:$("gCategory").value,description:$("gDescription").value.trim(),ownerUid:currentUser.uid,ownerName:profile.name,createdAt:serverTimestamp(),status:"active"});$("groupModal").classList.add("hidden");e.target.reset();await loadGroups();$("statGroups").textContent=groups.length;toast("Group published.");}catch(err){toast("Could not publish group.");}});
function renderSocials(){
  const term=$("socialSearch").value.toLowerCase(), sort=$("socialSort").value;
  let list=socials.filter(x=>(!activePlatform||x.platform===activePlatform)&&(`${x.title} ${x.description} ${x.platform} ${x.ownerName}`.toLowerCase().includes(term)));
  if(sort==="old")list=list.slice().reverse();
  $("socialList").innerHTML=list.length?list.map(x=>`<article class="content-card"><div class="card-meta"><span class="category-pill">${safeText(x.platform)}</span><button class="save-btn ${saved.has("social:"+x.id)?"saved":""}" data-save="social:${x.id}">♡</button></div><h3>${safeText(x.title)}</h3><p>${safeText(x.description||"Check out this creator's page or content.")}</p><div class="card-footer"><span>By <b>${safeText(x.ownerName||"Creator")}</b></span><a class="join-btn" href="${safeText(x.link)}" target="_blank" rel="noopener noreferrer">Open link ↗</a></div></article>`).join(""):'<div class="empty-state">No links found. Share your profile and help the community grow.</div>';
  bindSaves();
}
$("socialSearch").addEventListener("input",renderSocials);$("socialSort").addEventListener("change",renderSocials);
$("platformTabs").querySelectorAll("button").forEach(b=>b.onclick=()=>{activePlatform=b.dataset.platform;document.querySelectorAll("#platformTabs button").forEach(x=>x.classList.toggle("selected",x===b));renderSocials();});
$("openSocialForm").onclick=()=>currentUser?$("socialModal").classList.remove("hidden"):showAuth();
$("socialForm").addEventListener("submit",async e=>{e.preventDefault();const link=$("sLink").value.trim();if(!validUrl(link))return toast("Enter a valid public http or https link.");try{await addDoc(collection(db,"socialPosts"),{platform:$("sPlatform").value,title:$("sTitle").value.trim(),link,description:$("sDescription").value.trim(),ownerUid:currentUser.uid,ownerName:profile.name,createdAt:serverTimestamp(),status:"active"});$("socialModal").classList.add("hidden");e.target.reset();await loadSocials();$("statSocial").textContent=socials.length;toast("Social link published.");}catch(err){toast("Could not publish link.");}});
function bindSaves(){document.querySelectorAll("[data-save]").forEach(b=>b.onclick=()=>{const key=b.dataset.save;if(saved.has(key))saved.delete(key);else saved.add(key);b.classList.toggle("saved",saved.has(key));});}
function renderSaved(){const items=[...groups.filter(x=>saved.has("group:"+x.id)).map(x=>({kind:"WhatsApp group",title:x.name,description:x.description,link:x.link})),...socials.filter(x=>saved.has("social:"+x.id)).map(x=>({kind:x.platform,title:x.title,description:x.description,link:x.link}))];$("savedList").innerHTML=items.length?items.map(x=>`<article class="content-card"><span class="category-pill">${safeText(x.kind)}</span><h3>${safeText(x.title)}</h3><p>${safeText(x.description||"")}</p><div class="card-footer"><span>Saved item</span><a class="join-btn" href="${safeText(x.link)}" target="_blank" rel="noopener">Open ↗</a></div></article>`).join(""):'<div class="empty-state">Tap the heart on a group or social post to save it here. Saved items stay in this browser session.</div>';}
function fillProfile(){if(!profile)return;$("profileName").value=profile.name||"";$("profilePhone").value=profile.phone||"";$("profileCountry").value=profile.country||"Nigeria";$("profileBio").value=profile.bio||"";$("profileVisible").checked=!!profile.discoverable;$("profileAvatar").textContent=initials(profile.name);}
$("saveProfile").onclick=async()=>{if(!currentUser)return showAuth();const name=$("profileName").value.trim();if(name.length<2)return toast("Please enter a name.");try{const phone=$("profilePhone").value.trim(); if(!phone) return toast("Please enter your WhatsApp number."); if(!/^\+[1-9]\d{7,14}$/.test(phone)) return toast("Use international format, e.g. +2348012345678."); const updatedProfile={...profile,name,phone,phoneKey:phone.replace(/\D/g,""),country:$("profileCountry").value,bio:$("profileBio").value.trim(),discoverable:$("profileVisible").checked,phoneVerified:false,updatedAt:serverTimestamp()};await saveUniqueProfile(currentUser.uid,updatedProfile);profile=updatedProfile;$("topAvatar").textContent=initials(name);await loadContacts();$("statContacts").textContent=contacts.length;toast("Profile updated.");}catch(e){if(e.code==="phone-already-registered")toast("That WhatsApp number is already linked to another account. Use a different number.");else toast("Could not save profile.");}};
