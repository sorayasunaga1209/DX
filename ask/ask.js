// 総合管理画面「Claudeに相談」（2026-12-18）
// 相談箱：オーナー（admin@）でログインした人だけが入れられる → Firestore claudeInbox に保存
// → このパソコンの Claude が1日8回（3時間ごと）見て処理し、答えを書き戻す
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, collection, addDoc, deleteDoc, doc, query, orderBy, limit, onSnapshot, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const OWNER = 'admin@shift.ykousandx.com';
// 2026-12-21：総合管理画面の上のログイン（perm.js）と同じ 'shift-app' を使う。オーナーでログインしていれば、ここでは何も入れなくてよい
const app = getApps().find(a => a.name === 'shift-app') || initializeApp({
  apiKey: "AIzaSyA3vBi-6kHgifiJfI46pQG02D2QRK2OKnA",
  authDomain: "shift-manager-df1f9.firebaseapp.com",
  projectId: "shift-manager-df1f9",
  appId: "1:649573674845:web:60736d9284fc0d536082b4"
}, 'shift-app');
const auth = getAuth(app);
const db = getFirestore(app);

const $ = id => document.getElementById(id);
const t = $('askText'), send = $('askSend'), open = $('askGo'), clr = $('askClear'), msg = $('askMsg');
const loginBox = $('askLogin'), pw = $('askPw'), loginBtn = $('askLoginBtn'), who = $('askWho'), list = $('askList');
let unsub = null;

function say(s, bad) { msg.textContent = s || ''; msg.className = 'msg' + (bad ? ' bad' : ''); }
function upd() {
  const has = !!t.value.trim(), owner = auth.currentUser && auth.currentUser.email === OWNER;
  open.disabled = !has; send.disabled = !has || !owner;
}
function goClaude() { const v = t.value.trim(); if (v) window.open('https://claude.ai/new?q=' + encodeURIComponent(v), '_blank', 'noopener'); }

const ST = { new: ['待ち', 'st-new'], working: ['処理中', 'st-work'], done: ['完了', 'st-done'], needs_ok: ['確認してください', 'st-ok'], error: ['できませんでした', 'st-err'] };
function fmt(ts) {
  if (!ts || !ts.toDate) return '';
  const d = ts.toDate(), p = n => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function render(snap) {
  list.textContent = '';
  if (snap.empty) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = 'まだ相談はありません。'; list.appendChild(p); return; }
  snap.forEach(s => {
    const r = s.data(), st = ST[r.status] || [r.status || '?', 'st-new'];
    const li = document.createElement('div'); li.className = 'item';
    const h = document.createElement('div'); h.className = 'ih';
    const b = document.createElement('span'); b.className = 'st ' + st[1]; b.textContent = st[0];
    const tm = document.createElement('span'); tm.className = 'tm'; tm.textContent = fmt(r.at) + (r.doneAt ? ' → ' + fmt(r.doneAt) : '');
    h.append(b, tm);
    if (r.status === 'new') {
      const x = document.createElement('button'); x.type = 'button'; x.className = 'del'; x.textContent = '取り消す';
      x.onclick = async () => { if (confirm('この相談を取り消しますか？')) { try { await deleteDoc(doc(db, 'claudeInbox', s.id)); } catch (e) { say('取り消せませんでした：' + e.code, true); } } };
      h.appendChild(x);
    }
    const q = document.createElement('div'); q.className = 'q'; q.textContent = r.text || '';
    li.append(h, q);
    if (r.answer) { const a = document.createElement('div'); a.className = 'a'; a.textContent = r.answer; li.appendChild(a); }
    list.appendChild(li);
  });
}

onAuthStateChanged(auth, u => {
  const owner = u && u.email === OWNER;
  // ログインは上の「ログイン」（総合管理画面）でまとめて行う。ここでほかの人をログアウトさせない
  loginBox.hidden = true; who.hidden = true; list.hidden = !owner;
  if (unsub) { unsub(); unsub = null; }
  if (owner) {
    say('');
    unsub = onSnapshot(query(collection(db, 'claudeInbox'), orderBy('at', 'desc'), limit(20)), render,
      e => say('相談の一覧を読めませんでした：' + e.code, true));
  } else say('相談箱は、上の「ログイン」でオーナーとしてログインすると使えます。');
  upd();
});

loginBtn.onclick = async () => {
  if (!pw.value) { say('パスワードを入れてください', true); pw.focus(); return; }
  loginBtn.disabled = true; say('ログイン中…');
  try { await signInWithEmailAndPassword(auth, OWNER, pw.value); pw.value = ''; say(''); }
  catch (e) { say('ログインできませんでした（パスワードを確かめてください）', true); }
  loginBtn.disabled = false;
};
pw.addEventListener('keydown', e => { if (e.key === 'Enter') loginBtn.click(); });
$('askLogout').onclick = () => signOut(auth);

send.onclick = async () => {
  const v = t.value.trim(); if (!v) return;
  if (v.length > 4000) { say('長すぎます（4000文字まで）', true); return; }
  send.disabled = true; say('送っています…');
  try {
    await addDoc(collection(db, 'claudeInbox'), { text: v, at: serverTimestamp(), by: OWNER, status: 'new' });
    t.value = ''; say('相談箱に入れました。次の見回り（3時間ごと）で Claude が処理します。');
  } catch (e) { say('送れませんでした：' + e.code, true); }
  upd();
};
open.onclick = goClaude;
clr.onclick = () => { t.value = ''; upd(); t.focus(); };
t.addEventListener('input', upd);
t.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!send.disabled) send.click(); else goClaude(); } });
upd();
