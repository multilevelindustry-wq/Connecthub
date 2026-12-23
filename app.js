import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, EmailAuthProvider, linkWithCredential, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, collection, getDocs, addDoc, query, where, orderBy, limit, serverTimestamp, runTransaction, deleteDoc, writeBatch } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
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

let authMode="signup";
function setAuthMode(mode){authMode=mode;const signup=mode==="signup";
  $("authHeading").textContent=signup?"Create your account.":"Welcome back.";
  $("authIntro").textContent=signup?"Register with your email, password, name and WhatsApp number.":"Sign in with the email and password for your ConnectHub account.";
  $("signupFields").classList.toggle("hidden",!signup);
  $("authSubmit").textContent=signup?"Create account":"Sign in";
  $("authToggle").textContent=signup?"Already have an account? Sign in":"New to ConnectHub? Create account";
  $("authPassword").autocomplete=signup?"new-password":"current-password";
}
$("authToggle").addEventListener("click",()=>setAuthMode(authMode==="signup"?"signin":"signup"));
$("authForm").addEventListener("submit",async e=>{
  e.preventDefault(); const email=$("authEmail").value.trim().toLowerCase(), password=$("authPassword").value;
  const name=$("authName").value.trim(), phone=$("authPhone").value.trim(); const btn=$("authSubmit");
  if(authMode==="signup" && (!name||name.length<2)) return toast("Enter your name.");
  if(authMode==="signup" && !/^\+[1-9]\d{7,14}$/.test(phone)) return toast("Use international format, e.g. +2348012345678.");
  if(password.length<6) return toast("Password must contain at least 6 characters.");
  btn.disabled=true;
  try{
    if(authMode==="signin") { await signInWithEmailAndPassword(auth,email,password); toast("Signed in successfully."); }
    else {
      const wasAnonymous=!!auth.currentUser?.isAnonymous; const credential=wasAnonymous?await linkWithCredential(auth.currentUser,EmailAuthProvider.credential(email,password)):await createUserWithEmailAndPassword(auth,email,password); const u=credential.user;
      const userProfile={uid:u.uid,email,name,phone,phoneKey:phone.replace(/\D/g,""),country:"Nigeria",bio:"",discoverable:true,phoneVerified:false,createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
      try { await saveUniqueProfile(u.uid,userProfile); profile=userProfile; await prepareDailyExport(); hideAuth(); toast("Your account has been created."); }
      catch(err){ if(!wasAnonymous) await u.delete().catch(()=>{}); if(!wasAnonymous) await signOut(auth).catch(()=>{}); if(err.code==="phone-already-registered"){setAuthMode("signin");$("authEmail").value=email;toast("That phone number is already registered. Sign in with the email and password already linked to it.");} else throw err; }
    }
  }catch(err){let msg=err.message||"Authentication failed."; if(err.code==="auth/email-already-in-use") msg="This email already has an account. Switch to Sign in."; if(err.code==="auth/invalid-credential"||err.code==="auth/wrong-password"||err.code==="auth/user-not-found") msg="Email or password is incorrect."; if(err.code==="auth/weak-password") msg="Choose a password with at least 6 characters."; toast(msg);}
  finally{btn.disabled=false;}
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
  const signedIn=!!user;
  $("signoutBtn").innerHTML=signedIn?"<span>⇥</span> Sign out":"<span>⇥</span> Sign in";
  if(user){ try{const s=await getDoc(doc(db,"users",user.uid)); profile=s.exists()?s.data():{uid:user.uid,email:user.email||"",name:user.displayName||"Member",phone:"",country:"Nigeria",bio:"",discoverable:true}; if(profile.phone){ await saveUniqueProfile(user.uid,{...profile,phoneKey:String(profile.phone).replace(/\D/g,"")}); } $("topAvatar").textContent=initials(profile.name); await refreshAll(); await prepareDailyExport(); if(user.isAnonymous){setAuthMode("signup");$("authHeading").textContent="Secure your existing account.";$("authIntro").textContent="Add an email and password so you can sign in again on other devices.";$("authName").value=profile.name||"";$("authPhone").value=profile.phone||"";showAuth();}else hideAuth();}catch(e){toast("Could not load your profile or daily directory. Check Firestore rules.");} }
  else { profile=null; if(isConfigured){setAuthMode("signin");showAuth();} }
});
$("signoutBtn").addEventListener("click",async()=>{if(currentUser){await signOut(auth);}else{setAuthMode("signin");showAuth();}});

async function refreshAll(){
  await Promise.all([loadContacts(),loadGroups(),loadSocials()]);
  $("statContacts").textContent=contacts.length; $("statGroups").textContent=groups.length; $("statSocial").textContent=socials.length;
}
async function loadContacts(){
  const snap=await getDocs(collection(db,"users"));
  contacts=snap.docs.map(d=>d.data()).filter(x=>x.phone);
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
function csvDownload(rows,filename){const csv=rows.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);}
async function downloadDay(day){try{const snap=await getDocs(collection(db,"dailyExports",day,"contacts"));if(!snap.size)return toast("No archived contacts were saved for that date.");const rows=[["Name","WhatsApp number","Country"],...snap.docs.map(d=>{const x=d.data();return [x.name,x.phone,x.country];})];csvDownload(rows,`connecthub-contacts-${day}.csv`);toast(`Downloaded ${day} contact file.`);}catch(e){toast("Could not download this archive. Check Firestore rules.");}}
$("downloadContacts").addEventListener("click",()=>downloadDay(new Date().toISOString().slice(0,10)));
async function prepareDailyExport(){
  const day=new Date().toISOString().slice(0,10), dayRef=doc(db,"dailyExports",day), existing=await getDoc(dayRef);
  const usersSnap=await getDocs(collection(db,"users"));
  const members=usersSnap.docs.map(d=>d.data()).filter(x=>x.phone);
  if(!existing.exists()) await setDoc(dayRef,{date:day,createdAt:serverTimestamp(),count:members.length});
  const savedSnap=await getDocs(collection(db,"dailyExports",day,"contacts")); const savedIds=new Set(savedSnap.docs.map(d=>d.id));
  const missing=members.filter(x=>!savedIds.has(x.uid));
  for(let i=0;i<missing.length;i+=400){const batch=writeBatch(db);missing.slice(i,i+400).forEach(x=>batch.set(doc(db,"dailyExports",day,"contacts",x.uid),{uid:x.uid,name:x.name||"",phone:x.phone,country:x.country||""}));await batch.commit();}
  await renderDailyFiles();
}
async function renderDailyFiles(){const snap=await getDocs(query(collection(db,"dailyExports"),orderBy("date","desc"),limit(30)));const days=snap.docs.map(d=>d.id).sort().reverse();$("dailyFiles").innerHTML=days.length?days.map(day=>`<button class="daily-file-btn" data-day="${safeText(day)}">↓ ${day} contact file</button>`).join(""):'<span>No daily files yet.</span>';$("dailyFiles").querySelectorAll("[data-day]").forEach(b=>b.onclick=()=>downloadDay(b.dataset.day));}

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
  $("socialList").innerHTML=list.length?list.map(x=>`<article class="content-card"><div class="card-meta"><span class="category-pill">${safeText(x.platform)}</span><button class="save-btn ${saved.has("social:"+x.id)?"saved":""}" data-save="social:${x.id}">♡</button></div>${x.imageUrl&&validUrl(x.imageUrl)?`<img class="social-thumb" src="${safeText(x.imageUrl)}" alt="${safeText(x.title)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'">`:`<div class="social-thumb-placeholder">${safeText((x.platform||"Social").slice(0,1).toUpperCase())}</div>`}<h3>${safeText(x.title)}</h3><p>${safeText(x.description||"Check out this creator's page or content.")}</p><div class="card-footer"><span>By <b>${safeText(x.ownerName||"Creator")}</b></span><a class="join-btn" href="${safeText(x.link)}" target="_blank" rel="noopener noreferrer">Open link ↗</a></div></article>`).join(""):'<div class="empty-state">No links found. Share your profile and help the community grow.</div>';
  bindSaves();
}
$("socialSearch").addEventListener("input",renderSocials);$("socialSort").addEventListener("change",renderSocials);
$("platformTabs").querySelectorAll("button").forEach(b=>b.onclick=()=>{activePlatform=b.dataset.platform;document.querySelectorAll("#platformTabs button").forEach(x=>x.classList.toggle("selected",x===b));renderSocials();});
$("openSocialForm").onclick=()=>currentUser?$("socialModal").classList.remove("hidden"):showAuth();
$("socialForm").addEventListener("submit",async e=>{e.preventDefault();const link=$("sLink").value.trim();if(!validUrl(link))return toast("Enter a valid public http or https link.");try{await addDoc(collection(db,"socialPosts"),{platform:$("sPlatform").value,title:$("sTitle").value.trim(),link,description:$("sDescription").value.trim(),imageUrl:$("sImage").value.trim(),ownerUid:currentUser.uid,ownerName:profile.name,createdAt:serverTimestamp(),status:"active"});$("socialModal").classList.add("hidden");e.target.reset();await loadSocials();$("statSocial").textContent=socials.length;toast("Social link published.");}catch(err){toast("Could not publish link.");}});
function bindSaves(){document.querySelectorAll("[data-save]").forEach(b=>b.onclick=()=>{const key=b.dataset.save;if(saved.has(key))saved.delete(key);else saved.add(key);b.classList.toggle("saved",saved.has(key));});}
function renderSaved(){const items=[...groups.filter(x=>saved.has("group:"+x.id)).map(x=>({kind:"WhatsApp group",title:x.name,description:x.description,link:x.link})),...socials.filter(x=>saved.has("social:"+x.id)).map(x=>({kind:x.platform,title:x.title,description:x.description,link:x.link}))];$("savedList").innerHTML=items.length?items.map(x=>`<article class="content-card"><span class="category-pill">${safeText(x.kind)}</span><h3>${safeText(x.title)}</h3><p>${safeText(x.description||"")}</p><div class="card-footer"><span>Saved item</span><a class="join-btn" href="${safeText(x.link)}" target="_blank" rel="noopener">Open ↗</a></div></article>`).join(""):'<div class="empty-state">Tap the heart on a group or social post to save it here. Saved items stay in this browser session.</div>';}
function fillProfile(){if(!profile)return;$("profileName").value=profile.name||"";$("profilePhone").value=profile.phone||"";$("profileCountry").value=profile.country||"Nigeria";$("profileBio").value=profile.bio||"";$("profileVisible").checked=true;$("profileAvatar").textContent=initials(profile.name);}
$("saveProfile").onclick=async()=>{if(!currentUser)return showAuth();const name=$("profileName").value.trim();if(name.length<2)return toast("Please enter a name.");try{const phone=$("profilePhone").value.trim(); if(!phone) return toast("Please enter your WhatsApp number."); if(!/^\+[1-9]\d{7,14}$/.test(phone)) return toast("Use international format, e.g. +2348012345678."); const updatedProfile={...profile,name,phone,phoneKey:phone.replace(/\D/g,""),country:$("profileCountry").value,bio:$("profileBio").value.trim(),discoverable:true,phoneVerified:false,updatedAt:serverTimestamp()};await saveUniqueProfile(currentUser.uid,updatedProfile);profile=updatedProfile;$("topAvatar").textContent=initials(name);await loadContacts();$("statContacts").textContent=contacts.length;toast("Profile updated.");}catch(e){if(e.code==="phone-already-registered")toast("That WhatsApp number is already linked to another account. Use a different number.");else toast("Could not save profile.");}};
