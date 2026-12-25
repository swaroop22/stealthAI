# StealthAI — Visible Meeting, Coding & Technical Companion

A modern desktop/web companion for live collaborative meetings, technical interview practice, and coding sessions.

---

## 🌟 Key Features

1. **Capture Status & Local-Only Mode**
   - Clear on-screen session status indicator (`● CAPTURING AUDIO (VISIBLE)`).
   - The microphone is off at launch. Turning it on, or opening a session, starts captions and (by default) saves an audio recording.
   - The app does not ask for participants' consent. Getting it, where the law requires it, is up to you.
   - Built-in **Local-Only Mode** ensuring zero external cloud transmission.

2. **Real-Time Speech-to-Text (STT)**
   - Browser Web Speech API (`webkitSpeechRecognition`) for continuous microphone captioning.
   - Interim speech token previews and finalized turn-by-turn dialogue cards.
   - Speaker attribution (`Interviewer` vs. `Candidate`).
   - One-click **"Ask Assistant →"** action on any spoken line.

3. **Multimodal Problem Ingestion (Vision / Screen Capture)**
   - Browser `navigator.mediaDevices.getDisplayMedia` window/screen snapshot capture.
   - Clipboard paste (`Cmd + V`) for LeetCode problem descriptions and architecture diagrams.
   - Direct vision AI analysis for algorithms and system diagrams.

4. **Real-Time AI Copilot & Streaming Response**
   - **Coding Mode:** Clarifying questions, optimal time/space complexity, clean TypeScript/Python implementation, edge cases.
   - **STAR Behavioral Mode:** Situation, Task, Action, Result structured storytelling with quantifiable metrics.
   - **System Design Mode:** Requirements, API gateways, distributed caching, and failure modes.
   - **Meeting Notes Mode:** Executive summary, architectural decisions, and assigned action items.
   - Token-by-token streaming animation.
   - Works with Gemini, OpenAI, Claude, Perplexity or any OpenAI-compatible server. Without a key, a few built-in topic templates are shown instead, labelled as such.

5. **Candidate Profile & Context Grounding**
   - Configurable candidate background (tech stack, years of experience, key projects).
   - Injected into prompt context for personalized responses.

6. **Audit & Export**
   - One-click export of transcripts, metadata, and AI solutions to JSON.

7. **Recordings**
   - `npm run dev`, then open `http://localhost:5173/?view=recordings` to play recordings and create transcripts on your Mac. The desktop app also transcribes each recording by itself when it ends.
   - To copy finished recordings into another folder (for example one that Google Drive uploads), create `~/Library/Application Support/stealthai/recording-sync.json` containing `{"folder": "/full/path"}`.
   - The website plays recordings from a Google Drive folder after a read-only Google sign-in. A fork needs its own OAuth client ID in `VITE_GOOGLE_CLIENT_ID`.

---

## 🚀 Running the Application

Requires Node.js 22.12+ or 24+ (`.nvmrc` selects 24, so `nvm install` sets it up).

### 1. Start the Development Server
```bash
npm install
npm run dev
```

Open [http://localhost:5173/](http://localhost:5173/) in Google Chrome or Microsoft Edge.

Add your AI provider's API key in **Settings**. The desktop app encrypts it with the operating system's keychain; the browser version keeps it in `localStorage`. Never put a key in a `VITE_*` variable: Vite copies those into the built files.

### 2. Build for Production (Web)
```bash
npm run build
npm run preview
```

---

## 🖥️ Desktop Application (macOS & Windows via Electron)

StealthAI can be run and packaged as a standalone desktop application.

### Run Desktop App in Development
```bash
npm run electron:dev
```
This concurrently starts the Vite dev server and launches the native Electron window.

### Build Standalone Installers (.dmg / .exe)

#### On macOS (Builds `.dmg` and `.zip`):
```bash
npm run electron:build:mac
```
The output `.dmg` installer will be located in the `release/` folder. Double-click to drag StealthAI into `/Applications`.

#### On Windows (Builds `.exe` installer & portable binary):
```bash
npm run electron:build:win
```
The output `StealthAI Setup <version>.exe` and portable `.exe` will be located in the `release/` folder.

#### Build All:
```bash
npm run electron:dist
```

