const { app, BrowserWindow } = require('electron');

// Prevent a second copy of this same app from launching at all — avoids ever
// hitting the port conflict in the first place if the user double-clicks the
// icon again or it's already running in the background.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  // Starts the Express dashboard server (dashboard.js calls app.listen()
  // itself at module load time — this just needs to be required once).
  // Its own error handler covers the case where something else entirely
  // (e.g. a dev-mode `node dashboard.js`) is already holding the port.
  require('./dashboard.js');

  const PORT = process.env.DASHBOARD_PORT || 3001;

  function createWindow() {
    const win = new BrowserWindow({
      width: 860,
      height: 980,
      minWidth: 700,
      minHeight: 700,
      title: 'Roast Bot',
      autoHideMenuBar: true,
    });
    win.loadURL(`http://localhost:${PORT}`);
  }

  app.whenReady().then(() => {
    // Give the dashboard's Express server a moment to bind before loading it.
    setTimeout(createWindow, 400);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
