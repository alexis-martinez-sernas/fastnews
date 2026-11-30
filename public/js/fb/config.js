/* ============================================================
   FAST NEWS · Configuración de Firebase y Cloudinary
   ------------------------------------------------------------
   ÚNICO archivo que hay que rellenar a mano (ver FIREBASE.md).
   Estos valores NO son secretos: Firebase los diseñó para ir en
   el navegador. Lo que protege los datos son las REGLAS
   (firestore.rules), no esconder estas claves.
   ============================================================ */

export const CONFIG = {
  // Consola de Firebase → ⚙ Configuración del proyecto → Tus apps → App web → SDK
  // (o en PowerShell: firebase apps:sdkconfig web)
  firebase: {
    apiKey: "AIzaSyCsP3AxcM5uYuSzk2aUD1qtLGfAo0nAMjU",
    authDomain: "fast-news-31617.firebaseapp.com",
    projectId: "fast-news-31617",
    storageBucket: "fast-news-31617.firebasestorage.app",
    messagingSenderId: "699103795116",
    appId: "1:699103795116:web:85eda80e8c2798c9a4cc09"
  },

  // Cloudinary (gratis, sin tarjeta): guarda fotos, videos y audios.
  // Sin esto, las fotos se guardan comprimidas dentro de la base de datos
  // y los videos quedan desactivados (Firebase gratis no tiene Storage).
  cloudinary: {
    cloudName: "",        // ej. "dxyz123ab"
    uploadPreset: ""      // un "upload preset" de tipo UNSIGNED, ej. "fastnews_publico"
  },

  // Suscripciones (Plus, Pro, Élite) con Lemon Squeezy o PayPal — ver PAGOS.md.
  // Estos datos NO son secretos (el secreto de PayPal vive solo en el servidor de pagos).
  pagos: {
    proveedor: "gumroad",        // "gumroad", "lemon" (Lemon Squeezy) o "paypal"
    gumroad: { plus: "", pro: "", elite: "" },   // enlaces de compra de los 3 productos (los da /admin/gumroad)
    paypalClientId: "",          // Client ID de tu app de PayPal (sandbox o live)
    servidor: "",                // URL del Worker, ej. "https://fast-news-pagos.TU-USUARIO.workers.dev"
    planes: { plus: "", pro: "", elite: "" },  // IDs P-… que devuelve /admin/crear-planes
    // MODO SIMULADO: las suscripciones se activan sin cobrar (para probar y mostrar la app).
    // Al conectar PayPal: pon false aquí Y en firestore.rules (pagosSimulados).
    simulado: true
  },

  // Límites de la app (pensados para quedar dentro del plan gratis)
  limites: {
    feedVivo: 120,          // publicaciones recientes que se mantienen en vivo
    reelsVivo: 80,          // clips recientes en vivo
    avisarSeguidores: 40,   // máximo de seguidores avisados por cada publicación
    fotoBase64KB: 260,      // tamaño máximo de una foto guardada dentro de la base
    audioBase64KB: 600      // audio de chat máximo sin Cloudinary
  }
};
