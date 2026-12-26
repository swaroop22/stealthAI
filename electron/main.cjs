const { app, BrowserWindow, session, desktopCapturer, ipcMain, shell, globalShortcut, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');

// Pass Google API Key if provided via environment
if (process.env.GOOGLE_API_KEY) {
  app.commandLine.appendSwitch('google-api-key', process.env.GOOGLE_API_KEY);
}
app.commandLine.appendSwitch('enable-speech-dispatcher');

const isDev = !app.isPackaged || process.argv.includes('--dev') || process.env.NODE_ENV === 'development';

// Register custom protocols for desktop deep linking
if (process.defaultApp) {
  // macOS registers the app's bundle ID, which every project's development Electron shares,
  // so links would open whichever copy it finds first. Only the installed app registers there.
  if (process.platform !== 'darwin' && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('stealthai', process.execPath, [path.resolve(process.argv[1])]);
    app.setAsDefaultProtocolClient('parakeetai', process.execPath, [path.resolve(process.argv[1])]);
  }
} else {
  app.setAsDefaultProtocolClient('stealthai');
  app.setAsDefaultProtocolClient('parakeetai');
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

let mainWindow = null;
let pendingDeepLinkUrl = null;
let pageReadyForLinks = false;

function handleDeepLink(url) {
  if (!url) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
    if (process.platform === 'darwin') app.focus({ steal: true });
  }
  pendingDeepLinkUrl = url;
  sendPendingDeepLink();
}

// A link that starts the app arrives before the page can receive it, so it waits here
function sendPendingDeepLink() {
  if (!pendingDeepLinkUrl || !pageReadyForLinks || !mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('deep-link-url', pendingDeepLinkUrl);
  pendingDeepLinkUrl = null;
}

ipcMain.on('deep-link-ready', () => {
  pageReadyForLinks = true;
  sendPendingDeepLink();
});

app.on('open-url', (event, url) => {
  event.preventDefault();
  handleDeepLink(url);
});

function createWindow() {
  pageReadyForLinks = false;
  mainWindow = new BrowserWindow({
    width: 920,
    height: 520,
    minWidth: 500,
    minHeight: 80,
    title: 'StealthAI',
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    alwaysOnTop: true,
    resizable: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  // Keep window floating on top of all windows & full-screen apps
  mainWindow.setAlwaysOnTop(true, 'floating', 1);
  if (mainWindow.setVisibleOnAllWorkspaces) {
    mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  // 1. Content Protection (Screen Share Invisibility):
  // Makes this window 100% invisible to screen sharing (Zoom, Google Meet, Microsoft Teams, Discord, etc.)
  // and screen recording software. Only the user looking at the physical screen can see it.
  mainWindow.setContentProtection(true);

  // Display capture handler for navigator.mediaDevices.getDisplayMedia
  if (session.defaultSession.setDisplayMediaRequestHandler) {
    session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
      desktopCapturer
        .getSources({ types: ['screen', 'window'] })
        .then((sources) => {
          if (sources.length > 0) {
            callback({ video: sources[0] });
          } else {
            callback({});
          }
        })
        .catch((err) => {
          console.error('DisplayMedia handler error:', err);
          callback({});
        });
    });
  }

  // Grant permissions for audio and screen recording
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const allowedPermissions = ['media', 'display-capture', 'notifications', 'audioCapture', 'screen'];
    if (allowedPermissions.includes(permission)) {
      return callback(true);
    }
    callback(false);
  });

  if (session.defaultSession.setPermissionCheckHandler) {
    session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
      const allowedPermissions = ['media', 'display-capture', 'notifications', 'audioCapture', 'screen'];
      return allowedPermissions.includes(permission);
    });
  }

  mainWindow.webContents.on('did-start-loading', () => {
    pageReadyForLinks = false;
  });

  // Open external links in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
    if (process.platform === 'darwin') {
      app.focus({ steal: true });
    }
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    stopSpeechProcess();
    finalizeActiveRecording();
    mainWindow = null;
  });
}

// IPC handlers for window control
ipcMain.on('close-window', () => {
  if (mainWindow) mainWindow.close();
});

ipcMain.on('minimize-window', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('hide-window', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.hide();
    if (process.platform === 'darwin' && app.dock) app.dock.hide();
  }
});

