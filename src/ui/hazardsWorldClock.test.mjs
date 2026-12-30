// src/ui/hazardsWorldClock.test.mjs — the hazards near a card follow the world
// clock: a jump drops what was read for the time before. Over happy-dom.
import '../testSupport/registerDom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPinia } from 'pinia';
import { createApp, h, nextTick } from 'vue';
import { worldClock } from '../time/worldClock.js';
import { hazardReadNear, useHazardSources } from './spotConditions.js';
import { useEntityCardStore } from './stores/entityCard.js';
import { useOmnibarStore } from './stores/omnibar.js';
import SpotConditions from './views/panels/SpotConditions.vue';

const HERE = { lat: -22.87, lon: -43.1 };
const DAY_MS = 86_400_000;
const SETTLED_MS = 600;

// Fire hits as an archive answers them: 3 live, 2 at any earlier time.
function hazardSources(t, { answer = null } = {}) {
  const reads = [];
  const empty = (snapshot) => ({ getSnapshot: async () => snapshot });
  const stop = useHazardSources({
    earthquakes: empty([]),
    cyclones: empty({ storms: [] }),
    perimeters: empty({ fires: [] }),
    fires: {
      async getSnapshot() {
        const live = worldClock.isLive();
        const at = live ? null : worldClock.now();
        reads.push(at);
        await answer?.(at);
        const hit = { lat: HERE.lat, lon: HERE.lon };
        return { at, fires: live ? [hit, hit, hit] : [hit, hit] };
      },
    },
  });
  t.after(() => {
    stop();
    worldClock.pause();
    worldClock.goLive();
  });
  return reads;
}

const hits = async () =>
  (await hazardReadNear(HERE.lat, HERE.lon, 250, { fires: true })).rows.find(
    ({ kind }) => kind === 'hotspots',
  )?.title;

const wait = async (ms = 0) => {
  await new Promise((resolve) => setTimeout(resolve, ms));
  for (let i = 0; i < 10; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
  }
};

function mountCard(t) {
  document.body.replaceChildren();
  const pinia = createPinia();
  useOmnibarStore(pinia).connect({
    setLayer: async () => true,
    layers: () => [{ id: 'local-firms', name: 'Active Fires', enabled: true }],
  });
  const manager = {
    layers: new Map(),
    isEnabled: () => false,
    getAll: () => [],
    subscribe: () => () => {},
  };
  useEntityCardStore(pinia).connect({
    dataManager: () => manager,
    selectionCover: () => null,
  });
  const app = createApp({
    render: () => h(SpotConditions, { ...HERE, excludeKey: 'flights:a1' }),
  }).use(pinia);
  app.mount(document.body.appendChild(document.createElement('div')));
  let mounted = true;
  const unmount = () => {
    if (mounted) app.unmount();
    mounted = false;
  };
  t.after(unmount);
  return unmount;
}
const cardText = () =>
  document.querySelector('.spot-conditions__hazards')?.textContent ?? '';

test('a jump, and the return to live, read the hazard feeds again', async (t) => {
  const reads = hazardSources(t);
  assert.equal(await hits(), '3 satellite fire hits');
  assert.equal(await hits(), '3 satellite fire hits');
  assert.equal(reads.length, 1, 'the clock did not move: the kept feed');
  const at = Date.now() - 45 * DAY_MS;
  worldClock.seek(at);
  assert.equal(await hits(), '2 satellite fire hits');
  assert.equal(await hits(), '2 satellite fire hits');
  assert.deepEqual(reads, [null, at]);
  worldClock.goLive();
  assert.equal(await hits(), '3 satellite fire hits');
  assert.equal(reads.length, 3);
});

test('playing on keeps the feeds; stopped far from where they were read, they are read again', async (t) => {
  const reads = hazardSources(t);
  worldClock.seek(Date.now() - 45 * DAY_MS);
  await hits();
  worldClock.play({ rate: 604_800, continuous: true });
  await wait(20);
  await hits();
  assert.equal(reads.length, 1, 'playing is not a jump');
  worldClock.pause();
  await hits();
  assert.equal(reads.length, 2);
});

test('the steps of a stepping player do not read the feeds again until it stops', async (t) => {
  const reads = hazardSources(t);
  await hits();
  const player = worldClock.attachDriver({ play: () => {}, pause: () => {} });
  t.after(() => player.detach());
  const start = Date.now() - DAY_MS;
  player.driven(true, start);
  for (let step = 1; step <= 5; step++) {
    worldClock.seek(start + step * 600_000);
    await hits();
  }
  assert.equal(reads.length, 1);
  player.driven(false);
  await hits();
  assert.equal(reads.length, 2);
});

test('after a jump the card shows no old count, then the count for the new time', async (t) => {
  const reads = hazardSources(t);
  mountCard(t);
  await wait();
  assert.match(cardText(), /3 satellite fire hits/);
  worldClock.seek(Date.now() - 45 * DAY_MS);
  await nextTick();
  assert.doesNotMatch(cardText(), /satellite fire hit/);
  assert.match(cardText(), /Loading/);
  await wait(SETTLED_MS);
  assert.match(cardText(), /2 satellite fire hits/);
  assert.match(cardText(), /24 h to/);
  assert.equal(reads.length, 2);
});

test('a scrub reads once, for the time it ends at', async (t) => {
  const reads = hazardSources(t);
  mountCard(t);
  await wait();
  const end = Date.now() - 30 * DAY_MS;
  for (let step = 10; step >= 0; step--) {
    worldClock.seek(end - step * DAY_MS);
    await wait();
  }
  await wait(SETTLED_MS);
  assert.deepEqual(reads, [null, end]);
});

test('an answer for the time before a jump never shows after it', async (t) => {
  let release;
  const held = new Promise((resolve) => (release = resolve));
  hazardSources(t, { answer: (at) => (at === null ? held : undefined) });
  mountCard(t);
  await wait();
  worldClock.seek(Date.now() - 45 * DAY_MS);
  release();
  await wait();
  assert.doesNotMatch(cardText(), /3 satellite fire hits/);
  await wait(SETTLED_MS);
  assert.match(cardText(), /2 satellite fire hits/);
});

test('a card that is gone reads nothing at a jump', async (t) => {
  const reads = hazardSources(t);
  const unmount = mountCard(t);
  await wait();
  worldClock.seek(Date.now() - 45 * DAY_MS);
  unmount();
  worldClock.seek(Date.now() - 44 * DAY_MS);
  await wait(SETTLED_MS);
  assert.equal(reads.length, 1);
});
