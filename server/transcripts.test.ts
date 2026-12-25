import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const { formatTranscript, listUntranscribed, recordingPath, transcribeRecording } = createRequire(
  path.join(process.cwd(), 'package.json')
)('./electron/transcripts.cjs')

describe('automatic transcripts', () => {
  let dir: string
  const name = (time: string) => `StealthAI_Session_2026-12-25_${time}.webm`
  const write = (file: string, text = 'x') => fs.writeFileSync(path.join(dir, file), text)
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'transcripts-test-'))
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('formats times', () => {
    expect(formatTranscript('{"start":65.2,"text":"Hi"}\n{"start":3661,"text":"Bye"}\n')).toBe('[1:05] Hi\n[1:01:01] Bye\n')
  })

  it.runIf(process.platform === 'darwin')('lists only recent, finished recordings without a transcript', () => {
    write(name('10-00-00'))
    write(name('11-00-00'))
    write(name('11-00-00').replace('.webm', '_transcript.txt'))
    write(name('12-00-00'))
    write(name('13-00-00'))
    write(name('14-00-00'), '')
    write('notes.webm')
    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000)
    fs.utimesSync(path.join(dir, name('10-00-00')), old, old)
    expect(listUntranscribed(dir, name('13-00-00'))).toEqual([name('12-00-00')])
  })

  it('saves the transcript, notes silence, and never replaces one', async () => {
    const run = (text: string) => async () => text
    const saved = (time: string) => fs.readFileSync(path.join(dir, name(time).replace('.webm', '_transcript.txt')), 'utf8')
    await transcribeRecording(dir, name('10-00-00'), new Uint8Array([1]), run('[0:01] Hi\n'))
    await transcribeRecording(dir, name('11-00-00'), new Uint8Array([1]), run(''))
    await expect(transcribeRecording(dir, name('10-00-00'), new Uint8Array([1]), run('new'))).rejects.toThrow()
    expect(saved('10-00-00')).toBe('[0:01] Hi\n')
    expect(saved('11-00-00')).toBe('[0:00] (No speech found)\n')
  })

  it('refuses names that are not recordings', () => {
    expect(() => recordingPath(dir, '../secret.webm')).toThrow()
    expect(() => recordingPath(dir, 'StealthAI_Session_x/../../a.webm')).toThrow()
  })
})
