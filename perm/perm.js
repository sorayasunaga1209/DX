// 総合管理画面の権限（2026-12-21 ユーザー指示「指導員などが見られるように権限管理を作りたい」）
// ・役割（役員・指導員・店長…）ごとに、使えるアプリをオーナーがチェックで決める（portalRoles）
// ・人には役割と担当店舗を付ける（portalPeople）。ログインは名前ボタン＋4桁の暗証番号（シフト管理の店長ログインと同じアカウント）
// ・オーナー（admin@）は全部見られて、権限設定を直せる唯一の人
// ※カードを隠すのは「入口」を分けるだけ。中身を本当に守るのは各アプリの確認とデータベースの鍵（ルール）
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, initializeAuth, inMemoryPersistence, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, deleteDoc, getDocs, collection } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const CFG = { apiKey: "AIzaSyA3vBi-6kHgifiJfI46pQG02D2QRK2OKnA", authDomain: "shift-manager-df1f9.firebaseapp.com",
  projectId: "shift-manager-df1f9", appId: "1:649573674845:web:60736d9284fc0d536082b4" };
// シフト管理と同じ名前のアプリにして、ログインを共有する（ここで入れば、シフト管理でも同じ人で入れる）
export const app = getApps().find(a => a.name === 'shift-app') || initializeApp(CFG, 'shift-app');
export const auth = getAuth(app);
export const db = getFirestore(app);
export const OWNER = 'admin@shift.ykousandx.com';
// 発注・打刻・人件費・業務確認表は「既定のアプリ」のログインを使う → ここでログインしたら同じ人でそちらにも入っておく（2026-12-21）
const defApp = getApps().find(a => a.name === '[DEFAULT]') || initializeApp(CFG);
const defAuth = getAuth(defApp);
async function signInBoth(email, pw) {
  await signInWithEmailAndPassword(auth, email, pw);
  try { await signInWithEmailAndPassword(defAuth, email, pw); } catch (e) {}
}
async function signOutBoth() {
  const em = auth.currentUser && auth.currentUser.email;
  try { if (defAuth.currentUser && defAuth.currentUser.email === em) await signOut(defAuth); } catch (e) {}   // 合言葉のログインは消さない
  await signOut(auth);
}
const MAIL = '@shift.ykousandx.com';

export const APPS = [
  { id: 'shift', name: 'シフト管理', href: 'shift/shift_manager.html' },
  { id: 'shiftphoto', name: 'シフト表の写真', href: 'shiftphoto/' },
  { id: 'event', name: 'イベント記録', href: 'event/' },
  { id: 'houkoku', name: '報告まとめ', href: 'houkoku/' },
  { id: 'xmasreport', name: '報告', href: 'christmas-report/' },
  { id: 'hachu', name: '発注', href: 'hachu/' },
  { id: 'dakoku', name: '打刻', href: 'dakoku/' },
  { id: 'laborcost', name: '人件費', href: 'laborcost/' },
  { id: 'shinchoku', name: '業務確認表', href: 'shinchoku/' },
  { id: 'kariire', name: '借入金ダッシュボード', href: 'Kariire/' },
  { id: 'rakumachi', name: '楽待おすすめ物件', href: 'rakumachi/' },
  { id: 'artifacts', name: 'アーティファクト一覧', href: 'artifacts/' },
  { id: 'files', name: 'ファイル一覧', href: 'files/' }
];
export const STORES = [
  ['koku-jietai-tsuki','航空自衛隊築城基地'],
  ['monorail-katano','モノレール片野駅前店'],['kokura-katano4','小倉片野４丁目店'],['kokura-tokuryoku5','小倉徳力５丁目店'],['kikugaoka-ekimae','企救丘駅前店'],
  ['sangidai-dori','産医大通り店'],['yahata-rikimaru','八幡力丸店'],['yahata-fujiwara','八幡藤原一丁目店'],['yahata-tamachi','八幡田町店'],['yahata-norimatu','八幡則松'],['ebistu-ekimae','海老津駅前店'],
  ['munakata-saburomaru','宗像三郎丸店'],['munakata-zone','宗像ZONE店'],['munakata-togo5','宗像東郷５丁目店'],
  ['shingu-fukamachi','新宮深町店']
];
const STORE_NAME = Object.fromEntries(STORES);
const ALL_APPS = APPS.map(a => a.id);
// はじめの設定（オーナーが保存するまでこれを使う）。public＝ログインしていない人
const DEF_ROLES = [
  { id: 'public', name: 'ログインなし', apps: ['shift', 'hachu', 'dakoku'] },
  { id: 'exec', name: '役員', apps: ALL_APPS.slice() },
  { id: 'sv', name: '指導員', apps: ['shift', 'shiftphoto', 'event', 'houkoku', 'xmasreport', 'hachu', 'dakoku', 'laborcost', 'shinchoku'] },
  { id: 'mgr', name: '店長', apps: ['shift', 'shiftphoto', 'event', 'xmasreport', 'hachu', 'dakoku'] }
];

const rolesDoc = () => doc(db, 'stores', '_common', 'data', 'portalRoles');
const peopleDoc = () => doc(db, 'stores', '_common', 'data', 'portalPeople');
const listDoc = () => doc(db, 'stores', '_common', 'data', 'adminList');
const indexDoc = () => doc(db, 'stores', '_common', 'data', 'adminIndex');
const adminDoc = uid => doc(db, 'admins', uid);
const mgrEmail = (key, v) => `mgr.${key}.v${v || 1}${MAIL}`.toLowerCase();
const pinPw = pin => 'sm-' + String(pin).trim() + '-pw';

