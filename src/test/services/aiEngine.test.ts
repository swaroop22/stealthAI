import { describe, it, expect, vi, afterEach } from 'vitest';
import { AIEngine } from '../../services/aiEngine';
import type { CandidateProfile } from '../../types';

describe('aiEngine service', () => {
  const mockProfile: CandidateProfile = {
    name: 'Alex Morgan',
    targetRole: 'Senior Data Engineer',
    yearsExp: '8+ years',
    primaryLanguages: ['Python', 'SQL', 'PySpark'],
    frameworks: ['Databricks', 'Apache Spark', 'Kafka', 'Snowflake', 'AWS', 'dbt'],
    keyProjects: 'Architected high-scale streaming platform',
    customGuidelines: '',
  };

  describe('normalizeConfig', () => {
    it('returns gemini-3.5-flash-lite default when no config is provided', () => {
      const cfg = AIEngine.normalizeConfig();
      expect(cfg.provider).toBe('gemini');
      expect(cfg.model).toBe('gemini-3.5-flash-lite');
      expect(cfg.apiKey).toBe('');
    });

    it('auto-detects Claude API keys (sk-ant-)', () => {
      const cfg = AIEngine.normalizeConfig('sk-ant-1234567890');
      expect(cfg.provider).toBe('claude');
      expect(cfg.model).toContain('claude');
      expect(cfg.apiKey).toBe('sk-ant-1234567890');
    });

    it('auto-detects OpenAI API keys (sk-)', () => {
      const cfg = AIEngine.normalizeConfig('sk-abcdefghijk');
      expect(cfg.provider).toBe('openai');
      expect(cfg.model).toBe('gpt-4o');
      expect(cfg.apiKey).toBe('sk-abcdefghijk');
    });

    it('auto-detects Perplexity API keys (pplx-)', () => {
      const cfg = AIEngine.normalizeConfig('pplx-abcdefghijk');
      expect(cfg.provider).toBe('perplexity');
      expect(cfg.model).toBe('sonar');
      expect(cfg.apiKey).toBe('pplx-abcdefghijk');
    });

    it('auto-migrates deprecated 404 models (gemini-2.5-flash, gemini-2.0, gemini-1.5, gemini-3.8-flash) to gemini-3.5-flash-lite', () => {
      const cfg25 = AIEngine.normalizeConfig({ provider: 'gemini', apiKey: 'test', model: 'gemini-2.5-flash' });
      expect(cfg25.model).toBe('gemini-3.5-flash-lite');

      const cfg20 = AIEngine.normalizeConfig({ provider: 'gemini', apiKey: 'test', model: 'gemini-2.0-flash' });
      expect(cfg20.model).toBe('gemini-3.5-flash-lite');

      const cfg15 = AIEngine.normalizeConfig({ provider: 'gemini', apiKey: 'test', model: 'gemini-1.5-flash' });
      expect(cfg15.model).toBe('gemini-3.5-flash-lite');

      const cfg38 = AIEngine.normalizeConfig({ provider: 'gemini', apiKey: 'test', model: 'gemini-3.8-flash' });
      expect(cfg38.model).toBe('gemini-3.5-flash-lite');
    });
  });

  describe('regressions found in live testing', () => {
    it("gives the AI the session's attached document", async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 500 }));
      await AIEngine.generateStreamingResponse(
        'When do we launch?', 'coding', mockProfile, null, { provider: 'openai', apiKey: 'test-key-123', model: 'gpt-4o' },
        { onToken: () => {}, onComplete: () => {}, onError: () => {} },
        undefined, { company: 'Acme', documentName: 'notes.txt', documentText: 'Launch date: 5 March' }
      );
      expect(String(fetchMock.mock.calls[0][1]?.body)).toContain('Launch date: 5 March');
    });

    afterEach(() => {
      AIEngine.setLocalOnly(false);
      vi.unstubAllGlobals();
    });
    const callbacks = () => ({ onToken: vi.fn(), onComplete: vi.fn(), onError: vi.fn() });

    it('sends Gemini no thinkingConfig, which some models reject with HTTP 400', async () => {
      const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response('', { status: 400 }));
      vi.stubGlobal('fetch', fetchMock);
      await AIEngine.generateStreamingResponse('Q', 'coding', mockProfile, null, { provider: 'gemini', apiKey: 'test-key-123', model: 'gemini-3.5-flash-lite' }, callbacks());
      expect(fetchMock).toHaveBeenCalled();
      for (const [, init] of fetchMock.mock.calls) expect(String(init.body)).not.toContain('thinking');
    });

    it('says why no AI was used: local-only mode or a missing key', async () => {
      const cb = callbacks();
      await AIEngine.generateStreamingResponse('Q', 'coding', mockProfile, null, '', cb);
      expect(cb.onComplete.mock.calls[0][0]).toContain('No API key is set');

      AIEngine.setLocalOnly(true);
      await AIEngine.generateStreamingResponse('Q', 'coding', mockProfile, null, 'test-key-123', cb);
      expect(cb.onComplete.mock.calls[1][0]).toContain('Local-only mode is on');
    });
  });

  describe('network rules', () => {
    afterEach(() => {
      AIEngine.setLocalOnly(false);
      vi.unstubAllGlobals();
    });

    const run = async (config: any) => {
      const cb = { onToken: vi.fn(), onComplete: vi.fn(), onError: vi.fn() };
      await AIEngine.generateStreamingResponse('How do you escape user input?', 'coding', mockProfile, null, config, cb);
      return cb;
    };

    it.each(['openai', 'claude', 'perplexity', 'gemini'])('reports a %s API failure instead of a canned answer', async (provider) => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('bad key', { status: 401 })));
      const cb = await run({ provider, apiKey: 'test-key-123', model: 'm' });
      expect(cb.onError).toHaveBeenCalledWith(expect.stringContaining('401'));
      expect(cb.onToken).not.toHaveBeenCalled();
      expect(cb.onComplete).not.toHaveBeenCalled();
    });

    it.each(['openai', 'claude', 'perplexity', 'gemini', 'custom_openai'])('local-only sends nothing to %s', async (provider) => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      AIEngine.setLocalOnly(true);
      const config: any = { provider, apiKey: 'test-key-123', model: 'm', baseUrl: 'https://localhost.example.com/v1' };
      const cb = await run(config);
      await AIEngine.transcribeAudio(new Blob(['x']), config);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(cb.onComplete).toHaveBeenCalledWith(expect.stringContaining('no AI model was used'));
    });

    it('local-only still allows a model on localhost', async () => {
      const fetchMock = vi.fn(async (_url: string) => new Response('data: {"choices":[{"delta":{"content":"hi"}}]}\n\n'));
      vi.stubGlobal('fetch', fetchMock);
      AIEngine.setLocalOnly(true);
      const cb = await run({ provider: 'custom_openai', apiKey: 'ollama-key', model: 'm', baseUrl: 'http://localhost:11434/v1' });
      expect(fetchMock.mock.calls[0][0]).toContain('http://localhost:11434');
      expect(cb.onComplete).toHaveBeenCalledWith('hi');
    });

    it("never sends another provider's key to Google for transcription", async () => {
      const fetchMock = vi.fn(async (_url: string) => new Response('', { status: 500 }));
      vi.stubGlobal('fetch', fetchMock);
      await AIEngine.transcribeAudio(new Blob(['x']), { provider: 'openai', apiKey: 'sk-test-123', model: 'm' });
      expect(fetchMock.mock.calls.every(([url]) => !url.includes('googleapis'))).toBe(true);
    });
  });

  describe('streaming', () => {
    afterEach(() => vi.unstubAllGlobals());

    const sse = (...events: object[]) => new Response(events.map((e) => `data: ${JSON.stringify(e)}`).join('\n\n'));
    const snippet: any = { id: '1', dataUrl: 'data:image/jpeg;base64,QUJD', timestamp: '' };
    const run = async (config: any, response: () => Response | Promise<Response>, image: any = null) => {
      const fetchMock = vi.fn(async (_url: string, _init: any) => response());
      vi.stubGlobal('fetch', fetchMock);
      const cb = { onToken: vi.fn(), onComplete: vi.fn(), onError: vi.fn() };
      await AIEngine.generateStreamingResponse('Q', 'coding', mockProfile, image, { apiKey: 'test-key-123', ...config }, cb, 'earlier talk', {
        company: 'Acme', role: 'Dev', jobDescription: 'JD', sessionType: 'Interview', customInstructions: 'Focus'
      });
      return { cb, url: fetchMock.mock.calls[0][0], init: fetchMock.mock.calls[0][1], body: JSON.parse(fetchMock.mock.calls[0][1].body), calls: fetchMock.mock.calls };
    };
    const openAIChunk = (content: string) => ({ choices: [{ delta: { content } }] });

    it.each([
      ['openai', undefined, 'https://api.openai.com/v1/chat/completions'],
      ['perplexity', undefined, 'https://api.perplexity.ai/chat/completions'],
      ['custom_openai', 'https://api.deepseek.com', 'https://api.deepseek.com/v1/chat/completions']
    ])('%s: sends to the right address and joins the tokens', async (provider, baseUrl, expected) => {
      const { cb, url, init, body } = await run({ provider, baseUrl, model: 'm' }, () => sse(openAIChunk('Hel'), openAIChunk('lo')), snippet);
      expect(url).toBe(expected);
      expect(init.headers.Authorization).toBe('Bearer test-key-123');
      expect(body.temperature).toBeGreaterThan(0);
      expect(body.messages[0].content).toContain('Acme');
      expect(JSON.stringify(body.messages[1])).toContain('earlier talk');
      expect(JSON.stringify(body).includes('QUJD')).toBe(provider !== 'perplexity');
      expect(cb.onComplete).toHaveBeenCalledWith('Hello');
    });

    it('omits temperature for OpenAI reasoning models', async () => {
      const { body } = await run({ provider: 'openai', model: 'o3-mini' }, () => sse(openAIChunk('x')));
      expect(body).not.toHaveProperty('temperature');
    });

    it('claude: sends the image and reads text deltas', async () => {
      const { cb, init, body } = await run(
        { provider: 'claude', model: 'm' },
        () => sse({ type: 'message_start' }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hi' } }),
        snippet
      );
      expect(init.headers['x-api-key']).toBe('test-key-123');
      expect(body.messages[0].content[0].source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: 'QUJD' });
      expect(cb.onComplete).toHaveBeenCalledWith('Hi');
    });

    const geminiChunk = (text: string, thought = false) => ({ candidates: [{ content: { parts: [{ text, thought }] } }] });

    it('gemini: keeps the key out of the URL and hides thinking', async () => {
      const { cb, calls, init } = await run({ provider: 'gemini', model: 'gemini-3.5-flash' }, () => sse(geminiChunk('hmm', true), geminiChunk('Answer')));
      expect(calls.every(([url]) => !url.includes('test-key-123'))).toBe(true);
      expect(init.headers['x-goog-api-key']).toBe('test-key-123');
      expect(cb.onComplete).toHaveBeenCalledWith('Answer');
    });

    it('gemini: moves to another model when the first fails', async () => {
      let n = 0;
      const { cb, calls } = await run({ provider: 'gemini', model: 'gemini-3.5-flash' }, () =>
        n++ === 0 ? new Response('', { status: 503 }) : sse(geminiChunk('ok'))
      );
      expect(calls[1][0]).not.toBe(calls[0][0]);
      expect(cb.onComplete).toHaveBeenCalledWith('ok');
    });

    it('gemini: uses the non-streaming endpoint when streams are empty', async () => {
      vi.stubGlobal('fetch', vi.fn());
      const fetchMock = vi.fn(async (url: string) =>
        url.includes('streamGenerateContent') ? new Response('') : Response.json(geminiChunk('plain'))
      );
      vi.stubGlobal('fetch', fetchMock);
      const cb = { onToken: vi.fn(), onComplete: vi.fn(), onError: vi.fn() };
      await AIEngine.generateStreamingResponse('Q', 'coding', mockProfile, null, { provider: 'gemini', apiKey: 'test-key-123', model: 'gemini-3.5-flash' }, cb);
      expect(cb.onComplete).toHaveBeenCalledWith('plain');
    });

    it('reports a stream that contains no text', async () => {
      const { cb } = await run({ provider: 'openai', model: 'm' }, () => sse({}));
      expect(cb.onError).toHaveBeenCalledWith(expect.stringContaining('No text'));
    });

    it('tells the model only what the profile contains', async () => {
      const cb = { onToken: vi.fn(), onComplete: vi.fn(), onError: vi.fn() };
      const fetchMock = vi.fn(async (_url: string, _init: any) => sse(openAIChunk('x')));
      vi.stubGlobal('fetch', fetchMock);
      const blank = { name: '', targetRole: '', yearsExp: '', primaryLanguages: [], frameworks: [], keyProjects: '', customGuidelines: '' };
      await AIEngine.generateStreamingResponse('Q', 'coding', blank, null, { provider: 'openai', apiKey: 'test-key-123', model: 'm' }, cb);
      const system = JSON.parse(fetchMock.mock.calls[0][1].body).messages[0].content;
      expect(system).toContain('(No profile provided)');
      expect(system).not.toMatch(/Snowflake|5\+ years/);
    });

    it('transcribes with Gemini, and with Whisper for OpenAI', async () => {
      vi.stubGlobal('fetch', vi.fn(async (url: string) =>
        url.includes('googleapis') ? Response.json(geminiChunk(' hello ')) : Response.json({ text: 'whisper text' })
      ));
      const audio = new Blob(['x'], { type: 'audio/webm' });
      expect(await AIEngine.transcribeAudio(audio, { provider: 'gemini', apiKey: 'test-key-123', model: 'm' })).toBe('hello');
      expect(await AIEngine.transcribeAudio(audio, { provider: 'openai', apiKey: 'test-key-123', model: 'm' })).toBe('whisper text');
    });
  });
});
