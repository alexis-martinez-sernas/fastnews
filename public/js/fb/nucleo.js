/* ============================================================
   FAST NEWS · Núcleo de la capa Firebase
   ------------------------------------------------------------
   Todo lo que comparten las rutas:
   - Inicialización de Firebase (Auth + Firestore con caché local)
   - Errores: ErrorApi y traducción de errores de Firebase al español
   - Fechas: conversión de Timestamp a texto ISO (lo que espera la app)
   - IDs numéricos (la interfaz los usa dentro de onclick="...(123)")
   - Sesión: perfil propio en memoria
   - Caché de usuarios (por uid, por número y por @usuario)
   - Moderación de contenido (misma lista que tenía el servidor)
   ============================================================ */
import { app as A, auth as AU, fs as F } from "./sdk.js";
import { CONFIG } from "./config.js";

export { F, AU, CONFIG };

/* ==================== INICIALIZACIÓN ==================== */
export const fbApp = A.initializeApp(CONFIG.firebase);
export const auth = AU.getAuth(fbApp);
auth.languageCode = "es";                 // correos de Firebase en español

// Firestore con caché persistente: lo ya descargado se guarda en el
// dispositivo (IndexedDB). Al volver a abrir la app se muestra al instante
// y Firestore solo cobra lo que cambió desde la última vez.
export const db = (() => {
  try {
    return F.initializeFirestore(fbApp, {
      localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true
    });
  } catch (e) {
    // Navegadores sin IndexedDB (modo incógnito estricto): caché en memoria
    console.warn("[FN] Caché persistente no disponible, se usa memoria:", e.message);
    return F.getFirestore(fbApp);
  }
})();

/* ==================== ERRORES ==================== */
// Error "de negocio": su mensaje se muestra tal cual al usuario (toast)
export class ErrorApi extends Error {
  constructor(mensaje, estado = 400) {
    super(mensaje);
    this.name = "ErrorApi";
    this.estado = estado;
  }
}

// Códigos de Firebase → mensajes claros en español
const MENSAJES = {
  "auth/invalid-credential":      "Contraseña incorrecta. Inténtalo de nuevo.",
  "auth/wrong-password":          "Contraseña incorrecta. Inténtalo de nuevo.",
  "auth/user-not-found":          "Usuario no encontrado. Verifica tu usuario o email.",
  "auth/invalid-email":           "El correo electrónico no es válido",
  "auth/email-already-in-use":    "Ese email ya tiene una cuenta. Inicia sesión.",
  "auth/weak-password":           "La contraseña debe tener al menos 6 caracteres",
  "auth/too-many-requests":       "Demasiados intentos. Espera unos minutos e intenta de nuevo.",
  "auth/network-request-failed":  "Sin conexión con el servidor. Revisa tu internet.",
  "auth/requires-recent-login":   "Por seguridad, cierra sesión y vuelve a entrar antes de hacer esto.",
  "auth/user-disabled":           "🚫 Esta cuenta fue desactivada.",
  "auth/missing-password":        "Escribe tu contraseña",
  "permission-denied":            "No tienes permiso para hacer esto.",
  "unauthenticated":              "Sesión expirada, inicia sesión de nuevo",
  "unavailable":                  "Sin conexión con el servidor. Revisa tu internet.",
  "deadline-exceeded":            "La conexión está muy lenta. Intenta de nuevo.",
  "resource-exhausted":           "Fast News alcanzó el límite gratuito de hoy. Vuelve a intentarlo mañana.",
  "failed-precondition":          "La base de datos aún se está preparando (índices). Intenta en unos minutos.",
  "not-found":                    "Ese contenido ya no existe.",
  "already-exists":               "Eso ya existe."
};

export function traducirError(e, contexto = "") {
  if (e instanceof ErrorApi) return e;
  const codigo = String(e?.code || "").replace(/^firestore\//, "");
  const mensaje = MENSAJES[codigo] || MENSAJES[e?.code] || "No se pudo completar la acción";
  // En la consola queda el detalle técnico para depurar (qué ruta y por qué)
  console.warn(`[FN] ${contexto || "error"} →`, codigo || e?.message, e);
  const estado = codigo === "permission-denied" ? 403
               : codigo === "unauthenticated" ? 401
               : codigo === "not-found" ? 404 : 500;
  return new ErrorApi(mensaje, estado);
}

/* ==================== FECHAS ==================== */
export const MIN = 60e3, HORA = 60 * MIN, DIA = 24 * HORA;
export const aTimestamp = fecha => F.Timestamp.fromDate(fecha instanceof Date ? fecha : new Date(fecha));
export const haceMs = ms => aTimestamp(new Date(Date.now() - ms));
export const enMs = ms => aTimestamp(new Date(Date.now() + ms));

// Timestamp | Date | texto → texto ISO (la app hace new Date(x) con esto)
export function aISO(v) {
  if (!v) return null;
  if (typeof v.toDate === "function") return v.toDate().toISOString();
  if (v instanceof Date) return v.toISOString();
  return v;
}
export function aFecha(v) {
  if (!v) return null;
  if (typeof v.toDate === "function") return v.toDate();
  return new Date(v);
}

// Convierte los Timestamp de un objeto (y de sus objetos internos) a ISO
function normalizar(obj) {
  if (!obj || typeof obj !== "object") return obj;
  const out = Array.isArray(obj) ? [] : {};
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v.toDate === "function") out[k] = v.toDate().toISOString();
    else if (v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype) out[k] = normalizar(v);
    else out[k] = v;
  }
  return out;
}

