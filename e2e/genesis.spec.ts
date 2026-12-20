import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { createWorld, saveWorld } from '../src/sim/genesis/world.js';
import { stepWorld } from '../src/sim/genesis/life.js';
import { DAY_TICKS } from '../src/sim/genesis/model.js';

const SEED = '/?seed=ogfbmuitc2hr';
const SAVE = 'arcadia-genesis-checkpoint-v2';

async function openWorld(page: Page, url: string = SEED): Promise<void> {
  await page.goto(url);
  await page.getByRole('button', { name: 'Explorar a mi ritmo' }).click();
}

async function menuAction(page: Page, name: string): Promise<void> {
  const menu = page.locator('.g-world-menu');
  if (!(await menu.evaluate((node: HTMLDetailsElement) => node.open)))
    await menu.locator('summary').click();
  await page.getByRole('button', { name, exact: true }).click();
}

test('real canvas, observer navigation, and save/resume', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openWorld(page);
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
  await page.getByRole('button', { name: 'Explorar a mi ritmo' }).click();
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
  await openWorld(page);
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
  await openWorld(page);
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
  await openWorld(page);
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

test('responsive controls, reading and world reset at small and large sizes', async ({
  page,
}, info) => {
  const sizes =
    info.project.name === 'mobile'
      ? [
          { width: 320, height: 640 },
          { width: 390, height: 844 },
          { width: 430, height: 932 },
          { width: 844, height: 390 },
        ]
      : [
          { width: 768, height: 1024 },
          { width: 1440, height: 900 },
        ];
  await openWorld(page);
  await page.getByRole('button', { name: 'Pausa', exact: true }).click();
  for (const size of sizes) {
    await page.setViewportSize(size);
    const mobile = page.locator('.g-mobile-nav');
    const isMobile = await mobile.isVisible();
    if (isMobile) await mobile.getByRole('button', { name: 'Mundo', exact: true }).click();
    const canvas = page.locator('canvas.g-world');
    await expect(canvas).toBeInViewport();
    const toolbar = page.locator('.g-map-toolbar');
    await expect(toolbar).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (isMobile) {
      const controls = mobile.locator('button');
      expect(await controls.count()).toBe(5);
      for (const item of await controls.all()) {
        const box = (await item.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
        await expect(item).toBeInViewport({ ratio: 1 });
      }
    }
    if (size.width <= 360) {
      const toolbarRows = await toolbar
        .locator('button')
        .evaluateAll(
          (buttons) => new Set(buttons.map((button) => button.getBoundingClientRect().top)).size,
        );
      expect(toolbarRows).toBe(1);
      expect(
        await mobile
          .locator('button')
          .evaluateAll((buttons) =>
            buttons.every((button) => button.scrollWidth <= button.clientWidth),
          ),
      ).toBe(true);
    }
    await info.attach('world-' + size.width + 'x' + size.height, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    });
    await page.getByRole('button', { name: 'Habitante', exact: true }).click();
    const subject = page.locator('.g-subject h2');
    await expect(subject).toBeInViewport();
    const favorite = page.getByRole('button', { name: 'Fijar a Numa' });
    const unfavorite = page.getByRole('button', { name: 'Dejar de seguir a Numa' });
    if (await unfavorite.isVisible()) await unfavorite.click();
    await favorite.focus();
    await favorite.press('Enter');
    await expect(unfavorite).toBeFocused();
    await info.attach('person-' + size.width + 'x' + size.height, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    });
  }
  await menuAction(page, 'Guardar');
  const previous = page.url();
  await menuAction(page, 'Nuevo mundo');
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  expect(page.url()).toBe(previous);
  await menuAction(page, 'Nuevo mundo');
  await page.getByRole('button', { name: 'Crear mundo', exact: true }).click();
  await expect(page).not.toHaveURL(previous);
  await page.getByRole('button', { name: 'Explorar a mi ritmo' }).click();
  await menuAction(page, 'Continuar guardado');
  await expect(page).toHaveURL(previous);
});

