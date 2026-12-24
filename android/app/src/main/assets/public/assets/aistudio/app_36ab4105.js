```javascript
/** Fetch via Android bridge (no CORS) or window.fetch */
async function melodicFetch(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const body = options.body || null;
  if (typeof MelodicNative !== "undefined") {
    try {
      const raw = method === "POST"
        ? MelodicNative.httpPost(url, body || "{}")
        : MelodicNative.httpGet(url);
      const parsed = JSON.parse(raw);
      return {
        ok: !!parsed.ok,
        status: parsed.status || 0,
        async json() {
          try { return JSON.parse(parsed.body || "{}"); }
          catch (_) { return {}; }
        },
        async text() { return parsed.body || ""; }
      };
    } catch (e) {
      console.warn("MelodicNative fail", e);
    }
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    clearTimeout(timer);
    return res;
  } catch (e) {
    clearTimeout(timer);
    throw e;
  }
}

const i18n = {
  es: {
    homeGreeting: "Tu gusto después de medianoche",
    homeGreetingSub: "My taste",
    forYou: "Para ti",
    tasteByTrack: "Taste by track",
    recent: "Recientes",
    all: "Todo",
    playlists: "Playlists",
    albums: "Álbumes",
    artists: "Artistas",
    tracks: "Canciones",
    search: "Buscar",
    findMusic: "Buscar música",
    edit: "Editar",
    profile: "Perfil",
    security: "Seguridad",
    privacy: "Privacidad",
    subscription: "Suscripción",
    taste: "Gusto",
    statistics: "Estadísticas",
    notifications: "Notificaciones",
    application: "Aplicación",
    general: "General",
    audio: "Audio",
    cache: "Caché",
    proxy: "Proxy",
    language: "Idioma",
    interface: "Interfaz",
    view: "Vista",
    miniplayer: "Miniplayer",
    import: "Importar",
    export: "Exportar",
    queue: "Cola",
    timer: "Temporizador",
    playingFrom: "REPRODUCIENDO DE",
    favorites: "Favoritos",
    downloads: "Descargas",
    save: "Guardar",
    newPlaylist: "Nueva playlist",
    sheetName: "Nombre",
    sheetImport: "Importar archivo",
    sheetImportLink: "Importar enlace",
    importLink: "Importar por enlace",
    importLinkHint: "Pega URL de YouTube, playlist, M3U, CSV o MP3",
    importLinkGo: "Importar",
    sheetFolder: "Carpeta / Audio local",
    sheetCompose: "Componer playlist",
    yourServices: "Tus servicios",
    signInServices: "Inicia sesión en tus cuentas de música",
    playNext: "Reproducir siguiente",
    toQueue: "A la cola",
    ctxTaste: "Taste by track",
    notInterested: "No me interesa",
    goArtist: "Ir al artista",
    download: "Descargar",
    signInHint: "Conecta tus servicios musicales",
    system: "Sistema",
    connected: "Conectado",
    disconnected: "Desconectado",
    addedQueue: "Añadido a la cola",
    playNextToast: "Se reproducirá a continuación",
    playerSettings: "Reproductor",
    customization: "Personalización",
    releases: "Lanzamientos",
    similarTo: "Similar a",
    share: "Compartir",
    editTrack: "Editar pista",
    addPlaylist: "Añadir a playlist",
    equalizer: "Ecualizador",
    sleep: "Temporizador"
  },
  en: {
    homeGreeting: "Your taste after midnight",
    homeGreetingSub: "My taste",
    forYou: "For you",
    tasteByTrack: "Taste by track",
    recent: "Recent",
    all: "All",
    playlists: "Playlists",
    albums: "Albums",
    artists: "Artists",
    tracks: "Tracks",
    search: "Search",
    findMusic: "Find music",
    edit: "Edit",
    profile: "Profile",
    security: "Security",
    privacy: "Privacy",
    subscription: "Subscription",
    taste: "Taste",
    statistics: "Statistics",
    notifications: "Notifications",
    application: "Application",
    general: "General",
    audio: "Audio",
    cache: "Cache",
    proxy: "Proxy",
    language: "Language",
    interface: "Interface",
    view: "View",
    miniplayer: "Miniplayer",
    import: "Import",
    export: "Export",
    queue: "Queue",
    timer: "Sleep timer",
    playingFrom: "PLAYING FROM",
    favorites: "Favorites",
    downloads: "Downloads",
    save: "Save",
    newPlaylist: "New playlist",
    sheetName: "Name",
    sheetImport: "Import file",
    sheetImportLink: "Import link",
    importLink: "Import by link",
    importLinkHint: "Paste YouTube, playlist, M3U, CSV or MP3 URL",
    importLinkGo: "Import",
    sheetFolder: "Folder / Local audio",
    sheetCompose: "Compose a playlist",
    yourServices: "Your services",
    signInServices: "Sign in to your music accounts",
    playNext: "Play next",
    toQueue: "To queue",
    ctxTaste: "Taste by track",
    notInterested: "Not interested",
    goArtist: "Go to artist",
    download: "Download",
    signInHint: "Connect your music services",
    system: "System",
    connected: "Connected",
    disconnected: "Disconnected",
    addedQueue: "Added to queue",
    playNextToast: "Playing next",
    playerSettings: "Player",
    customization: "Customization",
    releases: "Releases",
    similarTo: "Similar to",
    share: "Share",
    editTrack: "Edit track",
    addPlaylist: "Add to playlist",
    equalizer: "Equalizer",
    sleep: "Sleep timer"
  }
};

class MelodicApp {
  constructor() {
    this.lang = localStorage.getItem("melodic_lang") || "es";
    this.currentTrack = null;
    this.queue = [];
    this.currentIndex = -1;
    this.isShuffle = false;
    this.repeatMode = "off";
    this.shuffledQueue = [];

    this.likedTrackIds = new Set(JSON.parse(localStorage.getItem("melodic_liked_ids") || "[]"));
    this.playlists = JSON.parse(localStorage.getItem("melodic_playlists") || "[]");
    this.offlineDownloads = JSON.parse(localStorage.getItem("melodic_downloads") || "[]");
    this.recentHistory = JSON.parse(localStorage.getItem("melodic_recent") || "[]");
    this.hiddenTrackIds = new Set(JSON.parse(localStorage.getItem("melodic_hidden_ids") || "[]"));
    this.localFilesCatalog = JSON.parse(localStorage.getItem("melodic_imported_tracks") || "[]");

    this.libSubtab = "playlists";
    this.libSortMode = localStorage.getItem("melodic_lib_sort") || "recent";
    this.libSortAsc = localStorage.getItem("melodic_lib_asc") !== "0";

    this.sleepTimerHandle = null;
    this.sleepTimerRemainingSeconds = 0;
    this.sleepAtEndOfTrack = false;
    this.currentPlatform = localStorage.getItem("melodic_platform") || "youtube";
    this.contextTrack = null;
    this.pendingTrackForPlaylist = null;
    this.currentSubpage = null;
    this._resetConfirmAt = 0;

    this.connectedServices = JSON.parse(localStorage.getItem("melodic_services") || "[]");
    this.youtubeAccount = JSON.parse(localStorage.getItem("melodic_yt_account") || "null");
    this.youtubeApiKey = localStorage.getItem("melodic_yt_api_key") || "";

    this.platformCatalogs = {
      youtube: [
        { id: "yt_1", title: "She's On Fire", artist: "Amy Holland", album: "Scarface", platform: "youtube", cover: "https://i.ytimg.com/vi/YlUKcNNmywk/hqdefault.jpg", duration: 223, youtubeId: "YlUKcNNmywk", src: "YlUKcNNmywk" },
        { id: "yt_2", title: "Starboy", artist: "The Weeknd", album: "Starboy", platform: "youtube", cover: "https://i.ytimg.com/vi/34Na4j8AVgA/hqdefault.jpg", duration: 230, youtubeId: "34Na4j8AVgA", src: "34Na4j8AVgA" },
        { id: "yt_3", title: "Blinding Lights", artist: "The Weeknd", album: "After Hours", platform: "youtube", cover: "https://i.ytimg.com/vi/4NRXx6U8ABQ/hqdefault.jpg", duration: 200, youtubeId: "4NRXx6U8ABQ", src: "4NRXx6U8ABQ" },
        { id: "yt_4", title: "Levitating", artist: "Dua Lipa", album: "Future Nostalgia", platform: "youtube", cover: "https://i.ytimg.com/vi/TUVcZfQe-Kw/hqdefault.jpg", duration: 203, youtubeId: "TUVcZfQe-Kw", src: "TUVcZfQe-Kw" },
        { id: "yt_5", title: "Save Your Tears", artist: "The Weeknd", album: "After Hours", platform: "youtube", cover: "https://i.ytimg.com/vi/XXYlFuWEuKI/hqdefault.jpg", duration: 215, youtubeId: "XXYlFuWEuKI", src: "XXYlFuWEuKI" },
        { id: "yt_6", title: "Lofi Hip Hop Radio", artist: "Lofi Girl", album: "Beats", platform: "youtube", cover: "https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg", duration: 0, youtubeId: "jfKfPfyJRdk", src: "jfKfPfyJRdk" }
      ],
      vk: [
        { id: "vk_1", title: "SoundHelix Song 1", artist: "SoundHelix", album: "Vol. 1", platform: "vk", cover: "https://images.unsplash.com/photo-1518609878373-06d740f60d8b?w=300", duration: 360, src: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3" },
        { id: "vk_2", title: "SoundHelix Song 2", artist: "SoundHelix", album: "Vol. 1", platform: "vk", cover: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=300", duration: 360, src: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3" },
        { id: "vk_3", title: "SoundHelix Song 3", artist: "SoundHelix", album: "Vol. 1", platform: "vk", cover: "https://images.unsplash.com/photo-1501386761578-eac5c94b800a?w=300", duration: 360, src: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3" }
      ],
      yandex: [
        { id: "yandex_1", title: "SoundHelix Song 9", artist: "SoundHelix", album: "Vol. 2", platform: "yandex", cover: "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=300", duration: 360, src: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-9.mp3" },
        { id: "yandex_2", title: "SoundHelix Song 10", artist: "SoundHelix", album: "Vol. 2", platform: "yandex", cover: "https://images.unsplash.com/photo-1465847899084-d164df4dedc6?w=300", duration: 360, src: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-10.mp3" },
        { id: "yandex_3", title: "SoundHelix Song 16", artist: "SoundHelix", album: "Vol. 2", platform: "yandex", cover: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300", duration: 360, src: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-16.mp3" }
      ],
      radio: [
        { id: "radio_1", title: "Lofi Chill Beats FM", artist: "Live Stream 24/7", album: "Radio", platform: "radio", cover: "https://images.unsplash.com/photo-1518609878373-06d740f60d8b?w=300", duration: 0, src: "https://stream.zeno.fm/f3wvbbqmdg8uv" },
        { id: "radio_2", title: "SomaFM Groove Salad", artist: "SomaFM", album: "Radio", platform: "radio", cover: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300", duration: 0, src: "https://ice2.somafm.com/groovesalad-128-mp3" }
      ]
    };

    this.applyI18n();
    this.loadProfileUI();
    this.applySavedInterfaceSettings();
    try { this.initAudio(); } catch (e) { console.warn("initAudio", e); }
    this.bindUI();
    this.forceCloseOverlays();
    this.syncPlatformPickerUI();
    this.syncServicesUI();
    this.renderHome();
    this.renderLibrary(this.libSubtab);
    this.performSearch("");
    this.restoreLastSession();
  }

  t(key) {
    return (i18n[this.lang] && i18n[this.lang][key]) || i18n.en[key] || key;
  }

  loadProfileUI() {
    const pn = localStorage.getItem("melodic_profile_name");
    const ph = localStorage.getItem("melodic_profile_handle");
    const pt = localStorage.getItem("melodic_profile_tags");
    if (pn && document.getElementById("profileName")) document.getElementById("profileName").textContent = pn;
    if (ph && document.getElementById("profileHandle")) document.getElementById("profileHandle").textContent = ph;
    const tagsEl = document.querySelector(".profile-tags");
    if (pt && tagsEl) tagsEl.textContent = pt;
    const pd = document.getElementById("profileDate");
    if (pd) pd.textContent = new Date().toLocaleDateString(this.lang === "es" ? "es-ES" : "en-US", { year: "numeric", month: "long", day: "numeric" });
  }

  applyI18n() {
    const map = {
      homeGreeting: "homeGreeting",
      homeGreetingSub: "homeGreetingSub",
      lblForYou: "forYou",
      lblTasteByTrack: "tasteByTrack",
      lblRecent: "recent",
      tabAll: "all",
      tabPlaylists: "playlists",
      tabAlbums: "albums",
      tabArtists: "artists",
      lblFindMusic: "findMusic",
      lblFindMusicSheet: "findMusic",
      lblEdit: "edit",
      lblProfile: "profile",
      lblSecurity: "security",
      lblPrivacy: "privacy",
      lblSubscription: "subscription",
      lblTaste: "taste",
      lblStatistics: "statistics",
      lblNotifications: "notifications",
      lblApplication: "application",
      lblGeneral: "general",
      lblAudio: "audio",
      lblCache: "cache",
      lblProxy: "proxy",
      lblLanguage: "language",
      lblInterface: "interface",
      lblView: "view",
      lblPlayerSettings: "playerSettings",
      lblMiniplayer: "miniplayer",
      lblCustomization: "customization",
      lblImport: "import",
      lblExport: "export",
      lblQueue: "queue",
      lblTimer: "timer",
      lblPlayingFrom: "playingFrom",
      playlistModalTitle: "newPlaylist",
      savePlaylistBtn: "save",
      lblSheetName: "sheetName",
      lblSheetImport: "sheetImport",
      lblSheetImportLink: "sheetImportLink",
      lblImportLink: "importLink",
      lblImportLinkHint: "importLinkHint",
      lblImportLinkGo: "importLinkGo",
      lblSheetFolder: "sheetFolder",
      lblSheetCompose: "sheetCompose",
      lblYourServices: "yourServices",
      lblSignInServices: "signInServices",
      lblPlayNext: "playNext",
      lblToQueue: "toQueue",
      lblCtxTaste: "ctxTaste",
      lblNotInterested: "notInterested",
      lblGoArtist: "goArtist",
      lblDownload: "download",
      lblShare: "share",
      lblDownloadMenu: "download",
      lblEditTrack: "editTrack",
      lblEditTrackTitle: "editTrack",
      lblAddPlaylist: "addPlaylist",
      lblGoArtistMenu: "goArtist",
      lblSleep: "sleep",
      lblEqualizer: "equalizer"
    };
    Object.entries(map).forEach(([id, key]) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (el.tagName === "INPUT") el.placeholder = this.t(key);
      else el.textContent = this.t(key);
    });
    const searchInput = document.getElementById("searchInput");
    if (searchInput) searchInput.placeholder = this.t("search");
    const lf = document.getElementById("langFlag");
    if (lf) lf.textContent = this.lang === "es" ? "🇪🇸" : "🇺🇸";
    document.documentElement.lang = this.lang;
    const chips = document.querySelectorAll("#searchChips .chip");
    const chipKeys = ["all", "tracks", "albums", "artists", "playlists"];
    chips.forEach((c, i) => { if (chipKeys[i]) c.textContent = this.t(chipKeys[i]); });
  }

  allTracks() {
    const map = new Map();
    const push = (t) => {
      if (!t || !t.id || this.hiddenTrackIds.has(t.id)) return;
      if (!map.has(t.id)) map.set(t.id, t);
    };
    (this.recentHistory || []).forEach(push);
    (this.localFilesCatalog || []).forEach(push);
    (this.offlineDownloads || []).forEach(push);
    (this.playlists || []).forEach(pl => (pl.tracks || []).forEach(push));
    Object.values(this.platformCatalogs).forEach(arr => (arr || []).forEach(push));
    return Array.from(map.values());
  }

  initAudio() {
    if (typeof audioEngine === "undefined") return;
    audioEngine.onPlayStateChange = (playing) => this.updatePlayStateButtons(playing);
    audioEngine.onTimeUpdate = (t, d) => this.updateProgressUI(t, d);
    audioEngine.onTrackEnd = () => {
      if (this.sleepAtEndOfTrack) {
        this.sleepAtEndOfTrack = false;
        audioEngine.pause();
        this.showToast(this.lang === "es" ? "Temporizador completado" : "Sleep timer finished");
        return;
      }
      this.playNextTrack(true);
    };
    audioEngine.onNextTrackAction = () => this.playNextTrack();
    audioEngine.onPrevTrackAction = () => this.playPrevTrack();
    audioEngine.onError = (msg) => {
      this.showToast(String(msg || "Audio error"));
      if (this.queue && this.queue.length > 1) {
        setTimeout(() => this.playNextTrack(true), 1200);
      }
    };
    const bgCanvas = document.getElementById("bgVisualizerCanvas");
    const fullCanvas = document.getElementById("fullVisualizerCanvas");
    if (bgCanvas || fullCanvas) audioEngine.setCanvases(bgCanvas, fullCanvas);
  }

  openSheet(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove("hidden");
    el.style.display = "block";
    el.style.visibility = "visible";
    el.style.pointerEvents = "auto";
  }

  closeSheet(idOrEl) {
    const el = typeof idOrEl === "string" ? document.getElementById(idOrEl) : idOrEl;
    if (!el) return;
    el.classList.add("hidden");
    el.style.display = "none";
  }

  forceCloseOverlays() {
    document.querySelectorAll(".sheet, .modal-drawer").forEach(el => this.closeSheet(el));
    this.closeSettingsSub();
    this.closeFullPlayer();
  }

  handleBackButton() {
    const openSheet = document.querySelector(".sheet:not(.hidden), .modal-drawer:not(.hidden)");
    if (openSheet) {
      this.closeSheet(openSheet);
      return true;
    }
    const drawer = document.getElementById("fullPlayerDrawer");
    if (drawer && drawer.classList.contains("expanded")) {
      this.closeFullPlayer();
      return true;
    }
    const sub = document.getElementById("settingsSubpage");
    if (sub && !sub.classList.contains("hidden")) {
      this.closeSettingsSub();
      return true;
    }
    return false;
  }

  onNativeYtClosed() {
    this.updatePlayStateButtons(false);
  }

  switchTab(tabId) {
    document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.tab === tabId));
    document.querySelectorAll(".tab-pane").forEach(p => p.classList.toggle("active", p.id === tabId));
    if (tabId !== "tabSettings") this.closeSettingsSub();
    if (tabId === "tabLibrary") this.renderLibrary(this.libSubtab);
  }

  bindUI() {
    if (window.__melodicBound) return;
    window.__melodicBound = true;

    document.querySelectorAll(".nav-item").forEach(btn => {
      btn.addEventListener("click", () => this.switchTab(btn.dataset.tab));
    });

    document.addEventListener("click", (e) => {
      if (e.target.matches("[data-close-sheet], .sheet-backdrop, .modal-backdrop")) {
        const overlay = e.target.closest(".sheet, .modal-drawer");
        if (overlay) this.closeSheet(overlay);
      }
    });

    document.getElementById("libSortBtn")?.addEventListener("click", () => {
      const modes = ["recent", "alpha", "count"];
      this.libSortMode = modes[(modes.indexOf(this.libSortMode) + 1) % modes.length];
      localStorage.setItem("melodic_lib_sort", this.libSortMode);
      const labels = {
        recent: this.lang === "es" ? "Orden: Reciente" : "Sort: Recent",
        alpha: this.lang === "es" ? "Orden: A-Z" : "Sort: A-Z",
        count: this.lang === "es" ? "Orden: Cantidad" : "Sort: Count"
      };
      this.showToast(labels[this.libSortMode]);
      this.renderLibrary(this.libSubtab);
    });

    document.getElementById("libFilterBtn")?.addEventListener("click", () => {
      this.libSortAsc = !this.libSortAsc;
      localStorage.setItem("melodic_lib_asc", this.libSortAsc ? "1" : "0");
      this.showToast(this.libSortAsc ? "↑ Ascendente" : "↓ Descendente");
      this.renderLibrary(this.libSubtab);
    });

    document.getElementById("libSearchBtn")?.addEventListener("click", () => {
      this.switchTab("tabSearch");
      setTimeout(() => document.getElementById("searchInput")?.focus(), 80);
    });

    document.getElementById("libCreatePlaylistBtn")?.addEventListener("click", () => {
      this.openSheet("libPlusSheet");
    });

    document.querySelectorAll(".lib-tab").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".lib-tab").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        this.libSubtab = btn.dataset.subtab || "playlists";
        this.renderLibrary(this.libSubtab);
      });
    });

    document.getElementById("heroPlayAllBtn")?.addEventListener("click", () => {
      const list = this.allTracks();
      if (list.length) this.startPlaybackQueue(list, 0);
    });

    document.getElementById("miniPlayer")?.addEventListener("click", (e) => {
      if (e.target.closest("#miniPlayBtn") || e.target.closest("#miniAddBtn")) return;
      if (!this.currentTrack) {
        const list = this.allTracks();
        if (list.length) this.startPlaybackQueue(list, 0);
      } else {
        this.openFullPlayer();
      }
    });

    document.getElementById("miniAddBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!this.currentTrack) return this.showToast(this.lang === "es" ? "Nada reproduciendo" : "Nothing playing");
      this.toggleCurrentTrackLike();
    });

    document.getElementById("miniPlayBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!this.currentTrack) {
        const list = this.allTracks();
        if (list.length) this.startPlaybackQueue(list, 0);
        return;
      }
      audioEngine.togglePlay();
    });

    document.getElementById("playBtn")?.addEventListener("click", () => {
      if (!this.currentTrack) {
        const list = this.allTracks();
        if (list.length) this.startPlaybackQueue(list, 0);
        return;
      }
      audioEngine.togglePlay();
    });

    document.getElementById("drawerCollapseBtn")?.addEventListener("click", () => this.closeFullPlayer());
    document.getElementById("fullCloseBtn")?.addEventListener("click", () => this.closeFullPlayer());
    document.getElementById("nextBtn")?.addEventListener("click", () => this.playNextTrack());
    document.getElementById("prevBtn")?.addEventListener("click", () => this.playPrevTrack());
    document.getElementById("shuffleBtn")?.addEventListener("click", () => this.toggleShuffle());
    document.getElementById("repeatBtn")?.addEventListener("click", () => this.toggleRepeat());

    document.getElementById("fullFavoriteBtn")?.addEventListener("click", () => this.toggleCurrentTrackLike());
    document.getElementById("fullLikeBtn")?.addEventListener("click", () => this.toggleCurrentTrackLike());
    document.getElementById("fullMoreBtn")?.addEventListener("click", () => this.openPlayerMenu());
    document.getElementById("fullMenuBtn")?.addEventListener("click", () => this.openPlayerMenu());
    document.getElementById("fullEditBtn")?.addEventListener("click", () => this.openEditTrackSheet());

    document.getElementById("fullEqShortcut")?.addEventListener("click", () => {
      this.openSheet("eqSheet");
      this.syncEqUI();
    });
    document.getElementById("fullQueueShortcut")?.addEventListener("click", () => this.openQueueModal());
    document.getElementById("fullTimerShortcut")?.addEventListener("click", () => this.openSheet("timerModal"));

    document.getElementById("seekSlider")?.addEventListener("input", (e) => {
      const dur = audioEngine.ytMode ? (audioEngine.ytDuration || 0) : (audioEngine.audio.duration || 0);
      if (dur > 0) audioEngine.seek((e.target.value / 1000) * dur);
    });

    document.getElementById("menuShareBtn")?.addEventListener("click", () => this.shareCurrentTrack());
    document.getElementById("menuDownloadBtn")?.addEventListener("click", () => this.downloadCurrentTrack());
    document.getElementById("menuEditBtn")?.addEventListener("click", () => {
      this.closeSheet("playerMenuSheet");
      this.openEditTrackSheet();
    });
    document.getElementById("menuAddPlaylistBtn")?.addEventListener("click", () => {
      this.closeSheet("playerMenuSheet");
      this.pendingTrackForPlaylist = this.currentTrack;
      this.openSheet("playlistModal");
    });
    document.getElementById("menuGoArtistBtn")?.addEventListener("click", () => {
      this.closeSheet("playerMenuSheet");
      this.closeFullPlayer();
      if (this.currentTrack) {
        this.switchTab("tabSearch");
        const inp = document.getElementById("searchInput");
        if (inp) {
          inp.value = this.currentTrack.artist || "";
          this.performSearch(inp.value);
        }
      }
    });
    document.getElementById("menuSleepBtn")?.addEventListener("click", () => {
      this.closeSheet("playerMenuSheet");
      this.openSheet("timerModal");
    });
    document.getElementById("saveEditTrackBtn")?.addEventListener("click", () => this.saveEditTrack());

    const searchInput = document.getElementById("searchInput");
    searchInput?.addEventListener("input", (e) => this.performSearch(e.target.value));
    document.getElementById("clearSearchBtn")?.addEventListener("click", () => {
      if (searchInput) searchInput.value = "";
      this.performSearch("");
    });
    document.querySelectorAll("#searchChips .chip").forEach(chip => {
      chip.addEventListener("click", () => {
        document.querySelectorAll("#searchChips .chip").forEach(c => c.classList.remove("active"));
        chip.classList.add("active");
        this.performSearch(searchInput?.value || "");
      });
    });

    document.getElementById("platformPickerBtn")?.addEventListener("click", () => {
      this.syncPlatformPickerUI();
      this.openSheet("platformSheet");
    });
    document.querySelectorAll("#platformSheet .platform-row").forEach(row => {
      row.addEventListener("click", () => {
        this.currentPlatform = row.dataset.platform;
        localStorage.setItem("melodic_platform", this.currentPlatform);
        this.syncPlatformPickerUI();
        this.closeSheet("platformSheet");
        this.performSearch(searchInput?.value || "");
      });
    });

    document.querySelectorAll(".lang-opt").forEach(btn => {
      btn.addEventListener("click", () => {
        this.lang = btn.dataset.lang;
        localStorage.setItem("melodic_lang", this.lang);
        this.applyI18n();
        this.renderHome();
        this.renderLibrary(this.libSubtab);
        if (this.currentSubpage) this.openSettingsSub(this.currentSubpage);
        this.closeSheet("languageSheet");
        this.showToast(this.lang === "es" ? "Idioma: Español" : "Language: English");
      });
    });

    document.getElementById("closePlaylistModalBtn")?.addEventListener("click", () => this.closeSheet("playlistModal"));
    document.getElementById("savePlaylistBtn")?.addEventListener("click", () => {
      const nameInput = document.getElementById("playlistNameInput");
      const descInput = document.getElementById("playlistDescInput");
      const name = (nameInput?.value || "").trim();
      if (!name) return this.showToast(this.lang === "es" ? "Escribe un nombre" : "Enter a name");
      const pl = this.createPlaylist(name, (descInput?.value || "").trim());
      if (this.pendingTrackForPlaylist) {
        pl.tracks.push(this.pendingTrackForPlaylist);
        localStorage.setItem("melodic_playlists", JSON.stringify(this.playlists));
        this.pendingTrackForPlaylist = null;
      }
      if (nameInput) nameInput.value = "";
      if (descInput) descInput.value = "";
      this.closeSheet("playlistModal");
      this.renderLibrary(this.libSubtab);
    });

    document.getElementById("closeQueueModalBtn")?.addEventListener("click", () => this.closeSheet("queueModal"));
    document.getElementById("closeTimerModalBtn")?.addEventListener("click", () => this.closeSheet("timerModal"));
    document.querySelectorAll("#timerModal .timer-opt-btn").forEach(btn => {
      btn.addEventListener("click", () => this.handleTimerOption(btn));
    });

    document.getElementById("eqPowerBtn")?.addEventListener("click", () => {
      const btn = document.getElementById("eqPowerBtn");
      btn?.classList.toggle("on");
      const on = !!btn?.classList.contains("on");
      audioEngine.setEqEnabled(on);
      this.showToast(on ? "EQ ON" : "EQ OFF");
    });
    document.querySelectorAll("#eqPresets .eq-preset").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#eqPresets .eq-preset").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        audioEngine.setPreset(btn.dataset.preset);
        this.syncEqUI();
        this.showToast("EQ: " + btn.dataset.preset);
      });
    });
    this.bindEqualizerControls();

    document.getElementById("editProfileBtn")?.addEventListener("click", () => this.openSettingsSub("edit_profile"));
    document.getElementById("subpageBack")?.addEventListener("click", () => this.closeSettingsSub());

    document.getElementById("tabSettings")?.addEventListener("click", (e) => {
      const row = e.target.closest(".settings-row[data-sub]");
      if (!row) return;
      const sub = row.dataset.sub;
      if (sub === "language") {
        this.openSheet("languageSheet");
      } else if (sub === "import") {
        this.openSettingsSub("import_menu");
      } else if (sub === "export") {
        this.exportLibraryData();
      } else {
        this.openSettingsSub(sub);
      }
    });

    document.getElementById("sheetCreateNamed")?.addEventListener("click", () => {
      this.closeSheet("libPlusSheet");
      this.pendingTrackForPlaylist = null;
      this.openSheet("playlistModal");
    });
    document.getElementById("sheetImport")?.addEventListener("click", () => {
      this.closeSheet("libPlusSheet");
      document.getElementById("importJsonFileInput")?.click();
    });
    document.getElementById("sheetImportLink")?.addEventListener("click", () => this.openImportLinkSheet());
    document.getElementById("sheetFolder")?.addEventListener("click", () => {
      this.closeSheet("libPlusSheet");
      document.getElementById("localAudioFileInput")?.click();
    });
    document.getElementById("sheetCompose")?.addEventListener("click", () => {
      this.closeSheet("libPlusSheet");
      const pl = this.createPlaylist(this.lang === "es" ? "Mix rápido" : "Quick mix", "");
      pl.tracks = this.allTracks().slice().sort(() => Math.random() - 0.5).slice(0, 10);
      localStorage.setItem("melodic_playlists", JSON.stringify(this.playlists));
      this.renderLibrary(this.libSubtab);
      if (pl.tracks.length) this.startPlaybackQueue(pl.tracks, 0);
    });

    document.getElementById("importLinkConfirmBtn")?.addEventListener("click", () => {
      this.importFromLink(
        document.getElementById("importLinkInput")?.value || "",
        document.getElementById("importLinkTitle")?.value || "",
        document.getElementById("importLinkArtist")?.value || ""
      );
    });

    document.getElementById("importJsonFileInput")?.addEventListener("change", (e) => {
      if (e.target.files?.[0]) this.importDataFromFile(e.target.files[0]);
      e.target.value = "";
    });

    document.getElementById("localAudioFileInput")?.addEventListener("change", (e) => {
      const files = e.target.files;
      if (!files?.length) return;
      const added = [];
      Array.from(files).forEach((file, idx) => {
        const url = URL.createObjectURL(file);
        const track = {
          id: "local_" + Date.now() + "_" + idx,
          title: file.name.replace(/\.[^.]+$/, "") || ("Audio " + (idx + 1)),
          artist: this.lang === "es" ? "Archivo local" : "Local file",
          album: this.lang === "es" ? "Archivos locales" : "Local files",
          platform: "local",
          cover: "",
          src: url,
          mime: file.type || "audio/*",
          duration: 0
        };
        track.cover = this.resolveCover(track);
        this.localFilesCatalog.unshift(track);
        added.push(track);
      });
      this.showToast((this.lang === "es" ? "Importados: " : "Imported: ") + added.length);
      this.renderHome();
      this.renderLibrary(this.libSubtab);
      if (added.length) this.startPlaybackQueue(added, 0);
      e.target.value = "";
    });

    document.querySelectorAll(".service-row").forEach(row => {
      row.addEventListener("click", () => {
        const s = row.dataset.service;
        if (s === "youtube") {
          this.closeSheet("servicesSheet");
          this.openYouTubeLogin();
          return;
        }
        if (this.connectedServices.includes(s)) {
          this.connectedServices = this.connectedServices.filter(x => x !== s);
          this.showToast(s + " — " + this.t("disconnected"));
        } else {
          this.connectedServices.push(s);
          this.showToast(s + " — " + this.t("connected"));
        }
        localStorage.setItem("melodic_services", JSON.stringify(this.connectedServices));
        this.syncServicesUI();
      });
    });

    document.getElementById("ytGoogleSignInBtn")?.addEventListener("click", () => this.signInYouTubeGoogle());
    document.getElementById("ytSignOutBtn")?.addEventListener("click", () => this.signOutYouTube());
    document.getElementById("ytSaveApiKeyBtn")?.addEventListener("click", () => {
      const v = (document.getElementById("ytApiKeyInput")?.value || "").trim();
      this.youtubeApiKey = v;
      localStorage.setItem("melodic_yt_api_key", v);
      this.showToast(v ? "API key saved" : "API key cleared");
      this.updateYouTubeLoginStatus();
    });

    document.getElementById("ctxPlayNext")?.addEventListener("click", () => {
      if (!this.contextTrack) return;
      const list = this.isShuffle ? this.shuffledQueue : this.queue;
      list.splice(this.currentIndex + 1, 0, this.contextTrack);
      this.updateQueueCountUI();
      this.closeSheet("trackContextSheet");
      this.showToast(this.t("playNextToast"));
    });
    document.getElementById("ctxToQueue")?.addEventListener("click", () => {
      if (!this.contextTrack) return;
      this.queue.push(this.contextTrack);
      this.updateQueueCountUI();
      this.closeSheet("trackContextSheet");
      this.showToast(this.t("addedQueue"));
    });
    document.getElementById("ctxLike")?.addEventListener("click", () => {
      if (!this.contextTrack) return;
      const id = this.contextTrack.id;
      if (this.likedTrackIds.has(id)) this.likedTrackIds.delete(id);
      else this.likedTrackIds.add(id);
      localStorage.setItem("melodic_liked_ids", JSON.stringify([...this.likedTrackIds]));
      this.syncFavoriteButton();
      this.renderLibrary(this.libSubtab);
      this.closeSheet("trackContextSheet");
      this.showToast(this.t("favorites"));
    });
    document.getElementById("ctxDownload")?.addEventListener("click", () => {
      if (!this.contextTrack) return;
      this.closeSheet("trackContextSheet");
      this.downloadTrack(this.contextTrack);
    });
    document.getElementById("ctxGoArtist")?.addEventListener("click", () => {
      if (!this.contextTrack) return;
      this.closeSheet("trackContextSheet");
      this.switchTab("tabSearch");
      const inp = document.getElementById("searchInput");
      if (inp) {
        inp.value = this.contextTrack.artist || "";
        this.performSearch(inp.value);
      }
    });
    document.getElementById("ctxTaste")?.addEventListener("click", () => {
      if (!this.contextTrack) return;
      const related = this.allTracks().filter(t => t.artist === this.contextTrack.artist);
      this.startShufflePlayback(related.length ? related : [this.contextTrack]);
      this.closeSheet("trackContextSheet");
    });
    document.getElementById("ctxSpark")?.addEventListener("click", () => {
      if (!this.contextTrack) return;
      this.startPlaybackQueue([this.contextTrack], 0);
      this.closeSheet("trackContextSheet");
    });
    document.getElementById("ctxNotInterested")?.addEventListener("click", () => {
      if (this.contextTrack) {
        this.hiddenTrackIds.add(this.contextTrack.id);
        localStorage.setItem("melodic_hidden_ids", JSON.stringify([...this.hiddenTrackIds]));
        this.renderHome();
      }
      this.closeSheet("trackContextSheet");
      this.showToast(this.t("notInterested"));
    });
    document.getElementById("ctxAdd")?.addEventListener("click", () => {
      this.closeSheet("trackContextSheet");
      this.pendingTrackForPlaylist = this.contextTrack;
      this.openSheet("playlistModal");
    });
    document.getElementById("ctxShare")?.addEventListener("click", () => {
      this.closeSheet("trackContextSheet");
      if (this.contextTrack) this.shareTrack(this.contextTrack);
    });
  }

  syncPlatformPickerUI() {
    document.querySelectorAll("#platformSheet .platform-row").forEach(row => {
      const isAct = row.dataset.platform === this.currentPlatform;
      row.classList.toggle("active", isAct);
      let chk = row.querySelector(".check");
      if (isAct && !chk) {
        chk = document.createElement("i");
        chk.className = "fa-solid fa-check check";
        row.appendChild(chk);
      } else if (!isAct && chk) {
        chk.remove();
      }
    });
  }

  syncServicesUI() {
    document.querySelectorAll(".service-row").forEach(row => {
      const s = row.dataset.service;
      const plus = row.querySelector(".plus");
      if (!plus) return;
      if (s === "youtube") {
        const logged = this.youtubeAccount || (typeof MelodicNative !== "undefined" && MelodicNative.isYoutubeLoggedIn && MelodicNative.isYoutubeLoggedIn());
        plus.textContent = logged ? "✓" : "+";
      } else {
        plus.textContent = this.connectedServices.includes(s) ? "✓" : "+";
      }
    });
  }

  openYouTubeLogin() {
    const inp = document.getElementById("ytApiKeyInput");
    if (inp) inp.value = this.youtubeApiKey || "";
    this.updateYouTubeLoginStatus();
    this.openSheet("youtubeLoginSheet");
  }

  updateYouTubeLoginStatus() {
    const el = document.getElementById("ytLoginStatus");
    if (!el) return;
    const nativeLogged = typeof MelodicNative !== "undefined" && MelodicNative.isYoutubeLoggedIn && MelodicNative.isYoutubeLoggedIn();
    const isLogged = !!this.youtubeAccount || !!nativeLogged;
    el.classList.toggle("signed", isLogged || !!this.youtubeApiKey);
    if (isLogged) {
      el.textContent = (this.lang === "es" ? "Conectado a YouTube" : "Signed in to YouTube") +
        (this.youtubeAccount?.email ? ` (${this.youtubeAccount.email})` : "");
    } else if (this.youtubeApiKey) {
      el.textContent = this.lang === "es" ? "API Key configurada" : "YouTube API Key active";
    } else {
      el.textContent = this.lang === "es" ? "Sin sesión iniciada" : "Not signed in";
    }
    this.syncServicesUI();
  }

  signInYouTubeGoogle() {
    if (typeof MelodicNative !== "undefined" && MelodicNative.openYoutubeLogin) {
      this.youtubeAccount = { provider: "google_webview", connectedAt: Date.now() };
      localStorage.setItem("melodic_yt_account", JSON.stringify(this.youtubeAccount));
      this.closeSheet("youtubeLoginSheet");
      MelodicNative.openYoutubeLogin();
      this.updateYouTubeLoginStatus();
      return;
    }
    const email = prompt(this.lang === "es" ? "Cuenta o nombre de YouTube:" : "YouTube account / email:");
    if (!email) return;
    this.youtubeAccount = { email: email.trim(), connectedAt: Date.now() };
    localStorage.setItem("melodic_yt_account", JSON.stringify(this.youtubeAccount));
    this.updateYouTubeLoginStatus();
    this.showToast("YouTube ✓");
  }

  signOutYouTube() {
    this.youtubeAccount = null;
    localStorage.removeItem("melodic_yt_account");
    if (typeof MelodicNative !== "undefined" && MelodicNative.clearYoutubeCookies) {
      MelodicNative.clearYoutubeCookies();
    }
    this.updateYouTubeLoginStatus();
    this.showToast(this.lang === "es" ? "Sesión cerrada" : "Signed out");
  }

  handleTimerOption(btn) {
    const v = btn.dataset.minutes;
    const status = document.getElementById("timerStatus");
    const countdown = document.getElementById("timerCountdown");
    clearInterval(this.sleepTimerHandle);
    this.sleepTimerHandle = null;
    this.sleepAtEndOfTrack = false;

    if (btn.id === "cancelTimerBtn") {
      this.sleepTimerRemainingSeconds = 0;
      status?.classList.add("hidden");
      this.showToast(this.lang === "es" ? "Temporizador desactivado" : "Timer off");
    } else if (v === "end") {
      this.sleepAtEndOfTrack = true;
      if (countdown) countdown.textContent = this.lang === "es" ? "Al final de la pista" : "End of track";
      status?.classList.remove("hidden");
      this.showToast(this.lang === "es" ? "Se detendrá al terminar la pista" : "Stops at end of track");
    } else if (v) {
      this.sleepTimerRemainingSeconds = parseInt(v, 10) * 60;
      if (countdown) countdown.textContent = this.formatTime(this.sleepTimerRemainingSeconds);
      status?.classList.remove("hidden");
      this.sleepTimerHandle = setInterval(() => {
        this.sleepTimerRemainingSeconds--;
        if (countdown) countdown.textContent = this.formatTime(Math.max(0, this.sleepTimerRemainingSeconds));
        if (this.sleepTimerRemainingSeconds <= 0) {
          clearInterval(this.sleepTimerHandle);
          this.sleepTimerHandle = null;
          status?.classList.add("hidden");
          audioEngine.pause();
          this.showToast(this.lang === "es" ? "Temporizador completado" : "Sleep timer finished");
        }
      }, 1000);
      this.showToast(`${v} min`);
    }
    this.closeSheet("timerModal");
  }

  renderHome() {
    const carousel = document.getElementById("homePlaylistCarousel");
    if (!carousel) return;
    const tracksAll = this.allTracks();
    const cards = [
      { key: "foryou", title: this.t("forYou"), sub: tracksAll.slice(0, 2).map(x => x.artist).join(", ") || "Mix", cover: tracksAll[0]?.cover || "icon.svg" },
      { key: "taste", title: this.t("tasteByTrack"), sub: "Radio Mix", cover: tracksAll[1]?.cover || this.platformCatalogs.vk[0]?.cover || "icon.svg" },
      { key: "charts", title: "Charts", sub: "Top Hits", cover: tracksAll[2]?.cover || this.platformCatalogs.yandex[0]?.cover || "icon.svg" }
    ];
    carousel.innerHTML = cards.map(c => `
      <div class="carousel-card" data-mix="${c.key}">
        <div class="cover"><img src="${c.cover}" alt="" onerror="this.src='icon.svg'"></div>
        <div class="meta"><h4>${this.escapeHtml(c.title)}</h4><span>${this.escapeHtml(c.sub)}</span></div>
      </div>`).join("");

    carousel.querySelectorAll(".carousel-card").forEach(card => {
      card.addEventListener("click", () => {
        const key = card.dataset.mix;
        let list = this.allTracks();
        if (key === "taste") list = list.slice().sort(() => Math.random() - 0.5);
        else if (key === "charts") list = list.slice().reverse();
        if (list.length) this.startPlaybackQueue(list, 0);
      });
    });

    let extra = document.getElementById("homeExtraSections");
    if (!extra) {
      extra = document.createElement("div");
      extra.id = "homeExtraSections";
      carousel.parentElement.parentElement.insertBefore(extra, carousel.parentElement.nextSibling);
    }
    const releases = tracksAll.slice(0, 8);
    extra.innerHTML = `
      <div class="home-section">
        <div class="section-header-row"><h3>${this.t("releases")}</h3></div>
        <div class="home-h-scroll">
          ${releases.map(t => `<div class="release-card" data-id="${t.id}"><div class="cover"><img src="${this.resolveCover(t)}" onerror="this.src='icon.svg'"></div><div class="meta"><h4>${this.escapeHtml(t.title)}</h4><span>${this.escapeHtml(t.artist)}</span></div></div>`).join("")}
        </div>
      </div>
      <div class="home-section">
        <div class="section-header-row"><h3>${this.t("similarTo")}</h3></div>
        <div class="home-h-scroll">
          ${releases.slice().reverse().map(t => `<div class="release-card" data-id="${t.id}"><div class="cover"><img src="${this.resolveCover(t)}" onerror="this.src='icon.svg'"></div><div class="meta"><h4>${this.escapeHtml(t.title)}</h4><span>${this.escapeHtml(t.artist)}</span></div></div>`).join("")}
        </div>
      </div>`;
    extra.querySelectorAll(".release-card").forEach(card => {
      card.addEventListener("click", () => {
        const track = tracksAll.find(x => x.id === card.dataset.id);
        if (track) this.startPlaybackQueue(tracksAll, tracksAll.indexOf(track));
      });
    });

    const recent = document.getElementById("homeRecentList");
    if (!recent) return;
    const recentList = (this.recentHistory.length ? this.recentHistory : tracksAll).slice(0, 8);
    recent.innerHTML = recentList.map(t => `
      <div class="recent-item" data-id="${t.id}">
        <img src="${this.resolveCover(t)}" alt="" onerror="this.src='icon.svg'">
        <div class="info"><div class="t">${this.escapeHtml(t.title)}</div><div class="a">${this.escapeHtml(t.artist)}</div></div>
        <span class="dur">${this.formatTime(t.duration || 0)}</span>
        <button class="more-btn" data-id="${t.id}"><i class="fa-solid fa-ellipsis-vertical"></i></button>
      </div>`).join("");
    recent.querySelectorAll(".recent-item").forEach(el => {
      el.addEventListener("click", (e) => {
        if (e.target.closest(".more-btn")) return;
        const track = recentList.find(x => x.id === el.dataset.id);
        if (track) this.startPlaybackQueue(recentList, recentList.indexOf(track));
      });
    });
    recent.querySelectorAll(".more-btn").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const track = recentList.find(x => x.id === btn.dataset.id);
        if (track) this.openTrackContext(track);
      });
    });
  }

  renderLibrary(subtab = this.libSubtab || "playlists") {
    this.libSubtab = subtab;
    const grid = document.getElementById("libraryGrid");
    if (!grid) return;
    const tracks = this.allTracks();

    const sortItems = (arr, getName, getCount) => {
      const copy = arr.slice();
      if (this.libSortMode === "alpha") {
        copy.sort((a, b) => getName(a).localeCompare(getName(b)));
      } else if (this.libSortMode === "count") {
        copy.sort((a, b) => getCount(b) - getCount(a));
      }
      if (!this.libSortAsc) copy.reverse();
      return copy;
    };

    let html = `<div class="lib-signin-hint" id="libSignInHint"><i class="fa-solid fa-plus"></i> ${this.t("signInHint")}</div>`;

    if (subtab === "playlists" || subtab === "all") {
      html += `
        <div class="lib-card" data-special="favorites">
          <div class="cover"><i class="fa-regular fa-heart icon-placeholder"></i></div>
          <div class="name">${this.t("favorites")}</div>
          <div class="count">${this.likedTrackIds.size} ${this.t("tracks")}</div>
        </div>
        <div class="lib-card" data-special="downloads">
          <div class="cover"><i class="fa-solid fa-download icon-placeholder"></i></div>
          <div class="name">${this.t("downloads")}</div>
          <div class="count">${this.offlineDownloads.length} ${this.t("tracks")}</div>
        </div>`;

      const sortedPls = sortItems(
        this.playlists.map((pl, idx) => ({ pl, idx })),
        x => (x.pl.name || ""),
        x => (x.pl.tracks || []).length
      );
      sortedPls.forEach(({ pl, idx }) => {
        const cover = pl.tracks?.[0] ? this.resolveCover(pl.tracks[0]) : "";
        html += `
          <div class="lib-card" data-pl="${idx}">
            <div class="cover">${cover ? `<img src="${cover}" alt="" onerror="this.src='icon.svg'">` : `<i class="fa-solid fa-music icon-placeholder"></i>`}</div>
            <div class="name">${this.escapeHtml(pl.name || "Playlist")}</div>
            <div class="count">${(pl.tracks || []).length} ${this.t("tracks")}</div>
          </div>`;
      });
    }

    if (subtab === "albums" || subtab === "all") {
      const albumsMap = new Map();
      tracks.forEach(t => {
        const alb = (t.album || t.platform || "Singles").trim();
        if (!albumsMap.has(alb)) albumsMap.set(alb, []);
        albumsMap.get(alb).push(t);
      });
      const albums = sortItems([...albumsMap.entries()], x => x[0], x => x[1].length);
      albums.forEach(([name, list]) => {
        html += `
          <div class="lib-card" data-album="${this.escapeHtml(name)}">
            <div class="cover"><img src="${this.resolveCover(list[0])}" alt="" onerror="this.src='icon.svg'"></div>
            <div class="name">${this.escapeHtml(name)}</div>
            <div class="count">${list.length} ${this.t("tracks")}</div>
          </div>`;
      });
    }

    if (subtab === "artists") {
      const artMap = new Map();
      tracks.forEach(t => {
        const art = (t.artist || "Unknown").trim();
        if (!artMap.has(art)) artMap.set(art, []);
        artMap.get(art).push(t);
      });
      const artists = sortItems([...artMap.entries()], x => x[0], x => x[1].length);
      artists.forEach(([name, list]) => {
        html += `
          <div class="lib-card" data-artist="${this.escapeHtml(name)}">
            <div class="cover"><img src="${this.resolveCover(list[0])}" alt="" onerror="this.src='icon.svg'"></div>
            <div class="name">${this.escapeHtml(name)}</div>
            <div class="count">${list.length} ${this.t("tracks")}</div>
          </div>`;
      });
    }

    grid.innerHTML = html;
    grid.querySelector("#libSignInHint")?.addEventListener("click", () => this.openSheet("servicesSheet"));

    grid.querySelectorAll(".lib-card").forEach(card => {
      card.addEventListener("click", () => {
        if (card.dataset.special === "favorites") {
          const liked = tracks.filter(t => this.likedTrackIds.has(t.id));
          if (liked.length) this.startPlaybackQueue(liked, 0);
          else this.showToast(this.lang === "es" ? "Sin favoritos aún" : "No favorites yet");
        } else if (card.dataset.special === "downloads") {
          if (this.offlineDownloads.length) this.startPlaybackQueue(this.offlineDownloads, 0);
          else this.showToast(this.lang === "es" ? "Sin descargas aún" : "No downloads yet");
        } else if (card.dataset.pl !== undefined) {
          const pl = this.playlists[+card.dataset.pl];
          if (pl?.tracks?.length) this.startPlaybackQueue(pl.tracks, 0);
          else this.showToast(this.lang === "es" ? "Playlist vacía" : "Empty playlist");
        } else if (card.dataset.album !== undefined) {
          const list = tracks.filter(t => (t.album || t.platform || "Singles").trim() === card.dataset.album);
          if (list.length) this.startPlaybackQueue(list, 0);
        } else if (card.dataset.artist !== undefined) {
          const list = tracks.filter(t => (t.artist || "Unknown").trim() === card.dataset.artist);
          if (list.length) this.startPlaybackQueue(list, 0);
        }
      });
    });
  }

  escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
  }

  async performSearch(q) {
    q = (q || "").trim();
    const list = document.getElementById("searchTrackList");
    const empty = document.getElementById("searchEmpty");
    const clearBtn = document.getElementById("clearSearchBtn");
    if (clearBtn) clearBtn.classList.toggle("hidden", !q);
    if (!list) return;

    const qLower = q.toLowerCase();
    const plat = this.currentPlatform || "youtube";
    const activeChip = document.querySelector("#searchChips .chip.active")?.dataset.filter || "all";

    const localAll = this.allTracks();
    let tracks = localAll.filter(t => {
      const hit = !q ||
        (t.title || "").toLowerCase().includes(qLower) ||
        (t.artist || "").toLowerCase().includes(qLower) ||
        (t.album || "").toLowerCase().includes(qLower);
      if (!hit) return false;
      if (activeChip === "artists" && q) return (t.artist || "").toLowerCase().includes(qLower);
      if (activeChip === "albums" && q) return (t.album || "").toLowerCase().includes(qLower);
      return true;
    });

    if (!q) {
      const filteredByPlat = tracks.filter(t => t.platform === plat);
      if (filteredByPlat.length) tracks = filteredByPlat;
    }

    if (q && (plat === "youtube" || plat === "all" || plat === "yandex" || plat === "spotify" || plat === "deezer" || plat === "soundcloud" || plat === "vk")) {
      list.innerHTML = `<div class="track-item"><div class="info"><div class="t">${this.lang === "es" ? "Buscando…" : "Searching…"}</div></div></div>`;
      try {
        const remote = await this.searchRemotePlatform(q, plat);
        const seen = new Set(tracks.map(t => t.youtubeId || t.id));
        remote.forEach(t => {
          const k = t.youtubeId || t.id;
          if (!seen.has(k)) { tracks.push(t); seen.add(k); }
        });
      } catch (err) {
        console.warn("remote search failed", err);
      }
    }

    if (activeChip === "playlists") {
      const plMatches = this.playlists.filter(p => !q || (p.name || "").toLowerCase().includes(qLower));
      if (!plMatches.length) {
        list.innerHTML = "";
        empty?.classList.remove("hidden");
        return;
      }
      empty?.classList.add("hidden");
      list.innerHTML = plMatches.map((p, i) => `
        <div class="track-item" data-pl-idx="${i}">
          <img src="${p.tracks?.[0] ? this.resolveCover(p.tracks[0]) : "icon.svg"}" alt="">
          <div class="info"><div class="t">${this.escapeHtml(p.name)}</div><div class="a">${(p.tracks || []).length} ${this.t("tracks")}</div></div>
        </div>`).join("");
      list.querySelectorAll("[data-pl-idx]").forEach(el => {
        el.addEventListener("click", () => {
          const pl = this.playlists[+el.dataset.plIdx];
          if (pl?.tracks?.length) this.startPlaybackQueue(pl.tracks, 0);
        });
      });
      return;
    }

    if (!tracks.length) {
      list.innerHTML = "";
      empty?.classList.remove("hidden");
      return;
    }
    empty?.classList.add("hidden");
    list.innerHTML = tracks.map(t => `
      <div class="track-item" data-id="${t.id}">
        <img src="${this.resolveCover(t)}" alt="" onerror="this.src='icon.svg'">
        <div class="info"><div class="t">${this.escapeHtml(t.title)}</div><div class="a">${this.escapeHtml(t.artist)} · ${(t.platform || "").toUpperCase()}</div></div>
        <button class="more-btn" data-id="${t.id}"><i class="fa-solid fa-ellipsis-vertical"></i></button>
      </div>`).join("");

    list.querySelectorAll(".track-item").forEach(el => {
      el.addEventListener("click", (e) => {
        if (e.target.closest(".more-btn")) return;
        const idx = tracks.findIndex(x => x.id === el.dataset.id);
        if (idx >= 0) this.startPlaybackQueue(tracks, idx);
      });
    });
    list.querySelectorAll(".more-btn").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const track = tracks.find(x => x.id === btn.dataset.id);
        if (track) this.openTrackContext(track);
      });
    });
  }

  async searchRemotePlatform(query, platform) {
    const results = [];

    if (this.youtubeApiKey) {
      try {
        const apiUrl = "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=20&q=" +
          encodeURIComponent(query) + "&key=" + encodeURIComponent(this.youtubeApiKey);
        const res = await melodicFetch(apiUrl);
        if (res.ok) {
          const data = await res.json();
          (data.items || []).forEach(it => {
            const youtubeId = it.id?.videoId;
            if (!youtubeId) return;
            results.push({
              id: "yt_api_" + youtubeId,
              title: it.snippet?.title || "Track",
              artist: it.snippet?.channelTitle || "YouTube",
              album: "YouTube",
              platform: "youtube",
              cover: it.snippet?.thumbnails?.high?.url || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
              youtubeId,
              src: youtubeId,
              duration: 0
            });
          });
          if (results.length) return results;
        }
      } catch (_) {}
    }

    if (typeof MelodicNative !== "undefined" && (MelodicNative.searchYoutubeAsync || MelodicNative.searchYoutube)) {
      try {
        let raw = null;
        if (MelodicNative.searchYoutubeAsync) {
          raw = await new Promise((resolve) => {
            window.__melodicAsyncCallbacks = window.__melodicAsyncCallbacks || {};
            window.__melodicAsyncResolve = window.__melodicAsyncResolve || function(id, payload) {
              const cb = window.__melodicAsyncCallbacks[id];
              if (cb) { delete window.__melodicAsyncCallbacks[id]; cb(payload); }
            };
            const reqId = "yt_src_" + Date.now() + "_" + Math.random().toString(36).slice(2);
            const timer = setTimeout(() => { delete window.__melodicAsyncCallbacks[reqId]; resolve(null); }, 7000);
            window.__melodicAsyncCallbacks[reqId] = (res) => { clearTimeout(timer); resolve(res); };
            try { MelodicNative.searchYoutubeAsync(reqId, query); }
            catch (_) { clearTimeout(timer); resolve(null); }
          });
        } else {
          raw = MelodicNative.searchYoutube(query);
        }
        const data = raw ? JSON.parse(raw) : {};
        if (data.ok && Array.isArray(data.tracks) && data.tracks.length) {
          data.tracks.forEach(t => {
            if (!t.youtubeId) return;
            results.push({
              id: "yt_live_" + t.youtubeId,
              title: t.title || "Track",
              artist: t.artist || "YouTube",
              album: "YouTube",
              platform: "youtube",
              cover: t.cover || `https://i.ytimg.com/vi/${t.youtubeId}/hqdefault.jpg`,
              duration: t.duration || 0,
              youtubeId: t.youtubeId,
              src: t.youtubeId
            });
          });
          if (results.length) return results;
        }
      } catch (_) {}
    }

    const customHost = (localStorage.getItem("melodic_proxy_host") || "").trim().replace(/\/+$/, "");
    const hosts = [
      ...(customHost ? [customHost] : []),
      "https://api.piped.private.coffee",
      "https://pipedapi.kavin.rocks",
      "https://pipedapi.adminforge.de",
      "https://inv.nadeko.net",
      "https://yewtu.be"
    ];
    for (const host of hosts) {
      try {
        const isInv = /inv|yewtu/i.test(host);
        const url = isInv
          ? (host + "/api/v1/search?q=" + encodeURIComponent(query) + "&type=video")
          : (host + "/search?q=" + encodeURIComponent(query) + "&filter=music_songs");
        const res = await melodicFetch(url);
        if (!res.ok) continue;
        const data = await res.json();
        const items = Array.isArray(data) ? data : (data.items || data.results || []);
        items.slice(0, 25).forEach(it => {
          const idMatch = String(it.videoId || it.url || it.id || "").match(/([\w-]{11})/);
          const youtubeId = idMatch ? idMatch[1] : null;
          if (!youtubeId) return;
          results.push({
            id: "yt_live_" + youtubeId,
            title: it.title || it.name || "Track",
            artist: it.author || it.uploaderName || it.uploader || it.artist || "YouTube",
            album: "YouTube",
            platform: "youtube",
            cover: it.thumbnail || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
            duration: it.lengthSeconds || it.duration || 0,
            youtubeId,
            src: youtubeId
          });
        });
        if (results.length) return results;
      } catch (_) {}
    }

    try {
      const body = JSON.stringify({
        context: { client: { clientName: "WEB", clientVersion: "2.20241126.01.00", hl: "en", gl: "US" } },
        query
      });
      const res = await melodicFetch("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body
      });
      if (res.ok) {
        const data = await res.json();
        const walk = (node) => {
          if (!node || typeof node !== "object" || results.length >= 25) return;
          if (Array.isArray(node)) { node.forEach(walk); return; }
          if (node.videoRenderer?.videoId && /^[\w-]{11}$/.test(node.videoRenderer.videoId)) {
            const vr = node.videoRenderer;
            const id = vr.videoId;
            results.push({
              id: "yt_live_" + id,
              title: vr.title?.runs?.map(r => r.text).join("") || vr.title?.simpleText || ("YouTube " + id),
              artist: vr.ownerText?.runs?.map(r => r.text).join("") || "YouTube",
              album: "YouTube",
              platform: "youtube",
              cover: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
              duration: 0,
              youtubeId: id,
              src: id
            });
          }
          Object.keys(node).forEach(k => { if (k !== "videoRenderer") walk(node[k]); });
        };
        walk(data);
      }
    } catch (_) {}

    return results;
  }

  startPlaybackQueue(tracks, startIndex = 0) {
    if (!tracks || !tracks.length) return;
    this.queue = tracks.slice();
    this.currentIndex = Math.max(0, startIndex);
    if (this.isShuffle) {
      this.generateShuffleQueue(this.queue[this.currentIndex]);
      this.playTrackAtIndex(0);
    } else {
      this.playTrackAtIndex(this.currentIndex);
    }
  }

  generateShuffleQueue(firstTrack = null) {
    this.shuffledQueue = this.queue.slice();
    for (let i = this.shuffledQueue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.shuffledQueue[i], this.shuffledQueue[j]] = [this.shuffledQueue[j], this.shuffledQueue[i]];
    }
    if (firstTrack) {
      const idx = this.shuffledQueue.indexOf(firstTrack);
      if (idx > 0) {
        [this.shuffledQueue[0], this.shuffledQueue[idx]] = [this.shuffledQueue[idx], this.shuffledQueue[0]];
      }
    }
  }

  openImportLinkSheet() {
    this.closeSheet("libPlusSheet");
    this.openSheet("importLinkSheet");
    setTimeout(() => document.getElementById("importLinkInput")?.focus(), 200);
  }

  async fetchYouTubePlaylist(listId) {
    if (typeof MelodicNative !== "undefined" && MelodicNative.fetchYoutubePlaylist) {
      try {
        const raw = MelodicNative.fetchYoutubePlaylist(listId);
        const data = JSON.parse(raw);
        if (data.ok && data.tracks && data.tracks.length) {
          return data.tracks.map((t, i) => ({
            id: "ytpl_" + listId + "_" + (t.youtubeId || i),
            title: t.title || ("Track " + (i + 1)),
            artist: t.artist || "YouTube",
            album: t.album || data.title || "Playlist",
            platform: "youtube",
            youtubeId: t.youtubeId,
            src: t.youtubeId,
            cover: t.cover || ("https://i.ytimg.com/vi/" + t.youtubeId + "/hqdefault.jpg"),
            duration: t.duration || 0,
            _playlistTitle: data.title || t.album || "Playlist"
          }));
        }
      } catch (_) {}
    }

    const tracks = [];
    let playlistTitle = "YouTube Playlist";
    try {
      const body = JSON.stringify({
        context: { client: { clientName: "WEB", clientVersion: "2.20241126.01.00", hl: "en", gl: "US" } },
        browseId: listId.startsWith("VL") ? listId : ("VL" + listId)
      });
      const res = await melodicFetch("https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body
      });
      if (res.ok) {
        const data = await res.json();
        playlistTitle = data?.metadata?.playlistMetadataRenderer?.title || playlistTitle;
        const walk = (node) => {
          if (!node || typeof node !== "object") return;
          if (Array.isArray(node)) { node.forEach(walk); return; }
          if (node.playlistVideoRenderer?.videoId) {
            const p = node.playlistVideoRenderer;
            const youtubeId = p.videoId;
            if (/^[\w-]{11}$/.test(youtubeId)) {
              const title = p.title?.runs?.map(r => r.text).join("") || p.title?.simpleText || ("Track " + youtubeId);
              const artist = p.shortBylineText?.runs?.map(r => r.text).join("") || "YouTube";
              tracks.push({
                id: "ytpl_" + listId + "_" + youtubeId,
                title, artist, album: playlistTitle, platform: "youtube",
                youtubeId, src: youtubeId,
                cover: "https://i.ytimg.com/vi/" + youtubeId + "/hqdefault.jpg",
                duration: parseInt(p.lengthSeconds || "0", 10) || 0,
                _playlistTitle: playlistTitle
              });
            }
          }
          if (node.lockupViewModel?.contentId) {
            const lm = node.lockupViewModel;
            const youtubeId = lm.contentId;
            if (/^[\w-]{11}$/.test(youtubeId)) {
              const title = lm.metadata?.lockupMetadataViewModel?.title?.content || ("Track " + youtubeId);
              tracks.push({
                id: "ytpl_" + listId + "_" + youtubeId,
                title, artist: "YouTube", album: playlistTitle, platform: "youtube",
                youtubeId, src: youtubeId,
                cover: "https://i.ytimg.com/vi/" + youtubeId + "/hqdefault.jpg",
                duration: 0, _playlistTitle: playlistTitle
              });
            }
          }
          Object.keys(node).forEach(k => { if (k !== "lockupViewModel" && k !== "playlistVideoRenderer") walk(node[k]); });
        };
        walk(data);
      }
    } catch (_) {}

    const seen = new Set();
    return tracks.filter(t => {
      if (!t.youtubeId || seen.has(t.youtubeId)) return false;
      seen.add(t.youtubeId);
      return true;
    });
  }

  async importFromLink(rawUrl, titleOpt, artistOpt) {
    const url = (rawUrl || "").trim();
    if (!url) return this.showToast(this.lang === "es" ? "Pega un enlace" : "Paste a link");
    this.showToast(this.lang === "es" ? "Importando…" : "Importing…");

    const listMatch = url.match(/[?&]list=([\w-]+)/i);
    const ytId = audioEngine.extractYouTubeId(url);

    if (listMatch && (!ytId || /\/playlist/i.test(url))) {
      const listId = listMatch[1];
      const tracks = await this.fetchYouTubePlaylist(listId);
      if (!tracks.length) {
        this.showToast(this.lang === "es" ? "No se pudo leer la playlist" : "Could not read playlist");
        return;
      }
      const pl = this.createPlaylist(tracks[0]._playlistTitle || ("YT " + listId), tracks.length + " tracks");
      pl.tracks = tracks.map(({ _playlistTitle, ...rest }) => rest);
      pl.tracks.forEach(t => this.localFilesCatalog.unshift(t));
      this.saveImportedCatalog();
      localStorage.setItem("melodic_playlists", JSON.stringify(this.playlists));
      this.renderLibrary(this.libSubtab);
      this.startPlaybackQueue(pl.tracks, 0);
      this.closeSheet("importLinkSheet");
      this.showToast("Playlist: " + pl.tracks.length);
      return;
    }

    if (ytId) {
      const track = {
        id: "link_yt_" + ytId + "_" + Date.now(),
        title: titleOpt || ("YouTube " + ytId),
        artist: artistOpt || "YouTube",
        album: "YouTube",
        platform: "youtube",
        youtubeId: ytId,
        src: ytId,
        cover: "https://i.ytimg.com/vi/" + ytId + "/hqdefault.jpg",
        duration: 0
      };
      try {
        const oe = await melodicFetch("https://www.youtube.com/oembed?url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + ytId) + "&format=json");
        if (oe.ok) {
          const data = await oe.json();
          if (!titleOpt && data.title) track.title = data.title;
          if (!artistOpt && data.author_name) track.artist = data.author_name;
        }
      } catch (_) {}
      this.localFilesCatalog.unshift(track);
      this.saveImportedCatalog();
      const pl = this.createPlaylist(this.lang === "es" ? "Enlaces" : "Links", "");
      pl.tracks = [track];
      localStorage.setItem("melodic_playlists", JSON.stringify(this.playlists));
      this.renderLibrary(this.libSubtab);
      this.startPlaybackQueue([track], 0);
      this.closeSheet("importLinkSheet");
      this.showToast("OK · " + track.title);
      return;
    }

    if (/\.m3u8?(\?|$)/i.test(url) || /m3u/i.test(url)) {
      try {
        const res = await melodicFetch(url);
        this.parseM3u(await res.text());
        this.closeSheet("importLinkSheet");
        return;
      } catch (_) {
        return this.showToast(this.lang === "es" ? "No se pudo cargar el M3U" : "Could not load M3U");
      }
    }

    if (/\.csv(\?|$)/i.test(url)) {
      try {
        const res = await melodicFetch(url);
        this.parseCsv(await res.text());
        this.closeSheet("importLinkSheet");
        return;
      } catch (_) {
        return this.showToast("CSV error");
      }
    }

    const track = {
      id: "link_" + Date.now(),
      title: titleOpt || decodeURIComponent(url.split("/").pop().split("?")[0] || "Stream"),
      artist: artistOpt || "Link",
      album: "Stream",
      platform: /zeno|soma|radio|stream/i.test(url) ? "radio" : "local",
      src: url,
      cover: "",
      duration: 0
    };
    track.cover = this.resolveCover(track);
    this.localFilesCatalog.unshift(track);
    this.saveImportedCatalog();
    const pl = this.createPlaylist(this.lang === "es" ? "Enlaces" : "Links", "");
    pl.tracks = [track];
    localStorage.setItem("melodic_playlists", JSON.stringify(this.playlists));
    this.renderLibrary(this.libSubtab);
    this.startPlaybackQueue([track], 0);
    this.closeSheet("importLinkSheet");
    this.showToast("OK · " + track.title);
  }

  saveImportedCatalog() {
    const persistable = this.localFilesCatalog.filter(t => !String(t.src || "").startsWith("blob:")).slice(0, 150);
    localStorage.setItem("melodic_imported_tracks", JSON.stringify(persistable));
  }

  openPlayerMenu() {
    if (this.currentTrack) this.updateCurrentTrackUI(this.currentTrack);
    this.openSheet("playerMenuSheet");
  }

  shareCurrentTrack() {
    this.closeSheet("playerMenuSheet");
    if (this.currentTrack) this.shareTrack(this.currentTrack);
  }

  shareTrack(t) {
    const text = (t.title || "") + " — " + (t.artist || "");
    const url = t.youtubeId ? ("https://youtu.be/" + t.youtubeId) : (t.src && String(t.src).startsWith("http") ? t.src : "");
    const full = url ? `${text}\n${url}` : text;
    if (typeof MelodicNative !== "undefined" && MelodicNative.shareText) {
      MelodicNative.shareText(t.title || "Melodic", full);
    } else if (navigator.share) {
      navigator.share({ title: t.title, text, url }).catch(() => this.copyText(full));
    } else {
      this.copyText(full);
    }
  }

  copyText(text) {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => this.showToast(this.lang === "es" ? "Copiado" : "Copied"));
    } else {
      this.showToast(String(text).slice(0, 48));
    }
  }

  downloadCurrentTrack() {
    this.closeSheet("playerMenuSheet");
    if (this.currentTrack) this.downloadTrack(this.currentTrack);
  }

  downloadTrack(t) {
    if (!this.offlineDownloads.some(d => d.id === t.id)) {
      this.offlineDownloads.unshift(t);
      localStorage.setItem("melodic_downloads", JSON.stringify(this.offlineDownloads));
      this.renderLibrary(this.libSubtab);
    }
    if (t.youtubeId) {
      this.showToast(this.lang === "es" ? "Guardado en Descargas" : "Saved to Downloads");
      return;
    }
    if (t.src && (String(t.src).startsWith("blob:") || String(t.src).startsWith("http"))) {
      const a = document.createElement("a");
      a.href = t.src;
      a.download = ((t.artist || "track") + " - " + (t.title || "audio")).replace(/[^\w\s.-]/g, "") + ".mp3";
      document.body.appendChild(a);
      a.click();
      a.remove();
      this.showToast(this.lang === "es" ? "Descarga iniciada" : "Download started");
    }
  }

  openEditTrackSheet() {
    const t = this.currentTrack;
    if (!t) return this.showToast(this.lang === "es" ? "Sin pista activa" : "No active track");
    document.getElementById("editTitle").value = t.title || "";
    document.getElementById("editArtist").value = t.artist || "";
    document.getElementById("editAlbum").value = t.album || "";
    document.getElementById("editYear").value = t.year || "";
    document.getElementById("editGenre").value = t.genre || "";
    document.getElementById("editCover").value = t.cover && !t._genCover ? t.cover : "";
    this.openSheet("editTrackSheet");
  }

  saveEditTrack() {
    const t = this.currentTrack;
    if (!t) return;
    t.title = document.getElementById("editTitle").value.trim() || t.title;
    t.artist = document.getElementById("editArtist").value.trim() || t.artist;
    t.album = document.getElementById("editAlbum").value.trim();
    t.year = document.getElementById("editYear").value.trim();
    t.genre = document.getElementById("editGenre").value.trim();
    const cov = document.getElementById("editCover").value.trim();
    if (cov) { t.cover = cov; t._genCover = null; }
    this.updateCurrentTrackUI(t);
    localStorage.setItem("melodic_playlists", JSON.stringify(this.playlists));
    this.saveImportedCatalog();
    this.renderHome();
    this.renderLibrary(this.libSubtab);
    this.closeSheet("editTrackSheet");
    this.showToast(this.lang === "es" ? "Pista actualizada" : "Track updated");
  }

  openFullPlayer() {
    const d = document.getElementById("fullPlayerDrawer");
    if (d) {
      d.classList.add("expanded");
      d.style.transform = "translateY(0)";
      d.style.visibility = "visible";
      d.style.pointerEvents = "auto";
    }
  }

  closeFullPlayer() {
    const d = document.getElementById("fullPlayerDrawer");
    if (d) {
      d.classList.remove("expanded");
      d.style.transform = "translateY(110%)";
      d.style.visibility = "hidden";
      d.style.pointerEvents = "none";
    }
  }

  playTrackAtIndex(index) {
    const list = this.isShuffle ? this.shuffledQueue : this.queue;
    if (!list || index < 0 || index >= list.length) {
      this.showToast(this.lang === "es" ? "Sin pistas" : "No tracks");
      return;
    }
    this.currentIndex = index;
    const track = list[index];
    this.currentTrack = track;
    this.recordHistory(track);
    this.updateCurrentTrackUI(track);

    let src = track.youtubeId || track.src;
    if (src) {
      const recovered = audioEngine.extractYouTubeId(src);
      if (recovered) {
        track.youtubeId = recovered;
        track.platform = "youtube";
        if (!track.cover || track.cover === "icon.svg" || track._genCover) {
          track.cover = "https://i.ytimg.com/vi/" + recovered + "/hqdefault.jpg";
          track._genCover = null;
        }
        src = recovered;
      }
    }
    if (!src) return this.showToast(this.lang === "es" ? "Pista sin URL" : "Track has no URL");

    audioEngine.loadAndPlay(track.youtubeId || src, {
      title: track.title, artist: track.artist, cover: track.cover, album: track.album || track.platform
    });
    this.openFullPlayer();
  }

  recordHistory(track) {
    if (localStorage.getItem("melodic_incognito") === "1") return;
    this.recentHistory = [track, ...this.recentHistory.filter(t => t.id !== track.id)].slice(0, 30);
    localStorage.setItem("melodic_recent", JSON.stringify(this.recentHistory));
    localStorage.setItem("melodic_last_track", JSON.stringify(track));
    const stats = JSON.parse(localStorage.getItem("melodic_stats") || '{"plays":0}');
    stats.plays = (stats.plays || 0) + 1;
    localStorage.setItem("melodic_stats", JSON.stringify(stats));
    this.renderHome();
  }

  restoreLastSession() {
    const mode = localStorage.getItem("melodic_restore") || "track";
    if (mode === "nothing") return;
    try {
      const last = JSON.parse(localStorage.getItem("melodic_last_track") || "null");
      if (last && (mode === "track" || mode === "both")) {
        this.currentTrack = last;
        this.queue = [last];
        this.currentIndex = 0;
        this.updateCurrentTrackUI(last);
      }
    } catch (_) {}
  }

  playNextTrack(fromAutoEnd = false) {
    if (this.repeatMode === "one" && fromAutoEnd) {
      this.playTrackAtIndex(this.currentIndex);
      return;
    }
    const list = this.isShuffle ? this.shuffledQueue : this.queue;
    if (!list.length) return;
    let next = this.currentIndex + 1;
    if (next >= list.length) {
      if (this.repeatMode === "all" || (fromAutoEnd && localStorage.getItem("melodic_continue") === "1")) {
        next = 0;
      } else return;
    }
    this.playTrackAtIndex(next);
  }

  playPrevTrack() {
    const cur = audioEngine.ytMode
      ? (audioEngine.ytPlayer?.getCurrentTime ? audioEngine.ytPlayer.getCurrentTime() : 0)
      : (audioEngine.audio.currentTime || 0);
    if (cur > 4) {
      audioEngine.seek(0);
      return;
    }
    const list = this.isShuffle ? this.shuffledQueue : this.queue;
    if (!list.length) return;
    let prev = this.currentIndex - 1;
    if (prev < 0) prev = list.length - 1;
    this.playTrackAtIndex(prev);
  }

  toggleShuffle() {
    this.isShuffle = !this.isShuffle;
    document.getElementById("shuffleBtn")?.classList.toggle("active", this.isShuffle);
    if (this.isShuffle) this.generateShuffleQueue(this.currentTrack);
  }

  toggleRepeat() {
    const modes = ["off", "all", "one"];
    this.repeatMode = modes[(modes.indexOf(this.repeatMode) + 1) % 3];
    const btn = document.getElementById("repeatBtn");
    if (!btn) return;
    btn.classList.toggle("active", this.repeatMode !== "off");
    btn.innerHTML = this.repeatMode === "one" ? '<i class="fa-solid fa-1"></i>' : '<i class="fa-solid fa-repeat"></i>';
  }

  updateCurrentTrackUI(track) {
    const cover = this.resolveCover(track);
    const setImg = (id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.referrerPolicy = "no-referrer";
      delete el.dataset.triedMq;
      el.onerror = () => {
        if (track.youtubeId && !el.dataset.triedMq) {
          el.dataset.triedMq = "1";
          el.src = "https://i.ytimg.com/vi/" + track.youtubeId + "/mqdefault.jpg";
          return;
        }
        el.onerror = null;
        el.src = "icon.svg";
      };
      el.src = cover;
    };

    const bg = document.getElementById("coverBgBlur");
    if (bg) bg.style.backgroundImage = `url('${cover.replace(/'/g, "%27")}')`;
    document.getElementById("miniTitle").textContent = track.title || "—";
    document.getElementById("miniArtist").textContent = track.artist || "—";
    setImg("miniCover");
    document.getElementById("fullTrackTitle").textContent = track.title || "—";
    document.getElementById("fullTrackArtist").textContent = track.artist || "—";
    const alb = document.getElementById("fullTrackAlbum");
    if (alb) alb.textContent = track.album || "";
    const extra = document.getElementById("fullTrackExtra");
    if (extra) {
      const bits = [];
      if (track.year) bits.push(track.year);
      if (track.genre) bits.push(track.genre);
      if (track.platform) bits.push(String(track.platform).toUpperCase());
      extra.textContent = bits.join(" · ");
    }
    setImg("fullCoverImg");
    setImg("menuCoverImg");
    const menuTitle = document.getElementById("menuTrackTitle");
    const menuArtist = document.getElementById("menuTrackArtist");
    if (menuTitle) menuTitle.textContent = track.title || "—";
    if (menuArtist) menuArtist.textContent = track.artist || "—";
    document.getElementById("fullSourceName").textContent = (track.platform || "Melodic").toUpperCase();

    const drawer = document.getElementById("fullPlayerDrawer");
    if (drawer) {
      const tints = { youtube: "#5a1020", vk: "#102a5a", yandex: "#5a4010", local: "#1a1a1a", radio: "#103a20" };
      drawer.style.setProperty("--player-tint", tints[track.platform] || "#3a1520");
    }
    this.applySavedInterfaceSettings();
    this.updateQueueCountUI();
    this.syncFavoriteButton();
  }

  resolveCover(track) {
    if (!track) return "icon.svg";
    const c = track.cover;
    if (c && typeof c === "string" && c.length > 2 && c !== "icon.svg" && !c.includes("undefined")) return c;
    const yt = track.youtubeId || audioEngine.extractYouTubeId(track.src || "");
    if (yt) return "https://i.ytimg.com/vi/" + yt + "/hqdefault.jpg";
    return "icon.svg";
  }

  updatePlayStateButtons(isPlaying) {
    const icon = isPlaying ? "fa-pause" : "fa-play";
    ["miniPlayBtn", "playBtn"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = `<i class="fa-solid ${icon}"></i>`;
    });
  }

  updateProgressUI(current, duration) {
    const slider = document.getElementById("seekSlider");
    if (slider && duration > 0) slider.value = Math.floor((current / duration) * 1000);
    document.getElementById("currentTimeLabel").textContent = this.formatTime(current);
    document.getElementById("durationLabel").textContent = this.formatTime(duration);
  }

  formatTime(secs) {
    secs = Math.floor(secs || 0);
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  }

  syncFavoriteButton() {
    const liked = !!(this.currentTrack && this.likedTrackIds.has(this.currentTrack.id));
    document.getElementById("fullFavoriteBtn")?.classList.toggle("liked", liked);
    const icon = document.getElementById("fullFavoriteIcon");
    const likeBtn = document.getElementById("fullLikeBtn");
    if (icon) icon.className = liked ? "fa-solid fa-heart" : "fa-regular fa-heart";
    if (likeBtn) likeBtn.innerHTML = liked ? '<i class="fa-solid fa-heart"></i>' : '<i class="fa-regular fa-heart"></i>';
  }

  toggleCurrentTrackLike() {
    if (!this.currentTrack) return;
    const id = this.currentTrack.id;
    if (this.likedTrackIds.has(id)) this.likedTrackIds.delete(id);
    else this.likedTrackIds.add(id);
    localStorage.setItem("melodic_liked_ids", JSON.stringify([...this.likedTrackIds]));
    this.syncFavoriteButton();
    this.renderLibrary(this.libSubtab);
    this.showToast(this.likedTrackIds.has(id)
      ? (this.lang === "es" ? "Añadido a favoritos" : "Added to favorites")
      : (this.lang === "es" ? "Quitado de favoritos" : "Removed from favorites"));
  }

  createPlaylist(name, desc) {
    const pl = { name, desc, tracks: [], created: Date.now() };
    const pos = localStorage.getItem("melodic_insert_pos") || "end";
    if (pos === "start") this.playlists.unshift(pl);
    else this.playlists.push(pl);
    localStorage.setItem("melodic_playlists", JSON.stringify(this.playlists));
    this.showToast(name);
    return pl;
  }

  updateQueueCountUI() {
    const list = this.isShuffle ? this.shuffledQueue : this.queue;
    const el = document.getElementById("queueCount");
    if (el) el.textContent = list.length;
  }

  openQueueModal() {
    const container = document.getElementById("queueTrackList");
    if (!container) return;
    const list = this.isShuffle ? this.shuffledQueue : this.queue;
    if (!list.length) {
      container.innerHTML = `<p style="padding:20px;text-align:center;color:#666">${this.t("queue")}</p>`;
    } else {
      container.innerHTML = list.map((tr, i) => `
        <div class="track-item ${i === this.currentIndex ? "active" : ""}" data-qidx="${i}">
          <img src="${this.resolveCover(tr)}" alt="" onerror="this.src='icon.svg'">
          <div class="info"><div class="t">${this.escapeHtml(tr.title || "")}</div><div class="a">${this.escapeHtml(tr.artist || "")}</div></div>
        </div>`).join("");
      container.querySelectorAll(".track-item").forEach(el => {
        el.addEventListener("click", () => {
          this.playTrackAtIndex(parseInt(el.dataset.qidx, 10));
          this.closeSheet("queueModal");
        });
      });
    }
    this.openSheet("queueModal");
  }

  exportLibraryData() {
    const data = {
      app: "Melodic",
      version: "2.9",
      likedTrackIds: [...this.likedTrackIds],
      playlists: this.playlists
    };
    const json = JSON.stringify(data, null, 2);
    const filename = `Melodic_Backup_${Date.now()}.json`;

    if (typeof MelodicNative !== "undefined" && MelodicNative.saveTextFile) {
      try {
        const res = JSON.parse(MelodicNative.saveTextFile(filename, json));
        if (res.ok) {
          this.showToast((this.lang === "es" ? "Exportado: " : "Exported: ") + res.path);
          return;
        }
      } catch (_) {}
    }

    const blob = new Blob([json], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    this.showToast(this.t("export"));
  }

  importDataFromFile(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = e.target.result;
        const name = (file.name || "").toLowerCase();
        if (name.endsWith(".m3u") || name.endsWith(".m3u8") || content.trim().startsWith("#EXTM3U")) {
          this.parseM3u(content);
        } else if (name.endsWith(".csv") || (content.includes(",") && content.split("\n")[0].toLowerCase().includes("title"))) {
          this.parseCsv(content);
        } else {
          const imported = JSON.parse(content);
          if (imported.likedTrackIds) imported.likedTrackIds.forEach(id => this.likedTrackIds.add(id));
          if (imported.playlists) this.playlists = [...this.playlists, ...imported.playlists];
          if (Array.isArray(imported)) {
            const pl = this.createPlaylist("Imported", imported.length + " tracks");
            pl.tracks = imported.map((t, i) => ({
              id: t.id || ("imp_" + i),
              title: t.title || t.name || "Track",
              artist: t.artist || "Unknown",
              platform: t.platform || "local",
              cover: t.cover || "icon.svg",
              src: t.src || t.url || "",
              youtubeId: t.youtubeId || null,
              duration: t.duration || 0
            }));
          }
          localStorage.setItem("melodic_liked_ids", JSON.stringify([...this.likedTrackIds]));
          localStorage.setItem("melodic_playlists", JSON.stringify(this.playlists));
          this.showToast(this.t("import"));
          this.renderLibrary(this.libSubtab);
        }
      } catch (_) {
        this.showToast(this.lang === "es" ? "Error al importar" : "Import error");
      }
    };
    reader.readAsText(file);
  }

  parseM3u(content) {
    const tracks = [];
    const lines = content.split(/\r?\n/);
    let pendingTitle = null;
    let pendingArtist = null;
    lines.forEach((line, idx) => {
      line = line.trim();
      if (!line) return;
      if (line.startsWith("#EXTINF:")) {
        const rest = line.substring(8);
        const comma = rest.indexOf(",");
        const meta = comma >= 0 ? rest.substring(comma + 1).trim() : "";
        if (meta.includes(" - ")) {
          const parts = meta.split(" - ");
          pendingArtist = parts[0].trim();
          pendingTitle = parts.slice(1).join(" - ").trim();
        } else {
          pendingTitle = meta || ("Track " + idx);
          pendingArtist = "M3U";
        }
      } else if (!line.startsWith("#")) {
        const youtubeId = audioEngine.extractYouTubeId(line);
        tracks.push({
          id: "m3u_" + Date.now() + "_" + idx,
          title: pendingTitle || ("Track " + (tracks.length + 1)),
          artist: pendingArtist || "Import",
          platform: youtubeId ? "youtube" : "local",
          cover: youtubeId ? ("https://i.ytimg.com/vi/" + youtubeId + "/hqdefault.jpg") : "icon.svg",
          src: youtubeId || line,
          youtubeId,
          duration: 0
        });
        pendingTitle = null;
        pendingArtist = null;
      }
    });
    if (tracks.length) {
      const pl = this.createPlaylist("M3U Import", "");
      pl.tracks = tracks;
      localStorage.setItem("melodic_playlists", JSON.stringify(this.playlists));
      this.renderLibrary(this.libSubtab);
      this.showToast("M3U: " + tracks.length);
      this.startPlaybackQueue(tracks, 0);
    }
  }

  parseCsv(content) {
    const lines = content.split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) return;
    const tracks = [];
    const header = lines[0].toLowerCase();
    const start = (header.includes("title") || header.includes("artist") || header.includes("url")) ? 1 : 0;
    const splitCsv = (line) => {
      const out = []; let cur = ""; let q = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') { q = !q; continue; }
        if (c === "," && !q) { out.push(cur.trim()); cur = ""; continue; }
        cur += c;
      }
      out.push(cur.trim());
      return out;
    };
    for (let i = start; i < lines.length; i++) {
      const cols = splitCsv(lines[i]);
      if (!cols[0] && !cols[4] && !cols[3]) continue;
      const src = cols[4] || cols[3] || "";
      const youtubeId = audioEngine.extractYouTubeId(cols[3] || src);
      tracks.push({
        id: "csv_" + Date.now() + "_" + i,
        title: cols[0] || "Track",
        artist: cols[1] || "Unknown",
        platform: (cols[2] || (youtubeId ? "youtube" : "local")).toLowerCase(),
        youtubeId,
        src: youtubeId || src,
        cover: youtubeId ? ("https://i.ytimg.com/vi/" + youtubeId + "/hqdefault.jpg") : "icon.svg",
        album: cols[5] || "",
        year: cols[6] || "",
        genre: cols[7] || "",
        duration: 0
      });
    }
    if (tracks.length) {
      const pl = this.createPlaylist("CSV Import", "");
      pl.tracks = tracks;
      localStorage.setItem("melodic_playlists", JSON.stringify(this.playlists));
      this.renderLibrary(this.libSubtab);
      this.showToast("CSV: " + tracks.length);
      this.startPlaybackQueue(tracks, 0);
    }
  }

  openTrackContext(track) {
    this.contextTrack = track;
    const cover = document.getElementById("ctxCover");
    const title = document.getElementById("ctxTitle");
    const artist = document.getElementById("ctxArtist");
    const artistName = document.getElementById("ctxArtistName");
    if (cover) cover.src = this.resolveCover(track);
    if (title) title.textContent = track.title || "—";
    if (artist) artist.textContent = track.artist || "—";
    if (artistName) artistName.textContent = track.artist || "";
    const ctxLikeIcon = document.querySelector("#ctxLike i");
    if (ctxLikeIcon) ctxLikeIcon.className = this.likedTrackIds.has(track.id) ? "fa-solid fa-heart" : "fa-regular fa-heart";
    this.openSheet("trackContextSheet");
  }

  startShufflePlayback(tracks) {
    this.isShuffle = true;
    document.getElementById("shuffleBtn")?.classList.add("active");
    this.startPlaybackQueue(tracks, 0);
  }

  applySavedInterfaceSettings() {
    const drawer = document.getElementById("fullPlayerDrawer");
    if (drawer) {
      const layout = localStorage.getItem("melodic_player_layout") || "standard";
      const bg = localStorage.getItem("melodic_player_bg") || "tint";
      drawer.classList.remove("layout-standard", "layout-vinyl", "layout-big", "bg-none", "bg-tint", "bg-unified", "bg-cover", "bg-color");
      drawer.classList.add("layout-" + layout, "bg-" + bg);
      drawer.classList.toggle("has-tint", bg === "tint" || bg === "unified" || bg === "color");
    }
    const mini = document.getElementById("miniPlayer");
    if (mini) {
      const style = localStorage.getItem("melodic_mini_style") || "pill";
      mini.classList.remove("mini-pill", "mini-standard", "mini-minimal", "mini-deck");
      mini.classList.add("mini-" + style);
    }
    const accent = localStorage.getItem("melodic_accent_color");
    if (accent) document.documentElement.style.setProperty("--accent", accent);
    const customBg = localStorage.getItem("melodic_custom_bg");
    const appEl = document.getElementById("app");
    if (appEl) {
      appEl.style.backgroundImage = customBg ? `url('${customBg.replace(/'/g, "%27")}')` : "";
      appEl.style.backgroundSize = customBg ? "cover" : "";
    }
  }

  getStorageKb() {
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("melodic_")) total += (k.length + (localStorage.getItem(k) || "").length) * 2;
    }
    return (total / 1024).toFixed(1);
  }

  openSettingsSub(key) {
    this.currentSubpage = key;
    const titles = {
      edit_profile: this.t("edit"),
      general: this.t("general"),
      audio: this.t("audio"),
      cache: this.t("cache"),
      miniplayer: this.t("miniplayer"),
      player: this.t("playerSettings"),
      customization: this.t("customization"),
      security: this.t("security"),
      privacy: this.t("privacy"),
      subscription: this.t("subscription"),
      taste: this.t("taste"),
      statistics: this.t("statistics"),
      notifications: this.t("notifications"),
      proxy: this.t("proxy"),
      view: this.t("view"),
      import_menu: this.t("import")
    };
    const titleEl = document.getElementById("subpageTitle");
    if (titleEl) titleEl.textContent = titles[key] || key;
    const body = document.getElementById("subpageBody");
    if (body) body.innerHTML = this.buildSubpageHTML(key);
    const main = document.getElementById("settingsMain");
    const sub = document.getElementById("settingsSubpage");
    if (main) { main.classList.add("hidden"); main.style.display = "none"; }
    if (sub) { sub.classList.remove("hidden"); sub.style.display = "flex"; }
    this.bindSubpageControls(key);
  }

  closeSettingsSub() {
    this.currentSubpage = null;
    const main = document.getElementById("settingsMain");
    const sub = document.getElementById("settingsSubpage");
    if (sub) { sub.classList.add("hidden"); sub.style.display = "none"; }
    if (main) { main.classList.remove("hidden"); main.style.display = ""; }
  }

  buildSubpageHTML(key) {
    const on = (pref, defOn = false) => {
      const v = localStorage.getItem("melodic_" + pref);
      return v === null ? defOn : v === "1";
    };
    const es = this.lang === "es";

    if (key === "edit_profile") {
      const name = document.getElementById("profileName")?.textContent || "Melodic User";
      const handle = document.getElementById("profileHandle")?.textContent || "@melodic_user";
      const tags = document.querySelector(".profile-tags")?.textContent || "#music #playlists";
      return `
        <div class="sub-card" style="padding:16px">
          <div class="form-group"><label class="field-label">${es ? "Nombre" : "Name"}</label><input id="subProfName" class="styled-input" value="${this.escapeHtml(name)}"></div>
          <div class="form-group"><label class="field-label">Handle</label><input id="subProfHandle" class="styled-input" value="${this.escapeHtml(handle)}"></div>
          <div class="form-group"><label class="field-label">Tags</label><input id="subProfTags" class="styled-input" value="${this.escapeHtml(tags)}"></div>
          <button type="button" class="btn btn-primary btn-full" id="subSaveProfile">${this.t("save")}</button>
        </div>`;
    }

    if (key === "security") {
      return `
        <div class="sub-card">
          <div class="sub-row"><div class="sub-text"><strong>${es ? "Bloqueo por PIN" : "PIN Lock"}</strong><small>${es ? "Proteger acceso a la app" : "Protect app access"}</small></div><button type="button" class="sub-toggle ${on("pin_lock") ? "on" : ""}" data-pref="pin_lock"></button></div>
          <div class="sub-row"><div class="sub-text"><strong>${es ? "Filtro explícito" : "Explicit filter"}</strong><small>${es ? "Ocultar contenido marcado" : "Filter explicit tracks"}</small></div><button type="button" class="sub-toggle ${on("explicit_filter") ? "on" : ""}" data-pref="explicit_filter"></button></div>
          <button type="button" class="sub-row" id="subResetSessions"><div class="sub-text"><strong>${es ? "Cerrar todas las sesiones" : "Sign out all services"}</strong><small>${es ? "Desconectar YouTube y cuentas" : "Disconnect YouTube & services"}</small></div><i class="fa-solid fa-chevron-right chev"></i></button>
        </div>`;
    }

    if (key === "privacy") {
      return `
        <div class="sub-card">
          <div class="sub-row"><div class="sub-text"><strong>${es ? "Modo incógnito" : "Incognito mode"}</strong><small>${es ? "No guardar historial reciente" : "Pause listening history"}</small></div><button type="button" class="sub-toggle ${on("incognito") ? "on" : ""}" data-pref="incognito"></button></div>
          <div class="sub-row"><div class="sub-text"><strong>${es ? "Ocultar actividad" : "Hide activity"}</strong><small>${es ? "Perfil privado" : "Private profile"}</small></div><button type="button" class="sub-toggle ${on("private_mode") ? "on" : ""}" data-pref="private_mode"></button></div>
          <button type="button" class="sub-row" id="subClearHistory"><div class="sub-text"><strong>${es ? "Borrar historial reciente" : "Clear recent history"}</strong><small>${this.recentHistory.length} ${this.t("tracks")}</small></div><i class="fa-solid fa-trash"></i></button>
        </div>`;
    }

    if (key === "subscription") {
      return `
        <div class="sub-card" style="padding:20px;text-align:center">
          <i class="fa-solid fa-gem" style="font-size:32px;margin-bottom:10px"></i>
          <h3>Melodic Free · Open</h3>
          <p style="color:#a0a0a0;font-size:13px;margin-top:6px">${es ? "Todas las funciones desbloqueadas localmente (EQ, YouTube, M3U/CSV)." : "All local features unlocked (EQ, YouTube, M3U/CSV)."}</p>
          <button type="button" class="btn btn-primary btn-full" id="subOpenServices" style="margin-top:16px">${this.t("yourServices")}</button>
        </div>`;
    }

    if (key === "taste") {
      const genres = ["Pop", "Rock", "Electronic", "Lo-Fi", "Hip-Hop", "Jazz", "Indie", "Synthwave", "Latin", "Classical"];
      const picked = new Set(JSON.parse(localStorage.getItem("melodic_taste_genres") || '["Lo-Fi","Electronic"]'));
      return `
        <div class="sub-group-label">${es ? "Géneros favoritos" : "Favorite genres"}</div>
        <div class="sub-card"><div class="chip-row">
          ${genres.map(g => `<button type="button" class="chip-sel taste-chip ${picked.has(g) ? "active" : ""}" data-genre="${g}">${g}</button>`).join("")}
        </div></div>`;
    }

    if (key === "statistics") {
      const stats = JSON.parse(localStorage.getItem("melodic_stats") || '{"plays":0}');
      return `
        <div class="sub-card">
          <div class="sub-row"><div class="sub-text"><strong>${es ? "Reproducciones totales" : "Total plays"}</strong></div><strong>${stats.plays || 0}</strong></div>
          <div class="sub-row"><div class="sub-text"><strong>${this.t("favorites")}</strong></div><strong>${this.likedTrackIds.size}</strong></div>
          <div class="sub-row"><div class="sub-text"><strong>${this.t("playlists")}</strong></div><strong>${this.playlists.length}</strong></div>
          <div class="sub-row"><div class="sub-text"><strong>${this.t("downloads")}</strong></div><strong>${this.offlineDownloads.length}</strong></div>
          <div class="sub-row"><div class="sub-text"><strong>${es ? "Catálogo total" : "Total tracks"}</strong></div><strong>${this.allTracks().length}</strong></div>
        </div>`;
    }

    if (key === "notifications") {
      return `
        <div class="sub-card">
          <div class="sub-row"><div class="sub-text"><strong>${es ? "Controles en pantalla de bloqueo" : "Lockscreen controls"}</strong><small>MediaSession API</small></div><button type="button" class="sub-toggle ${on("notif_media", true) ? "on" : ""}" data-pref="notif_media"></button></div>
          <div class="sub-row"><div class="sub-text"><strong>${es ? "Nuevos lanzamientos" : "New releases"}</strong></div><button type="button" class="sub-toggle ${on("notif_rel", true) ? "on" : ""}" data-pref="notif_rel"></button></div>
          <div class="sub-row"><div class="sub-text"><strong>${es ? "Alertas de descarga" : "Download alerts"}</strong></div><button type="button" class="sub-toggle ${on("notif_dl") ? "on" : ""}" data-pref="notif_dl"></button></div>
        </div>`;
    }

    if (key === "audio") {
      const q = localStorage.getItem("melodic_quality") || "high";
      const opts = [["low", "Low", "192 kbps"], ["medium", "Medium", "256 kbps"], ["high", "High", "320 kbps"], ["max", "Maximum", "from 1411 kbps"]];
      return `
        <div class="sub-group-label">${es ? "Calidad de audio" : "Audio quality"}</div>
        <div class="sub-card">${opts.map(([id, n, s]) => `<button type="button" class="sub-row quality-opt ${q === id ? "active" : ""}" data-q="${id}"><div class="sub-text"><strong>${n}</strong><small>${s}</small></div>${q === id ? '<i class="fa-solid fa-check check"></i>' : ""}</button>`).join("")}</div>
        <div class="sub-card">
          <button type="button" class="sub-row" id="subOpenEq"><div class="sub-text"><strong>${this.t("equalizer")}</strong><small>5 bands + Preamp</small></div><i class="fa-solid fa-sliders"></i></button>
          <div class="sub-row"><div class="sub-text"><strong>Gapless playback</strong></div><button type="button" class="sub-toggle ${on("gapless") ? "on" : ""}" data-pref="gapless"></button></div>
          <div class="sub-row"><div class="sub-text"><strong>Volume normalization</strong></div><button type="button" class="sub-toggle ${on("norm") ? "on" : ""}" data-pref="norm"></button></div>
          <div class="sub-row"><div class="sub-text"><strong>Music after closing</strong></div><button type="button" class="sub-toggle ${on("bgplay", true) ? "on" : ""}" data-pref="bgplay"></button></div>
        </div>`;
    }

    if (key === "cache") {
      const kb = this.getStorageKb();
      const limit = localStorage.getItem("melodic_cache_limit") || "2 GB";
      return `
        <div class="cache-ring"><div class="big">${kb}</div><div class="unit">KB</div></div>
        <div class="sub-card">
          <div class="sub-row"><div class="sub-text"><strong>${this.t("downloads")}</strong></div><span style="color:#a0a0a0">${this.offlineDownloads.length}</span></div>
          <div class="sub-row"><div class="sub-text"><strong>${this.t("recent")}</strong></div><span style="color:#a0a0a0">${this.recentHistory.length}</span></div>
          <button type="button" class="sub-row" id="subCacheLimit"><div class="sub-text"><strong>${es ? "Límite" : "Limit"}</strong></div><span style="color:#a0a0a0">${limit} ›</span></button>
          <div class="sub-row"><div class="sub-text"><strong>${es ? "Caché con datos móviles" : "Cache over mobile data"}</strong></div><button type="button" class="sub-toggle ${on("mobilecache") ? "on" : ""}" data-pref="mobilecache"></button></div>
        </div>
        <button type="button" class="btn-clear-cache" id="btnClearCacheSub">${es ? "Borrar caché" : "Clear cache"}</button>
        <button type="button" class="btn btn-full yt-secondary-btn" id="btnFactoryReset">${es ? "Restablecer todos los datos" : "Reset all local data"}</button>`;
    }

    if (key === "proxy") {
      const host = localStorage.getItem("melodic_proxy_host") || "";
      return `
        <div class="sub-card" style="padding:16px">
          <div class="sub-row" style="padding:0 0 12px 0"><div class="sub-text"><strong>${es ? "Usar proxy / instancia Piped propia" : "Custom Piped / Proxy host"}</strong></div><button type="button" class="sub-toggle ${on("use_proxy") ? "on" : ""}" data-pref="use_proxy"></button></div>
          <div class="form-group"><label class="field-label">URL (ej: https://pipedapi.kavin.rocks)</label><input id="subProxyHost" class="styled-input" placeholder="https://..." value="${this.escapeHtml(host)}"></div>
          <button type="button" class="btn btn-primary btn-full" id="subSaveProxy">${this.t("save")}</button>
        </div>`;
    }

    if (key === "view") {
      return `
        <div class="sub-card">
          <div class="sub-row"><div class="sub-text"><strong>${es ? "Visualizador de fondo" : "Background visualizer"}</strong></div><button type="button" class="sub-toggle ${on("visualizer", true) ? "on" : ""}" data-pref="visualizer"></button></div>
          <div class="sub-row"><div class="sub-text"><strong>${es ? "Mostrar plataformas en búsqueda" : "Show platforms in search"}</strong></div><button type="button" class="sub-toggle ${on("show_plat", true) ? "on" : ""}" data-pref="show_plat"></button></div>
        </div>`;
    }

    if (key === "miniplayer") {
      const style = localStorage.getItem("melodic_mini_style") || "pill";
      return `
        <div class="sub-group-label">Style</div>
        <div class="sub-card">${[["pill", "Pill"], ["standard", "Standard"], ["minimal", "Minimal"], ["deck", "Deck"]].map(([id, n]) => `<button type="button" class="sub-row mini-style-opt ${style === id ? "active" : ""}" data-style="${id}"><div class="sub-text"><strong>${n}</strong></div>${style === id ? '<i class="fa-solid fa-check check"></i>' : ""}</button>`).join("")}</div>`;
    }

    if (key === "player") {
      const layout = localStorage.getItem("melodic_player_layout") || "standard";
      const bg = localStorage.getItem("melodic_player_bg") || "tint";
      return `
        <div class="sub-group-label">Layout</div>
        <div class="sub-card">${[["standard", "Standard"], ["vinyl", "Vinyl"], ["big", "Big"]].map(([id, n]) => `<button type="button" class="sub-row player-layout-opt ${layout === id ? "active" : ""}" data-layout="${id}"><div class="sub-text"><strong>${n}</strong></div>${layout === id ? '<i class="fa-solid fa-check check"></i>' : ""}</button>`).join("")}</div>
        <div class="sub-group-label">Player Background</div>
        <div class="sub-card">${[["none", "None"], ["tint", "Tint"], ["unified", "Unified"], ["cover", "Cover art"], ["color", "Color"]].map(([id, n]) => `<button type="button" class="sub-row player-bg-opt ${bg === id ? "active" : ""}" data-bg="${id}"><div class="sub-text"><strong>${n}</strong></div>${bg === id ? '<i class="fa-solid fa-check check"></i>' : ""}</button>`).join("")}</div>`;
    }

    if (key === "general") {
      const restore = localStorage.getItem("melodic_restore") || "track";
      const pos = localStorage.getItem("melodic_insert_pos") || "end";
      return `
        <div class="sub-group-label">${this.t("general")}</div>
        <div class="sub-card">
          <button type="button" class="sub-row" id="subChoosePlatform"><div class="sub-text"><strong>Platform</strong><small>${this.currentPlatform.toUpperCase()}</small></div><i class="fa-solid fa-bolt" style="color:#ffcc00"></i></button>
          <button type="button" class="sub-row" id="subToggleInsertPos"><div class="sub-text"><strong>${es ? "Dónde añadir pistas" : "Where to add tracks"}</strong></div><span style="color:#a0a0a0">${pos === "start" ? (es ? "Inicio" : "Start") : (es ? "Final" : "End")} ›</span></button>
        </div>
        <div class="sub-group-label">${es ? "Restaurar al iniciar" : "Restore on startup"}</div>
        <div class="sub-card"><div class="chip-row">${[["nothing", "Nothing"], ["track", "Track"], ["queue", "Queue"], ["both", "Track & queue"]].map(([id, n]) => `<button type="button" class="chip-sel restore-opt ${restore === id ? "active" : ""}" data-restore="${id}">${n}</button>`).join("")}</div></div>
        <div class="sub-card"><div class="sub-row"><div class="sub-text"><strong>${es ? "Continuar la cola" : "Continue queue"}</strong></div><button type="button" class="sub-toggle ${on("continue") ? "on" : ""}" data-pref="continue"></button></div></div>`;
    }

    if (key === "customization") {
      const colors = ["#ffffff", "#ff4d6d", "#1db954", "#00e5ff", "#a855f7", "#ffcc00"];
      const activeAcc = localStorage.getItem("melodic_accent_color") || "#ffffff";
      const customBg = localStorage.getItem("melodic_custom_bg") || "";
      return `
        <div class="sub-group-label">${es ? "Color de acento" : "Accent color"}</div>
        <div class="sub-card"><div class="chip-row">${colors.map(c => `<button type="button" class="chip-sel accent-opt ${activeAcc === c ? "active" : ""}" data-color="${c}" style="border:2px solid ${c}">${c}</button>`).join("")}</div></div>
        <div class="sub-group-label">${es ? "Fondo personalizado (URL imagen)" : "Custom background (Image URL)"}</div>
        <div class="sub-card" style="padding:16px">
          <div class="form-group"><input id="subCustomBg" class="styled-input" placeholder="https://..." value="${this.escapeHtml(customBg)}"></div>
          <button type="button" class="btn btn-primary btn-full" id="subSaveCustom">${this.t("save")}</button>
        </div>`;
    }

    if (key === "import_menu") {
      return `
        <div class="sub-card">
          <button type="button" class="sub-row" id="subImpFile"><i class="fa-solid fa-file-import"></i><div class="sub-text"><strong>JSON / M3U / CSV</strong><small>${es ? "Importar archivo de playlist" : "Import playlist file"}</small></div><i class="fa-solid fa-chevron-right chev"></i></button>
          <button type="button" class="sub-row" id="subImpLink"><i class="fa-solid fa-link"></i><div class="sub-text"><strong>${this.t("importLink")}</strong><small>${this.t("importLinkHint")}</small></div><i class="fa-solid fa-chevron-right chev"></i></button>
          <button type="button" class="sub-row" id="subImpAudio"><i class="fa-solid fa-folder-open"></i><div class="sub-text"><strong>${this.t("sheetFolder")}</strong><small>MP3, M4A, FLAC, WAV</small></div><i class="fa-solid fa-chevron-right chev"></i></button>
        </div>`;
    }

    return `<div class="sub-card"><div class="sub-row"><div class="sub-text"><strong>${key}</strong></div></div></div>`;
  }

  bindSubpageControls(key) {
    document.querySelectorAll("#subpageBody .sub-toggle").forEach(btn => {
      btn.onclick = () => {
        btn.classList.toggle("on");
        const pref = btn.dataset.pref;
        if (pref) localStorage.setItem("melodic_" + pref, btn.classList.contains("on") ? "1" : "0");
      };
    });
    document.getElementById("subSaveProfile")?.addEventListener("click", () => {
      const n = document.getElementById("subProfName")?.value.trim() || "Melodic User";
      const h = document.getElementById("subProfHandle")?.value.trim() || "@melodic_user";
      const t = document.getElementById("subProfTags")?.value.trim() || "#music";
      localStorage.setItem("melodic_profile_name", n);
      localStorage.setItem("melodic_profile_handle", h);
      localStorage.setItem("melodic_profile_tags", t);
      this.loadProfileUI();
      this.closeSettingsSub();
      this.showToast(this.t("save"));
    });
    document.getElementById("subResetSessions")?.addEventListener("click", () => {
      this.connectedServices = [];
      localStorage.setItem("melodic_services", "[]");
      this.signOutYouTube();
      this.syncServicesUI();
    });
    document.getElementById("subClearHistory")?.addEventListener("click", () => {
      this.recentHistory = [];
      localStorage.setItem("melodic_recent", "[]");
      this.renderHome();
      this.openSettingsSub("privacy");
      this.showToast("OK");
    });
    document.getElementById("subOpenServices")?.addEventListener("click", () => this.openSheet("servicesSheet"));
    document.querySelectorAll(".taste-chip").forEach(btn => {
      btn.onclick = () => {
        btn.classList.toggle("active");
        const active = [...document.querySelectorAll(".taste-chip.active")].map(x => x.dataset.genre);
        localStorage.setItem("melodic_taste_genres", JSON.stringify(active));
      };
    });
    document.getElementById("subOpenEq")?.addEventListener("click", () => {
      this.openSheet("eqSheet");
      this.syncEqUI();
    });
    document.querySelectorAll(".quality-opt").forEach(btn => {
      btn.onclick = () => { localStorage.setItem("melodic_quality", btn.dataset.q); this.openSettingsSub("audio"); this.showToast(btn.dataset.q); };
    });
    document.querySelectorAll(".mini-style-opt").forEach(btn => {
      btn.onclick = () => {
        localStorage.setItem("melodic_mini_style", btn.dataset.style);
        this.applySavedInterfaceSettings();
        this.openSettingsSub("miniplayer");
        this.showToast(btn.dataset.style);
      };
    });
    document.querySelectorAll(".player-layout-opt").forEach(btn => {
      btn.onclick = () => {
        localStorage.setItem("melodic_player_layout", btn.dataset.layout);
        this.applySavedInterfaceSettings();
        this.openSettingsSub("player");
      };
    });
    document.querySelectorAll(".player-bg-opt").forEach(btn => {
      btn.onclick = () => {
        localStorage.setItem("melodic_player_bg", btn.dataset.bg);
        this.applySavedInterfaceSettings();
        this.openSettingsSub("player");
      };
    });
    document.querySelectorAll(".restore-opt").forEach(btn => {
      btn.onclick = () => { localStorage.setItem("melodic_restore", btn.dataset.restore); this.openSettingsSub("general"); };
    });
    document.getElementById("subChoosePlatform")?.addEventListener("click", () => this.openSheet("platformSheet"));
    document.getElementById("subToggleInsertPos")?.addEventListener("click", () => {
      const next = (localStorage.getItem("melodic_insert_pos") || "end") === "end" ? "start" : "end";
      localStorage.setItem("melodic_insert_pos", next);
      this.openSettingsSub("general");
    });
    document.getElementById("subCacheLimit")?.addEventListener("click", () => {
      const opts = ["512 MB", "1 GB", "2 GB", "5 GB"];
      const cur = localStorage.getItem("melodic_cache_limit") || "2 GB";
      localStorage.setItem("melodic_cache_limit", opts[(opts.indexOf(cur) + 1) % opts.length]);
      this.openSettingsSub("cache");
    });
    document.getElementById("btnClearCacheSub")?.addEventListener("click", () => {
      this.recentHistory = [];
      localStorage.removeItem("melodic_recent");
      localStorage.removeItem("melodic_last_track");
      localStorage.removeItem("melodic_hidden_ids");
      this.hiddenTrackIds.clear();
      this.renderHome();
      this.openSettingsSub("cache");
      this.showToast(this.lang === "es" ? "Caché borrada" : "Cache cleared");
    });
    document.getElementById("btnFactoryReset")?.addEventListener("click", () => {
      const now = Date.now();
      if (now - this._resetConfirmAt > 4000) {
        this._resetConfirmAt = now;
        this.showToast(this.lang === "es" ? "Pulsa otra vez para confirmar" : "Tap again to confirm");
        return;
      }
      this._resetConfirmAt = 0;
      localStorage.clear();
      this.likedTrackIds.clear();
      this.playlists = [];
      this.offlineDownloads = [];
      this.recentHistory = [];
      this.renderHome();
      this.renderLibrary(this.libSubtab);
      this.closeSettingsSub();
      this.showToast(this.lang === "es" ? "Datos restablecidos" : "Data reset");
    });
    document.getElementById("subSaveProxy")?.addEventListener("click", () => {
      const v = document.getElementById("subProxyHost")?.value.trim() || "";
      localStorage.setItem("melodic_proxy_host", v);
      this.showToast(this.t("save"));
    });
    document.querySelectorAll(".accent-opt").forEach(btn => {
      btn.onclick = () => {
        localStorage.setItem("melodic_accent_color", btn.dataset.color);
        this.applySavedInterfaceSettings();
        this.openSettingsSub("customization");
      };
    });
    document.getElementById("subSaveCustom")?.addEventListener("click", () => {
      const bg = document.getElementById("subCustomBg")?.value.trim() || "";
      localStorage.setItem("melodic_custom_bg", bg);
      this.applySavedInterfaceSettings();
      this.showToast(this.t("save"));
    });
    document.getElementById("subImpFile")?.addEventListener("click", () => document.getElementById("importJsonFileInput")?.click());
    document.getElementById("subImpLink")?.addEventListener("click", () => this.openImportLinkSheet());
    document.getElementById("subImpAudio")?.addEventListener("click", () => document.getElementById("localAudioFileInput")?.click());
  }

  bindEqualizerControls() {
    if (window.__eqBound) return;
    window.__eqBound = true;
    document.querySelectorAll("#eqBands input[type=range]").forEach(input => {
      input.addEventListener("input", () => {
        const band = parseInt(input.dataset.band, 10);
        const val = parseFloat(input.value);
        audioEngine.setBandGain(band, val);
        document.querySelectorAll(".eq-preset").forEach(b => b.classList.remove("active"));
      });
    });
    const pre = document.getElementById("eqPreamp");
    pre?.addEventListener("input", () => {
      const v = parseFloat(pre.value);
      const lbl = document.getElementById("eqPreampVal");
      if (lbl) lbl.textContent = v + " dB";
      audioEngine.initWebAudio();
      audioEngine.setPreampBoost(Math.pow(10, v / 20));
    });
  }

  syncEqUI() {
    this.bindEqualizerControls();
    audioEngine.initWebAudio();
    const gains = audioEngine.presetGains[audioEngine.currentPreset] || audioEngine.customGains || [0, 0, 0, 0, 0];
    document.querySelectorAll("#eqBands input[type=range]").forEach(input => {
      const band = parseInt(input.dataset.band, 10);
      if (gains[band] !== undefined) input.value = gains[band];
    });
    document.querySelectorAll(".eq-preset").forEach(b => {
      b.classList.toggle("active", b.dataset.preset === audioEngine.currentPreset);
    });
    const power = document.getElementById("eqPowerBtn");
    if (power) power.classList.toggle("on", audioEngine.eqEnabled !== false);
  }

  showToast(message) {
    const container = document.getElementById("toastContainer");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 2600);
  }
}

function bootMelodic() {
  try {
    window.melodicApp = new MelodicApp();
  } catch (e) {
    console.error("Melodic boot failed", e);
  }
}
if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", bootMelodic);
} else {
  bootMelodic();
}
```

Ya tienes los 4 archivos completos (`index.html`, `styles.css`, `audio-engine.js` y `app.js`). Pégalos en `resources/html/1/` y `local/files/html_projects/b810df36/`, vuelve a comprimir en `.zip` con `apps.json` en la raíz e impórtalo en **WebToApp** para generar el APK.