// Datos de un documento, con fechas listas y la hora del servidor estimada
// (un documento recién escrito todavía no tiene la hora oficial del servidor)
export function datosDe(snap) {
  if (!snap || !snap.exists()) return null;
  return normalizar(snap.data({ serverTimestamps: "estimate" }));
}

// Fecha local "AAAA-MM-DD" (la racha cuenta días del calendario del usuario)
export function diaLocal(fecha = new Date()) {
  const f = new Date(fecha);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
}

/* ==================== IDs NUMÉRICOS ==================== */
// La interfaz mete los IDs dentro de los botones: onclick="darLike('posts',123)".
// Los IDs de texto de Firebase romperían esos botones, así que el contenido usa
// números: milisegundos × 1000 + 3 cifras al azar. Es único en la práctica,
// ordenable por fecha y cabe de sobra en un número seguro de JavaScript.
let _ultimoId = 0;
export function nuevoId() {
  let id = Date.now() * 1000 + Math.floor(Math.random() * 1000);
  if (id <= _ultimoId) id = _ultimoId + 1;   // nunca dos iguales en la misma sesión
  _ultimoId = id;
  return id;
}
export const aNumero = v => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw new ErrorApi("Identificador no válido", 400);
  return n;
};

/* ==================== REFERENCIAS ==================== */
export const col = (...ruta) => F.collection(db, ...ruta);
export const ref = (...ruta) => F.doc(db, ...ruta.map(String));
export const refUsuario = uid => ref("usuarios", uid);
export const refPrivado = uid => ref("usuarios", uid, "privado", "datos");
// Par de usuarios ordenado: la misma conversación sin importar quién escribe
export const parDe = (a, b) => [a, b].sort().join("_");

/* ==================== UTILIDADES ==================== */
export const trozos = (lista, n) => {
  const out = [];
  for (let i = 0; i < lista.length; i += n) out.push(lista.slice(i, i + n));
  return out;
};
export const texto = (v, max) => String(v ?? "").trim().slice(0, max);
export const unirEtiquetas = e => Array.isArray(e) ? e.join(",") : String(e || "");
export const porFechaDesc = (a, b) => new Date(b.creado_en) - new Date(a.creado_en);
export const porFechaAsc = (a, b) => new Date(a.creado_en) - new Date(b.creado_en);
export const vigente = item => !item.expira_en || new Date(item.expira_en) > new Date();

// Ejecuta escrituras en lotes de 450 (el máximo de Firestore es 500 por lote)
export async function escribirEnLotes(operaciones) {
  for (const grupo of trozos(operaciones, 450)) {
    const lote = F.writeBatch(db);
    grupo.forEach(op => op(lote));
    await lote.commit();
  }
}

/* ==================== SESIÓN ==================== */
let _perfil = null;            // perfil propio (documento usuarios/{uid})

export async function esperarAuth() {
  if (typeof auth.authStateReady === "function") await auth.authStateReady();
  return auth.currentUser;
}

// Devuelve el perfil propio o lanza 401 si no hay sesión
export async function sesion() {
  const u = await esperarAuth();
  if (!u) throw new ErrorApi("Sesión expirada, inicia sesión de nuevo", 401);
  if (!_perfil || _perfil.uid !== u.uid) await recargarPerfil();
  return _perfil;
}

export async function recargarPerfil() {
  const u = auth.currentUser;
  if (!u) throw new ErrorApi("Sesión expirada, inicia sesión de nuevo", 401);
  const s = await F.getDoc(refUsuario(u.uid));
  if (!s.exists()) throw new ErrorApi("No encontramos tu perfil. Inicia sesión de nuevo.", 401);
  _perfil = { ...datosDe(s), uid: s.id };
  cachearUsuario(_perfil);
  return _perfil;
}

export const perfilLocal = () => _perfil;
export function actualizarPerfilLocal(cambios) {
  if (_perfil) { Object.assign(_perfil, cambios); cachearUsuario(_perfil); }
}
export function olvidarSesion() {
  _perfil = null;
  _porUid.clear(); _uidPorNum.clear(); _uidPorNombre.clear();
}

