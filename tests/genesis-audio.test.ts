import { expect, it, vi } from 'vitest';
import { MomentAudio, momentCue } from '../src/app/genesis-audio.js';

it('uses original different motifs for relief, tension, death and ordinary encounters', () => {
  expect(
    new Set(
      (['birth', 'sacrifice', 'death', 'bond'] as const).map((kind) =>
        momentCue({ kind }).join(','),
      ),
    ).size,
  ).toBe(4);
});

it('does not acquire audio until enabled, and plays only while enabled', async () => {
  const start = vi.fn(),
    stop = vi.fn();
  const parameter = {
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  };
  const connect = vi.fn();
  const resume = vi.fn();
  class Context {
    currentTime = 0;
    state = 'running';
    destination = {};
    resume = resume;
    createGain() {
      return { gain: parameter, connect };
    }
    createOscillator() {
      return { frequency: { value: 0 }, connect, start, stop };
    }
  }
  vi.stubGlobal('AudioContext', Context);
  try {
    const audio = new MomentAudio();
    audio.play({ kind: 'birth' });
    expect(resume).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    expect(await audio.toggle()).toBe(true);
    expect(resume).toHaveBeenCalledOnce();
    audio.play({ kind: 'birth' });
    expect(start).toHaveBeenCalledTimes(3);
    expect(stop).toHaveBeenCalledTimes(3);
    expect(await audio.toggle()).toBe(false);
    audio.play({ kind: 'bond' });
    expect(start).toHaveBeenCalledTimes(3);
    vi.stubGlobal('AudioContext', undefined);
    expect(await new MomentAudio().toggle()).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
