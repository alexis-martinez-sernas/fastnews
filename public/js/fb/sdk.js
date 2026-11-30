/* ============================================================
   Punto ÚNICO de entrada del SDK de Firebase (CDN oficial).
   Todos los módulos importan desde aquí y nunca directo del CDN:
   así actualizar la versión es cambiar estas líneas, y en las
   pruebas automáticas este archivo se reemplaza por uno simulado.
   ============================================================ */
export * as app  from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
export * as auth from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
export * as fs   from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
export const VERSION_SDK = "12.19.0";
