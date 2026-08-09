const path = require('path');

function resolveDataDir() {
  // Explicit override — set by dashboard.js when spawning the bot child.
  // That child runs via ELECTRON_RUN_AS_NODE, which strips Electron's own
  // APIs (app.getPath etc.), so it can't resolve this itself and has to be told.
  if (process.env.ROAST_BOT_DATA_DIR) return process.env.ROAST_BOT_DATA_DIR;

  // Portable .exe: Electron's portable launcher extracts the app to a fresh
  // temp folder on every run, so anything written next to __dirname would be
  // wiped on relaunch. PORTABLE_EXECUTABLE_DIR is the folder actually
  // containing the .exe (stable across runs) — use that instead.
  if (process.env.PORTABLE_EXECUTABLE_DIR) return process.env.PORTABLE_EXECUTABLE_DIR;

  // Packaged (installed) Electron app: installers/updates overwrite the
  // install folder's contents on every reinstall, so persist outside it —
  // Electron's per-user "userData" path is made for exactly this and is
  // never touched by (un)install.
  if (process.versions.electron && !process.defaultApp) {
    try {
      const { app } = require('electron');
      return app.getPath('userData');
    } catch (_) {
      // Not a real Electron main-process context — fall through.
    }
  }

  // Dev / dashboard-only usage: next to the source files, as always.
  return __dirname;
}

const DATA_DIR = resolveDataDir();

module.exports = { DATA_DIR };