ipcMain.on('toggle-window', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible()) {
    mainWindow.hide();
    if (process.platform === 'darwin' && app.dock) app.dock.hide();
  } else {
    if (process.platform === 'darwin' && app.dock) app.dock.show();
    mainWindow.show();
    mainWindow.focus();
    if (process.platform === 'darwin') app.focus({ steal: true });
  }
});

ipcMain.on('resize-window', (e, { width, height }) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setSize(width, height);
  }
});

// The API key is encrypted with the OS keychain; the rest of the config is plain JSON.
function getConfigPath() {
  return path.join(app.getPath('userData'), 'stealthai_config.json');
}

// Older versions also wrote the key unencrypted here
const legacyConfigPath = path.join(__dirname, '../.stealthai_config.json');

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

/** Returns false, writing nothing, when the OS cannot encrypt the key. */
function writePersistentConfig(config) {
  if (!config || typeof config !== 'object') return false;
  try {
    const { apiKey, ...rest } = config;
    if (apiKey) {
      if (!safeStorage.isEncryptionAvailable()) return false;
      // On Linux without a keyring, "encryption" uses a hardcoded password
      if (safeStorage.getSelectedStorageBackend?.() === 'basic_text') return false;
      rest.encryptedApiKey = safeStorage.encryptString(apiKey).toString('base64');
    }
    fs.writeFileSync(getConfigPath(), JSON.stringify(rest, null, 2), { encoding: 'utf8', mode: 0o600 });
    return true;
  } catch (err) {
    console.error('Could not save config:', err.message);
    return false;
  }
}

function readPersistentConfig() {
  const saved = readJson(getConfigPath());
  if (saved?.encryptedApiKey) {
    try {
      const { encryptedApiKey, ...rest } = saved;
      return { ...rest, apiKey: safeStorage.decryptString(Buffer.from(encryptedApiKey, 'base64')) };
    } catch (err) {
      console.error('Could not decrypt the saved API key:', err.message);
      return null;
    }
  }

  // Migrate a key saved unencrypted by an older version
  const legacy = readJson(legacyConfigPath);
  const plain = legacy?.apiKey ? legacy : saved?.apiKey ? saved : null;
  if (!plain) return saved;
  // Remove the unencrypted copy only once the encrypted one reads back correctly
  if (writePersistentConfig(plain) && readPersistentConfig()?.apiKey === plain.apiKey) {
    fs.rmSync(legacyConfigPath, { force: true });
  }
  return plain;
}

ipcMain.handle('get-stored-config', () => readPersistentConfig());

ipcMain.handle('save-stored-config', (_event, config) => writePersistentConfig(config));

// SESSION AUDIO RECORDING TO COMPUTER (Documents/StealthAI_Recordings)
function getRecordingsDirectory() {
  let docPath;
  try {
    docPath = app.getPath('documents');
  } catch (e) {
    docPath = app.getPath('userData');
  }
  const recDir = path.join(docPath, 'StealthAI_Recordings');
  if (!fs.existsSync(recDir)) {
    try {
      fs.mkdirSync(recDir, { recursive: true });
    } catch (err) {
      console.warn('Failed to create recordings directory:', err);
    }
  }
  return recDir;
}

const { syncRecordings } = require('./recordingSync.cjs');
const { cancelTranscription, listUntranscribed, recordingPath, transcribeRecording } = require('./transcripts.cjs');

let activeRecordingFilePath = null;
let activeRecordingFileStream = null;

// Runs in the background; a slow or missing sync folder never holds up recording
function copyFinishedRecordings() {
  const active = activeRecordingFilePath ? path.basename(activeRecordingFilePath) : null;
  void syncRecordings(getRecordingsDirectory(), active);
}

function finalizeActiveRecording() {
  if (activeRecordingFileStream) {
    const stream = activeRecordingFileStream;
    activeRecordingFileStream = null;
    activeRecordingFilePath = null;
    stream.end();
  }
}