let roles = DEF_ROLES.map(r => ({ ...r, apps: r.apps.slice() })), rolesSaved = false;
let people = {};          // key → {role, stores:['all'] or [店ID…]}
let list = [];            // [{key,name,v}]（名前ボタン）
// me：ログイン中の人。kind = 'none' | 'owner' | 'person'
export let me = { kind: 'none' };
const subs = [];
export function onPerm(cb) { subs.push(cb); if (ready) cb(me); }
let ready = false;
function emit() { ready = true; subs.forEach(f => { try { f(me); } catch (e) { console.error(e); } }); }

export function roleOf(id) { return roles.find(r => r.id === id); }
export function canUse(appId) {
  if (me.kind === 'owner') return true;
  const r = roleOf(me.kind === 'person' ? me.role : 'public');
  const pub = roleOf('public');
  return !!((r && r.apps.includes(appId)) || (pub && pub.apps.includes(appId)));
}
// 見られる店舗（null＝全店舗）
export function myStores() {
  if (me.kind === 'owner') return null;
  if (me.kind !== 'person') return [];
  return !me.stores || me.stores.includes('all') ? null : me.stores.slice();
}

async function loadShared() {
  const [r, p, l] = await Promise.all([getDoc(rolesDoc()).catch(() => null), getDoc(peopleDoc()).catch(() => null), getDoc(listDoc()).catch(() => null)]);
  if (r && r.exists() && Array.isArray(r.data().roles)) { roles = r.data().roles; rolesSaved = true; }
  if (!roleOf('public')) roles.unshift({ ...DEF_ROLES[0] });
  people = p && p.exists() ? (p.data().people || {}) : {};
  list = l && l.exists() ? (l.data().list || []).filter(m => m && m.key && m.name) : [];
}
async function resolveMe(u) {
  if (!u) return { kind: 'none' };
  if (u.email === OWNER) return { kind: 'owner', name: 'オーナー' };
  if (!/^mgr\./.test(u.email || '')) return { kind: 'none' };   // スタッフなど：ここでは「ログインなし」と同じ（ログアウトはさせない）
  let a = null;
  try { const s = await getDoc(adminDoc(u.uid)); a = s.exists() ? s.data() : null; } catch (e) {}
  if (!a) return { kind: 'none' };
  const pp = people[a.key] || {};
  return { kind: 'person', name: a.name, key: a.key, role: pp.role || '', stores: pp.stores && pp.stores.length ? pp.stores : ['all'] };
}

// ================= 画面 =================
const css = `
.pu{display:flex;align-items:center;gap:8px;font-size:13px;color:#cbd5e1;margin-left:auto}
header .hin{max-width:720px;margin:0 auto;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header .hin h1{margin:0}
.pu button{background:transparent;border:1px solid #64748b;color:#fff;border-radius:6px;padding:5px 10px;font:inherit;font-size:13px;cursor:pointer}
.pu .rl{background:#334155;border-radius:999px;padding:2px 10px;color:#fff}
.grid.perm-wait a.card{visibility:hidden}
.plog{background:#fff;border:1px solid #d6dbe3;border-left:6px solid #2b5ce6;border-radius:12px;padding:14px 16px;margin:0 0 18px}
.plog h2{margin:0 0 4px;font-size:18px}.plog p{margin:0 0 10px;font-size:13px;color:#667085}
.plog .names{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}
.plog .names button,.plog .pad button{padding:12px 6px;border-radius:10px;border:1px solid #d6dbe3;background:#fff;font:inherit;font-size:16px;font-weight:700;cursor:pointer;color:#1d2330}
.plog .pick{font-size:14px;color:#475467;margin-bottom:6px}
.plog .names .ownb{background:#1d2330;color:#fff;border-color:#1d2330}
.plog .names .ownb.on{box-shadow:0 0 0 3px rgba(43,92,230,.35)}
.plog .none{font-size:12px;color:#98a2b3;margin:8px 0 0}
.plog .pin{max-width:280px;margin:0 auto;text-align:center}
.plog .dots{display:flex;gap:12px;justify-content:center;margin:10px 0}
.plog .dots span{width:16px;height:16px;border-radius:50%;border:2px solid #2b5ce6;display:inline-block}
.plog .dots span.on{background:#2b5ce6}
.plog .pad{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.plog .lnk{background:none;border:0;color:#2b5ce6;text-decoration:underline;font:inherit;font-size:13px;cursor:pointer;padding:0;margin-top:10px}
.plog .own{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.plog .own input{flex:1;min-width:160px;border:1px solid #c9d0db;border-radius:8px;padding:9px;font:inherit;font-size:16px}
.plog .own button,.pset .b{border:0;border-radius:8px;padding:9px 16px;font:inherit;font-weight:700;cursor:pointer;background:#2b5ce6;color:#fff}
.plog .err{color:#c8371e;font-size:14px;min-height:1.2em;margin-top:8px}
a.card.pcard-set .ic{background:#111827}
.pov{margin:0 0 18px}
.pset{background:#fff;border:1px solid #d6dbe3;border-radius:14px;padding:16px}
.pset td.ck{padding:0}
.pset td.ck label{display:flex;align-items:center;justify-content:center;min-height:44px;min-width:56px;cursor:pointer}
.pset h2{margin:0;font-size:20px}.pset h3{margin:18px 0 6px;font-size:16px}
.pset .top{display:flex;align-items:center;gap:10px;margin-bottom:8px}.pset .top .x{margin-left:auto}
.pset .note{font-size:13px;color:#667085;margin:0 0 8px;line-height:1.6}
.pset .tw{overflow-x:auto}
.pset table{border-collapse:collapse;font-size:14px;min-width:100%}
.pset th,.pset td{border:1px solid #e4e7ec;padding:6px 8px;text-align:center;white-space:nowrap}
.pset td:first-child,.pset th:first-child{text-align:left;position:sticky;left:0;background:#fff}
.pset th{background:#f6f7f9;vertical-align:bottom}
.pset th .rb{display:block;margin-top:4px}
.pset th .rb button{background:none;border:0;color:#2b5ce6;font-size:12px;cursor:pointer;text-decoration:underline;padding:0 3px}
.pset input[type=checkbox]{width:20px;height:20px;cursor:pointer}
.pset .b.sub{background:#eef1f5;color:#1d2330}.pset .b.red{background:#fff;color:#c8371e;border:1px solid #f1b5aa;font-weight:400}
.pset .b.sm{padding:5px 10px;font-size:13px;font-weight:400}
.pset .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}
.pset .row input,.pset .row select,.pset td select{border:1px solid #c9d0db;border-radius:8px;padding:7px;font:inherit;font-size:15px;background:#fff}
.pset .msg{font-size:14px;min-height:1.2em;margin-top:6px;color:#15803d}.pset .msg.bad{color:#c8371e}
.pset .st{white-space:normal;text-align:left;min-width:180px}
.pset .stp{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:4px 10px;text-align:left;padding:6px 0;white-space:normal}
.pset .stp label{font-size:14px;display:flex;gap:6px;align-items:center}
.pset .who{font-weight:700}
`;
const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
const $ = id => document.getElementById(id);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const grid = document.querySelector('main .grid');
const header = document.querySelector('header');

