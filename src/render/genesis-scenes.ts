import type { HistoryEvent } from '../sim/genesis/model.js';
import { drawBeing, px } from './genesis-art.js';
import type { BeingPose } from './genesis-art.js';

/** An historical tableau, composed from the subjects recorded at the time. */
export function drawScene(c: CanvasRenderingContext2D, event: HistoryEvent): void {
  if (!event.scene) return;
  const { actor, target } = event.scene;
  const loss = event.kind === 'death' || event.kind === 'mourning';
  const conflict = ['argument', 'schism', 'breach', 'apostasy', 'refusal', 'rationing'].includes(
    event.kind,
  );
  const strain = ['pressure', 'forecast', 'injury', 'sacrifice'].includes(event.kind);
  const journey = ['departure', 'settled', 'migration', 'separation'].includes(event.kind);
  const aid = ['help', 'sacrifice', 'refusal', 'observer-ration'].includes(event.kind);
  const work = event.kind === 'construction' || event.kind === 'foundation';
  const birth = event.kind === 'birth';
  const memory = event.kind === 'faith' && event.detail === 'remembrance';
  const p = (x: number, y: number, w: number, h: number, color: string) => px(c, x, y, w, h, color);
  p(0, 0, 240, 112, loss ? '#384150' : conflict ? '#95705c' : strain ? '#9b8861' : '#a9bba2');
  p(0, 65, 240, 47, loss ? '#596269' : '#75866d');
  // Framed depth, not a flat backdrop.
  for (const x of [4, 34, 191, 220]) {
    p(x + 7, 19, 5, 47, '#655c4a');
    p(x, 13, 18, 35, loss ? '#535d64' : '#597360');
    p(x + 4, 7, 12, 20, loss ? '#72777a' : '#7d9575');
  }
  p(0, 90, 240, 22, loss ? '#434c54' : '#65755f');
  if (work) {
    // Each work has a recognizable subject instead of an unrelated campfire.
    if (event.detail === 'farm') {
      p(91, 54, 116, 36, '#92744d');
      for (let col = 0; col < 7; col++) {
        p(96 + col * 15, 56, 7, 30, '#5e4a36');
        if (event.kind === 'construction') p(96 + col * 15, 61, 7, 16, '#8da65e');
      }
    } else {
      p(106, 33, 91, 54, '#9e805a');
      p(100, 29, 104, 10, '#5a4e41');
      p(131, 15, 42, 14, '#78614d');
      p(111, 39, 5, 48, '#5a4e41');
      p(186, 39, 5, 48, '#5a4e41');
      if (event.kind === 'construction') {
        p(140, 55, 24, 32, '#4d473b');
        p(118, 45, 15, 12, '#e0bb7b');
        p(170, 45, 12, 12, '#e0bb7b');
      }
    }
  } else if (birth) {
    p(88, 32, 76, 50, '#c3a27c');
    p(83, 27, 86, 12, '#785d4a');
    p(93, 44, 18, 18, '#e8d6a1');
    p(111, 69, 37, 15, '#88654b');
    p(114, 67, 31, 10, '#e3dbc0');
  } else if (event.kind === 'pressure') {
    p(91, 64, 58, 22, '#55483a');
    p(96, 68, 48, 14, '#997f61');
    p(103, 72, 34, 6, '#6c513a');
  } else if (journey) {
    p(0, 77, 240, 6, '#a59b7a');
    p(0, 83, 240, 2, '#b8aa86');
  } else if (loss || memory) {
    p(106, 44, 22, 36, '#9faaa3');
    p(110, 38, 14, 7, '#d7d4c4');
    p(114, 50, 6, 17, '#64716d');
    p(99, 80, 37, 5, '#ccc6b0');
    p(92, 75, 6, 6, '#e5c691');
    p(96, 70, 3, 5, '#c68758');
  } else {
    p(102, 72, 36, 10, '#63574a');
    p(108, 65, 24, 12, '#ac754c');
    p(116, 50, 8, 23, '#edb86c');
    p(119, 44, 4, 23, '#f6dfa2');
  }
  let firstPose: BeingPose | undefined;
  let secondPose: BeingPose | undefined;
  if (loss || memory) {
    firstPose = 'grief';
    secondPose = 'grief';
  } else if (aid) {
    firstPose = event.kind === 'refusal' ? 'calm' : 'offer';
    secondPose = 'hungry';
  } else if (journey) firstPose = 'travel';
  else if (event.kind === 'construction') firstPose = 'work';
  else if (event.kind === 'reconciliation') {
    firstPose = 'offer';
    secondPose = 'calm';
  }
  const x = birth ? 73 : target || loss || memory || work || event.kind === 'pressure' ? 22 : 84;
  if (event.kind === 'death') {
    // Empty ground and one extinguished candle: the deceased is no longer standing.
    p(107, 51, 21, 5, '#d9c4a1');
    p(94, 75, 4, 5, '#a6927b');
    p(95, 71, 2, 4, '#64716d');
  } else drawBeing(c, actor, x, birth ? 24 : 18, 3, 0, firstPose);
  if (target && !loss) drawBeing(c, target, 147, 18, 3, 0, secondPose);
  if (aid) {
    // The ration, rather than an abstract heart/cross, is the object of the decision.
    const foodX = event.kind === 'refusal' ? 66 : 112;
    p(foodX, 81, 15, 8, '#513f34');
    p(foodX + 1, 79, 13, 7, '#e9bc72');
    p(foodX + 6, 77, 4, 3, '#769a5b');
  } else if (event.kind === 'law') {
    p(173, 24, 4, 52, '#584c3b');
    p(
      177,
      24,
      34,
      24,
      event.detail === 'reserve' ? '#d5b55b' : event.detail === 'memory' ? '#b398cf' : '#c16d50',
    );
    p(182, 30, 23, 4, '#f4dba2');
  }
}
