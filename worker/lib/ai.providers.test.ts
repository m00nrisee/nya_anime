import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../env';
import { askAI } from './ai';

const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const gemini = (text: string) => response({ candidates: [{ content: { parts: [{ text }] } }] });
const envWith = (extra: Partial<Env> = {}) => ({
  AI: { run: vi.fn().mockResolvedValue({ response: 'workers' }) }, ...extra,
} as unknown as Env);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AI provider fallback', () => {
  it('uses the new Gemini default', async () => {
    const fetchMock = vi.fn().mockResolvedValue(gemini('gemini'));
    vi.stubGlobal('fetch', fetchMock);
    const env = envWith({ GEMINI_API_KEY: 'test-only' });
    expect(await askAI(env, 'system', 'user')).toBe('gemini');
    expect(fetchMock.mock.calls[0][0]).toContain('/models/gemini-3.5-flash-lite:generateContent');
    expect(env.AI.run).not.toHaveBeenCalled();
  });

  it('preserves a configured Gemini model', async () => {
    const fetchMock = vi.fn().mockResolvedValue(gemini('gemini'));
    vi.stubGlobal('fetch', fetchMock);
    await askAI(envWith({ GEMINI_API_KEY: 'test-only', GEMINI_MODEL: 'custom-model' }), 's', 'u');
    expect(fetchMock.mock.calls[0][0]).toContain('/models/custom-model:generateContent');
  });

  it('falls back from Claude to Gemini', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({}, 503)).mockResolvedValueOnce(gemini('gemini'));
    vi.stubGlobal('fetch', fetchMock);
    const env = envWith({ ANTHROPIC_API_KEY: 'test-only', GEMINI_API_KEY: 'test-only' });
    expect(await askAI(env, 's', 'u')).toBe('gemini');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(env.AI.run).not.toHaveBeenCalled();
  });

  it('falls back to Workers AI after both external providers fail', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({}, 401)).mockRejectedValueOnce(new Error('network')));
    const env = envWith({ ANTHROPIC_API_KEY: 'test-only', GEMINI_API_KEY: 'test-only' });
    expect(await askAI(env, 's', 'u')).toBe('workers');
    expect(env.AI.run).toHaveBeenCalledTimes(1);
  });

  it('rejects blank output and uses the next provider', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(gemini('  ')));
    expect(await askAI(envWith({ GEMINI_API_KEY: 'test-only' }), 's', 'u')).toBe('workers');
  });

  it('uses Workers AI directly without external keys', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await askAI(envWith(), 's', 'u')).toBe('workers');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports exhaustion without leaking provider error contents', async () => {
    const env = envWith();
    vi.mocked(env.AI.run).mockRejectedValue(new Error('private provider details'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(askAI(env, 's', 'u')).rejects.toThrow('AI providers unavailable');
    expect(warn).toHaveBeenCalledWith('AI provider failed: Workers AI');
  });
});
