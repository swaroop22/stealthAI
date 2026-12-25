export function cancelTranscription(): void;
export function formatTranscript(output: string): string;
export function listUntranscribed(dir: string, activeFile?: string | null, now?: number): string[];
export function recordingPath(dir: string, name: string): string;
export function transcribe(wavPath: string): Promise<string>;
export function transcribeRecording(dir: string, name: string, wav: Uint8Array, run?: (wavPath: string) => Promise<string>): Promise<void>;
