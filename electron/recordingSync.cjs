// Copies recordings and transcripts into a second folder, such as one that Google Drive uploads.
// The originals stay where they are, and nothing is ever deleted from either folder.
const fs = require('fs');
const os = require('os');
const path = require('path');

// {"folder": "/path/to/copy/into"}. Without this file, nothing is copied.
const CONFIG_PATH = path.join(os.homedir(), 'Library', 'Application Support', 'stealthai', 'recording-sync.json');
const OWN_FILE = /^StealthAI_Session_.+(\.webm|_transcript\.(md|txt))$/;
const STILL_WRITING_MS = 15000;

function readSyncFolder(configPath = CONFIG_PATH) {
  try {
    const { folder } = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    return typeof folder === 'string' && path.isAbsolute(folder) ? folder : null;
  } catch {
    return null;
  }
}

async function copyMissing(source, target, activeFile) {
  // Never create the folder: if it is gone, Drive is signed out or the folder was moved
  if (!fs.existsSync(source) || !fs.existsSync(target)) return [];
  const copied = [];
  for (const name of await fs.promises.readdir(source)) {
    if (!OWN_FILE.test(name) || name === activeFile) continue;
    const from = path.join(source, name);
    const to = path.join(target, name);
    const stat = await fs.promises.stat(from);
    const existing = await fs.promises.stat(to).catch(() => null);
    if (name.endsWith('.webm')) {
      // Another process may be recording: wait for the file to settle, unless the caller knows what is active
      if (activeFile === undefined && Date.now() - stat.mtimeMs < STILL_WRITING_MS) continue;
      if (existing && existing.size === stat.size) continue;
    } else if (existing) {
      continue; // The copy may have been edited
    }
    await fs.promises.copyFile(from, to);
    await fs.promises.utimes(to, stat.atime, stat.mtime); // The page works out the length from this
    copied.push(name);
  }
  return copied;
}

let queue = Promise.resolve([]);

/** activeFile: the recording being written now, null when there is none, or undefined when unknown. */
function syncRecordings(source, activeFile, target = readSyncFolder()) {
  if (!target) return Promise.resolve([]);
  queue = queue
    .then(() => copyMissing(source, target, activeFile))
    .catch((err) => {
      console.warn('Could not copy recordings to the sync folder:', err.message);
      return [];
    });
  return queue;
}

module.exports = { syncRecordings, readSyncFolder };
