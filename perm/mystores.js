// 総合管理画面でログインした人（指導員・店長など）の権限を、ほかのアプリから調べる（2026-12-21）
// 総合管理画面・シフト管理と同じ Firebase アプリ名 'shift-app' のログインを見る（同じ端末・同じブラウザなら共有される）
// 戻り値：{ kind:'owner'|'person'|'none', name, ok(このアプリを使える), stores(null=全店舗 or [店ID]), db }
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const CFG = { apiKey: "AIzaSyA3vBi-6kHgifiJfI46pQG02D2QRK2OKnA", authDomain: "shift-manager-df1f9.firebaseapp.com",
  projectId: "shift-manager-df1f9", appId: "1:649573674845:web:60736d9284fc0d536082b4" };
const OWNER = 'admin@shift.ykousandx.com';

export async function portalPerm(appId) {
  const app = getApps().find(a => a.name === 'shift-app') || initializeApp(CFG, 'shift-app');
  const auth = getAuth(app), db = getFirestore(app);
  try { await auth.authStateReady(); } catch (e) {}
  const u = auth.currentUser;
  if (!u) return { kind: 'none', ok: false, stores: null, db };
  if (u.email === OWNER) return { kind: 'owner', name: 'オーナー', ok: true, stores: null, db };
  if (!/^mgr\./.test(u.email || '')) return { kind: 'none', ok: false, stores: null, db };
  try {
    const a = await getDoc(doc(db, 'admins', u.uid));
    if (!a.exists()) return { kind: 'none', ok: false, stores: null, db };
    const key = a.data().key, name = a.data().name || '';
    const [r, p] = await Promise.all([getDoc(doc(db, 'stores', '_common', 'data', 'portalRoles')), getDoc(doc(db, 'stores', '_common', 'data', 'portalPeople'))]);
    const pp = p.exists() ? ((p.data().people || {})[key] || {}) : {};
    let ok = true;   // 権限の設定がまだ無いときは使える
    if (r.exists()) {
      const roles = r.data().roles || [];
      const has = id => { const x = roles.find(o => o.id === id); return !!(x && (x.apps || []).includes(appId)); };
      ok = has('public') || (!!pp.role && has(pp.role));
    }
    const stores = Array.isArray(pp.stores) && pp.stores.length && !pp.stores.includes('all') ? pp.stores.slice() : null;
    return { kind: 'person', name, ok, stores, db, role: pp.role || '' };   // role：役割id（2026-12-23 イベント記録の売上表で使う）
  } catch (e) { return { kind: 'none', ok: false, stores: null, db }; }
}