/* ==================== CACHÉ DE USUARIOS ==================== */
// Un perfil leído se reutiliza 5 minutos: abrir el mismo perfil varias veces,
// o ver muchas publicaciones de la misma persona, no vuelve a cobrar lecturas.
const VIDA_CACHE = 5 * MIN;
const _porUid = new Map();         // uid → {u, t}
const _uidPorNum = new Map();      // id numérico → uid
const _uidPorNombre = new Map();   // @usuario → uid

export function cachearUsuario(u) {
  if (!u || !u.uid) return u;
  _porUid.set(u.uid, { u, t: Date.now() });
  if (u.id) _uidPorNum.set(Number(u.id), u.uid);
  if (u.usuario) _uidPorNombre.set(u.usuario, u.uid);
  return u;
}
const fresco = e => e && Date.now() - e.t < VIDA_CACHE;

export async function usuarioPorUid(uid) {
  const e = _porUid.get(uid);
  if (fresco(e)) return e.u;
  const s = await F.getDoc(refUsuario(uid));
  return s.exists() ? cachearUsuario({ ...datosDe(s), uid: s.id }) : null;
}

export async function uidPorUsuario(usuario) {
  const nombre = String(usuario || "").trim().toLowerCase().replace(/^@/, "");
  if (!nombre) return null;
  if (_uidPorNombre.has(nombre)) return _uidPorNombre.get(nombre);
  const s = await F.getDoc(ref("nombres", nombre));
  if (!s.exists()) return null;
  _uidPorNombre.set(nombre, s.data().uid);
  return s.data().uid;
}

export async function usuarioPorNombre(usuario) {
  const uid = await uidPorUsuario(usuario);
  return uid ? usuarioPorUid(uid) : null;
}

export async function usuarioPorId(id) {
  const num = aNumero(id);
  const uid = _uidPorNum.get(num);
  if (uid) return usuarioPorUid(uid);
  const q = await F.getDocs(F.query(col("usuarios"), F.where("id", "==", num), F.limit(1)));
  if (q.empty) return null;
  return cachearUsuario({ ...datosDe(q.docs[0]), uid: q.docs[0].id });
}

// Varios perfiles a la vez: los que no están en caché se piden de 30 en 30
export async function usuariosPorUids(uids) {
  const unicos = [...new Set(uids.filter(Boolean))];
  const faltan = unicos.filter(uid => !fresco(_porUid.get(uid)));
  for (const grupo of trozos(faltan, 30)) {
    const q = await F.getDocs(F.query(col("usuarios"), F.where(F.documentId(), "in", grupo)));
    q.docs.forEach(s => cachearUsuario({ ...datosDe(s), uid: s.id }));
  }
  const mapa = new Map();
  unicos.forEach(uid => { const e = _porUid.get(uid); if (e) mapa.set(uid, e.u); });
  return mapa;
}

// Marcos de foto de perfil (se dibujan con CSS en la app; aquí solo los nombres válidos)
export const MARCOS = ["oro", "arcoiris", "neon", "fuego", "hielo", "bandera", "galaxia", "natura", "diamante", "amor",
  "aurora", "rubi", "esmeralda", "zafiro", "holograma", "cometa",          // estos 6: solo suscriptores
  "estrellas", "corazones", "mariposas", "corona", "planetas", "notas"];   // con figuras animadas (2 gratis + 4 premium)
export const marcoValido = m => MARCOS.includes(m) ? m : "";

// La parte pública de un usuario que se copia dentro de publicaciones, mensajes…
// (incluye el marco, para que se vea en sus publicaciones, clips y comentarios)
/* ==================== SUSCRIPCIONES (Plus, Pro, Élite) ====================
   El plan lo escribe SOLO el servidor de pagos (Cloudflare Worker) cuando
   PayPal confirma el cobro: las reglas no dejan que nadie se lo ponga solo.
   plan_hasta = hasta cuándo está pagado (se renueva con cada cobro mensual). */
export const PLANES = ["plus", "pro", "elite"];
export const NIVEL_PLAN = { "": 0, plus: 1, pro: 2, elite: 3 };
const msDe = v => !v ? 0 : typeof v.toDate === "function" ? v.toDate().getTime() : new Date(v).getTime() || 0;
// Plan VIGENTE de alguien ("" si no tiene o ya venció)
export const planDe = u => (u && PLANES.includes(u.plan) && msDe(u.plan_hasta) > Date.now()) ? u.plan : "";
export const nivelDe = u => NIVEL_PLAN[planDe(u)] || 0;
// Marcos que solo tienen los suscriptores (se dibujan con CSS en la app)
export const MARCOS_PREMIUM = ["aurora", "rubi", "esmeralda", "zafiro", "holograma", "cometa",
  "mariposas", "corona", "planetas", "notas"];