ipcMain.handle('start-session-recording', (_e, { fileName }) => {
  try {
    finalizeActiveRecording();
    const recDir = getRecordingsDirectory();
    const cleanDate = new Date().toISOString().replace(/[:.]/g, '-');
    const finalName = fileName || `StealthAI_Session_${cleanDate}.webm`;
    activeRecordingFilePath = path.join(recDir, finalName);
    const stream = fs.createWriteStream(activeRecordingFilePath, { flags: 'w' });
    // Without a listener, a failed write (e.g. disk full) would crash the app
    stream.on('error', (err) => {
      console.error('Recording write failed:', err);
      if (activeRecordingFileStream === stream) {
        activeRecordingFileStream = null;
        activeRecordingFilePath = null;
      }
    });
    activeRecordingFileStream = stream;
    return { success: true, filePath: activeRecordingFilePath, dir: recDir };
  } catch (err) {
    console.error('Error starting session recording:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.on('append-recording-chunk', (_e, chunkBuffer) => {
  if (activeRecordingFileStream && chunkBuffer) {
    try {
      activeRecordingFileStream.write(Buffer.from(chunkBuffer));
    } catch (err) {
      console.warn('Failed to write recording chunk:', err);
    }
  }
});

ipcMain.handle('finish-session-recording', () => {
  return new Promise((resolve) => {
    if (activeRecordingFileStream) {
      // Clear the reference first so no chunk can be written after end()
      const stream = activeRecordingFileStream;
      const savedPath = activeRecordingFilePath;
      activeRecordingFileStream = null;
      activeRecordingFilePath = null;
      stream.end((err) => {
        resolve(err ? { success: false, error: err.message } : { success: true, filePath: savedPath });
        copyFinishedRecordings();
      });
    } else {
      resolve({ success: true, filePath: null });
    }
  });
});

ipcMain.handle('list-untranscribed', () =>
  listUntranscribed(getRecordingsDirectory(), activeRecordingFilePath && path.basename(activeRecordingFilePath))
);

ipcMain.handle('read-recording', async (_e, name) => {
  const data = await fs.promises.readFile(recordingPath(getRecordingsDirectory(), name));
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
});

ipcMain.handle('transcribe-recording', async (_e, name, wav) => {
  await transcribeRecording(getRecordingsDirectory(), name, new Uint8Array(wav));
  copyFinishedRecordings();
});

ipcMain.handle('open-recordings-folder', () => {
  const recDir = getRecordingsDirectory();
  shell.openPath(recDir);
  return recDir;
});

ipcMain.handle('get-recordings-folder', () => {
  return getRecordingsDirectory();
});

// IPC handler to list screen/window sources if needed by renderer
ipcMain.handle('get-screen-sources', async () => {
  try {
    const sources = await desktopCapturer.getSources({
      types: ['window', 'screen'],
      thumbnailSize: { width: 320, height: 180 },
    });
    return sources.map((s) => ({
      id: s.id,
      name: s.name,
      thumbnail: s.thumbnail.toDataURL(),
    }));
  } catch (err) {
    console.error('Failed to get sources:', err);
    return [];
  }
});

// NATIVE REAL-TIME MACOS SPEECH RECOGNITION (SFSpeechRecognizer)
const { spawn } = require('child_process');
const readline = require('readline');

let speechProcess = null;
let isIntentionalStop = false;
let speechLocalOnly = false;

function stopSpeechProcess() {
  // Set even with no live process, so a pending auto-respawn is cancelled too
  isIntentionalStop = true;
  if (speechProcess) {
    try {
      speechProcess.stdin.write('stop\n');
    } catch (e) {}
    try {
      speechProcess.kill('SIGTERM');
    } catch (e) {}
    speechProcess = null;
  }
}

function startSpeechProcess() {
  if (speechProcess && !speechProcess.killed) {
    return;
  }
  isIntentionalStop = false;

  let binPath = null;
  if (app.isPackaged) {
    const packagedCandidates = [
      path.join(process.resourcesPath, 'app.asar.unpacked', 'electron', 'stealth_speech_helper'),
      path.join(process.resourcesPath, 'electron', 'stealth_speech_helper'),
      path.join(path.dirname(process.execPath), 'stealth_speech_helper'),
      path.join(path.dirname(process.execPath), '..', 'Resources', 'electron', 'stealth_speech_helper')
    ];
    binPath = packagedCandidates.find((p) => fs.existsSync(p));
  } else {
    binPath = path.join(__dirname, 'stealth_speech_helper');
  }

  if (!binPath || !fs.existsSync(binPath)) {
    console.warn('Native speech helper binary not found. BinPath was:', binPath);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('native-speech-event', {
        type: 'error',
        message: 'Speech helper binary not found.'
      });
    }
    return;
  }

  try {
    const helperArgs = speechLocalOnly ? ['--on-device-only'] : [];
    // A plain spawn can pick the helper's Intel half (for example when launched from an Intel Node),
    // and Apple's audio code crashes there under Rosetta. Ask for the native half explicitly.
    const isAppleSilicon = process.arch === 'arm64' || app.runningUnderARM64Translation;
    const [command, args] = isAppleSilicon ? ['/usr/bin/arch', ['-arm64', binPath, ...helperArgs]] : [binPath, helperArgs];
    const child = spawn(command, args, {
      stdio: ['pipe', 'pipe', 'pipe']
    });
    speechProcess = child;

    speechProcess.on('error', (err) => {
      console.error('Speech process error:', err);
      if (speechProcess !== child) return;
      speechProcess = null;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('native-speech-event', { type: 'error', message: err.message });
      }
    });

    const rl = readline.createInterface({
      input: speechProcess.stdout,
      terminal: false
    });

    rl.on('line', (line) => {
      try {
        const data = JSON.parse(line.trim());
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('native-speech-event', data);
        }
      } catch (e) {}
    });

    speechProcess.stderr.on('data', (err) => {
      console.warn('Native speech helper stderr:', err.toString());
    });

    speechProcess.on('exit', (code, signal) => {
      // An old helper exiting must not affect the one that replaced it
      if (speechProcess !== child) return;
      speechProcess = null;
      if (!isIntentionalStop) {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('native-speech-event', { type: 'stopped', code, signal });
        }
        // Auto-respawn helper after unexpected exit if listening should remain active
        setTimeout(() => {
          if (!isIntentionalStop && !speechProcess && mainWindow && !mainWindow.isDestroyed()) {
            console.log('Auto-respawning native speech helper...');
            startSpeechProcess();
          }
        }, 800);
      }
    });
  } catch (err) {
    console.error('Failed to spawn speech helper:', err);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('native-speech-event', { type: 'error', message: err.message });
    }
  }
}

