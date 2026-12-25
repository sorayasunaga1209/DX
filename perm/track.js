// ログイン端末の記録（2026-12-21 ユーザー「ほかのアプリも記録する」）
// 各アプリで <script type="module" src="../perm/track.js?app=hachu"></script> のように読む。
// オーナー・権限の設定の人（mgr.…）でログインしていれば、loginDevices/{端末番号} に「最後に開いたアプリ・時刻」を書く。
// オーナーが「ログアウトさせる」を押していたら、ここでログアウトして開き直す（どのアプリでも効く）
// ※合言葉（apps@）やスタッフのログインは記録しない
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, signOut } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const CFG = { apiKey: "AIzaSyA3vBi-6kHgifiJfI46pQG02D2QRK2OKnA", authDomain: "shift-manager-df1f9.firebaseapp.com",
  projectId: "shift-manager-df1f9", appId: "1:649573674845:web:60736d9284fc0d536082b4" };
const OWNER = 'admin@shift.ykousandx.com';
const APP_NAMES = { portal: '総合管理画面', shift: 'シフト管理', shiftphoto: 'シフト表の写真', event: 'イベント記録', houkoku: '報告まとめ', xmasreport: 'クリスマス報告', hachu: '発注', dakoku: '打刻',
  laborcost: '人件費', shinchoku: '業務確認表' };
const appId = new URL(import.meta.url).searchParams.get('app') || 'other';

function deviceId() {
  let d = ''; try { d = localStorage.getItem('portal.deviceId') || ''; } catch (e) {}
  if (!d) {
    const a = crypto.getRandomValues(new Uint8Array(16));
    d = 'd' + Array.from(a).map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
    try { localStorage.setItem('portal.deviceId', d); } catch (e) {}
  }
  return d;
}
export function deviceText() {
  const ua = navigator.userAgent || '';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad'
    : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Androidスマホ' : 'Androidタブレット') : /Windows/.test(ua) ? 'Windowsパソコン' : /Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'その他';
  const br = /Edg\//.test(ua) ? 'Edge' : /Line\//.test(ua) ? 'LINEの中' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'ブラウザ';
  return os + '・' + br;
}
const isTracked = u => !!(u && u.email && (u.email === OWNER || /^mgr\./.test(u.email)));

async function run() {
  // 総合管理画面・シフト管理のログイン（shift-app）と、発注・打刻などのログイン（既定のアプリ）の両方を見る
  const sa = getApps().find(a => a.name === 'shift-app') || initializeApp(CFG, 'shift-app');
  const da = getApps().find(a => a.name === '[DEFAULT]') || initializeApp(CFG);
  const auths = [getAuth(sa), getAuth(da)];
  await Promise.all(auths.map(a => a.authStateReady().catch(() => {})));
  const main = auths.find(a => isTracked(a.currentUser));
  if (!main) return;
  const u = main.currentUser, db = getFirestore(main.app);
  const ref = doc(db, 'loginDevices', deviceId()), now = new Date().toISOString();
  let old = null; try { const s = await getDoc(ref); old = s.exists() ? s.data() : null; } catch (e) {}
  if (old && old.kick && old.uid === u.uid) {
    try { await setDoc(ref, { kick: false, kickedAt: now, lastAt: now }, { merge: true }); } catch (e) {}
    for (const a of auths) { try { if (a.currentUser && a.currentUser.uid === u.uid) await signOut(a); } catch (e) {} }
    alert('オーナーの操作で、この端末はログアウトされました。'); location.reload(); return;
  }
  let name = u.email === OWNER ? 'オーナー' : '', role = u.email === OWNER ? 'オーナー' : '';
  if (!name) {
    try {
      const a = await getDoc(doc(db, 'admins', u.uid));
      if (a.exists()) {
        name = a.data().name || '';
        const [r, p] = await Promise.all([getDoc(doc(db, 'stores', '_common', 'data', 'portalRoles')), getDoc(doc(db, 'stores', '_common', 'data', 'portalPeople'))]);
        const pp = p.exists() ? ((p.data().people || {})[a.data().key] || {}) : {};
        const rr = r.exists() ? (r.data().roles || []).find(x => x.id === pp.role) : null;
        role = rr ? rr.name : '役割なし';
      }
    } catch (e) {}
  }
  const same = old && old.uid === u.uid;
  const data = { uid: u.uid, email: u.email, device: deviceText(), firstAt: same && old.firstAt ? old.firstAt : now, lastAt: now,
    lastApp: APP_NAMES[appId] || appId, apps: Object.assign(same && old.apps ? old.apps : {}, { [appId]: now }), kick: false };
  if (name) data.name = name; if (role) data.role = role;
  try { await setDoc(ref, data, { merge: !same ? false : true }); } catch (e) {}
}
run();
