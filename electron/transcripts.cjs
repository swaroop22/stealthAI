// Turns recordings into "<recording>_transcript.txt" files on this Mac. Nothing is uploaded.
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const RECORDING = /^StealthAI_Session_(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)\.webm$/;
// Unfinished transcripts are picked up again later, but old recordings are left alone
const RECENT_MS = 7 * 24 * 60 * 60 * 1000;
const NO_SPEECH = '[0:00] (No speech found)\n';

function clock(seconds) {
  const total = Math.floor(seconds);
  const pad = (n) => String(n).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
}

/** Turns the transcriber's JSON lines into "[1:05] text" lines. */
function formatTranscript(output) {
  return output
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .map(({ start, text }) => `[${clock(start)}] ${text}\n`)
    .join('');
}

let running = null;

/** Transcribes a WAV file. Returns an empty string when there is no speech. */
function transcribe(wavPath) {
  if (process.platform !== 'darwin') return Promise.reject(new Error('Transcribing recordings needs macOS.'));
  const binary = path.join(__dirname, 'stealth_transcriber').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  // An Intel Node or Electron would otherwise start the Intel half, where Apple's audio code can crash
  const isAppleSilicon = (os.cpus()[0]?.model ?? '').includes('Apple');
  const [command, args] = isAppleSilicon ? ['/usr/bin/arch', ['-arm64', binary, wavPath]] : [binary, [wavPath]];
  return new Promise((resolve, reject) => {
    const child = execFile(command, args, { maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (running === child) running = null;
      if (error) reject(new Error(stderr.trim() || 'The transcriber stopped unexpectedly.'));
      else resolve(formatTranscript(stdout));
    });
    running = child;
  });
}

/** Live captions and quitting come first; the recording stays on the list for next time. */
function cancelTranscription() {
  running?.kill();
}

/** Recent recordings that still need a transcript, newest first. */
function listUntranscribed(dir, activeFile, now = Date.now()) {
  if (process.platform !== 'darwin' || !fs.existsSync(dir)) return [];
  const names = new Set(fs.readdirSync(dir));
  return [...names]
    .filter((name) => {
      if (!RECORDING.test(name) || name === activeFile) return false;
      const base = name.slice(0, -'.webm'.length);
      if (names.has(`${base}_transcript.txt`) || names.has(`${base}_transcript.md`)) return false;
      const stat = fs.statSync(path.join(dir, name));
      return stat.size > 0 && now - stat.mtimeMs < RECENT_MS;
    })
    .sort()
    .reverse();
}

/** Only the app's own recordings, by exact name: this also rules out path traversal. */
function recordingPath(dir, name) {
  if (typeof name !== 'string' || !RECORDING.test(name)) throw new Error('Not a recording.');
  return path.join(dir, name);
}

/** Saves the transcript of a recording, given a WAV copy of it. */
async function transcribeRecording(dir, name, wav, run = transcribe) {
  const target = recordingPath(dir, name).replace(/\.webm$/, '_transcript.txt');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stealthai-'));
  try {
    const wavPath = path.join(tempDir, 'audio.wav');
    await fs.promises.writeFile(wavPath, Buffer.from(wav));
    const text = await run(wavPath);
    // wx: never replace a transcript that already exists
    await fs.promises.writeFile(target, text || NO_SPEECH, { flag: 'wx' });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

module.exports = { cancelTranscription, formatTranscript, listUntranscribed, recordingPath, transcribe, transcribeRecording };