// カードに data-app を付ける（href で見分ける）
function tagCards() {
  grid.querySelectorAll('a.card').forEach(a => {
    const h = a.getAttribute('href') || '';
    const ap = APPS.find(x => h.replace(/^(\.\.\/)+/, '').startsWith(x.href));
    if (ap) a.dataset.app = ap.id;
  });
}
function renderCards() {
  grid.querySelectorAll('a.card[data-app]').forEach(a => { a.hidden = !canUse(a.dataset.app); });
  let set = grid.querySelector('a.pcard-set');
  if (me.kind === 'owner' && !set) {
    set = el('a', 'card pcard-set'); set.href = '#perm'; set.innerHTML = '<span class="ic">権</span><span class="t"><b>権限の設定</b><span>役割ごとに使えるアプリ・人と担当店舗</span></span>';
    set.onclick = e => { e.preventDefault(); openSettings(); };
    grid.appendChild(set);
  } else if (me.kind !== 'owner' && set) set.remove();
  grid.classList.remove('perm-wait');
}
function renderHeader() {
  const h1 = header.querySelector('h1');
  let hin = header.querySelector('.hin');
  if (!hin) { hin = el('div', 'hin'); header.insertBefore(hin, h1); hin.appendChild(h1); }
  let pu = header.querySelector('.pu'); if (!pu) { pu = el('div', 'pu'); hin.appendChild(pu); }
  pu.textContent = '';
  if (me.kind === 'none') {
    const b = el('button', '', 'ログイン'); b.onclick = () => { $('plog').hidden = false; $('plog').scrollIntoView({ behavior: 'smooth' }); }; pu.appendChild(b);
  } else {
    const rn = me.kind === 'owner' ? 'オーナー' : ((roleOf(me.role) || {}).name || '役割なし');
    pu.append(el('span', '', me.kind === 'owner' ? '' : me.name + ' さん'), el('span', 'rl', rn));
    const b = el('button', '', 'ログアウト'); b.onclick = () => signOutBoth(); pu.appendChild(b);
  }
}

