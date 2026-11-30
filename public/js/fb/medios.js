/* ============================================================
   FAST NEWS · Fotos, videos y audios
   ------------------------------------------------------------
   Firebase gratis (plan Spark) NO incluye Storage. Dos caminos:
   1) Cloudinary configurado (recomendado, gratis, sin tarjeta):
      todo se sube allí directo desde el navegador, con barra de
      progreso real, y se entrega optimizado (q_auto).
   2) Sin Cloudinary: las fotos se comprimen y se guardan dentro
      de la base de datos; los audios cortos también. Los videos
      no se pueden (no caben en un documento de 1 MB).
   ============================================================ */
import { CONFIG, ErrorApi } from "./nucleo.js";

const LIMITE_DOC = 900 * 1024;    // margen bajo el máximo de 1 MB por documento

export const cloudinaryActivo = () => !!(CONFIG.cloudinary.cloudName && CONFIG.cloudinary.uploadPreset);

/* ---------------- Utilidades de imagen ---------------- */
const pesoDataURL = url => Math.round((String(url).length - String(url).indexOf(",") - 1) * 3 / 4);

function leerComoDataURL(archivo) {
  return new Promise((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => mal(new ErrorApi("No se pudo leer el archivo"));
    r.readAsDataURL(archivo);
  });
}

/**
 * Reduce una imagen data: hasta que pese menos de `maxKB`.
 * Si no es una imagen data: (por ejemplo una URL de Cloudinary) la devuelve igual.
 */
export async function reducirImagen(url, lado, maxKB) {
  if (!/^data:image\//.test(url) || pesoDataURL(url) <= maxKB * 1024) return url;
  if (typeof document === "undefined") return url;
  try {
    const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = url; });
    let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const escala = Math.min(1, lado / Math.max(w, h));
    w = Math.max(1, Math.round(w * escala)); h = Math.max(1, Math.round(h * escala));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) return url;
    ctx.drawImage(img, 0, 0, w, h);
    let q = 0.8, salida = c.toDataURL("image/jpeg", q);
    while (pesoDataURL(salida) > maxKB * 1024 && q > 0.3) { q -= 0.1; salida = c.toDataURL("image/jpeg", q); }
    return salida;
  } catch (e) {
    return url;
  }
}

/* ---------------- Validación antes de guardar ---------------- */
// Revisa lo que se va a guardar en imagen_url / video_url (puede traer varias "a|b|c")
export function revisarMedia(valor) {
  const v = String(valor || "");
  if (!v) return "";
  if (v.length > LIMITE_DOC)
    throw new ErrorApi(cloudinaryActivo()
      ? "Las fotos pesan demasiado. Intenta con menos fotos."
      : "Las fotos pesan demasiado para guardarlas sin Cloudinary. Publica menos fotos a la vez.");
  for (const parte of v.split("|")) {
    const p = parte.trim().replace(/^\[video\]/, "");
    if (p && !/^(https:\/\/|data:(image|audio|video)\/)/.test(p))
      throw new ErrorApi("Ese archivo no es válido");
  }
  return v;
}

/* ---------------- Subir a Cloudinary (por partes, con reintentos) ---------------- */
// Un video se sube en partes de 6 MB. Si la red se corta un momento (datos
// móviles, cambio de antena), SOLO esa parte se reintenta, hasta 4 veces,
// en lugar de perder toda la subida. Cloudinary junta las partes al final.
const PARTE = 6 * 1024 * 1024;
const REINTENTOS = 4;

