import '../testSupport/registerDom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { OSM_OVERLAYS, createOsmOverlayLayer } from '../data/osmOverlays.js';
import { NO_IMAGERY_HOST } from '../maps/imageryHost.js';
import { DataLayerManager } from '../testSupport/dataLayerManager.mjs';

/** An overlay switched on over a globe that is drawn, or not. */
function overlayRow(overlay, { drawn = true, enabled = true } = {}) {
  const globe = {
    isGlobeVisible: () => drawn,
    imagery: { add: () => ({ remove() {} }) },
  };
  const layer = createOsmOverlayLayer(overlay, { globeOf: () => globe });
  layer.init({});
  if (enabled) layer.enable();
  return {
    id: layer.id,
    name: layer.name,
    source: layer.source,
    enabled,
    stats: layer.getStats(),
  };
}

const present = async (row) => {
  const { LayerPanel, presentLayerCount, presentLayerToggle } =
    await import('./layerPanel.js');
  return {
    count: presentLayerCount(row.stats, { enabled: row.enabled }).text,
    meta: LayerPanel.prototype._buildMetaText(row),
    status: presentLayerToggle(row).status,
  };
};

for (const overlay of OSM_OVERLAYS) {
  test(`${overlay.name}: a drawn overlay reads DRAPED, with no count and no age`, async () => {
    assert.deepEqual(await present(overlayRow(overlay)), {
      count: 'DRAPED',
      meta: overlay.source,
      status: null,
    });
  });

  test(`${overlay.name}: an overlay that is off shows no count, label or age`, async () => {
    const { count, meta } = await present(
      overlayRow(overlay, { enabled: false }),
    );
    assert.equal(count, '—');
    assert.equal(meta, overlay.source);
  });

  test(`${overlay.name}: with nothing to drape on, the row gives the reason and does not claim DRAPED`, async () => {
    const row = overlayRow(overlay, { drawn: false });
    assert.equal(row.stats.error, NO_IMAGERY_HOST);
    const { count, meta, status } = await present(row);
    assert.equal(count, '—');
    assert.equal(meta, `DEGRADED · ${overlay.source} · ${NO_IMAGERY_HOST}`);
    assert.equal(status?.state, 'degraded');
  });
}

test('the label follows the language', async () => {
  const { loadCatalog, setLocale } = await import('../i18n/index.js');
  await loadCatalog('de');
  await setLocale('de');
  try {
    const { count, meta } = await present(overlayRow(OSM_OVERLAYS[0]));
    assert.equal(count, 'DRAPIERT');
    assert.equal(meta, 'OpenSeaMap');
  } finally {
    await setLocale('en');
  }
});

test('other layers keep their count and age text', async () => {
  const row = (stats) => ({ id: 'x', source: 'Feed', enabled: true, stats });
  const event = await present(row({ count: 1, error: null }));
  assert.equal(event.count, '1');
  assert.equal(event.meta, 'Feed · never');
  const live = await present(
    row({ count: 1234, lastUpdate: Date.now() - 20 * 60_000 }),
  );
  assert.notEqual(live.count, '—');
  assert.match(live.meta, /^Feed · .*ago$/);
  const empty = await present(row({ count: 0, lastUpdate: null }));
  assert.equal(empty.count, '—');
  assert.equal(empty.meta, 'Feed · never');
});

for (const overlay of OSM_OVERLAYS) {
  test(`${overlay.name}: the manager's row is a drape before the first enable, while on and after disable`, async () => {
    let globeReads = 0;
    const globe = {
      isGlobeVisible: () => true,
      imagery: { add: () => ({ remove() {} }) },
    };
    const manager = new DataLayerManager({});
    manager.register(
      createOsmOverlayLayer(overlay, {
        globeOf: () => {
          globeReads += 1;
          return globe;
        },
      }),
    );
    const row = async () => {
      const [only] = manager.getAll();
      const { count, meta } = await present(only);
      return { count, meta };
    };
    const off = { count: '—', meta: overlay.source };

    assert.deepEqual(await row(), off);
    assert.equal(globeReads, 0, 'the row before init reads no globe');

    await manager.setEnabled(overlay.id, true);
    assert.deepEqual(await row(), { count: 'DRAPED', meta: overlay.source });

    await manager.setEnabled(overlay.id, false);
    assert.deepEqual(await row(), off);
    await manager.destroyAll();
  });
}