// ---- ログイン（名前ボタン＋暗証番号／オーナーはパスワード） ----
const PIN_FAIL = 'portal.pinFail', PIN_MAX = 5, PIN_LOCK = 30;
function lockMin() { try { const f = JSON.parse(localStorage.getItem(PIN_FAIL) || '{}'); return f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 60000) : 0; } catch (e) { return 0; } }
function addFail() { let f = {}; try { f = JSON.parse(localStorage.getItem(PIN_FAIL) || '{}'); } catch (e) {} if (!(f.until > Date.now())) { f.n = (f.until ? 0 : f.n || 0) + 1; f.until = 0; if (f.n >= PIN_MAX) { f.until = Date.now() + PIN_LOCK * 60000; f.n = 0; } } localStorage.setItem(PIN_FAIL, JSON.stringify(f)); return f; }
let pick = null, pin = '', busy = false;
function buildLogin() {
  let s = $('plog');
  if (!s) { s = el('section', 'plog'); s.id = 'plog'; grid.parentNode.insertBefore(s, grid); }
  s.hidden = me.kind !== 'none';
  if (s.hidden) return;
  s.textContent = '';
  s.append(el('h2', '', 'ログイン'), el('p', '', 'ログインすると、役割に合わせたアプリが出ます。ログインしなくても使えるアプリは下に出ています。'));
  const err = el('div', 'err'); err.id = 'plogErr';
  if (!pick) {
    // 名前を選ぶ（いちばん左はオーナー。オーナーはパスワード、ほかの人は4桁の暗証番号）
    s.appendChild(el('div', 'pick', '名前を選んでください'));
    const nm = el('div', 'names');
    const ob = el('button', 'ownb', 'オーナー'); ob.type = 'button'; nm.appendChild(ob);
    list.forEach(m => { const b = el('button', '', m.name); b.type = 'button'; b.onclick = () => { pick = m; pin = ''; buildLogin(); }; nm.appendChild(b); });
    s.appendChild(nm);
    if (!list.length) s.appendChild(el('p', 'none', '指導員などの名前は、オーナーでログインして「権限の設定」で追加すると、ここに出ます。'));
    const own = el('div', 'own'); own.hidden = true;
    const pw = el('input'); pw.type = 'password'; pw.placeholder = 'オーナーのパスワード'; pw.autocomplete = 'current-password';
    const go = el('button', '', 'ログイン'); go.type = 'button';
    go.onclick = async () => {
      if (!pw.value) { err.textContent = 'パスワードを入れてください'; return; }
      err.textContent = 'ログイン中…';
      try { await signInBoth(OWNER, pw.value); pw.value = ''; }
      catch (e) { err.textContent = 'ログインできませんでした（パスワードを確かめてください）'; }
    };
    pw.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
    own.append(pw, go);
    ob.onclick = () => { own.hidden = !own.hidden; ob.classList.toggle('on', !own.hidden); if (!own.hidden) pw.focus(); };
    s.append(own, err);
  } else {
    const p = el('div', 'pin');
    p.append(el('div', 'who', pick.name + ' さん'), el('div', '', '暗証番号（4桁）'));
    const dots = el('div', 'dots'); for (let i = 0; i < 4; i++) dots.appendChild(el('span', i < pin.length ? 'on' : ''));
    const pad = el('div', 'pad');
    ['1','2','3','4','5','6','7','8','9','もどる','0','⌫'].forEach(k => {
      const b = el('button', '', k); b.type = 'button';
      b.onclick = () => k === 'もどる' ? (pick = null, pin = '', buildLogin()) : pinKey(k === '⌫' ? 'del' : k);
      pad.appendChild(b);
    });
    p.append(dots, pad, err); s.appendChild(p);
    const m = lockMin(); if (m) err.textContent = `${PIN_MAX}回まちがえたため、この端末ではあと${m}分ログインできません。`;
  }
}
function pinKey(k) {
  if (busy || !pick) return;
  if (k === 'del') pin = pin.slice(0, -1); else if (pin.length < 4) pin += k;
  buildLogin();
  if (pin.length === 4) setTimeout(submitPin, 120);
}
async function submitPin() {
  if (busy || !pick || pin.length !== 4) return;
  const lk = lockMin();
  if (lk) { pin = ''; buildLogin(); $('plogErr').textContent = `${PIN_MAX}回まちがえたため、この端末ではあと${lk}分ログインできません。`; return; }
  busy = true; const p = pin; $('plogErr').textContent = '確認中…';
  try { await signInBoth(mgrEmail(pick.key, pick.v), pinPw(p)); localStorage.removeItem(PIN_FAIL); pick = null; pin = ''; }
  catch (e) {
    pin = ''; buildLogin();
    const bad = /invalid-credential|wrong-password|user-not-found|invalid-login/.test((e && e.code) || '');
    if (bad) { const f = addFail(); $('plogErr').textContent = f.until > Date.now() ? `${PIN_MAX}回まちがえたため、この端末では${PIN_LOCK}分ログインできません。` : `暗証番号がちがいます（あと${PIN_MAX - f.n}回まちがえると${PIN_LOCK}分止まります）`; }
    else $('plogErr').textContent = /too-many/.test(e.code || '') ? '続けて間違えたため、しばらくログインできません。' : 'ログインできませんでした（' + (e.code || e.message) + '）';
  } finally { busy = false; }
}
document.addEventListener('keydown', e => {
  if (!pick || me.kind !== 'none' || ($('pov') && !$('pov').hidden)) return;
  if (/^[0-9]$/.test(e.key)) { pinKey(e.key); e.preventDefault(); }
  else if (e.key === 'Backspace') { pinKey('del'); e.preventDefault(); }
  else if (e.key === 'Escape') { pick = null; pin = ''; buildLogin(); }
});

// ================= 権限の設定（オーナーだけ） =================
let creator = null;
function creatorAuth() { if (!creator) creator = initializeAuth(initializeApp(CFG, 'portal-creator'), { persistence: inMemoryPersistence }); return creator; }
async function makeAccount(key, v, p) {
  const ca = creatorAuth();
  try { return (await createUserWithEmailAndPassword(ca, mgrEmail(key, v), pinPw(p))).user.uid; }
  catch (e) {
    if (e && e.code === 'auth/email-already-in-use') { try { return (await signInWithEmailAndPassword(ca, mgrEmail(key, v), pinPw(p))).user.uid; } catch (e2) { return null; } }
    throw e;
  } finally { try { await signOut(ca); } catch (e) {} }
}
function randomKey() { const a = crypto.getRandomValues(new Uint8Array(8)); return Array.from(a).map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join(''); }
async function readIndex() { const s = await getDoc(indexDoc()); return s.exists() ? Object.assign({}, s.data().uids || {}) : {}; }
async function writeList(index) {
  await setDoc(listDoc(), { list: list.map(m => ({ key: m.key, name: m.name, v: m.v || 1 })), at: new Date().toISOString() });
  if (index) await setDoc(indexDoc(), { uids: index, at: new Date().toISOString() });
}
async function savePeople() { await setDoc(peopleDoc(), { people, at: new Date().toISOString() }); }

