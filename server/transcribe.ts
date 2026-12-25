import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const ROOT = path.resolve(import.meta.dirname, '..')
const SOURCE = path.join(ROOT, 'server', 'transcribe.m')
const CACHE = path.join(ROOT, 'node_modules', '.cache', 'stealthai')

/** Compiles the transcriber the first time it is needed, and again when its source changes. */
async function buildTranscriber(): Promise<string> {
  const hash = createHash('sha256').update(fs.readFileSync(SOURCE)).digest('hex').slice(0, 12)
  const binary = path.join(CACHE, `transcribe-${hash}`)
  if (fs.existsSync(binary)) return binary
  fs.mkdirSync(CACHE, { recursive: true })
  const partial = `${binary}.partial`
  const frameworks = ['Foundation', 'AVFoundation', 'Speech'].flatMap((name) => ['-framework', name])
  const plist = `-Wl,-sectcreate,__TEXT,__info_plist,${path.join(ROOT, 'electron', 'helper-Info.plist')}`
  try {
    await run('clang', ['-arch', 'arm64', '-arch', 'x86_64', '-O2', '-fobjc-arc', ...frameworks, plist, SOURCE, '-o', partial])
    await run('codesign', ['--force', '--sign', '-', partial])
  } catch {
    throw new Error('Could not build the transcriber. Install Apple\'s command line tools with: xcode-select --install')
  }
  fs.renameSync(partial, binary)
  return binary
}

const clock = (seconds: number) => {
  const total = Math.floor(seconds)
  const hours = Math.floor(total / 3600)
  const pad = (n: number) => String(n).padStart(2, '0')
  const minutes = Math.floor((total % 3600) / 60)
  return hours ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`
}

/** Turns the transcriber's JSON lines into "[1:05] text" lines. */
export function formatTranscript(output: string): string {
  return output
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { start: number; text: string })
    .map(({ start, text }) => `[${clock(start)}] ${text}\n`)
    .join('')
}

/** Transcribes a WAV file on this Mac. Returns an empty string when there is no speech. */
export async function transcribe(wavPath: string): Promise<string> {
  if (process.platform !== 'darwin') throw new Error('Transcribing recordings needs macOS.')
  const binary = await buildTranscriber()
  // An Intel Node would otherwise start the Intel half, where Apple's audio code can crash
  const isAppleSilicon = os.cpus()[0]?.model.includes('Apple')
  const [command, args] = isAppleSilicon ? ['/usr/bin/arch', ['-arm64', binary, wavPath]] : [binary, [wavPath]]
  try {
    const { stdout } = await run(command as string, args as string[], { maxBuffer: 64 * 1024 * 1024 })
    return formatTranscript(stdout)
  } catch (error: any) {
    throw new Error(error?.stderr?.trim() || 'The transcriber stopped unexpectedly.')
  }
}
