const SAMPLE_RATE = 16000;

/** 16-bit mono WAV, the format speech recognizers expect. */
export function encodeWav(samples: Float32Array, sampleRate = SAMPLE_RATE): Blob {
  const header = new DataView(new ArrayBuffer(44));
  const ascii = (offset: number, text: string) => [...text].forEach((c, i) => header.setUint8(offset + i, c.charCodeAt(0)));
  const dataBytes = samples.length * 2;
  ascii(0, "RIFF");
  header.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVEfmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true); // PCM
  header.setUint16(22, 1, true); // mono
  header.setUint32(24, sampleRate, true);
  header.setUint32(28, sampleRate * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  ascii(36, "data");
  header.setUint32(40, dataBytes, true);

  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) pcm[i] = Math.max(-1, Math.min(1, samples[i])) * 32767;
  return new Blob([header.buffer as ArrayBuffer, pcm.buffer], { type: "audio/wav" });
}

/** Decodes any audio the browser can play. */
export async function decodeToWav(audio: ArrayBuffer): Promise<Blob> {
  // Decoding in a 16 kHz context resamples too, which keeps long recordings small in memory
  const decoded = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(audio);
  return encodeWav(decoded.getChannelData(0));
}