let draft = null;   // 編集中の役割（保存するまで本物は変えない）
function openSettings() {
  if (me.kind !== 'owner') return;
  draft = roles.map(r => ({ ...r, apps: r.apps.slice() }));
  // 画面に重ねず、ページの中に出す（重ねるとスマホでチェックを押す位置がずれた。2026-12-21）
  const main = document.querySelector('main');
  let ov = $('pov'); if (!ov) { ov = el('section', 'pov'); ov.id = 'pov'; main.insertBefore(ov, main.firstChild); }
  [...main.children].forEach(c => { if (c !== ov) { c.dataset.permHid = c.hidden ? '1' : ''; c.hidden = true; } });
  ov.hidden = false; renderSettings(); window.scrollTo(0, 0);
}
function closeSettings() {
  const ov = $('pov'); if (!ov || ov.hidden) return;
  ov.hidden = true;
  [...document.querySelector('main').children].forEach(c => { if (c !== ov && 'permHid' in c.dataset) { c.hidden = c.dataset.permHid === '1'; delete c.dataset.permHid; } });
  renderAll();
}
function dirty() { return JSON.stringify(draft) !== JSON.stringify(roles); }
function smsg(id, t, bad) { const m = $(id); if (m) { m.textContent = t || ''; m.className = 'msg' + (bad ? ' bad' : ''); } }
function storesText(ss) { return !ss || !ss.length || ss.includes('all') ? '全店舗' : ss.map(s => STORE_NAME[s] || s).join('、'); }
let openStoresKey = null;
function renderSettings() {
  const ov = $('pov'); ov.textContent = '';
  const box = el('div', 'pset'); ov.appendChild(box);
  const top = el('div', 'top'); top.appendChild(el('h2', '', '権限の設定'));
  const x = el('button', 'b sub x', '✕ 閉じる'); x.onclick = () => { if (dirty() && !confirm('役割の設定が保存されていません。閉じますか？')) return; closeSettings(); }; top.appendChild(x);
  box.appendChild(top);
  box.appendChild(el('p', 'note', 'オーナー（このアカウント）はいつも全部見られます。ここで決めたのは、総合管理画面に出るアプリです。'));

  // --- 1. 役割ごとのアプリ ---
  box.appendChild(el('h3', '', '1. 役割ごとに使えるアプリ'));
  if (!rolesSaved) box.appendChild(el('p', 'note', 'まだ保存していません（はじめの見本の設定です）。チェックを直して「保存する」を押してください。'));
  const tw = el('div', 'tw'); const tb = el('table'); tw.appendChild(tb); box.appendChild(tw);
  const hr = el('tr'); hr.appendChild(el('th', '', 'アプリ ＼ 役割'));
  draft.forEach(r => {
    const th = el('th'); th.appendChild(el('div', '', r.name));
    if (r.id === 'public') th.appendChild(el('div', '', '（だれでも）'));
    else {
      const rb = el('span', 'rb');
      const rn = el('button', '', '名前'); rn.onclick = () => { const n = (prompt('役割の名前', r.name) || '').trim(); if (n && n !== r.name) { if (draft.some(o => o.name === n)) return alert('同じ名前の役割があります'); r.name = n; renderSettings(); } };
      const del = el('button', '', '消す'); del.onclick = () => {
        const users = list.filter(m => (people[m.key] || {}).role === r.id).map(m => m.name);
        if (users.length) return alert(`この役割の人がいるので消せません：${users.join('、')}\n先に役割を変えてください。`);
        if (confirm(`役割「${r.name}」を消しますか？（「保存する」を押すまで本当には消えません）`)) { draft = draft.filter(o => o !== r); renderSettings(); }
      };
      rb.append(rn, del); th.appendChild(rb);
    }
    hr.appendChild(th);
  });
  tb.appendChild(hr);
  APPS.forEach(a => {
    const tr = el('tr'); tr.appendChild(el('td', '', a.name));
    draft.forEach(r => {
      const td = el('td', 'ck'); const lb = el('label'); td.appendChild(lb); const cb = el('input'); cb.type = 'checkbox'; cb.checked = r.apps.includes(a.id);
      cb.setAttribute('aria-label', `${r.name}：${a.name}`);
      cb.onchange = () => { r.apps = cb.checked ? [...new Set([...r.apps, a.id])] : r.apps.filter(i => i !== a.id); smsg('rmsg', dirty() ? 'まだ保存していません' : ''); };
      lb.appendChild(cb); tr.appendChild(td);
    });
    tb.appendChild(tr);
  });
  const r1 = el('div', 'row');
  const nr = el('input'); nr.placeholder = '新しい役割の名前（例：エリア長）'; nr.maxLength = 20;
  const add = el('button', 'b sub', '＋ 役割を追加'); add.onclick = () => {
    const n = nr.value.trim(); if (!n) return smsg('rmsg', '役割の名前を入れてください', true);
    if (draft.some(o => o.name === n)) return smsg('rmsg', '同じ名前の役割があります', true);
    draft.push({ id: 'r' + randomKey().slice(0, 6), name: n, apps: [] }); renderSettings(); smsg('rmsg', 'まだ保存していません');
  };
  const sv = el('button', 'b', '保存する'); sv.onclick = async () => {
    sv.disabled = true; smsg('rmsg', '保存しています…');
    try { await setDoc(rolesDoc(), { roles: draft, at: new Date().toISOString() }); roles = draft.map(r => ({ ...r, apps: r.apps.slice() })); rolesSaved = true; renderAll(); renderSettings(); smsg('rmsg', '保存しました'); }
    catch (e) { smsg('rmsg', '保存できませんでした（' + (e.code || e.message) + '）', true); sv.disabled = false; }
  };
  r1.append(nr, add, sv); box.appendChild(r1);
  const m1 = el('div', 'msg'); m1.id = 'rmsg'; box.appendChild(m1);

  // --- 2. 人と担当店舗 ---
  box.appendChild(el('h3', '', '2. 人（名前ボタン＋暗証番号でログイン）'));
  box.appendChild(el('p', 'note', '役割と担当店舗は変えるとすぐ保存されます。ここの人は、シフト管理の「管理者」ログインにも同じ名前・暗証番号で出ます。'));
  const savedRoles = roles.filter(r => r.id !== 'public');
  if (!list.length) box.appendChild(el('p', 'note', 'まだだれもいません。下から追加してください。'));
  else {
    const tw2 = el('div', 'tw'); const t2 = el('table'); tw2.appendChild(t2); box.appendChild(tw2);
    const h2 = el('tr'); ['名前', '役割', '担当店舗', ''].forEach(h => h2.appendChild(el('th', '', h))); t2.appendChild(h2);
    list.forEach(m => {
      const pp = people[m.key] || (people[m.key] = { role: '', stores: ['all'] });
      const tr = el('tr');
      tr.appendChild(el('td', 'who', m.name));
      const tdR = el('td'); const sel = el('select');
      sel.add(new Option('（役割なし）', '')); savedRoles.forEach(r => sel.add(new Option(r.name, r.id))); sel.value = pp.role || '';
      sel.onchange = async () => { pp.role = sel.value; try { await savePeople(); smsg('pmsg', `${m.name} さんの役割を変えました`); } catch (e) { smsg('pmsg', '保存できませんでした（' + (e.code || e.message) + '）', true); } };
      tdR.appendChild(sel); tr.appendChild(tdR);
      const tdS = el('td', 'st'); tdS.appendChild(el('span', '', storesText(pp.stores) + ' '));
      const chg = el('button', 'b sub sm', openStoresKey === m.key ? '閉じる' : '選ぶ'); chg.onclick = () => { openStoresKey = openStoresKey === m.key ? null : m.key; renderSettings(); };
      tdS.appendChild(chg);
      if (openStoresKey === m.key) {
        const pnl = el('div', 'stp');
        const mk = (id, name) => { const lb = el('label'); const cb = el('input'); cb.type = 'checkbox'; cb.value = id; cb.checked = id === 'all' ? pp.stores.includes('all') : (!pp.stores.includes('all') && pp.stores.includes(id)); lb.append(cb, document.createTextNode(name)); pnl.appendChild(lb); return cb; };
        const allCb = mk('all', '全店舗'); const cbs = STORES.map(([id, nm]) => mk(id, nm));
        const apply = async () => {
          pp.stores = allCb.checked ? ['all'] : cbs.filter(c => c.checked).map(c => c.value);
          if (!pp.stores.length) pp.stores = ['all'];
          try { await savePeople(); renderSettings(); smsg('pmsg', `${m.name} さんの担当店舗：${storesText(pp.stores)}`); } catch (e) { smsg('pmsg', '保存できませんでした（' + (e.code || e.message) + '）', true); }
        };
        allCb.onchange = () => { if (allCb.checked) cbs.forEach(c => c.checked = false); apply(); };
        cbs.forEach(c => c.onchange = () => { if (c.checked) allCb.checked = false; else if (!cbs.some(o => o.checked)) allCb.checked = true; apply(); });
        tdS.appendChild(pnl);
      }
      tr.appendChild(tdS);
      const tdA = el('td');
      const pb = el('button', 'b sub sm', '暗証番号'); pb.onclick = () => changePin(m);
      const rb = el('button', 'b red sm', '外す'); rb.onclick = () => removePerson(m);
      const nb = el('button', 'b sub sm', '名前'); nb.onclick = () => renamePerson(m);
      tdA.append(nb, document.createTextNode(' '), pb, document.createTextNode(' '), rb); tr.appendChild(tdA);
      t2.appendChild(tr);
    });
  }
  const r2 = el('div', 'row');
  const nn = el('input'); nn.placeholder = '名前（例：山田）'; nn.maxLength = 20; nn.id = 'pnewName';
  const np = el('input'); np.placeholder = '暗証番号4桁'; np.inputMode = 'numeric'; np.maxLength = 4; np.style.width = '120px'; np.id = 'pnewPin';
  const ns = el('select'); ns.id = 'pnewRole'; savedRoles.forEach(r => ns.add(new Option(r.name, r.id))); ns.add(new Option('（役割なし）', ''));
  const nb = el('button', 'b', '＋ 追加'); nb.onclick = () => addPerson(nn.value.trim(), np.value.trim(), ns.value, nb);
  r2.append(nn, np, ns, nb); box.appendChild(r2);
  const m2 = el('div', 'msg'); m2.id = 'pmsg'; box.appendChild(m2);

  // --- 3. ログイン中の端末 ---
  const h3 = el('h3', '', '3. ログインしている端末 '); const rf = el('button', 'b sub sm', '読み直す'); h3.appendChild(rf); box.appendChild(h3);
  box.appendChild(el('p', 'note', 'オーナー・ここで追加した人がログインして、総合管理画面やアプリ（シフト管理・シフト表の写真・イベント記録・発注・打刻・人件費・業務確認表）を開いたときに記録されます（新しい順）。合言葉・スタッフのログインは記録しません。「ログアウトさせる」は、その端末で次にどれかを開いたときにログアウトします。'));
  const dv = el('div'); box.appendChild(dv); rf.onclick = () => renderDevices(dv); renderDevices(dv);
}
async function addPerson(name, p, role, btn) {
  if (!name) return smsg('pmsg', '名前を入れてください', true);
  if (!/^[0-9]{4}$/.test(p)) return smsg('pmsg', '暗証番号は数字4桁にしてください', true);
  if (list.some(m => m.name === name)) return smsg('pmsg', '同じ名前の人がもういます', true);
  btn.disabled = true; smsg('pmsg', '追加しています…');
  try {
    const key = randomKey(), uid = await makeAccount(key, 1, p);
    if (!uid) throw new Error('アカウントを作れませんでした');
    await setDoc(adminDoc(uid), { name, key, v: 1, scope: 'all', at: new Date().toISOString() });
    const index = await readIndex(); index[key] = uid;
    list.push({ key, name, v: 1 }); people[key] = { role, stores: ['all'] };
    await writeList(index); await savePeople();
    renderAll(); renderSettings(); smsg('pmsg', `${name} さんを追加しました（担当店舗は「選ぶ」で決められます）`);
  } catch (e) { smsg('pmsg', '追加できませんでした（' + (e.code || e.message) + '）', true); btn.disabled = false; }
}
async function renamePerson(m) {
  const n = (prompt('新しい名前', m.name) || '').trim(); if (!n || n === m.name) return;
  if (list.some(x => x.name === n)) return alert('同じ名前の人がもういます');
  try {
    const index = await readIndex(); m.name = n;
    if (index[m.key]) await setDoc(adminDoc(index[m.key]), { name: n }, { merge: true });
    await writeList(null); renderAll(); renderSettings(); smsg('pmsg', '名前を変えました');
  } catch (e) { smsg('pmsg', '変えられませんでした（' + (e.code || e.message) + '）', true); }
}
async function changePin(m) {
  const p = (prompt(`${m.name} さんの新しい暗証番号（数字4桁）`, '') || '').trim(); if (!p) return;
  if (!/^[0-9]{4}$/.test(p)) return alert('暗証番号は数字4桁にしてください');
  smsg('pmsg', '変えています…');
  try {
    const index = await readIndex(), old = index[m.key], v = (m.v || 1) + 1;
    const uid = await makeAccount(m.key, v, p); if (!uid) throw new Error('アカウントを作れませんでした');
    await setDoc(adminDoc(uid), { name: m.name, key: m.key, v, scope: 'all', at: new Date().toISOString() });
    if (old && old !== uid) { try { await deleteDoc(adminDoc(old)); } catch (e) {} }
    index[m.key] = uid; m.v = v; await writeList(index);
    smsg('pmsg', `${m.name} さんの暗証番号を変えました（前の番号ではもう入れません）`);
  } catch (e) { smsg('pmsg', '変えられませんでした（' + (e.code || e.message) + '）', true); }
}
async function removePerson(m) {
  if (!confirm(`${m.name} さんを外しますか？（もうログインできなくなります）`)) return;
  try {
    const index = await readIndex();
    if (index[m.key]) { try { await deleteDoc(adminDoc(index[m.key])); } catch (e) {} delete index[m.key]; }
    list = list.filter(x => x.key !== m.key); delete people[m.key];
    await writeList(index); await savePeople(); renderAll(); renderSettings(); smsg('pmsg', `${m.name} さんを外しました`);
  } catch (e) { smsg('pmsg', '外せませんでした（' + (e.code || e.message) + '）', true); }
}

