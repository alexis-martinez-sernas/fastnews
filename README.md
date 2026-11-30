# ⚡ Fast News

**Tus noticias al instante.** Red social de noticias en español: publica noticias, sube clips e historias, chatea, juega y personaliza tu perfil. Funciona en el navegador y como app de Android.

![Versión](https://img.shields.io/badge/versión-4.33.0-5A4FCF)
![Firebase](https://img.shields.io/badge/Firebase-plan%20gratuito-FFCA28?logo=firebase&logoColor=black)
![Android](https://img.shields.io/badge/Android-APK-3DDC84?logo=android&logoColor=white)

🌐 **Pruébala:** https://fast-news-31617.web.app · 📲 **App Android:** https://fast-news-31617.web.app/descargar.html

## Capturas

<sub>Capturas de la app real (v4.33) con publicaciones de ejemplo.</sub>

| Inicio | Clips | Historias | Perfil |
|:---:|:---:|:---:|:---:|
| ![Inicio](docs/capturas/inicio.png) | ![Clips](docs/capturas/clips.png) | ![Historias](docs/capturas/historias.png) | ![Perfil](docs/capturas/perfil.png) |

| Chat | Juegos | Ajustes | Marcos animados |
|:---:|:---:|:---:|:---:|
| ![Chat](docs/capturas/chat.png) | ![Juegos](docs/capturas/juegos.png) | ![Ajustes](docs/capturas/ajustes.png) | ![Marcos](docs/capturas/marcos.png) |

## Funciones

**Noticias y publicaciones**
- Feed de noticias por categorías, con búsqueda y "Últimas noticias" en vivo
- Publicaciones de hasta 5 fotos con editor tipo Instagram: filtros, recorte y stickers
- Likes, comentarios (también con stickers), guardados y compartir
- Plantillas listas para publicar noticias y clips

**Clips e historias**
- Clips en vertical estilo TikTok, con sonido sin reproductor en la barra de notificaciones
- Historias de 24 horas con fotos, videos, stickers y música

**Social**
- Perfiles con portada, foto, biografía, seguidores y seguidos
- Chat privado entre usuarios
- Notificaciones push, rachas diarias, logros e insignia de verificado

**Personalización**
- Temas de color y modo de diseño
- 22 marcos de foto de perfil, 6 de ellos con figuras animadas
- Ajustes a pantalla completa, estilo Instagram

**Juegos y extras**
- Minijuegos: Trivia, Memoria, Palabra, Atrapa, Torogoz, ¿Fake o real?, Serpiente y Sopa de letras, con récords y sonidos
- Quiz de noticias
- Video tutorial de 30 segundos dentro de la app

**Planes**
- Plus, Pro y Élite con marcos y funciones exclusivas (pagos en modo de prueba por ahora)

**App de Android**
- APK propia que avisa cuando hay una versión nueva

## Tecnología

| Parte | Herramienta |
|---|---|
| Página y lógica | HTML, CSS y JavaScript puro (sin frameworks) |
| Hosting | Firebase Hosting |
| Base de datos | Cloud Firestore con reglas de seguridad |
| Cuentas | Firebase Authentication |
| Fotos y videos | Cloudinary |
| App Android | Trusted Web Activity generada con PWABuilder |

Todo funciona dentro del **plan gratuito (Spark)** de Firebase, sin servidor propio: el "backend" corre en el navegador (`public/js/fb/`) y Firestore protege los datos con `firestore.rules`.

## Instalación

Requisitos: [Node.js](https://nodejs.org) 20 o superior y una cuenta de Firebase.

```powershell
npm install -g firebase-tools
firebase login
git clone https://github.com/alexis-martinez-sernas/fastnews.git
cd fastnews
```

1. En `public/js/fb/config.js` pon los datos de tu proyecto de Firebase y de Cloudinary.
2. En `.firebaserc` cambia el ID del proyecto por el tuyo.
3. Prueba en tu computadora:
   ```powershell
   npm start
   ```
   y abre http://localhost:3000
4. Publica la página y las reglas:
   ```powershell
   firebase deploy --only hosting,firestore
   ```

## Estructura

```
public/
  index.html        App completa (interfaz y lógica)
  juegos.js         Minijuegos
  js/fb/            "Backend" en el navegador (Firestore + Auth)
  img/stickers/     Stickers sin fondo
  video/            Video tutorial
pagos-worker/       Servidor de pagos opcional (Cloudflare Workers, ver PAGOS.md)
firestore.rules     Reglas de seguridad de la base de datos
firebase.json       Configuración de Hosting
FIREBASE.md         Guía paso a paso para publicarla en Firebase
```

## Autor

Hecho por **Alexis Uziel Martínez Sernas** · El Salvador 🇸🇻
