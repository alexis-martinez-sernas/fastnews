/* ============================================================
   FAST NEWS · Servidor de pagos (Cloudflare Worker, plan gratis)
   ------------------------------------------------------------
   Firebase gratis (Spark) no tiene servidor, y un pago NO se puede
   confirmar desde el celular (cualquiera podría decir "ya pagué").
   Este Worker es el único que puede activar un plan:

   POST /activar   { suscripcion }   (con el token de Firebase del usuario)
        → pregunta a PayPal si esa suscripción existe, está ACTIVA, es de
          ese usuario y de qué plan es → escribe el plan en Firestore.
   POST /cancelar                    (con el token de Firebase)
        → cancela la suscripción en PayPal. El plan sigue hasta la fecha
          ya pagada y luego vence solo.
   POST /webhook/paypal
        → avisos de PayPal (cobro mensual, cancelación, falta de pago),
          verificados con PayPal antes de creerles.
   POST /admin/crear-planes          (con la clave ADMIN_KEY)
        → crea en PayPal el producto y los 3 planes y devuelve sus IDs.
   GET  /salud

   LEMON SQUEEZY (alternativa a PayPal, funciona desde El Salvador):
   POST /checkout   { plan }         (con el token de Firebase del usuario)
        → crea la página de pago de Lemon Squeezy para ese plan y devuelve su
          URL. Si el usuario YA tiene una suscripción activa, la cambia de plan
          (sin cobrar dos veces).
   POST /webhook/lemon
        → avisos de Lemon Squeezy (pago, renovación, cancelación, falta de pago).
          Se verifican con la firma HMAC-SHA256 (cabecera X-Signature) y luego se
          vuelve a leer la suscripción desde Lemon Squeezy (fuente de verdad).
   POST /cancelar   { suscripcion }  → también cancela suscripciones de Lemon Squeezy.

   GUMROAD (lo que se usa ahora; más adelante se cambiará a Lemon Squeezy):
   POST /webhook/gumroad?clave=GUMROAD_CLAVE
        → avisos de Gumroad (venta, cobro mensual, cancelación, fin, reinicio, reembolso).
          Gumroad NO firma sus avisos: por eso la dirección lleva una clave secreta y
          cada aviso solo sirve de "timbre": el servidor vuelve a leer la suscripción
          y la última venta directamente de la API de Gumroad antes de escribir nada.
          La cuenta (uid) viaja en el enlace de compra (?fn_uid=...) y, una vez que una
          suscripción quedó ligada a una cuenta, ya no se puede pasar a otra.
   POST /admin/gumroad   (con la clave ADMIN_KEY)
        → busca los 3 productos por nombre, registra los avisos en Gumroad y
          devuelve los IDs y enlaces de compra.

   Secretos (npx wrangler secret put NOMBRE):
     Gumroad:       GUMROAD_TOKEN (access token de tu aplicación), GUMROAD_CLAVE
     PayPal:        PAYPAL_CLIENT_ID, PAYPAL_SECRET, PAYPAL_WEBHOOK_ID
     Lemon Squeezy: LEMON_API_KEY, LEMON_WEBHOOK_SECRET
     Común:         FIREBASE_SA (el JSON completo de la cuenta de servicio), ADMIN_KEY
   Variables (wrangler.toml): PAYPAL_ENTORNO ("sandbox" | "live"),
     FIREBASE_PROYECTO, ORIGENES, PLAN_PLUS, PLAN_PRO, PLAN_ELITE,
     LEMON_STORE_ID, VARIANTE_PLUS, VARIANTE_PRO, VARIANTE_ELITE, APP_URL,
     GUMROAD_PLUS, GUMROAD_PRO, GUMROAD_ELITE (IDs de producto)
   ============================================================ */

const DIA = 864e5;
const GRACIA = 2 * DIA;                 // días extra por si PayPal cobra con un poco de retraso
export const PRECIOS = { plus: "5.00", pro: "12.00", elite: "20.00" };
export const NOMBRES = { plus: "Fast News Plus", pro: "Fast News Pro", elite: "Fast News Élite" };

/* ---------------- Utilidades ---------------- */
class ErrorHttp extends Error { constructor(estado, msg) { super(msg); this.estado = estado; } }
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlTexto = t => b64url(new TextEncoder().encode(t));
const desdeB64url = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));