ipcMain.on('start-native-speech', (_event, options) => {
  speechLocalOnly = Boolean(options?.localOnly);
  cancelTranscription();
  startSpeechProcess();
});

ipcMain.on('stop-native-speech', () => {
  stopSpeechProcess();
});

app.whenReady().then(() => {
  createWindow();
  // Picks up a recording that was still open when the app last quit
  copyFinishedRecordings();

  // Register Global Panic Shortcuts (works system-wide from any app on macOS)
  // Press ⌘ + \ or ⌘ + Shift + H to instantly hide or reveal StealthAI
  try {
    const toggleAppVisibility = () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isVisible()) {
        mainWindow.hide();
        if (process.platform === 'darwin' && app.dock) app.dock.hide();
      } else {
        if (process.platform === 'darwin' && app.dock) app.dock.show();
        mainWindow.show();
        mainWindow.focus();
        if (process.platform === 'darwin') app.focus({ steal: true });
      }
    };

    globalShortcut.register('CommandOrControl+\\', toggleAppVisibility);
    globalShortcut.register('CommandOrControl+Shift+H', toggleAppVisibility);
  } catch (err) {
    console.warn('Failed to register global shortcut:', err);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on('second-instance', (_event, commandLine) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
      if (process.platform === 'darwin') app.focus({ steal: true });
      if (Array.isArray(commandLine)) {
        const urlArg = commandLine.find(
          (arg) => typeof arg === 'string' && (arg.startsWith('stealthai://') || arg.startsWith('parakeetai://'))
        );
        if (urlArg) {
          handleDeepLink(urlArg);
        }
      }
    } else {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('will-quit', () => {
  try {
    globalShortcut.unregisterAll();
  } catch (e) {}
  stopSpeechProcess();
  finalizeActiveRecording();
});

app.on('before-quit', () => {
  cancelTranscription();
  stopSpeechProcess();
  finalizeActiveRecording();
});