// Envía un trozo y devuelve la respuesta de Cloudinary (JSON)
function enviarParte({ url, archivo, nombre, inicio, fin, total, idSubida }, alAvance) {
  return new Promise((ok, mal) => {
    const fd = new FormData();
    fd.append("file", inicio === 0 && fin === total ? archivo : archivo.slice(inicio, fin), nombre);
    fd.append("upload_preset", CONFIG.cloudinary.uploadPreset);
    fd.append("folder", "fast-news");
    const x = new XMLHttpRequest();
    x.open("POST", url);
    if (idSubida) {
      x.setRequestHeader("X-Unique-Upload-Id", idSubida);
      x.setRequestHeader("Content-Range", `bytes ${inicio}-${fin - 1}/${total}`);
    }
    x.upload.onprogress = e => { if (e.lengthComputable) alAvance(e.loaded / e.total); };
    x.onload = () => {
      let d = {};
      try { d = JSON.parse(x.responseText); } catch (e) {}
      if (x.status >= 200 && x.status < 300) ok(d);
      else {
        const err = new ErrorApi(d.error?.message ? "Cloudinary: " + d.error.message : "No se pudo subir el archivo");
        err.reintentar = x.status >= 500 || x.status === 0;   // errores del servidor: vale la pena reintentar
        mal(err);
      }
    };
    x.onerror = () => { const e = new ErrorApi("Se cortó la conexión al subir. Revisa tu internet."); e.reintentar = true; mal(e); };
    x.ontimeout = () => { const e = new ErrorApi("La subida tardó demasiado. Intenta con un archivo más liviano."); e.reintentar = true; mal(e); };
    x.timeout = 3 * 60 * 1000;   // por parte
    x.send(fd);
  });
}

// Mantiene la pantalla encendida mientras sube (si se apaga, Android corta la red)
async function pantallaEncendida() {
  try { return await navigator.wakeLock?.request("screen"); } catch (e) { return null; }
}

async function subirACloudinary(archivo, nombre, alProgreso) {
  const url = `https://api.cloudinary.com/v1_1/${CONFIG.cloudinary.cloudName}/auto/upload`;
  const total = archivo.size;
  const enPartes = total > PARTE;
  const idSubida = enPartes ? "fn" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) : null;
  const avisar = pct => alProgreso && alProgreso(Math.min(99, Math.round(pct)));
  const bloqueo = await pantallaEncendida();
  try {
    let respuesta = null;
    for (let inicio = 0; inicio < total || (total === 0 && !respuesta); inicio += PARTE) {
      const fin = Math.min(inicio + PARTE, total);
      for (let intento = 1; ; intento++) {
        try {
          respuesta = await enviarParte({ url, archivo, nombre, inicio, fin, total, idSubida },
            f => avisar(((inicio + (fin - inicio) * f) / Math.max(total, 1)) * 100));
          break;
        } catch (e) {
          if (!e.reintentar || intento >= REINTENTOS) throw e;
          // Espera un poco más cada vez (2 s, 4 s, 6 s) y reintenta SOLO esta parte
          await new Promise(r => setTimeout(r, 2000 * intento));
        }
      }
      if (total === 0) break;
    }
    if (!respuesta || !respuesta.secure_url) throw new ErrorApi("Cloudinary no devolvió el archivo. Intenta de nuevo.");
    alProgreso && alProgreso(100);
    // q_auto: Cloudinary entrega cada archivo con la calidad justa (menos datos móviles)
    return (respuesta.resource_type === "video" || respuesta.resource_type === "image")
      ? respuesta.secure_url.replace("/upload/", "/upload/q_auto/") : respuesta.secure_url;
  } finally {
    try { bloqueo && bloqueo.release(); } catch (e) {}
  }
}

/**
 * Sube un archivo y devuelve su URL (o un data: URL si no hay Cloudinary).
 * @param {Blob} archivo   ya comprimido por la app si es foto
 * @param {string} nombre  nombre con extensión (la app detecta videos por la extensión)
 * @param {(pct:number)=>void} [alProgreso]
 */
export async function subir(archivo, nombre, alProgreso) {
  const tipo = archivo.type || "";
  if (cloudinaryActivo()) return subirACloudinary(archivo, nombre, alProgreso);

  if (tipo.startsWith("video/"))
    throw new ErrorApi("Para subir videos hay que activar Cloudinary (gratis). Mira el paso 6 de FIREBASE.md.");
  const kb = archivo.size / 1024;
  if (tipo.startsWith("audio/")) {
    if (kb > CONFIG.limites.audioBase64KB) throw new ErrorApi("El audio es demasiado largo. Graba uno más corto.");
    alProgreso && alProgreso(100);
    return leerComoDataURL(archivo);
  }
  if (tipo.startsWith("image/")) {
    const url = await reducirImagen(await leerComoDataURL(archivo), 1000, CONFIG.limites.fotoBase64KB);
    alProgreso && alProgreso(100);
    return url;
  }
  throw new ErrorApi("Ese tipo de archivo no se puede subir. Usa una foto o un video.");
}