function cors(req, env) {
  const origen = req.headers.get("Origin") || "";
  const permitidos = String(env.ORIGENES || "").split(",").map(s => s.trim()).filter(Boolean);
  const ok = permitidos.includes(origen) || /^http:\/\/localhost(:\d+)?$/.test(origen);
  return {
    "Access-Control-Allow-Origin": ok ? origen : (permitidos[0] || "*"),
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Vary": "Origin"
  };
}
const json = (datos, estado, extra) => new Response(JSON.stringify(datos), {
  status: estado || 200, headers: { "Content-Type": "application/json; charset=utf-8", ...(extra || {}) }
});

/* ---------------- PayPal ---------------- */
const urlPayPal = env => env.PAYPAL_ENTORNO === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
let _tokPP = null;
async function tokenPayPal(env) {
  if (_tokPP && _tokPP.vence > Date.now()) return _tokPP.token;
  const r = await fetch(urlPayPal(env) + "/v1/oauth2/token", {
    method: "POST",
    headers: { "Authorization": "Basic " + btoa(env.PAYPAL_CLIENT_ID + ":" + env.PAYPAL_SECRET), "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials"
  });
  if (!r.ok) throw new ErrorHttp(502, "PayPal no aceptó las credenciales (revisa PAYPAL_CLIENT_ID y PAYPAL_SECRET)");
  const d = await r.json();
  _tokPP = { token: d.access_token, vence: Date.now() + (d.expires_in - 60) * 1000 };
  return _tokPP.token;
}
async function paypal(env, ruta, opciones = {}) {
  const r = await fetch(urlPayPal(env) + ruta, {
    ...opciones,
    headers: { "Authorization": "Bearer " + await tokenPayPal(env), "Content-Type": "application/json", ...(opciones.headers || {}) }
  });
  const texto = await r.text();
  const d = texto ? JSON.parse(texto) : {};
  if (!r.ok) throw new ErrorHttp(r.status === 404 ? 404 : 502, "PayPal: " + (d.message || d.name || r.status));
  return d;
}
// ¿De qué plan de Fast News es este plan_id de PayPal?
export function planDeId(env, planId) {
  if (planId && planId === env.PLAN_PLUS) return "plus";
  if (planId && planId === env.PLAN_PRO) return "pro";
  if (planId && planId === env.PLAN_ELITE) return "elite";
  return "";
}

/* ---------------- Firebase: verificar el token del usuario ---------------- */
let _llaves = null;
async function llavesFirebase() {
  if (_llaves && _llaves.vence > Date.now()) return _llaves.jwk;
  const r = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
  const d = await r.json();
  _llaves = { jwk: d.keys || [], vence: Date.now() + 3600e3 };
  return _llaves.jwk;
}
// Devuelve el uid si el token de Firebase es auténtico y vigente
export async function verificarTokenFirebase(token, proyecto, obtenerLlaves = llavesFirebase) {
  const partes = String(token || "").split(".");
  if (partes.length !== 3) throw new ErrorHttp(401, "Inicia sesión de nuevo");
  const cab = JSON.parse(new TextDecoder().decode(desdeB64url(partes[0])));
  const datos = JSON.parse(new TextDecoder().decode(desdeB64url(partes[1])));
  const jwk = (await obtenerLlaves()).find(k => k.kid === cab.kid);
  if (!jwk || cab.alg !== "RS256") throw new ErrorHttp(401, "Sesión no válida");
  const llave = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", llave, desdeB64url(partes[2]), new TextEncoder().encode(partes[0] + "." + partes[1]));
  const ahora = Math.floor(Date.now() / 1000);
  if (!ok || datos.aud !== proyecto || datos.iss !== "https://securetoken.google.com/" + proyecto
      || datos.exp < ahora || datos.iat > ahora + 60 || !datos.sub) throw new ErrorHttp(401, "Sesión vencida: vuelve a entrar");
  return datos.sub;
}

/* ---------------- Firestore con la cuenta de servicio ---------------- */
let _tokG = null;
async function tokenGoogle(env) {
  if (_tokG && _tokG.vence > Date.now()) return _tokG.token;
  const sa = JSON.parse(env.FIREBASE_SA);
  const ahora = Math.floor(Date.now() / 1000);
  const sinFirma = b64urlTexto(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + b64urlTexto(JSON.stringify({
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token", iat: ahora, exp: ahora + 3600
  }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const llave = await crypto.subtle.importKey("pkcs8", desdeB64url(pem.replace(/\+/g, "-").replace(/\//g, "_")),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const firma = b64url(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", llave, new TextEncoder().encode(sinFirma)));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + sinFirma + "." + firma
  });
  if (!r.ok) throw new ErrorHttp(502, "Google no aceptó la cuenta de servicio (revisa FIREBASE_SA)");
  const d = await r.json();
  _tokG = { token: d.access_token, vence: Date.now() + (d.expires_in - 60) * 1000 };
  return _tokG.token;
}
const valorFS = v => v === null ? { nullValue: null }
  : v instanceof Date ? { timestampValue: v.toISOString() }
  : typeof v === "number" ? { integerValue: String(Math.round(v)) }
  : { stringValue: String(v) };
// Escribe SOLO esos campos del usuario (los demás no se tocan)
export async function guardarPlan(env, uid, campos) {
  const proyecto = env.FIREBASE_PROYECTO;
  const mascara = Object.keys(campos).map(k => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&");
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${proyecto}/databases/(default)/documents/usuarios/${encodeURIComponent(uid)}?${mascara}&currentDocument.exists=true`, {
    method: "PATCH",
    headers: { "Authorization": "Bearer " + await tokenGoogle(env), "Content-Type": "application/json" },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, valorFS(v)])) })
  });
  if (!r.ok) throw new ErrorHttp(502, "No se pudo guardar el plan en Firestore (" + r.status + ")");
}

/* ---------------- Lógica de suscripciones ---------------- */
// Hasta cuándo queda pagada una suscripción de PayPal
export function hastaDe(sub, ahora = Date.now()) {
  const prox = Date.parse(sub?.billing_info?.next_billing_time || "");
  const ultimo = Date.parse(sub?.billing_info?.last_payment?.time || "");
  const base = !isNaN(prox) ? prox : (!isNaN(ultimo) ? ultimo + 31 * DIA : ahora + 31 * DIA);
  // ms redondeados: la app compara esta fecha EXACTA con la de su firma
  return new Date(Math.floor((base + GRACIA) / 1000) * 1000);
}
// Aplica el estado de una suscripción de PayPal al usuario
export async function aplicarSuscripcion(env, sub, deps = { guardarPlan }) {
  const uid = sub.custom_id;
  const plan = planDeId(env, sub.plan_id);
  if (!uid || !plan) throw new ErrorHttp(400, "Esa suscripción no es de Fast News");
  const estado = sub.status;                               // ACTIVE, CANCELLED, SUSPENDED, EXPIRED…
  let campos;
  if (estado === "ACTIVE") {
    campos = { plan, plan_hasta: hastaDe(sub), plan_estado: "activa", paypal_sub: sub.id };
  } else if (estado === "CANCELLED") {
    // Ya pagó este mes: lo conserva hasta el final del periodo pagado
    const ultimo = Date.parse(sub?.billing_info?.last_payment?.time || "");
    const hasta = !isNaN(ultimo) ? new Date(Math.floor((ultimo + 31 * DIA + GRACIA) / 1000) * 1000) : new Date();
    campos = { plan, plan_hasta: hasta, plan_estado: "cancelada", paypal_sub: sub.id };
  } else {
    campos = { plan, plan_hasta: new Date(Math.floor(Date.now() / 1000) * 1000), plan_estado: estado.toLowerCase(), paypal_sub: sub.id };
  }
  await deps.guardarPlan(env, uid, campos);
  return { uid, ...campos };
}


/* ---------------- Lemon Squeezy ---------------- */
const LEMON = "https://api.lemonsqueezy.com";
async function lemon(env, ruta, opciones = {}) {
  if (!env.LEMON_API_KEY) throw new ErrorHttp(503, "Falta configurar Lemon Squeezy (LEMON_API_KEY)");
  const r = await fetch(LEMON + ruta, {
    ...opciones,
    headers: { "Accept": "application/vnd.api+json", "Content-Type": "application/vnd.api+json",
               "Authorization": "Bearer " + env.LEMON_API_KEY, ...(opciones.headers || {}) }
  });
  const texto = await r.text();
  const d = texto ? JSON.parse(texto) : {};
  if (!r.ok) throw new ErrorHttp(r.status === 404 ? 404 : 502, "Lemon Squeezy: " + (d.errors?.[0]?.detail || r.status));
  return d;
}
// ¿De qué plan de Fast News es esta "variante" (precio) de Lemon Squeezy?
export function planDeVariante(env, variante) {
  const v = String(variante || "");
  if (v && v === String(env.VARIANTE_PLUS || "")) return "plus";
  if (v && v === String(env.VARIANTE_PRO || "")) return "pro";
  if (v && v === String(env.VARIANTE_ELITE || "")) return "elite";
  return "";
}
const aSegundos = ms => new Date(Math.floor(ms / 1000) * 1000);   // la app compara esta fecha EXACTA con la de su firma
// Hasta cuándo queda pagada una suscripción de Lemon Squeezy
export function hastaLemon(attr, ahora = Date.now()) {
  const renueva = Date.parse(attr?.renews_at || "");
  const termina = Date.parse(attr?.ends_at || "");
  switch (attr?.status) {
    case "active": case "on_trial": case "past_due":
      return aSegundos((!isNaN(renueva) ? renueva : ahora + 31 * DIA) + GRACIA);
    case "cancelled":                                    // ya pagó: conserva el plan hasta ends_at
      return aSegundos(!isNaN(termina) ? termina : ahora);
    default:                                             // expired, unpaid, paused…
      return aSegundos(ahora);
  }
}
export function estadoLemon(attr) {
  return ["active", "on_trial", "past_due"].includes(attr?.status) ? "activa"
    : attr?.status === "cancelled" ? "cancelada" : String(attr?.status || "").toLowerCase();
}
// Aplica el estado de una suscripción de Lemon Squeezy al usuario
export async function aplicarLemon(env, uid, sub, deps = { guardarPlan }) {
  const plan = planDeVariante(env, sub?.attributes?.variant_id);
  if (!uid || !plan) throw new ErrorHttp(400, "Esa suscripción no es de Fast News");
  const campos = { plan, plan_hasta: hastaLemon(sub.attributes), plan_estado: estadoLemon(sub.attributes), paypal_sub: String(sub.id) };
  await deps.guardarPlan(env, uid, campos);   // (paypal_sub guarda el ID de la suscripción, sea del proveedor que sea)
  return { uid, ...campos };
}
// Lee algunos campos del perfil del usuario (con la cuenta de servicio)
export async function leerUsuario(env, uid, campos) {
  const mascara = campos.map(k => "mask.fieldPaths=" + encodeURIComponent(k)).join("&");
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROYECTO}/databases/(default)/documents/usuarios/${encodeURIComponent(uid)}?${mascara}`, {
    headers: { "Authorization": "Bearer " + await tokenGoogle(env) }
  });
  if (!r.ok) throw new ErrorHttp(502, "No se pudo leer tu cuenta (" + r.status + ")");
  const f = (await r.json()).fields || {};
  const out = {};
  for (const k of campos) { const v = f[k]; out[k] = !v ? null : (v.stringValue ?? v.timestampValue ?? v.integerValue ?? null); }
  return out;
}
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
function iguales(a, b) {                                  // comparación de tiempo constante
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function firmaLemon(secreto, cuerpo) {
  const llave = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", llave, new TextEncoder().encode(cuerpo)));
}
const urlApp = env => String(env.APP_URL || String(env.ORIGENES || "").split(",")[0] || "").trim().replace(/\/$/, "");

// Crea la página de pago (o cambia de plan si ya hay una suscripción activa)
async function checkoutLemon(req, env, uid) {
  const { plan } = await req.json().catch(() => ({}));
  if (!["plus", "pro", "elite"].includes(plan)) throw new ErrorHttp(400, "Plan no válido");
  const variante = env["VARIANTE_" + plan.toUpperCase()];
  if (!variante || !env.LEMON_STORE_ID) throw new ErrorHttp(503, "Los pagos todavía no están configurados");
  // ¿Ya tiene una suscripción activa? → se cambia de plan, NO se crea otra (no se cobra doble)
  const u = await leerUsuario(env, uid, ["paypal_sub", "plan_estado", "plan_hasta"]);
  const vigente = u.plan_estado === "activa" && Date.parse(u.plan_hasta || "") > Date.now();
  if (vigente && /^\d+$/.test(String(u.paypal_sub || ""))) {
    const cambiada = await lemon(env, "/v1/subscriptions/" + u.paypal_sub, { method: "PATCH", body: JSON.stringify({
      data: { type: "subscriptions", id: String(u.paypal_sub), attributes: { variant_id: Number(variante) } } }) });
    const r = await aplicarLemon(env, uid, cambiada.data);
    return { cambiado: true, plan: r.plan, plan_hasta: r.plan_hasta.toISOString(), plan_estado: r.plan_estado };
  }
  const d = await lemon(env, "/v1/checkouts", { method: "POST", body: JSON.stringify({ data: {
    type: "checkouts",
    attributes: {
      // uid = tu cuenta: viaja con el pago y vuelve en el aviso, así el servidor sabe a quién activar
      checkout_data: { custom: { uid } },
      product_options: { redirect_url: urlApp(env) + "/?pago=ok", receipt_button_text: "Volver a Fast News", receipt_link_url: urlApp(env) + "/?pago=ok" },
      checkout_options: { embed: false }
    },
    relationships: {
      store: { data: { type: "stores", id: String(env.LEMON_STORE_ID) } },
      variant: { data: { type: "variants", id: String(variante) } }
    }
  } }) });
  return { url: d.data.attributes.url };
}
// Cancelación de una suscripción de Lemon Squeezy (solo la dueña puede)
async function cancelarLemon(env, uid, idSub) {
  const u = await leerUsuario(env, uid, ["paypal_sub"]);
  if (!u.paypal_sub || String(u.paypal_sub) !== String(idSub)) throw new ErrorHttp(403, "Esa suscripción es de otra cuenta");
  const d = await lemon(env, "/v1/subscriptions/" + idSub, { method: "DELETE" });
  const r = await aplicarLemon(env, uid, d.data);
  return { plan: r.plan, plan_hasta: r.plan_hasta.toISOString(), plan_estado: r.plan_estado };
}
// Avisos de Lemon Squeezy: firma HMAC + se vuelve a leer la suscripción
async function webhookLemon(req, env) {
  const cuerpo = await req.text();
  if (!env.LEMON_WEBHOOK_SECRET) throw new ErrorHttp(503, "Falta LEMON_WEBHOOK_SECRET");
  const esperada = await firmaLemon(env.LEMON_WEBHOOK_SECRET, cuerpo);
  if (!iguales(String(req.headers.get("X-Signature") || ""), esperada)) throw new ErrorHttp(400, "Firma no válida");
  const evento = JSON.parse(cuerpo || "{}");
  const tipo = evento.meta?.event_name || "";
  const uid = evento.meta?.custom_data?.uid;
  const idSub = tipo.startsWith("subscription_payment_") ? evento.data?.attributes?.subscription_id : evento.data?.id;
  if (!tipo.startsWith("subscription_") || !uid || !idSub) return { ignorado: tipo };
  const sub = await lemon(env, "/v1/subscriptions/" + idSub);          // fuente de verdad
  if (!planDeVariante(env, sub.data?.attributes?.variant_id)) return { ignorado: "otro producto" };
  const r = await aplicarLemon(env, uid, sub.data);
  return { ok: true, tipo, plan: r.plan, estado: r.plan_estado };
}


/* ---------------- Gumroad ---------------- */
const GUMROAD = "https://api.gumroad.com/v2";
async function gumroad(env, ruta, opciones = {}) {
  if (!env.GUMROAD_TOKEN) throw new ErrorHttp(503, "Falta configurar Gumroad (GUMROAD_TOKEN)");
  const metodo = opciones.method || "GET";
  const datos = new URLSearchParams({ access_token: env.GUMROAD_TOKEN, ...(opciones.datos || {}) });
  const url = GUMROAD + ruta + (metodo === "GET" ? "?" + datos : "");
  const r = await fetch(url, metodo === "GET" ? {} : { method: metodo, headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: String(datos) });
  const texto = await r.text();
  let d = {}; try { d = texto ? JSON.parse(texto) : {}; } catch (e) {}
  if (!r.ok || d.success === false) throw new ErrorHttp(r.status === 404 ? 404 : 502, "Gumroad: " + (d.message || r.status));
  return d;
}
// ¿De qué plan de Fast News es este producto de Gumroad?
export function planDeProducto(env, id) {
  const v = String(id || "");
  if (v && v === String(env.GUMROAD_PLUS || "")) return "plus";
  if (v && v === String(env.GUMROAD_PRO || "")) return "pro";
  if (v && v === String(env.GUMROAD_ELITE || "")) return "elite";
  return "";
}
const MES = 31 * DIA;
// Estado de una suscripción de Gumroad → campos del plan (función pura, fácil de probar)
export function camposGumroad(env, sub, venta, ahora = Date.now()) {
  const plan = planDeProducto(env, sub?.product_id);
  const cobro = Date.parse(venta?.created_at || sub?.created_at || "");
  const finPagado = (!isNaN(cobro) ? cobro : ahora) + MES;           // fin del mes ya pagado
  const devuelta = venta && (venta.refunded || venta.chargedback);
  const st = String(sub?.status || "");
  let plan_hasta, plan_estado;
  if (devuelta) { plan_hasta = ahora; plan_estado = "reembolsada"; }
  else if (["alive", "pending_failure", "payment_method_update_required"].includes(st)) {
    plan_hasta = finPagado + GRACIA; plan_estado = "activa";           // si falla un cobro, Gumroad reintenta: se da gracia
  } else if (st === "pending_cancellation") {
    const corte = Date.parse(sub?.cancelled_at || "");
    plan_hasta = !isNaN(corte) ? corte : finPagado; plan_estado = "cancelada";
  } else { plan_hasta = ahora; plan_estado = st === "failed_payment" ? "sin_pago" : "terminada"; }
  return { plan, plan_hasta: aSegundos(plan_hasta), plan_estado, paypal_sub: String(sub?.id || "") };
}
// Lee de Gumroad la suscripción y su último cobro (la fuente de verdad)
async function leerSuscripcionGumroad(env, idSub) {
  const d = await gumroad(env, "/subscribers/" + encodeURIComponent(idSub));
  const sub = d.subscriber || d.subscribers;
  if (!sub || !sub.id) throw new ErrorHttp(404, "Gumroad: no existe esa suscripción");
  const compras = Array.isArray(sub.purchase_ids) ? sub.purchase_ids : [];
  let venta = null;
  if (compras.length) venta = (await gumroad(env, "/sales/" + encodeURIComponent(compras[compras.length - 1]))).sale || null;
  return { sub, venta };
}
// ¿Qué cuenta ya tiene ligada esta suscripción? (busca paypal_sub en Firestore)
export async function usuarioDeSuscripcion(env, idSub) {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROYECTO}/databases/(default)/documents:runQuery`, {
    method: "POST",
    headers: { "Authorization": "Bearer " + await tokenGoogle(env), "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "usuarios" }], limit: 1,
      where: { fieldFilter: { field: { fieldPath: "paypal_sub" }, op: "EQUAL", value: { stringValue: String(idSub) } } } } })
  });
  if (!r.ok) throw new ErrorHttp(502, "No se pudo buscar la suscripción (" + r.status + ")");
  const filas = await r.json();
  const nombre = (Array.isArray(filas) ? filas : []).map(f => f.document?.name).find(Boolean);
  return nombre ? decodeURIComponent(nombre.split("/").pop()) : "";
}
// Avisos de Gumroad (Ping y "resource subscriptions"): clave en la URL + se relee todo de la API
async function webhookGumroad(req, env, url) {
  if (!env.GUMROAD_CLAVE || !iguales(String(url.searchParams.get("clave") || ""), String(env.GUMROAD_CLAVE)))
    throw new ErrorHttp(401, "Clave no válida");
  const f = new URLSearchParams(await req.text());
  const idSub = f.get("subscription_id");
  if (!idSub) return { ignorado: "no es una suscripción" };
  const { sub, venta } = await leerSuscripcionGumroad(env, idSub);
  const campos = camposGumroad(env, sub, venta);
  if (!campos.plan) return { ignorado: "otro producto" };
  // La suscripción queda ligada a la PRIMERA cuenta que la reclamó: un aviso falso no la puede mover
  const ligada = await usuarioDeSuscripcion(env, idSub);
  const uid = ligada || f.get("url_params[fn_uid]") || "";
  if (!uid) return { ignorado: "sin cuenta" };
  try { await guardarPlan(env, uid, campos); }
  catch (e) { return { ignorado: "cuenta inexistente" }; }      // 200: que Gumroad no reintente sin fin
  return { ok: true, plan: campos.plan, estado: campos.plan_estado };
}
// Configura Gumroad de una vez: productos por nombre + registro de avisos
async function adminGumroad(req, env, url) {
  if (!env.ADMIN_KEY || req.headers.get("Authorization") !== "Bearer " + env.ADMIN_KEY) throw new ErrorHttp(401, "Clave de administrador incorrecta");
  if (!env.GUMROAD_CLAVE) throw new ErrorHttp(503, "Falta GUMROAD_CLAVE");
  const productos = (await gumroad(env, "/products")).products || [];
  const sinTilde = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const buscar = clave => productos.find(p => new RegExp("\\b" + clave + "\\b").test(sinTilde(p.name)));
  const encontrados = {};
  for (const [plan, clave] of [["plus", "plus"], ["pro", "pro"], ["elite", "elite"]]) {
    const p = buscar(clave);
    encontrados[plan] = p ? { id: p.id, nombre: p.name, enlace: p.short_url, precio: (p.price || 0) / 100 } : null;
  }
  const destino = url.origin + "/webhook/gumroad?clave=" + encodeURIComponent(env.GUMROAD_CLAVE);
  const avisos = [];
  for (const recurso of ["sale", "refund", "cancellation", "subscription_ended", "subscription_restarted", "subscription_updated"]) {
    await gumroad(env, "/resource_subscriptions", { method: "PUT", datos: { resource_name: recurso, post_url: destino } });
    avisos.push(recurso);
  }
  return { productos: encontrados, avisos_registrados: avisos,
    GUMROAD_PLUS: encontrados.plus?.id || "", GUMROAD_PRO: encontrados.pro?.id || "", GUMROAD_ELITE: encontrados.elite?.id || "" };
}

/* ---------------- Rutas ---------------- */
async function activar(req, env, uid) {
  const { suscripcion } = await req.json().catch(() => ({}));
  if (!/^I-[A-Z0-9]{6,30}$/.test(String(suscripcion || ""))) throw new ErrorHttp(400, "Suscripción no válida");
  const sub = await paypal(env, "/v1/billing/subscriptions/" + suscripcion);
  if (sub.custom_id !== uid) throw new ErrorHttp(403, "Esa suscripción es de otra cuenta");
  if (!["ACTIVE", "APPROVAL_PENDING", "APPROVED"].includes(sub.status)) throw new ErrorHttp(402, "PayPal todavía no confirma el pago");
  if (sub.status !== "ACTIVE") return { pendiente: true };      // se activará con el aviso de PayPal
  const r = await aplicarSuscripcion(env, sub);
  return { plan: r.plan, plan_hasta: r.plan_hasta.toISOString(), plan_estado: r.plan_estado };
}
async function cancelar(req, env, uid) {
  const { suscripcion } = await req.json().catch(() => ({}));
  if (/^\d{1,12}$/.test(String(suscripcion || ""))) return cancelarLemon(env, uid, String(suscripcion));   // Lemon Squeezy
  if (!/^I-[A-Z0-9]{6,30}$/.test(String(suscripcion || ""))) throw new ErrorHttp(400, "Suscripción no válida");
  const sub = await paypal(env, "/v1/billing/subscriptions/" + suscripcion);
  if (sub.custom_id !== uid) throw new ErrorHttp(403, "Esa suscripción es de otra cuenta");
  if (sub.status === "ACTIVE" || sub.status === "SUSPENDED")
    await paypal(env, `/v1/billing/subscriptions/${suscripcion}/cancel`, { method: "POST", body: JSON.stringify({ reason: "Cancelada desde Fast News" }) });
  const r = await aplicarSuscripcion(env, { ...sub, status: "CANCELLED" });
  return { plan: r.plan, plan_hasta: r.plan_hasta.toISOString(), plan_estado: r.plan_estado };
}
// Los avisos de PayPal se verifican CON PayPal antes de creerles
async function webhook(req, env) {
  const cuerpo = await req.text();
  const evento = JSON.parse(cuerpo || "{}");
  const h = n => req.headers.get(n) || "";
  const v = await paypal(env, "/v1/notifications/verify-webhook-signature", { method: "POST", body: JSON.stringify({
    auth_algo: h("paypal-auth-algo"), cert_url: h("paypal-cert-url"), transmission_id: h("paypal-transmission-id"),
    transmission_sig: h("paypal-transmission-sig"), transmission_time: h("paypal-transmission-time"),
    webhook_id: env.PAYPAL_WEBHOOK_ID, webhook_event: evento
  }) });
  if (v.verification_status !== "SUCCESS") throw new ErrorHttp(400, "Aviso no verificado");
  const tipo = evento.event_type || "";
  let idSub = "";
  if (tipo.startsWith("BILLING.SUBSCRIPTION.")) idSub = evento.resource?.id;
  else if (tipo === "PAYMENT.SALE.COMPLETED") idSub = evento.resource?.billing_agreement_id;
  if (!idSub) return { ignorado: tipo };
  // Siempre se vuelve a leer la suscripción desde PayPal (la fuente de verdad)
  const sub = await paypal(env, "/v1/billing/subscriptions/" + idSub);
  const r = await aplicarSuscripcion(env, sub);
  return { ok: true, tipo, plan: r.plan, estado: r.plan_estado };
}
// Crea el producto y los 3 planes mensuales en PayPal (se usa una sola vez)
async function crearPlanes(req, env) {
  if (!env.ADMIN_KEY || req.headers.get("Authorization") !== "Bearer " + env.ADMIN_KEY) throw new ErrorHttp(401, "Clave de administrador incorrecta");
  const producto = await paypal(env, "/v1/catalogs/products", { method: "POST", body: JSON.stringify({
    name: "Fast News Premium", description: "Suscripciones de Fast News", type: "SERVICE", category: "SOFTWARE" }) });
  const ids = {};
  for (const plan of ["plus", "pro", "elite"]) {
    const p = await paypal(env, "/v1/billing/plans", { method: "POST", body: JSON.stringify({
      product_id: producto.id, name: NOMBRES[plan], status: "ACTIVE",
      description: NOMBRES[plan] + " · pago mensual",
      billing_cycles: [{ frequency: { interval_unit: "MONTH", interval_count: 1 }, tenure_type: "REGULAR", sequence: 1,
        total_cycles: 0, pricing_scheme: { fixed_price: { value: PRECIOS[plan], currency_code: "USD" } } }],
      payment_preferences: { auto_bill_outstanding: true, setup_fee_failure_action: "CONTINUE", payment_failure_threshold: 2 }
    }) });
    ids[plan] = p.id;
  }
  return { producto: producto.id, PLAN_PLUS: ids.plus, PLAN_PRO: ids.pro, PLAN_ELITE: ids.elite };
}

export default {
  async fetch(req, env) {
    const cab = cors(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cab });
    const url = new URL(req.url);
    try {
      if (req.method === "GET" && url.pathname === "/salud")
        return json({ ok: true, entorno: env.PAYPAL_ENTORNO || "sandbox", planes: { plus: !!env.PLAN_PLUS, pro: !!env.PLAN_PRO, elite: !!env.PLAN_ELITE },
          lemon: { tienda: !!env.LEMON_STORE_ID, clave: !!env.LEMON_API_KEY, aviso: !!env.LEMON_WEBHOOK_SECRET,
                   variantes: { plus: !!env.VARIANTE_PLUS, pro: !!env.VARIANTE_PRO, elite: !!env.VARIANTE_ELITE } },
          gumroad: { token: !!env.GUMROAD_TOKEN, clave: !!env.GUMROAD_CLAVE,
                     productos: { plus: !!env.GUMROAD_PLUS, pro: !!env.GUMROAD_PRO, elite: !!env.GUMROAD_ELITE } } }, 200, cab);
      if (req.method === "POST" && url.pathname === "/webhook/paypal") return json(await webhook(req, env));
      if (req.method === "POST" && url.pathname === "/webhook/lemon") return json(await webhookLemon(req, env));
      if (req.method === "POST" && url.pathname === "/webhook/gumroad") return json(await webhookGumroad(req, env, url));
      if (req.method === "POST" && url.pathname === "/admin/gumroad") return json(await adminGumroad(req, env, url));
      if (req.method === "POST" && url.pathname === "/admin/crear-planes") return json(await crearPlanes(req, env));
      if (req.method === "POST" && ["/activar", "/cancelar", "/checkout"].includes(url.pathname)) {
        const uid = await verificarTokenFirebase((req.headers.get("Authorization") || "").replace(/^Bearer\s+/, ""), env.FIREBASE_PROYECTO);
        const fn = url.pathname === "/activar" ? activar : url.pathname === "/cancelar" ? cancelar : checkoutLemon;
        return json(await fn(req, env, uid), 200, cab);
      }
      return json({ error: "No encontrado" }, 404, cab);
    } catch (e) {
      return json({ error: e.message || "Error" }, e.estado || 500, cab);
    }
  }
};
