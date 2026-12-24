Aquí tienes el archivo **`styles.css`** completo y limpio (sin cortes):

```css
:root {
  --bg: #000000;
  --bg-card: #1a1a1a;
  --bg-card-hover: #242424;
  --border: rgba(255,255,255,0.06);
  --text: #ffffff;
  --text-2: #a0a0a0;
  --text-3: #666666;
  --accent: #ffffff;
  --mini-h: 64px;
  --font: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
}

* { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; user-select: none; }
html, body, #app, .app-container {
  width: 100%; height: 100%; height: 100dvh; max-width: 100vw; overflow: hidden;
  background: var(--bg); color: var(--text); font-family: var(--font); font-size: 14px;
}
.app-container { display: flex; flex-direction: column; position: relative; }
.hidden { display: none !important; }
.tab-pane {
  display: none; flex: 1; width: 100%; height: 100%; overflow-y: auto; overflow-x: hidden;
  padding-bottom: calc(56px + 84px + env(safe-area-inset-bottom, 0px)); -webkit-overflow-scrolling: touch;
}
.tab-pane.active { display: block; pointer-events: auto; }

/* Home */
.home-top { padding: 14px 14px 0; }
.home-logo { width: 36px; height: 36px; border-radius: 10px; }
.home-hero { position: relative; padding: 16px 14px 12px; min-height: 220px; display: flex; flex-direction: column; justify-content: flex-end; }
.home-halftone {
  position: absolute; inset: 0 0 40px 0; pointer-events: none;
  background: radial-gradient(ellipse 70% 55% at 50% 35%, rgba(255,255,255,0.14) 0%, transparent 70%);
}
.home-hero-text { position: relative; z-index: 1; max-width: 75%; }
.home-hero-text h1 { font-size: clamp(26px, 7vw, 34px); font-weight: 800; line-height: 1.15; letter-spacing: -0.5px; }
.home-hero-text p { color: var(--text-2); margin-top: 6px; }
.home-play-fab {
  position: absolute; right: 20px; bottom: 24px; z-index: 2; width: 56px; height: 56px;
  border-radius: 50%; border: none; background: var(--accent); color: #000; font-size: 20px;
  display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.home-section { padding: 8px 14px 16px; }
.section-row { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.section-row h3 { font-size: 16px; font-weight: 700; }
.section-header-row { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; }
.section-header-row h3 { font-size: 18px; font-weight: 800; }
.section-header-row .chevron { font-size: 22px; color: var(--text-2); }
.playlist-carousel, .home-h-scroll { display: flex; gap: 12px; overflow-x: auto; scrollbar-width: none; padding-bottom: 4px; }
.playlist-carousel::-webkit-scrollbar, .home-h-scroll::-webkit-scrollbar { display: none; }
.carousel-card { flex: 0 0 148px; width: 148px; cursor: pointer; }
.carousel-card .cover { width: 148px; height: 148px; border-radius: 12px; background: var(--bg-card); overflow: hidden; }
.release-card { flex: 0 0 120px; width: 120px; cursor: pointer; }
.release-card .cover { width: 120px; height: 120px; border-radius: 12px; background: var(--bg-card); overflow: hidden; }
.carousel-card .cover img, .release-card .cover img { width: 100%; height: 100%; object-fit: cover; }
.carousel-card .meta, .release-card .meta { margin-top: 8px; }
.carousel-card .meta h4 { font-size: 13px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.release-card .meta h4 { font-size: 12px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.carousel-card .meta span, .release-card .meta span { font-size: 11px; color: var(--text-3); display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.recent-list { display: flex; flex-direction: column; gap: 4px; }
.recent-item { display: flex; align-items: center; gap: 12px; padding: 8px 4px; border-radius: 10px; cursor: pointer; }
.recent-item img { width: 48px; height: 48px; border-radius: 8px; object-fit: cover; background: var(--bg-card); }
.recent-item .info { flex: 1; min-width: 0; }
.recent-item .info .t { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.recent-item .info .a { font-size: 12px; color: var(--text-3); }
.recent-item .dur { font-size: 12px; color: var(--text-3); padding: 4px 8px; background: var(--bg-card); border-radius: 8px; }
.recent-item .more-btn, .track-item .more-btn { background: none; border: none; color: var(--text-3); padding: 8px 10px; font-size: 16px; cursor: pointer; }

/* Library */
.lib-topbar { display: flex; justify-content: space-between; padding: 12px 14px 8px; }
.lib-top-left, .lib-top-right { display: flex; gap: 8px; }
.circle-btn {
  width: 40px; height: 40px; border-radius: 50%; border: none; background: var(--bg-card); color: var(--text);
  font-size: 15px; display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.lib-tabs { display: flex; gap: 18px; padding: 8px 14px 14px; overflow-x: auto; scrollbar-width: none; }
.lib-tab { background: none; border: none; color: var(--text-3); font-size: 16px; font-weight: 700; padding: 4px 0; cursor: pointer; white-space: nowrap; }
.lib-tab.active { color: var(--text); }
.lib-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; padding: 0 14px 20px; width: 100%; }
.lib-card { display: flex; flex-direction: column; gap: 8px; cursor: pointer; }
.lib-card .cover { aspect-ratio: 1; border-radius: 12px; background: var(--bg-card); display: flex; align-items: center; justify-content: center; overflow: hidden; }
.lib-card .cover img { width: 100%; height: 100%; object-fit: cover; }
.lib-card .cover .icon-placeholder { font-size: 28px; color: var(--text-2); }
.lib-card .name { font-size: 13px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lib-card .count { font-size: 11px; color: var(--text-3); }
.lib-signin-hint { grid-column: 1 / -1; padding: 10px 4px; color: var(--text-3); font-size: 14px; display: flex; align-items: center; gap: 8px; cursor: pointer; }

/* Search */
.search-top { display: flex; gap: 10px; padding: 12px 14px; align-items: center; }
.search-pill { flex: 1; display: flex; align-items: center; gap: 10px; background: var(--bg-card); border-radius: 999px; padding: 0 14px; height: 48px; }
.search-pill i { color: var(--text-3); }
.search-pill input { flex: 1; background: none; border: none; outline: none; color: var(--text); font-size: 15px; font-family: var(--font); }
.search-clear { background: none; border: none; color: var(--text-2); font-size: 14px; cursor: pointer; }
.search-chips { display: flex; gap: 8px; padding: 0 14px 12px; overflow-x: auto; scrollbar-width: none; }
.chip { padding: 8px 16px; border-radius: 999px; border: none; background: var(--bg-card); color: var(--text-2); font-size: 13px; font-weight: 600; white-space: nowrap; cursor: pointer; }
.chip.active { background: var(--accent); color: #000; }
.search-results { padding: 8px 14px; min-height: 200px; }
.search-empty { text-align: center; padding: 60px 20px; color: var(--text-3); font-size: 15px; }
.track-list { display: flex; flex-direction: column; gap: 2px; }
.track-item { display: flex; align-items: center; gap: 12px; padding: 12px 8px; border-radius: 10px; cursor: pointer; }
.track-item:active, .track-item.active, .queue-track-list .track-item.active { background: var(--bg-card); }
.track-item img { width: 48px; height: 48px; border-radius: 8px; object-fit: cover; background: var(--bg-card); }
.track-item .info { flex: 1; min-width: 0; }
.track-item .info .t { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.track-item .info .a { font-size: 12px; color: var(--text-3); }

/* Settings */
#tabSettings { position: relative; min-height: 100%; }
.settings-scroll { padding: 12px 14px 24px; }
.settings-scroll.hidden { display: none; }
.profile-card { background: var(--bg-card); border-radius: 18px; padding: 16px; margin-bottom: 18px; }
.profile-row { display: flex; gap: 14px; align-items: center; margin-bottom: 14px; }
.profile-avatar { width: 64px; height: 64px; border-radius: 50%; overflow: hidden; background: #111; flex-shrink: 0; border: 2px solid rgba(255,255,255,0.1); }
.profile-avatar img { width: 100%; height: 100%; object-fit: cover; }
.profile-info h3 { font-size: 18px; font-weight: 800; }
.profile-info p { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.profile-tags { color: var(--text-2) !important; margin-top: 6px !important; }
.edit-profile-btn {
  width: 100%; height: 48px; border-radius: 999px; border: none; background: var(--accent); color: #000;
  font-size: 15px; font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer;
}
.settings-group-label, .sub-group-label { font-size: 13px; color: var(--text-3); font-weight: 600; margin: 12px 4px 8px; }
.settings-card, .sub-card { background: var(--bg-card); border-radius: 16px; overflow: hidden; margin-bottom: 14px; }
.settings-row, .sub-row {
  width: 100%; display: flex; align-items: center; gap: 14px; padding: 15px 16px;
  background: none; border: none; border-bottom: 1px solid var(--border); color: var(--text);
  font-size: 15px; font-weight: 500; font-family: var(--font); cursor: pointer; text-align: left; touch-action: manipulation;
}
.settings-row:last-child, .sub-row:last-child { border-bottom: none; }
.settings-row:active, .sub-row.active { background: rgba(255,255,255,0.06); }
.settings-row i:first-child { width: 22px; color: var(--text-2); font-size: 16px; }
.settings-row span, .sub-row .sub-text { flex: 1; }
.sub-row .sub-text strong { display: block; font-weight: 600; font-size: 14px; }
.sub-row .sub-text small { color: var(--text-3); font-size: 12px; }
.settings-row .chev { color: var(--text-3); font-size: 12px; }
.settings-row .lang-flag { font-size: 18px; flex: 0; }
.sub-row .check { color: var(--accent); }
.settings-footer { text-align: center; color: var(--text-3); font-size: 12px; padding: 16px; }

.settings-subpage {
  position: fixed; inset: 0; z-index: 55; background: #000; display: flex; flex-direction: column;
  padding-bottom: calc(56px + 84px + env(safe-area-inset-bottom, 0px));
}
.settings-subpage.hidden { display: none !important; pointer-events: none !important; visibility: hidden !important; }
.subpage-top { display: flex; align-items: center; gap: 12px; padding: 12px 16px; }
.subpage-title-pill { flex: 1; height: 40px; border-radius: 999px; background: var(--bg-card); display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 15px; }
.subpage-body { flex: 1; overflow-y: auto; padding: 8px 16px 24px; }
.sub-toggle { width: 46px; height: 28px; border-radius: 14px; background: #333; border: none; position: relative; flex-shrink: 0; cursor: pointer; }
.sub-toggle.on { background: var(--accent); }
.sub-toggle::after { content: ""; position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 50%; background: #111; transition: transform .2s; }
.sub-toggle.on::after { transform: translateX(18px); background: #000; }
.chip-row { display: flex; gap: 8px; flex-wrap: wrap; padding: 12px 16px; }
.chip-sel { padding: 8px 14px; border-radius: 999px; border: none; background: var(--bg-card-hover); color: var(--text-2); font-size: 13px; font-weight: 600; cursor: pointer; }
.chip-sel.active { background: var(--accent); color: #000; }
.cache-ring { width: 140px; height: 140px; margin: 20px auto; border-radius: 50%; border: 6px solid rgba(255,255,255,0.12); border-top-color: var(--accent); display: flex; flex-direction: column; align-items: center; justify-content: center; }
.cache-ring .big { font-size: 26px; font-weight: 800; }
.cache-ring .unit { font-size: 12px; color: var(--text-3); }
.btn-clear-cache { width: 100%; height: 48px; border-radius: 999px; border: none; background: var(--accent); color: #000; font-weight: 700; font-size: 15px; margin-top: 12px; cursor: pointer; }

/* Mini Player & Bottom Nav */
.mini-player {
  position: fixed; left: 10px; right: 10px; bottom: calc(56px + 18px + env(safe-area-inset-bottom, 0px));
  height: var(--mini-h); background: #1c1c1c; border-radius: 14px; display: flex; align-items: center; gap: 10px;
  padding: 0 10px 0 8px; z-index: 60; box-shadow: 0 8px 32px rgba(0,0,0,0.55); cursor: pointer; pointer-events: auto;
}
.mini-player.mini-standard { left: 0; right: 0; border-radius: 0; bottom: calc(56px + 12px + env(safe-area-inset-bottom, 0px)); }
.mini-player.mini-minimal { height: 52px; border-radius: 999px; }
.mini-player.mini-deck { border: 1px solid rgba(255,255,255,0.15); background: rgba(24,24,24,0.96); }
.mini-cover-wrap { width: 48px; height: 48px; border-radius: 10px; overflow: hidden; flex-shrink: 0; background: #111; }
.mini-cover-wrap img { width: 100%; height: 100%; object-fit: cover; }
.mini-info { flex: 1; min-width: 0; }
.mini-title { font-weight: 700; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mini-artist { font-size: 11px; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mini-controls { display: flex; align-items: center; gap: 4px; }
.mini-btn { width: 36px; height: 36px; border: none; background: none; color: var(--text); font-size: 16px; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.mini-btn.play-btn { font-size: 18px; }

.bottom-nav.capsule-nav {
  position: fixed; left: 16px; right: 16px; bottom: calc(10px + env(safe-area-inset-bottom, 0px)); height: 56px;
  border-radius: 28px; background: rgba(28,28,28,0.94); border: 1px solid rgba(255,255,255,0.08);
  backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px); box-shadow: 0 10px 40px rgba(0,0,0,0.55);
  display: flex; align-items: center; justify-content: space-around; padding: 0 8px; z-index: 70; pointer-events: auto;
}
.bottom-nav.capsule-nav .nav-item { background: none; border: none; color: var(--text-3); width: 52px; height: 44px; border-radius: 22px; font-size: 20px; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.bottom-nav.capsule-nav .nav-item.active { color: #fff; background: rgba(255,255,255,0.08); }

/* Full Player */
.full-player-drawer {
  position: fixed; inset: 0; width: 100%; height: 100dvh; z-index: 200; background: #0a0a0a; display: flex; flex-direction: column;
  padding: calc(12px + env(safe-area-inset-top, 0px)) 0 calc(28px + env(safe-area-inset-bottom, 0px));
  transform: translateY(110%); visibility: hidden; pointer-events: none; transition: transform .35s cubic-bezier(.32,.72,0,1); overflow-y: auto;
}
.full-player-drawer.has-tint { background: linear-gradient(180deg, var(--player-tint, #4a1520) 0%, #0a0a0a 55%); }
.full-player-drawer.bg-none { background: #000 !important; }
.full-player-drawer.expanded { transform: translateY(0); visibility: visible; pointer-events: auto; }
.drawer-handle-bar { display: flex; justify-content: center; padding: 6px 0 12px; cursor: pointer; }
.drawer-handle { width: 36px; height: 4px; border-radius: 2px; background: rgba(255,255,255,0.2); }
.full-header, .full-track-meta, .progress-block, .full-controls, .full-secondary-bar { padding-left: 20px; padding-right: 20px; }
.full-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.full-header-title { text-align: center; }
.playing-from { font-size: 9px; font-weight: 700; letter-spacing: 1px; color: var(--text-3); display: block; }
.source-name { font-size: 13px; font-weight: 600; }
.icon-btn { width: 40px; height: 40px; border-radius: 50%; border: none; background: transparent; color: var(--text); font-size: 16px; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.player-view-container { position: relative; flex: 1 1 auto; width: 100%; min-height: 36vh; max-height: 50vh; display: flex; align-items: center; justify-content: center; margin: 4px 0 8px; overflow: hidden; }
.cover-bg-blur { display: none; position: absolute; inset: -20%; background-size: cover; background-position: center; filter: blur(40px) saturate(1.4); opacity: .45; z-index: 0; transform: scale(1.2); }
.full-player-drawer.bg-cover .cover-bg-blur { display: block; }
#ytFullscreenHost { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 2; background: #000; display: none; }
#ytFullscreenHost.active { display: block; }
#ytFullscreenHost iframe { width: 100%; height: 100%; border: 0; }
.cover-large-wrap { position: relative; z-index: 1; width: min(86vw, 340px); height: min(86vw, 340px); border-radius: 16px; overflow: hidden; background: linear-gradient(135deg,#2a2a2a,#111); box-shadow: 0 20px 50px rgba(0,0,0,0.55); margin: 0 auto; }
.full-player-drawer.layout-vinyl .cover-large-wrap { border-radius: 50%; border: 6px solid rgba(255,255,255,0.12); }
.full-player-drawer.layout-big .player-view-container { max-height: 58vh; }
.full-player-drawer.layout-big .cover-large-wrap { width: min(92vw, 400px); height: min(92vw, 400px); }
.cover-large { width: 100%; height: 100%; object-fit: cover; display: block; background: #1a1a1a; }
.full-canvas-vis { width: 100%; height: 260px; }
.lyrics-scroll-container { max-height: 280px; overflow-y: auto; text-align: center; padding: 20px; }
.lyric-line { padding: 8px; color: var(--text-3); font-size: 16px; }
.lyric-line.active { color: #fff; font-weight: 700; font-size: 18px; }
.full-track-meta { text-align: center; margin: 8px 0 12px; }
.full-track-meta h2 { font-size: 22px; font-weight: 800; padding: 0 12px; }
.meta-artist { color: var(--text-2); font-size: 14px; margin-top: 4px; }
.meta-album { color: var(--text-3); font-size: 13px; margin-top: 2px; }
.meta-extra { color: var(--text-3); font-size: 11px; margin-top: 4px; margin-bottom: 10px; }
.track-action-row { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 4px; }
.track-action-btn { width: 44px; height: 44px; border-radius: 50%; border: none; background: rgba(255,255,255,0.08); color: #fff; font-size: 18px; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.track-action-btn.liked { color: #ff4d6d; background: rgba(255,77,109,0.15); }
.track-action-sep { width: 1px; height: 22px; background: rgba(255,255,255,0.18); margin: 0 4px; }
.progress-block { margin-bottom: 10px; }
.progress-block input[type=range] { width: 100%; height: 4px; -webkit-appearance: none; appearance: none; background: rgba(255,255,255,0.15); border-radius: 2px; outline: none; }
.progress-block input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: var(--accent); cursor: pointer; }
.time-row { display: flex; justify-content: space-between; font-size: 11px; color: var(--text-3); margin-top: 6px; }
.full-controls { display: flex; align-items: center; justify-content: center; background: rgba(40,40,40,0.85); border-radius: 999px; padding: 10px 22px; gap: 22px; margin: 10px auto 14px; width: fit-content; max-width: 100%; }
.ctrl-btn { background: none; border: none; color: #fff; font-size: 22px; cursor: pointer; opacity: .85; }
.ctrl-btn.active { color: var(--accent); opacity: 1; }
.ctrl-btn.play-btn { width: 52px; height: 52px; font-size: 22px; opacity: 1; display: flex; align-items: center; justify-content: center; }
.full-secondary-bar { display: flex; justify-content: center; gap: 24px; }
.sec-btn { background: none; border: none; color: var(--text-2); font-size: 15px; display: flex; align-items: center; gap: 6px; cursor: pointer; }

/* Sheets & Modals */
.sheet, .modal-drawer { position: fixed; inset: 0; z-index: 300; }
.sheet.hidden, .modal-drawer.hidden { display: none !important; pointer-events: none !important; visibility: hidden !important; }
.sheet-backdrop, .modal-backdrop { position: absolute; inset: 0; background: rgba(0,0,0,0.62); }
.sheet-panel, .modal-content {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 301; background: #1a1a1a;
  border-radius: 20px 20px 0 0; padding: 12px 16px calc(28px + env(safe-area-inset-bottom, 0px));
  max-height: 78vh; overflow-y: auto; animation: sheetUp .25s ease;
}
@keyframes sheetUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
.sheet-handle { width: 36px; height: 4px; background: rgba(255,255,255,0.2); border-radius: 2px; margin: 0 auto 14px; }
.sheet-title { text-align: center; color: var(--text-3); font-size: 13px; margin-bottom: 12px; }
.platform-row { width: 100%; display: flex; align-items: center; gap: 14px; padding: 14px 12px; background: none; border: none; border-radius: 12px; color: var(--text); font-size: 16px; font-weight: 500; font-family: var(--font); cursor: pointer; text-align: left; }
.platform-row:active, .platform-row.active { background: var(--bg-card-hover); }
.platform-row i:first-child { width: 24px; font-size: 20px; text-align: center; }
.platform-row .check { margin-left: auto; color: var(--text-2); font-size: 14px; }
.services-header { display: flex; justify-content: space-between; align-items: flex-start; padding: 4px 8px 16px; gap: 12px; }
.services-header h3 { font-size: 20px; font-weight: 800; }
.services-header p { font-size: 13px; color: var(--text-3); margin-top: 4px; }
.services-icons { display: flex; flex-wrap: wrap; gap: 8px; max-width: 100px; justify-content: flex-end; font-size: 18px; }
.service-row .plus { margin-left: auto; color: var(--text-3); font-size: 20px; }
.track-ctx-hero { position: relative; border-radius: 16px; overflow: hidden; margin-bottom: 14px; min-height: 120px; background: #111; display: flex; align-items: flex-end; padding: 16px; }
.track-ctx-hero img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: .45; filter: blur(2px); }
.track-ctx-meta { position: relative; z-index: 1; }
.track-ctx-meta h3 { font-size: 20px; font-weight: 800; }
.track-ctx-meta p { color: var(--text-2); margin-top: 2px; }
.ctx-spark { position: absolute; right: 14px; bottom: 14px; z-index: 2; width: 40px; height: 40px; border-radius: 50%; border: none; background: rgba(0,0,0,0.45); color: #fff; font-size: 16px; }
.track-ctx-actions-row { display: flex; gap: 10px; margin-bottom: 10px; }
.ctx-pill { flex: 1; height: 44px; border-radius: 999px; border: none; background: var(--bg-card-hover); color: var(--text); font-size: 16px; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.ctx-right { margin-left: auto; color: var(--text-3); font-size: 13px; max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.player-menu-hero { display: flex; align-items: center; gap: 14px; padding: 4px 8px 16px; }
.player-menu-hero img { width: 68px; height: 68px; border-radius: 12px; object-fit: cover; background: #222; }
.player-menu-hero h3 { font-size: 16px; font-weight: 800; }
.player-menu-hero p { font-size: 13px; color: var(--text-3); margin-top: 2px; }
.modal-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
.modal-header h3 { font-size: 17px; font-weight: 700; }
.form-group { margin-bottom: 12px; }
.field-label { display: block; font-size: 12px; color: var(--text-3); margin-bottom: 6px; }
.styled-input { width: 100%; height: 44px; border-radius: 12px; border: 1px solid var(--border); background: #111; color: var(--text); padding: 0 14px; font-size: 14px; font-family: var(--font); outline: none; }
.btn { padding: 12px 18px; border-radius: 999px; border: none; font-weight: 700; font-size: 14px; cursor: pointer; font-family: var(--font); display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
.btn-primary { background: var(--accent); color: #000; }
.btn-full { width: 100%; }
.timer-options { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.timer-opt-btn { padding: 14px; border-radius: 12px; border: 1px solid var(--border); background: #242424; color: var(--text); font-weight: 600; cursor: pointer; font-family: var(--font); }
.timer-opt-btn.danger { color: #ff5a5a; grid-column: 1 / -1; }
.timer-status { text-align: center; margin-top: 12px; color: var(--text-2); }
.queue-track-list { max-height: 50vh; overflow-y: auto; }
.eq-header { display: flex; align-items: center; justify-content: space-between; padding: 0 8px 14px; }
.eq-header h3 { font-size: 18px; font-weight: 800; }
.eq-presets { display: flex; flex-wrap: wrap; gap: 8px; padding: 0 4px 16px; }
.eq-preset { padding: 8px 14px; border-radius: 999px; border: none; background: var(--bg-card-hover); color: var(--text-2); font-size: 13px; font-weight: 600; font-family: inherit; cursor: pointer; }
.eq-preset.active { background: var(--accent); color: #000; }
.eq-bands { display: flex; justify-content: space-between; align-items: flex-end; gap: 6px; padding: 8px 8px 16px; min-height: 180px; }
.eq-band { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 8px; }
.eq-band span { font-size: 11px; color: var(--text-3); }
.eq-band input[type=range] { writing-mode: vertical-lr; direction: rtl; width: 36px; height: 140px; -webkit-appearance: none; appearance: none; background: transparent; }
.eq-band input[type=range]::-webkit-slider-runnable-track { width: 6px; background: rgba(255,255,255,0.15); border-radius: 3px; }
.eq-band input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 22px; height: 22px; border-radius: 50%; background: var(--accent); margin-left: -8px; cursor: pointer; }
.eq-preamp { display: flex; align-items: center; gap: 12px; padding: 8px; }
.eq-preamp label { font-size: 13px; color: var(--text-2); width: 56px; }
.eq-preamp input[type=range] { flex: 1; }
.eq-preamp span { font-size: 12px; color: var(--text-3); width: 48px; text-align: right; }
.yt-login-header { text-align: center; padding: 8px 8px 16px; }
.yt-login-header h3 { font-size: 22px; font-weight: 800; margin-top: 10px; }
.yt-login-header p { color: var(--text-3); font-size: 13px; margin-top: 6px; }
.yt-login-status { text-align: center; padding: 12px; margin-bottom: 12px; border-radius: 12px; background: #111; color: var(--text-2); font-size: 13px; }
.yt-login-status.signed { color: #1db954; }
.yt-login-hint { font-size: 12px; color: var(--text-3); margin: 14px 0 8px; line-height: 1.4; }
.yt-secondary-btn { margin-top: 10px; background: #242424; color: #fff; border: 1px solid var(--border); height: 48px; }
.import-hint { margin: 12px 0; padding: 14px; border-radius: 14px; background: var(--bg-card); color: var(--text-2); font-size: 13px; line-height: 1.4; }
.toast-container { position: fixed; top: 44px; left: 50%; transform: translateX(-50%); z-index: 500; pointer-events: none; }
.toast { padding: 10px 18px; border-radius: 999px; background: rgba(30,30,30,0.95); border: 1px solid var(--border); color: #fff; font-size: 13px; font-weight: 600; margin-bottom: 8px; white-space: nowrap; }
.bg-visualizer-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; opacity: 0.12; z-index: 0; }
```

Cuando los tengas copiados (`index.html` y `styles.css`), dime **"el 3"** para pasarte **`audio-engine.js`** entero sin cortes (y luego **"el 4"** para **`app.js`**).