// "privada": si la cuenta es privada, su contenido solo lo ven sus seguidores.
// "plan" + "plan_hasta": para mostrar la insignia en lo que publica (las reglas
// comprueban que sean IGUALES a los de su perfil: no se pueden inventar).
export const firmaDe = u => ({
  usuario: u.usuario, nombre: u.nombre || u.usuario, avatar_url: u.avatar_url || "", marco: marcoValido(u.marco),
  privada: u.privada === true,
  plan: PLANES.includes(u.plan) ? u.plan : "",
  plan_hasta: u.plan_hasta ? aTimestamp(new Date(msDe(u.plan_hasta))) : null
});

// Descripción personalizada: tipografías y colores permitidos (los dibuja la app)
export const FUENTES_BIO = ["", "pacifico", "dancing", "bebas", "playfair", "caveat", "lobster", "marker",
  "pixel", "mono", "righteous", "satisfy", "orbitron", "sombras"];
export const COLORES_BIO = ["", "#FFFFFF", "#FFD166", "#FF6B8A", "#7BE8D0", "#8B9AFF", "#FF9E5E", "#B89AE8", "#6FE0B0", "#7BBDE8"];
export const fuenteValida = f => FUENTES_BIO.includes(f) ? f : "";
export const colorValido = c => COLORES_BIO.includes(String(c || "").toUpperCase()) ? String(c).toUpperCase() : "";
// Quién puede escribirme: "todos" (los desconocidos llegan como solicitud) o solo "conexiones"
export const mensajesDeValido = m => m === "conexiones" ? "conexiones" : "todos";

/* ==================== MODERACIÓN ==================== */
// Mismo sistema de 3 advertencias que tenía el servidor, con una corrección:
// antes se buscaba cada palabra DENTRO de cualquier texto, así que "computadora",
// "disputa" o "reputación" se bloqueaban por contener "puta". Ahora:
//  - PALABRAS: solo cuentan como palabra completa
//  - RAICES: cuentan al inicio de una palabra (masturbar, masturbación…)
// Las reglas de Firestore repiten este filtro: aunque alguien se salte este
// código desde la consola del navegador, la base rechaza el contenido.
export const PALABRAS_PROHIBIDAS = [
  "porno","xxx","nudes","pack caliente","onlyfans","escort sexual","sexo explicito",
  "verga","pija","tetas","pene erecto","vagina expuesta","follar","orgia",
  "zoofilia","incesto","violacion infantil","abuso sexual infantil",
  "puta","puto","putas","putos","mierda","pendejo","pendeja","maldito imbecil","hijo de perra","marica asqueroso"
];
export const RAICES_PROHIBIDAS = ["pornograf", "desnud", "masturb", "felacion", "prostitut", "pedofil"];
export const normTxt = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const RE_PROHIBIDO = new RegExp(
  `(^|[^a-z0-9])(${PALABRAS_PROHIBIDAS.join("|")})(?![a-z0-9])|(^|[^a-z0-9])(${RAICES_PROHIBIDAS.join("|")})`);
// "coño" se revisa sin quitar tildes (si no, se confundiría con "cono")
const RE_CON_ENE = /(^|[^a-zñ])coño(?![a-zñ])/;
export function contenidoInapropiado(...textos) {
  const t = textos.join(" ");
  return RE_PROHIBIDO.test(normTxt(t)) || RE_CON_ENE.test(t.toLowerCase());
}

// Lanza error si la cuenta está suspendida o si el texto no pasa la moderación
export async function moderar(...textos) {
  const yo = await sesion();
  if (yo.suspendido)
    throw new ErrorApi("🚫 Tu cuenta está suspendida por incumplir las normas de contenido de Fast News.", 403);
  if (!contenidoInapropiado(...textos)) return;
  const strikes = (yo.strikes || 0) + 1;
  const suspender = strikes >= 3;
  try {
    await F.updateDoc(refUsuario(yo.uid), suspender ? { strikes, suspendido: true } : { strikes });
  } catch (e) { console.warn("[FN] no se pudo registrar la advertencia", e); }
  actualizarPerfilLocal({ strikes, suspendido: suspender || !!yo.suspendido });
  if (suspender)
    throw new ErrorApi("🚫 Tu cuenta ha sido SUSPENDIDA: el sistema de moderación detectó contenido inapropiado por 3ra vez.", 403);
  throw new ErrorApi(`⚠ Moderación IA: tu publicación contiene contenido inapropiado y fue bloqueada. Advertencia ${strikes} de 3 — a la tercera tu cuenta será suspendida.`, 400);
}
