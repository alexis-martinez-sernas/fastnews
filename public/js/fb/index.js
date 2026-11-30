/* ============================================================
   FAST NEWS · Backend en el navegador (Firebase)
   ------------------------------------------------------------
   Reemplaza al antiguo server.js. Recibe las mismas rutas que la
   app ya usaba ("/posts", "/like", "/mensajes/ana"...) y responde
   el mismo JSON, pero leyendo y escribiendo en Firestore.
   La app no sabe que cambió nada: puente.js intercepta sus fetch
   a /api/... y los manda aquí.

   Expone window.FNBackend:
     api(ruta, opciones)  → Promise<JSON>   (lanza Error con .estado)
     subir(archivo, nombre, alProgreso) → Promise<url>
     salir()              → cierra sesión y limpia memoria
     diagnostico()        → estado (para depurar desde la consola)
   ============================================================ */
import { AU, auth, ErrorApi, traducirError, olvidarSesion, esperarAuth, CONFIG } from "./nucleo.js";
import { detenerTodo, resumenVivas } from "./vivo.js";
import { olvidarMeGustas } from "./comun.js";
import { subir, cloudinaryActivo } from "./medios.js";
import { mantenimientoAlEntrar, reiniciarMantenimiento } from "./mantenimiento.js";
import { rutasCuenta } from "./rutas/cuenta.js";
import { rutasUsuarios } from "./rutas/usuarios.js";
import { rutasContenido } from "./rutas/contenido.js";
import { rutasInteracciones } from "./rutas/interacciones.js";
import { rutasMensajes } from "./rutas/mensajes.js";
import { rutasNotificaciones } from "./rutas/notificaciones.js";
import { rutasProgreso } from "./rutas/progreso.js";
import { rutasAdmin } from "./rutas/admin.js";
import { VERSION_SDK } from "./sdk.js";

/* ==================== TABLA DE RUTAS ==================== */
// "/usuarios/:id/bloquear" → expresión regular con grupos con nombre.
// ":tipo(posts|reels)" limita los valores posibles, igual que en Express.
function compilar(patron) {
  const re = patron.replace(/\/:(\w+)(\([^)]*\))?/g, (_, nombre, opciones) =>
    `/(?<${nombre}>${opciones ? opciones.slice(1, -1) : "[^/]+"})`);
  return new RegExp(`^${re}/?$`);
}

const RUTAS = [
  ...rutasCuenta, ...rutasUsuarios, ...rutasContenido, ...rutasInteracciones,
  ...rutasMensajes, ...rutasNotificaciones, ...rutasProgreso, ...rutasAdmin
].map(([metodo, patron, fn]) => ({ metodo, patron, fn, re: compilar(patron) }));

function encontrar(metodo, ruta) {
  for (const r of RUTAS) {
    if (r.metodo !== metodo) continue;
    const m = r.re.exec(ruta);
    if (m) {
      const params = {};
      for (const [k, v] of Object.entries(m.groups || {})) params[k] = decodeURIComponent(v);
      return { r, params };
    }
  }
  return null;
}

/* ==================== API ==================== */
const RUTAS_QUE_INICIAN_SESION = new Set(["/login", "/registro"]);

export async function api(rutaCompleta, opciones = {}) {
  const metodo = String(opciones.method || "GET").toUpperCase();
  const url = new URL(rutaCompleta, "https://fast.news");
  const ruta = url.pathname.replace(/^\/api(?=\/)/, "");
  const query = Object.fromEntries(url.searchParams);
  let body = {};
  if (opciones.body) {
    try { body = typeof opciones.body === "string" ? JSON.parse(opciones.body) : opciones.body; }
    catch (e) { throw new ErrorApi("Datos mal formados", 400); }
  }
  const hallada = encontrar(metodo, ruta);
  if (!hallada) throw new ErrorApi(`Función no disponible (${metodo} ${ruta})`, 404);
  try {
    const res = await hallada.r.fn({ params: hallada.params, query, body, metodo });
    if (RUTAS_QUE_INICIAN_SESION.has(ruta)) mantenimientoAlEntrar();
    return res;
  } catch (e) {
    throw traducirError(e, `${metodo} ${ruta}`);
  }
}

/* ==================== SESIÓN ==================== */
export async function salir() {
  detenerTodo(); olvidarSesion(); olvidarMeGustas(); reiniciarMantenimiento();
  try { await AU.signOut(auth); } catch (e) {}
}

// Si al abrir la app ya había sesión, arranca el mantenimiento en segundo plano
esperarAuth().then(u => { if (u) mantenimientoAlEntrar(); });

// Si Firebase cierra la sesión por su cuenta (contraseña cambiada en otro
// dispositivo, cuenta eliminada…), se limpia la memoria de esa cuenta
AU.onAuthStateChanged(auth, u => { if (!u) { detenerTodo(); olvidarSesion(); olvidarMeGustas(); } });

/* ==================== PUBLICAR ==================== */
const FNBackend = {
  api, subir, salir,
  listo: true,
  cloudinary: cloudinaryActivo(),
  rutas: () => RUTAS.map(r => `${r.metodo} ${r.patron}`),
  // Suscripciones: datos públicos de PayPal y el token de sesión para el servidor de pagos
  pagos: {
    config: () => CONFIG.pagos || {},
    uid: () => auth.currentUser?.uid || null,
    token: () => auth.currentUser ? auth.currentUser.getIdToken() : Promise.reject(new Error("Inicia sesión"))
  },
  diagnostico: () => ({
    sdk: VERSION_SDK, proyecto: CONFIG.firebase.projectId, sesion: auth.currentUser?.uid || null,
    cloudinary: cloudinaryActivo(), escuchasEnVivo: resumenVivas()
  })
};
window.FNBackend = FNBackend;
if (typeof window.__fnBackendListo === "function") window.__fnBackendListo(FNBackend);
window.dispatchEvent(new Event("fn-backend-listo"));

export default FNBackend;
