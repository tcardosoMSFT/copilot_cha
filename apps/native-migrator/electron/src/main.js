/**
 * Electron main process
 * 
 * Launches the backend daemon and creates the application window
 */

const { app, BrowserWindow, Tray, Menu, ipcMain } = require('electron');
const path = require('path');
const { fork } = require('child_process');

let mainWindow;
let tray;
let backendProcess;
const isDev = process.env.NODE_ENV === 'development';

// Backend server port
const BACKEND_PORT = process.env.PORT || 3456;
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;

// Start backend daemon
function startBackend() {
  const backendPath = isDev
    ? path.join(__dirname, '../../backend/src/server.js')
    : path.join(process.resourcesPath, 'backend/src/server.js');

  console.log('Starting backend daemon:', backendPath);

  backendProcess = fork(backendPath, [], {
    env: {
      ...process.env,
      PORT: BACKEND_PORT,
      HOST: '127.0.0.1',
      LOG_LEVEL: isDev ? 'debug' : 'info',
    },
    stdio: 'inherit',
  });

  backendProcess.on('error', (err) => {
    console.error('Backend process error:', err);
  });

  backendProcess.on('exit', (code) => {
    console.log(`Backend process exited with code ${code}`);
  });
}

// Create main window
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    icon: path.join(__dirname, 'assets/icon.png'),
  });

  // Load frontend
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../frontend/dist/index.html'));
  }

  mainWindow.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Create system tray
function createTray() {
  const iconPath = path.join(__dirname, 'assets/tray-icon.png');
  tray = new Tray(iconPath);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show App',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
        } else {
          createWindow();
        }
      },
    },
    {
      label: 'Backend Status',
      click: async () => {
        try {
          const res = await fetch(`${BACKEND_URL}/health`);
          const data = await res.json();
          console.log('Backend health:', data);
        } catch (error) {
          console.error('Backend not responding:', error);
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setToolTip('ADO to GitHub Migration');
  tray.setContextMenu(contextMenu);

  tray.on('click', () => {
    if (mainWindow) {
      mainWindow.show();
    } else {
      createWindow();
    }
  });
}

// Maximum time (ms) to wait for the backend /health endpoint before opening the window anyway
const BACKEND_READY_TIMEOUT_MS = 30000;

// Poll the /health endpoint until the backend is ready or the timeout expires
async function waitForBackend(maxWaitMs = BACKEND_READY_TIMEOUT_MS, intervalMs = 250) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BACKEND_URL}/health`);
      if (res.ok) return true;
    } catch (_) {
      // backend not yet ready — keep polling
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return false;
}

// App lifecycle
app.whenReady().then(async () => {
  // Start backend first
  startBackend();

  // Wait for backend to signal readiness via /health before opening the window
  const ready = await waitForBackend();
  if (!ready) {
    console.warn(`Backend did not become ready within ${BACKEND_READY_TIMEOUT_MS / 1000} seconds; opening window anyway.`);
  }

  createWindow();
  createTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  // Don't quit on macOS when all windows are closed
  if (process.platform !== 'darwin') {
    // Keep running in tray
  }
});

app.on('before-quit', () => {
  app.isQuitting = true;
  if (backendProcess) {
    backendProcess.kill();
  }
});

// IPC handlers
ipcMain.handle('get-backend-url', () => {
  return BACKEND_URL;
});

ipcMain.handle('health-check', async () => {
  try {
    const res = await fetch(`${BACKEND_URL}/health`);
    return await res.json();
  } catch (error) {
    return { status: 'error', message: error.message };
  }
});
