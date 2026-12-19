import type { HistoryEvent } from '../sim/genesis/model.js';
import { drawBeing, px } from './genesis-art.js';

/** A composed illustration of the recorded moment, not a replay using present-day subjects. */
export function drawScene(c: CanvasRenderingContext2D, event: HistoryEvent): void {
  if (!event.scene) return;
  const { actor, target } = event.scene;
  const loss = event.kind === 'death' || event.kind === 'mourning';
  const conflict = ['argument', 'schism', 'breach', 'apostasy', 'refusal', 'rationing'].includes(
    event.kind,
  );
  const strain = ['pressure', 'forecast', 'injury', 'sacrifice'].includes(event.kind);
  const journey = ['departure', 'settled', 'migration', 'separation'].includes(event.kind);
  const p = (x: number, y: number, w: number, h: number, color: string) => px(c, x, y, w, h, color);
  p(0, 0, 240, 112, loss ? '#4b5362' : conflict ? '#8f6558' : strain ? '#8c805c' : '#8ca997');
  p(0, 75, 240, 37, loss ? '#555c64' : '#6e8069');
  p(0, 76, 240, 3, '#d5c9a0');
  if (loss) {
    // A grave belongs to the person who died, not to the living bystander.
    drawBeing(c, actor, 20, 19, 3);
    p(150, 43, 27, 34, '#b4b4ae');
    p(154, 37, 19, 6, '#d2cec2');
    p(161, 46, 5, 18, '#6b6c72');
    p(155, 52, 17, 5, '#6b6c72');
    p(143, 77, 40, 5, '#aaa491');
  } else {
    const x = target ? 21 : 84;
    drawBeing(c, actor, x, 18, 3);
    if (target) drawBeing(c, target, 151, 18, 3);
    if (conflict) {
      p(117, 15, 6, 19, '#f5d080');
      p(111, 30, 18, 6, '#f5d080');
      p(117, 36, 6, 15, '#f5d080');
    } else if (event.kind === 'law' || event.kind === 'council') {
      p(170, 18, 4, 54, '#584c3b');
      p(
        174,
        18,
        33,
        23,
        event.detail === 'reserve' ? '#d5b55b' : event.detail === 'memory' ? '#b398cf' : '#c16d50',
      );
      p(179, 24, 22, 4, '#f4dba2');
      p(179, 31, 14, 4, '#f4dba2');
    } else if (event.kind === 'birth') {
      p(103, 64, 34, 15, '#9c6245');
      p(108, 57, 24, 12, '#f1d6b0');
      p(110, 57, 5, 5, '#d18e66');
    } else if (journey) {
      p(104, 91, 35, 4, '#e3d4aa');
      p(132, 85, 9, 16, '#e3d4aa');
    } else if (strain) {
      p(105, 4, 30, 5, '#e9d9ac');
      p(117, 9, 6, 14, '#e9d9ac');
    } else if (target) {
      p(108, 50, 9, 9, '#e9ae83');
      p(123, 50, 9, 9, '#e9ae83');
      p(113, 53, 14, 12, '#e9ae83');
      p(117, 65, 6, 5, '#e9ae83');
    } else {
      p(118, 5, 4, 13, '#f6e0a7');
      p(113, 10, 14, 4, '#f6e0a7');
    }
  }
}
