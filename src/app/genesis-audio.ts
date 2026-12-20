import type { HistoryEvent } from '../sim/genesis/model.js';

type Cue = readonly number[];
const RELIEF = [523, 659, 784] as const;
const TENSION = [294, 277, 220] as const;
const LOSS = [330, 294, 196] as const;
const ENCOUNTER = [392, 523] as const;
export function momentCue(event: Pick<HistoryEvent, 'kind'>): Cue {
  if (['death', 'mourning'].includes(event.kind)) return LOSS;
  if (['pressure', 'forecast', 'sacrifice', 'refusal', 'argument'].includes(event.kind))
    return TENSION;
  if (['recovery', 'birth', 'reconciliation', 'construction'].includes(event.kind)) return RELIEF;
  return ENCOUNTER;
}

/** Default silence. Create/resume the context only in an explicit user gesture. */
export class MomentAudio {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private active = false;

  async toggle(): Promise<boolean> {
    if (this.active) {
      this.active = false;
      this.gain!.gain.value = 0;
      return false;
    }
    try {
      this.context ??= new AudioContext();
      if (!this.gain) {
        this.gain = this.context.createGain();
        this.gain.connect(this.context.destination);
      }
      await this.context.resume();
      this.gain.gain.value = 0.055;
      this.active = true;
      return true;
    } catch {
      return false;
    }
  }

  play(event: Pick<HistoryEvent, 'kind'>): void {
    const c = this.context,
      master = this.gain;
    if (!this.active || !c || !master || c.state !== 'running') return;
    momentCue(event).forEach((frequency, index) => {
      const oscillator = c.createOscillator();
      const envelope = c.createGain();
      const start = c.currentTime + index * 0.13;
      oscillator.type = 'triangle';
      oscillator.frequency.value = frequency;
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(0.6, start + 0.02);
      envelope.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
      oscillator.connect(envelope);
      envelope.connect(master);
      oscillator.start(start);
      oscillator.stop(start + 0.26);
    });
  }
}
