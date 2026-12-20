import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { createWorld, saveWorld } from '../src/sim/genesis/world.js';
import { stepWorld } from '../src/sim/genesis/life.js';
import { DAY_TICKS } from '../src/sim/genesis/model.js';

const SEED = '/?seed=ogfbmuitc2hr';
const SAVE = 'arcadia-genesis-checkpoint-v2';

async function menuAction(page: Page, name: string): Promise<void> {
  const menu = page.locator('.g-world-menu');
  if (!(await menu.evaluate((node: HTMLDetailsElement) => node.open)))
    await menu.locator('summary').click();
  await page.getByRole('button', { name, exact: true }).click();
}

test('real canvas, observer navigation, and save/resume', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(SEED);
  await expect(page.locator('.g-cast')).toBeVisible();
  await page.getByRole('button', { name: 'Pausa', exact: true }).click();
  if (info.project.name === 'mobile') {
    await expect(page.locator('.g-mobile-nav')).toBeVisible();
    await page.getByRole('button', { name: 'Habitante', exact: true }).click();
  }
  await expect(page.getByRole('button', { name: 'Fijar a Numa' })).toBeVisible();
  await page.getByRole('button', { name: 'Fijar a Numa' }).click();
  await expect(page.locator('.g-watch')).toContainText('Numa');
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'Mundo', exact: true }).click();
  const canvas = page.locator('canvas.g-world');
  await expect(canvas).toBeVisible();
  await info.attach('world', {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png',
  });
  await expect
    .poll(() =>
      canvas.evaluate((node: HTMLCanvasElement) => {
        const ctx = node.getContext('2d');
        if (!ctx || node.width < 1 || node.height < 1) return 0;
        const pixels = ctx.getImageData(0, 0, node.width, node.height).data;
        const colors = new Set<number>();
        for (let i = 0; i < pixels.length; i += 64) {
          colors.add((pixels[i]! << 16) | (pixels[i + 1]! << 8) | pixels[i + 2]!);
        }
        return colors.size;
      }),
    )
    .toBeGreaterThan(10);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.getByRole('button', { name: 'Siguiente hito', exact: true }).click();
  const moment = page.locator('.g-event-detail h2');
  await expect(moment).toBeInViewport();
  await expect(page.locator('.g-event-detail')).toHaveAttribute('data-chapter', /.+/);
  await expect(page.locator('.g-moment-heading .g-kicker')).toContainText('Día');
  expect(
    await moment.evaluate((heading) => {
      const aside = heading.closest('.g-aside')!;
      const secondary = Array.from(aside.querySelectorAll('.g-stakes, .g-watch')).filter(
        (panel) => panel.getBoundingClientRect().height > 0,
      );
      return secondary.every(
        (panel) => heading.getBoundingClientRect().top < panel.getBoundingClientRect().top,
      );
    }),
  ).toBe(true);
  await info.attach('moment', {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png',
  });
  await page.getByRole('button', { name: 'Archivo', exact: true }).click();
  await expect(page.locator('.g-feed')).toBeVisible();
  await menuAction(page, 'Guardar');
  await expect(page.locator('.g-status')).toHaveText('Mundo guardado.');
  const checkpoint = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), SAVE);
  expect(checkpoint.seed).toBe('ogfbmuitc2hr');
  expect(checkpoint.tick).toBeGreaterThan(0);
  await page.reload();
  await page.getByRole('button', { name: 'Pausa', exact: true }).click();
  await menuAction(page, 'Continuar guardado');
  await expect(page.locator('.g-status')).toHaveText('Mundo recuperado.');
  await expect(page.locator('.g-watch')).toContainText('Numa');
  await menuAction(page, 'Guardar');
  const restored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), SAVE);
  expect(restored).toEqual(checkpoint);
  expect(errors).toEqual([]);
  await info.attach('restored-world', {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png',
  });
});

test('corrupt save does not replace the running world', async ({ page }) => {
  await page.goto(SEED);
  await page.getByRole('button', { name: 'Pausa', exact: true }).click();
  await menuAction(page, 'Guardar');
  await page.evaluate((key) => {
    const broken = JSON.parse(localStorage.getItem(key)!);
    broken.beings[0].hunger = 'broken';
    localStorage.setItem(key, JSON.stringify(broken));
  }, SAVE);
  await menuAction(page, 'Continuar guardado');
  await expect(page.locator('.g-status')).toHaveText('No hay guardado compatible.');
  await menuAction(page, 'Guardar');
  expect(
    await page.evaluate(
      (key) => Number.isFinite(JSON.parse(localStorage.getItem(key)!).beings[0].hunger),
      SAVE,
    ),
  ).toBe(true);
});

test('deterministic canvas visual baseline', async ({ page }, info) => {
  const state = createWorld('ogfbmuitc2hr', 8);
  for (let tick = 0; tick < DAY_TICKS * 4; tick++) stepWorld(state);
  await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw), {
    key: SAVE,
    raw: saveWorld(state),
  });
  await page.goto(SEED);
  await page.getByRole('button', { name: 'Pausa', exact: true }).click();
  await menuAction(page, 'Continuar guardado');
  await expect(page.locator('.g-status')).toHaveText('Mundo recuperado.');
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'Mundo', exact: true }).click();
  const canvas = page.locator('canvas.g-world');
  // Normalize the canvas frame against host font metrics. Responsive layout is
  // checked independently in the interaction scenario above.
  const height = info.project.name === 'desktop' ? 630 : 298;
  await page.addStyleTag({
    content: `.g-canvas-wrap { flex: 0 0 auto !important; height: ${height}px !important; }`,
  });
  await page.getByRole('button', { name: 'Vista general', exact: true }).click();
  // Compare the same paused simulation and viewport. Allow minor glyph/raster differences.
  await expect(canvas).toHaveScreenshot('paused-world.png', {
    maxDiffPixelRatio: 0.05,
    animations: 'disabled',
  });
});

test('map pan and zoom do not accidentally select a resident', async ({ page }, info) => {
  await page.goto(SEED);
  await page.getByRole('button', { name: 'Pausa', exact: true }).click();
  const canvas = page.locator('canvas.g-world');
  await expect(canvas).toBeVisible();
  await page.getByRole('button', { name: 'Cámara: seguir', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Soltar cámara', exact: true })).toBeVisible();
  const box = (await canvas.boundingBox())!;
  const x = Math.round(box.x + box.width * 0.4),
    y = Math.round(box.y + box.height * 0.45);
  const image = () => canvas.evaluate((node: HTMLCanvasElement) => node.toDataURL());
  const before = await image();
  if (info.project.name === 'mobile') {
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + 65, y: y + 15 }],
    });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('.g-body')).toHaveAttribute('data-view', 'world');
    const afterDrag = await image();
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: x - 30, y },
        { x: x + 30, y },
      ],
    });
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: x - 60, y },
        { x: x + 60, y },
      ],
    });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(image).not.toBe(afterDrag);
    await session.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 90, y + 30, { steps: 5 });
    await page.mouse.up();
    await page.mouse.wheel(0, -200);
  }
  await expect.poll(image).not.toBe(before);
  await expect(page.getByRole('button', { name: 'Cámara: seguir', exact: true })).toBeVisible();
  await expect(page.locator('.g-body')).toHaveAttribute('data-view', 'world');
  await page.getByRole('button', { name: 'Vista general', exact: true }).click();
  await info.attach('overview-after-gestures', {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png',
  });
});
