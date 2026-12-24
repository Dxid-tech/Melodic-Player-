# Melodic Player · v2.0.8

Reproductor multimedia híbrido (Web + Android APK con Capacitor) diseñado para combinar música local de alta resolución, exploración de YouTube y YouTube Music, emisoras de radio en directo, SoundCloud y servidores de streaming personales en una interfaz fluida con personalización visual avanzada.

---

## Novedades en la versión 2.0.8

- **Explorador completo de canales de YouTube (estilo Namida Player)**:
  - Nueva pestaña **Canales** en el buscador (y acceso directo pegando cualquier `@handle`, ID `UC...` o enlace de canal).
  - Carga completa por pestañas (**Vídeos**, **Shorts**, **Directos**, **Playlists** e **Info**), paginación infinita al deslizar y botón **Cargar todo** (pausable en cualquier momento) para importar/reproducir catálogos enteros o guardarlos como playlists.
  - Integración directa con **Biblioteca → Suscripciones**.
- **Compartir enriquecido en redes sociales**:
  - Generación instantánea de tarjetas PNG de alta resolución en formato **1:1 (Feed)** y **9:16 (Historia)** con carátula difuminada, título, artista, álbum, duración y códec.
  - Opciones configurables por **Carátula**, **Audio** (archivo local o enlace si está disponible), **Vídeo** y **Solo texto**, con envío directo a WhatsApp, Telegram, X, Facebook o mediante el selector nativo del sistema.
- **Estabilidad de reproducción HTTP/Streaming y fondo**:
  - Correcciones en proxy de audio y flujos Shoutcast/HTTP, cabeceras de acceso cruzado y recuperación automática hacia pistas compatibles cuando un stream remoto no es soportado por el navegador o WebView.
- **Interfaz depurada y estética de Inicio v2.0.8**:
  - Degradado superior e inferior con toques blanquecinos nacarados en la carátula principal de **Inicio**.
  - Cabeceras de búsqueda y secciones en cápsulas limpias sin marcos de borde rojo, y carga infinita mediante deslizamiento táctil al generar colas y emisoras.
- **Gestión avanzada de carpetas y etiquetas ID3**:
  - Importación masiva de carpetas y subcarpetas externas en segundo plano con extracción de códecs, carátulas incrustadas y letras ID3.
  - Menús contextuales mediante pulsación prolongada sobre carátulas y renombrado integrado para carpetas, álbumes y playlists.

---

## Características principales

- **Motor de audio DSP y reproducción avanzada**: Web Audio / HTML5 / modo directo, ecualizador de 32 bandas, normalización, modos Slowed/Nightcore, visualizador en tiempo real y reproducción continua en segundo plano en Android mediante servicio nativo.
- **Catálogo local y bóveda offline**: Importación de archivos y carpetas locales (MediaStore en Android, File System Access / IndexedDB en Web), archivos ZIP y listas `.m3u` / `.csv`.
- **Fuentes remotas y plugins**: YouTube / YouTube Music, SoundCloud, Radio Browser, Subsonic / OpenSubsonic / Navidrome, Jellyfin, Plex, Ampache, Funkwhale, Google Drive y sincronización opcional con Firebase Firestore y Last.fm.
- **Personalización completa**: Temas, colores de acento, estilos de barra de progreso del reproductor, fondo de mini-reproductor, escala de interfaz y fondos personalizados en Inicio.

---

## Requisitos e instalación local

### Requisitos
- Node.js 20+ (o Bun)
- Opcional para compilar APK: Android Studio / JDK 17 y Android SDK (API 24–35)

### Variables de entorno
Copia `.env.example` a `.env` y configura las claves necesarias según las integraciones que vayas a utilizar:

```env
APP_URL=
FIREBASE_API_KEY=
SOUNDCLOUD_CLIENT_ID=
SOUNDCLOUD_CLIENT_SECRET=
VITE_API_ORIGIN=
```

> Nunca subas archivos `.env` ni credenciales privadas al repositorio.

### Comandos principales

```bash
# Instalar dependencias
npm install

# Iniciar servidor de desarrollo (Express + Vite en el puerto 3000)
npm run dev

# Verificar tipos TypeScript
npm run lint

# Compilar build de producción web
npm run build

# Sincronizar build web con el proyecto Capacitor Android
npm run cap:sync
```

---

## Compilación Android APK

El proyecto incluye configuración Capacitor (`app.melodic.player`) y flujo de trabajo de GitHub Actions en `.github/workflows/android-apk.yml` para generar APK compilados automáticamente a partir del código web y la capa nativa en `android/`.

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

---

## Estructura del proyecto

- `src/`: Aplicación React + TypeScript + Tailwind CSS (vistas de Inicio, Buscador, Biblioteca, Streaming, Ajustes, Reproductor completo, Explorador de canales de YouTube y Modal de compartir).
- `server.ts`: Servidor Express con rutas `/api/*` para búsqueda, canales y playlists de YouTube, SoundCloud, proxy seguro de audio/imágenes/carátulas y metadatos.
- `android/`: Proyecto nativo Android Capacitor (servicio de reproducción en segundo plano, MediaStore y puente nativo).
- `firebase-blueprint.json` / `firestore.rules`: Esquema y reglas de seguridad de Cloud Firestore.