test('a real ration decision is visible and persists only once', async ({ page }, info) => {
  const state = createWorld('intervention-ui', 8);
  state.economy.villages[0]!.food = 1;
  Object.assign(state.beings[0]!, { hunger: 90, food: 0 });
  await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw), {
    key: SAVE,
    raw: saveWorld(state),
  });
  await openWorld(page, '/?seed=intervention-ui');
  await page.getByRole('button', { name: 'Pausa', exact: true }).click();
  await menuAction(page, 'Continuar guardado');
  const prompt = page.locator('.g-opportunity');
  await expect(prompt).toBeInViewport();
  await expect(prompt).toContainText('quedarán 0 para la comunidad');
  const choice = prompt.getByRole('button', { name: 'Apartar 1 ración para Numa' });
  await expect(choice).toBeInViewport();
  await info.attach('ration-decision', {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png',
  });
  await choice.click();
  await expect(choice).toHaveCount(0);
  await menuAction(page, 'Guardar');
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), SAVE);
  expect(saved.economy.villages[0].food).toBe(0);
  expect(saved.beings[0].food).toBe(1);
  expect(saved.history.filter((e: { kind: string }) => e.kind === 'observer-ration')).toHaveLength(
    1,
  );
});

test('first encounter pauses time, introduces contrasting actual founders and opens a moment', async ({
  page,
}, info) => {
  await page.goto(SEED);
  const opening = page.locator('.g-opening');
  await expect(opening).toBeVisible();
  await expect(opening.locator('.g-opening-person')).toHaveCount(2);
  await expect(opening).toContainText('Numa');
  await expect(opening).toContainText('11 raciones');
  await expect(page.locator('.g-clock')).toContainText('Día 1');
  await info.attach('first-encounter', { body: await page.screenshot(), contentType: 'image/png' });
  const start = opening.getByRole('button', { name: 'Ver primera historia' });
  await start.click();
  await expect(opening).toBeHidden();
  await expect(page.locator('.g-event-detail h2')).toBeInViewport();
  await info.attach('first-moment', { body: await page.screenshot(), contentType: 'image/png' });
});

test('follow a specific promise through sacrifice and relief without unrelated milestones', async ({
  page,
}) => {
  await page.goto('/?seed=zquipk1pjryeb');
  await page.getByRole('button', { name: 'Ver primera historia' }).click();
  for (let i = 0; i < 6; i++)
    await page.getByRole('button', { name: 'Siguiente hito', exact: true }).click();
  await page.getByRole('button', { name: 'Historias', exact: true }).first().click();
  await page.getByRole('button', { name: 'Seguir historia de Sira y Kai', exact: true }).click();
  const primary = page.getByRole('button', { name: 'Siguiente capítulo', exact: true });
  await expect(primary).toBeVisible();
  const seen: string[] = [];
  for (let i = 0; i < 8 && (await primary.isVisible()); i++) {
    await primary.click();
    if (await page.locator('.g-event-detail h2').isVisible())
      seen.push(await page.locator('.g-event-detail h2').innerText());
  }
  expect(seen.some((text) => text.includes('última ración'))).toBe(true);
  expect(seen.some((text) => text.includes('a salvo del hambre'))).toBe(true);
  expect(seen.some((text) => text.includes('Nació'))).toBe(false);
  await expect(page.getByRole('button', { name: 'Siguiente hito', exact: true })).toBeVisible();
});

test('new seeded origins describe their real material conditions and reach a first story', async ({
  page,
}, info) => {
  const cases = [
    ['g2-bb8wlj1xr0lf8', 'Los frutos del claro', '8 raciones comunes y 0 de madera'],
    ['g2-wuxraqhnkdbw', 'La despensa distante', '17 raciones comunes y 3 de madera'],
    ['g2-y9s9hd1hrqdam', 'La arboleda', '8 raciones comunes y 11 de madera'],
  ] as const;
  for (const [seed, title, stores] of cases) {
    await page.goto('/?seed=' + seed);
    await expect(page.locator('.g-opening h1')).toHaveText(title);
    await expect(page.locator('.g-opening-premise')).toContainText(stores);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.getByRole('button', { name: 'Ver primera historia' }).click();
    await expect(page.locator('.g-event-detail h2')).toBeInViewport();
    await info.attach(seed, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    });
  }
});

test('sound is explicitly opt-in and can immediately be muted', async ({ page }) => {
  await page.goto(SEED);
  await page.getByRole('button', { name: 'Ver primera historia' }).click();
  const menu = page.locator('.g-world-menu');
  await menu.locator('summary').click();
  const toggle = page.getByRole('button', { name: 'Sonido: apagado', exact: true });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(page.getByRole('button', { name: 'Sonido: activado', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Sonido: activado', exact: true }).click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});
