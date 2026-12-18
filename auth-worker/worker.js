// 戰術地圖：Discord → Firebase 身分驗證 Worker（Cloudflare Workers）
// 收到網頁送來的 Discord access token，向 Discord 確認身分後，
// 簽發一張 Firebase custom token（uid = "dc_<Discord ID>"）。
//
// 需要的設定（Cloudflare 後台 → Worker → 設定 → 變數和機密）：
//   FIREBASE_CLIENT_EMAIL  （機密）服務帳號 JSON 裡的 client_email
//   FIREBASE_PRIVATE_KEY   （機密）服務帳號 JSON 裡的 private_key（整段貼上，含 BEGIN/END）
//   DISCORD_CLIENT_ID      （一般變數）Discord 應用程式的 Client ID
//   ALLOWED_ORIGINS        （一般變數）允許呼叫的網站，用逗號分隔，例如 https://uh-trpg.github.io

const AUD = "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit";

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
    const okOrigin = allowed.includes(origin);
    const cors = {
      "Access-Control-Allow-Origin": okOrigin ? origin : (allowed[0] || ""),
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    };
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return json({ error: "method" }, 405);
    if (!okOrigin) return json({ error: "origin" }, 403);
    try { return await handle(req, env, json, okOrigin); }
    catch (e) { return json({ error: "worker: " + String(e && e.message || e).slice(0, 200) }, 500); }
  },
};

async function handle(req, env, json, okOrigin) {
  {
    if (!env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY || !env.DISCORD_CLIENT_ID) return json({ error: "server not configured" }, 500);

    let body; try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
    const at = String((body && body.access_token) || "");
    if (!/^[A-Za-z0-9._~-]{10,200}$/.test(at)) return json({ error: "bad token" }, 400);

    // 確認這個 token 是發給「我們的」Discord 應用程式，且還有效
    const info = await fetch("https://discord.com/api/oauth2/@me", { headers: { Authorization: "Bearer " + at } });
    if (!info.ok) return json({ error: "discord" }, 401);
    const j = await info.json();
    if (!j || !j.application || j.application.id !== String(env.DISCORD_CLIENT_ID)) return json({ error: "wrong app" }, 401);
    const id = j.user && j.user.id;
    if (!/^\d{5,25}$/.test(String(id || ""))) return json({ error: "no user" }, 401);

    const uid = "dc_" + id;
    let token;
    try { token = await mintCustomToken(env.FIREBASE_CLIENT_EMAIL, env.FIREBASE_PRIVATE_KEY, uid); }
    catch (e) { return json({ error: "sign: " + String(e && e.message || e).slice(0, 200) }, 500); }
    return json({ token, uid });
  }
}

async function mintCustomToken(email, pem, uid) {
  const now = Math.floor(Date.now() / 1000);
  const enc = o => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const head = enc({ alg: "RS256", typ: "JWT" });
  const body = enc({ iss: email, sub: email, aud: AUD, iat: now, exp: now + 3600, uid });
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(head + "." + body));
  return head + "." + body + "." + b64url(new Uint8Array(sig));
}
function pemToDer(pem) {
  let t = String(pem).trim();
  if (t.startsWith("{")) { try { t = JSON.parse(t).private_key || t; } catch {} }   // 整個 JSON 檔貼進來也可以
  t = t.replace(/^"+|"+$/g, "").replace(/\\n/g, "\n");                             // 多貼了引號、\n 是字面文字
  const m = t.match(/-----BEGIN PRIVATE KEY-----([\s\S]*?)-----END PRIVATE KEY-----/);     // 只取金鑰本身，前後多貼的內容都忽略
  const b = (m ? m[1] : t.replace(/-----[^-]+-----/g, "")).replace(/[^A-Za-z0-9+/=]/g, "");
  const bin = atob(b), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
function b64url(bytes) {
  let s = ""; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
