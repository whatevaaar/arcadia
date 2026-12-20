import type { HistoryEvent } from '../sim/genesis/model.js';
import { drawBeing, px } from './genesis-art.js';
import type { BeingPose } from './genesis-art.js';

type Paint = (x: number, y: number, w: number, h: number, color: string) => void;

function woodland(p: Paint, sky: string, soil: string, foliage: string): void {
  p(0, 0, 240, 112, sky);
  p(0, 39, 240, 26, '#879785');
  for (let x = 0; x < 240; x += 24) {
    p(x, 32 + (x % 11), 29, 35, '#738775');
    p(x + 5, 24 + (x % 9), 18, 15, '#94a58b');
  }
  p(0, 63, 240, 49, soil);
  for (const x of [0, 27, 196, 221]) {
    p(x + 8, 21, 6, 57, '#655c4a');
    p(x, 18, 22, 31, foliage);
    p(x + 4, 9, 14, 22, '#98a581');
    p(x, 25, 4, 14, '#4e6555');
  }
  p(0, 92, 240, 20, '#5d6c59');
  for (let x = 8; x < 240; x += 21) {
    p(x, 96 + (x % 11), 5, 2, '#84916e');
    p(x + 8, 107, 3, 2, '#a1ad82');
  }
}
function night(p: Paint): void {
  p(0, 0, 240, 112, '#30394d');
  p(0, 34, 240, 14, '#485568');
  p(0, 48, 240, 23, '#55616c');
  p(185, 10, 13, 13, '#ccc5ae');
  for (const [x, y] of [
    [16, 11],
    [42, 21],
    [89, 8],
    [143, 19],
    [219, 26],
  ] as const)
    p(x, y, 2, 2, '#c1c2bb');
  p(0, 70, 240, 42, '#525e61');
  p(0, 94, 240, 18, '#414c54');
  for (const x of [8, 31, 204, 227]) {
    p(x + 6, 30, 5, 43, '#3e454d');
    p(x, 25, 17, 21, '#485566');
  }
}
function shelter(p: Paint): void {
  p(0, 0, 240, 112, '#67513c');
  p(8, 6, 224, 76, '#94724f');
  for (const x of [9, 40, 71, 102, 133, 164, 195, 226]) p(x, 6, 3, 76, '#7d6147');
  p(17, 16, 38, 31, '#614d3e');
  p(21, 20, 30, 23, '#e8c88c');
  p(34, 20, 3, 23, '#8a704e');
  p(21, 31, 30, 3, '#8a704e');
  p(0, 82, 240, 30, '#6f523c');
  for (let y = 84; y < 112; y += 9) p(0, y, 240, 1, '#a68156');
}
function passage(p: Paint): void {
  p(0, 0, 240, 112, '#bac1a4');
  p(182, 10, 21, 19, '#edd098');
  for (const [x, y, w] of [
    [0, 38, 79],
    [45, 28, 101],
    [120, 39, 120],
  ] as const) {
    p(x, y, w, 32, '#82947c');
    p(x + 11, y - 9, w - 24, 9, '#9ba98d');
  }
  p(0, 69, 240, 43, '#738469');
  for (let y = 70; y < 112; y += 4) {
    const width = (y - 60) * 3;
    p(120 - width / 2, y, width, 4, '#ab9873');
  }
}
function assembly(p: Paint): void {
  woodland(p, '#a5b69b', '#8c9274', '#5e7860');
  p(13, 28, 214, 52, '#90745a');
  p(24, 37, 192, 45, '#b89c71');
  p(6, 25, 228, 9, '#65503f');
  p(34, 17, 172, 8, '#79614a');
  for (const x of [27, 71, 164, 208]) p(x, 32, 6, 48, '#70563f');
  p(17, 81, 206, 8, '#705e48');
  p(0, 90, 240, 22, '#86785c');
}
function backdrop(
  p: Paint,
  event: HistoryEvent,
  loss: boolean,
  conflict: boolean,
  strain: boolean,
  journey: boolean,
  birth: boolean,
  memory: boolean,
): void {
  if (loss || memory) night(p);
  else if (birth) shelter(p);
  else if (journey) passage(p);
  else if (event.kind === 'law' || event.kind === 'succession' || event.kind === 'council')
    assembly(p);
  else if (conflict || strain) woodland(p, '#b2a080', '#897858', '#7e7957');
  else woodland(p, '#adbfab', '#75866d', '#597360');
}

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
  backdrop(p, event, loss, conflict, strain, journey, birth, memory);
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
    p(101, 69, 63, 20, '#594333');
    p(105, 66, 55, 16, '#a78057');
    p(111, 67, 43, 9, '#e3dbc0');
    p(107, 83, 7, 10, '#594333');
    p(151, 83, 7, 10, '#594333');
  } else if (event.kind === 'pressure') {
    p(91, 64, 58, 22, '#55483a');
    p(96, 68, 48, 14, '#997f61');
    p(103, 72, 34, 6, '#6c513a');
  } else if (journey) {
    p(173, 62, 4, 23, '#65543e');
    p(163, 62, 25, 6, '#c6ae7e');
    p(183, 59, 5, 3, '#c6ae7e');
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