// ================= ログイン中の端末（2026-12-21 ユーザー「オーナー画面でログインデバイスの確認」） =================
// 総合管理画面を開いたとき（ログインしていれば）、この端末の記録を loginDevices/{端末番号} に書く。
// オーナーは「権限の設定」の 3. で一覧を見て、「ログアウトさせる」（次に開いたときにログアウト）・「一覧から消す」ができる
const DEV_KEY = 'portal.deviceId';
function deviceId() {
  let d = ''; try { d = localStorage.getItem(DEV_KEY) || ''; } catch (e) {}
  if (!d) { d = 'd' + randomKey() + randomKey(); try { localStorage.setItem(DEV_KEY, d); } catch (e) {} }
  return d;
}
function deviceText() {
  const ua = navigator.userAgent || '';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad'
    : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Androidスマホ' : 'Androidタブレット') : /Windows/.test(ua) ? 'Windowsパソコン' : /Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'その他';
  const br = /Edg\//.test(ua) ? 'Edge' : /Line\//.test(ua) ? 'LINEの中' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'ブラウザ';
  return os + '・' + br;
}
const devDoc = id => doc(db, 'loginDevices', id);
async function recordDevice() {
  if (me.kind === 'none' || !auth.currentUser) return false;
  const id = deviceId(), now = new Date().toISOString();
  try {
    const s = await getDoc(devDoc(id)); const old = s.exists() ? s.data() : null;
    // オーナーが「ログアウトさせる」を押していて、同じ人のままなら、ここでログアウトする
    if (old && old.kick && old.uid === auth.currentUser.uid) {
      await setDoc(devDoc(id), { kick: false, kickedAt: now, lastAt: now }, { merge: true });
      await signOutBoth(); alert('オーナーの操作で、この端末はログアウトされました。'); return true;
    }
    const role = me.kind === 'owner' ? 'オーナー' : ((roleOf(me.role) || {}).name || '役割なし');
    const same = !!(old && old.uid === auth.currentUser.uid);
    await setDoc(devDoc(id), { uid: auth.currentUser.uid, email: auth.currentUser.email, name: me.name || '', role, device: deviceText(),
      firstAt: same && old.firstAt ? old.firstAt : now, lastAt: now, lastApp: '総合管理画面',
      apps: Object.assign(same && old.apps ? old.apps : {}, { portal: now }), kick: false }, { merge: same });
  } catch (e) {}
  return false;
}
function agoText(iso) {
  if (!iso) return '';
  const d = new Date(iso), p = n => String(n).padStart(2, '0'), min = (Date.now() - d) / 60000;
  const s = `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  return min < 60 ? `${s}（${Math.max(0, Math.round(min))}分前）` : min < 1440 ? `${s}（${Math.round(min / 60)}時間前）` : `${s}（${Math.round(min / 1440)}日前）`;
}
async function renderDevices(box) {
  box.textContent = '読み込み中…';
  let rows = [];
  try { rows = (await getDocs(collection(db, 'loginDevices'))).docs.map(d => ({ id: d.id, ...d.data() })); }
  catch (e) { box.textContent = '読み込めませんでした（' + (e.code || e.message) + '）'; return; }
  rows.sort((a, b) => String(b.lastAt || '').localeCompare(String(a.lastAt || '')));
  box.textContent = '';
  if (!rows.length) { box.appendChild(el('p', 'note', 'まだ記録がありません。')); return; }
  const me_ = deviceId();
  const tw = el('div', 'tw'); const t = el('table'); tw.appendChild(t); box.appendChild(tw);
  const h = el('tr'); ['だれ', '端末', '最後に開いた', '使ったアプリ', 'はじめて', ''].forEach(x => h.appendChild(el('th', '', x))); t.appendChild(h);
  rows.forEach(r => {
    const tr = el('tr');
    const who = el('td', 'who', (r.name || r.email || '?')); who.appendChild(el('div', 'note', r.role || '')); tr.appendChild(who);
    const dv = el('td', '', r.device || ''); if (r.id === me_) dv.appendChild(el('div', 'note', '← この端末')); tr.appendChild(dv);
    const la = el('td', '', agoText(r.lastAt)); if (r.lastApp) la.appendChild(el('div', 'note', r.lastApp));
    tr.appendChild(la);
    // 使ったアプリ（新しい順）
    const AN = { portal: '総合管理画面', shift: 'シフト管理', shiftphoto: 'シフト表の写真', event: 'イベント記録', hachu: '発注', dakoku: '打刻', laborcost: '人件費', shinchoku: '業務確認表' };
    const used = Object.entries(r.apps || {}).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).map(([k]) => AN[k] || k);
    const ua = el('td', 'st', used.join('、') || '—'); tr.appendChild(ua);
    tr.appendChild(el('td', '', agoText(r.firstAt)));
    const td = el('td');
    if (r.kick) td.appendChild(el('div', 'note', '次に開いたときにログアウト'));
    else if (r.id !== me_) {
      const k = el('button', 'b red sm', 'ログアウトさせる');
      k.onclick = async () => {
        if (!confirm(`${r.name || r.email} さんの「${r.device || ''}」を、次に総合管理画面を開いたときにログアウトさせますか？`)) return;
        try { await setDoc(devDoc(r.id), { kick: true, kickAskedAt: new Date().toISOString() }, { merge: true }); renderDevices(box); }
        catch (e) { alert('できませんでした（' + (e.code || e.message) + '）'); }
      };
      td.appendChild(k);
    }
    const del = el('button', 'b sub sm', '一覧から消す');
    del.onclick = async () => { if (!confirm('この記録を一覧から消しますか？（その端末のログインはそのままです）')) return; try { await deleteDoc(devDoc(r.id)); renderDevices(box); } catch (e) { alert('消せませんでした'); } };
    td.append(document.createTextNode(' '), del); tr.appendChild(td);
    t.appendChild(tr);
  });
}

function renderAll() { renderHeader(); buildLogin(); renderCards(); }
tagCards();
onAuthStateChanged(auth, async u => {
  await loadShared();
  me = await resolveMe(u);
  if (me.kind !== 'owner') closeSettings();
  renderAll(); emit();
  if (await recordDevice()) return;
});
