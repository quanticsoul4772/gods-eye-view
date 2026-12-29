// Which OpenStreetMap dams `scripts/build-dams.mjs` adds to the bundled Dams
// file, on small invented data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUERIES,
  buildDamsText,
  fetchAnswers,
  heightMetres,
  parseInputs,
  selectLargeDams,
} from '../../scripts/build-dams.mjs';

const entity = (q) => `http://www.wikidata.org/entity/${q}`;
const wiki = (q, language) => [entity(q), `https://${language}.wikipedia.org/`];
const height = (q, metres) => [entity(q), String(metres)];
const position = (q, lat, lon, label = '') => [
  entity(q),
  `Point(${lon} ${lat})`,
  label,
];
const way = (id, lat, lon, tags = {}) => ({
  type: 'way',
  id,
  center: { lat, lon },
  tags: { waterway: 'dam', ...tags },
});
const inputs = (over = {}) => ({
  osm: [],
  named: [],
  wikipedia: [],
  heights: [],
  positions: [],
  ...over,
});
const ids = (result) => result.features.map((feature) => feature.id);
/** Degrees of latitude in `km`. */
const north = (km) => km / 111.195;

test('a height tag is metres, or feet when marked', () => {
  assert.equal(heightMetres('15'), 15);
  assert.equal(heightMetres('22.5 m'), 22.5);
  assert.equal(heightMetres('100 ft'), 100 * 0.3048);
  assert.equal(heightMetres("50'"), 50 * 0.3048);
  assert.equal(heightMetres("1000'"), 1000 * 0.3048);
  for (const none of [undefined, '', 'high', '0', '-3', '340', '2000'])
    assert.equal(heightMetres(none), null, `${none}`);
});

test('15 m takes a dam, whether OpenStreetMap or Wikidata says it', () => {
  const result = selectLargeDams(
    inputs({
      osm: [
        way(1, 10, 10, { height: '15' }),
        way(2, 11, 10, { height: '14.9' }),
        way(3, 12, 10, { height: '50 ft' }),
        way(4, 13, 10, { height: '49 ft' }),
        way(5, 14, 10, { wikidata: 'Q5' }),
        way(6, 15, 10, { wikidata: 'Q6' }),
        way(7, 16, 10, { wikidata: 'Q7', height: '5' }),
      ],
      heights: [
        height('Q5', 80),
        height('Q5', 20),
        height('Q6', 80),
        height('Q6', 10),
        height('Q7', 80),
      ],
    }),
  );
  assert.deepEqual(ids(result), [1, 3, 5]);
});

test('with no height, an article or a wikipedia tag takes a dam', () => {
  const result = selectLargeDams(
    inputs({
      osm: [
        way(1, 10, 10, { wikidata: 'Q1' }),
        way(2, 11, 10, { wikipedia: 'en:Some Dam' }),
        way(3, 12, 10, { wikidata: 'Q3' }),
        way(4, 13, 10, { wikidata: 'Q4' }),
      ],
      wikipedia: [
        wiki('Q1', 'de'),
        wiki('Q3', 'ceb'),
        wiki('Q3', 'sv'),
        wiki('Q3', 'war'),
      ],
    }),
  );
  assert.deepEqual(ids(result), [1, 2]);
});

test('a group gives one element: a relation that is not a site first', () => {
  const tags = { wikidata: 'Q1', height: '30' };
  const relation = (id, type) => ({
    type: 'relation',
    id,
    center: { lat: 10, lon: 10 },
    tags: { ...tags, type },
  });
  const node = { type: 'node', id: 1, lat: 10, lon: 10, tags };
  const pick = (osm) => ids(selectLargeDams(inputs({ osm })));
  const all = [
    node,
    relation(2, 'site'),
    way(9, 10, 10, tags),
    way(8, 10, 10, tags),
    relation(7, 'multipolygon'),
  ];
  assert.deepEqual(pick(all), [-7]);
  assert.deepEqual(pick(all.slice(0, 4)), [8]);
  assert.deepEqual(pick(all.slice(0, 2)), [-2]);
});

test('an unlinked Wikidata dam takes a named dam within 0.5 km', () => {
  const at = (km) =>
    selectLargeDams(
      inputs({
        named: [way(1, 10 + north(km), 10, { name: 'Wall' })],
        positions: [position('Q1', 10, 10, 'Other name')],
        heights: [height('Q1', 40)],
      }),
    );
  assert.deepEqual(ids(at(0.45)), [1]);
  assert.deepEqual(ids(at(0.55)), []);
});

test('the same name reaches 2 km, without case, accents or punctuation', () => {
  const at = (km, tags) =>
    selectLargeDams(
      inputs({
        named: [way(1, 10 + north(km), 10, tags)],
        positions: [position('Q1', 10, 10, 'Ataturk-Dam')],
        wikipedia: [wiki('Q1', 'en')],
      }),
    );
  assert.deepEqual(ids(at(1.5, { name: 'ATATÜRK Dam' })), [1]);
  assert.deepEqual(
    ids(at(1.5, { name: 'Baraj', 'name:en': 'Atatürk dam' })),
    [1],
  );
  assert.deepEqual(ids(at(1.5, { name: 'Baraj' })), []);
  assert.deepEqual(ids(at(2.1, { name: 'Ataturk Dam' })), []);
});

test('a nearer dam that passes neither test does not hide one that does', () => {
  const result = selectLargeDams(
    inputs({
      named: [
        way(1, 10 + north(0.7), 10, { name: 'Mangla Headworks' }),
        way(2, 10 - north(1.4), 10, { name: 'Mangla Dam' }),
      ],
      positions: [position('Q1', 10, 10, 'Mangla Dam')],
      heights: [height('Q1', 147)],
    }),
  );
  assert.deepEqual(ids(result), [2]);
  assert.equal(result.counts.added.sameName, 1);
});

test('a position match skips low dams and uses each element once', () => {
  const result = selectLargeDams(
    inputs({
      osm: [way(1, 10, 10, { name: 'Low', height: '3' })],
      named: [way(2, 10 + north(0.4), 10, { name: 'Wall' })],
      positions: [
        position('Q1', 10 + north(0.2), 10),
        position('Q2', 10 + north(0.3), 10),
      ],
      heights: [height('Q1', 40), height('Q2', 40)],
    }),
  );
  assert.deepEqual(ids(result), [2]);
  assert.equal(result.counts.added.position, 1);
});

test('a dam already in the file is not added again', () => {
  const existing = [
    {
      id: 100,
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [9.99, 9.99],
            [10.01, 9.99],
            [10.01, 10.01],
            [9.99, 9.99],
          ],
        ],
      },
      properties: { osm_id: 100, tags: { wikidata: 'Q1' } },
    },
  ];
  const tall = (id, lat, tags = {}) =>
    way(id, lat, 10, { height: '30', ...tags });
  const result = selectLargeDams(
    inputs({
      osm: [
        tall(1, 20, { wikidata: 'Q1' }),
        tall(100, 30),
        tall(3, 10 + north(0.29)),
        tall(4, 10 + north(0.31)),
      ],
    }),
    existing,
  );
  assert.deepEqual(ids(result), [4]);
  assert.equal(result.counts.alreadyInFile, 3);
});

test('of two new dams within 0.3 km the higher stays, across the date line', () => {
  const result = selectLargeDams(
    inputs({
      osm: [
        way(1, 10, 179.999, { height: '20' }),
        way(2, 10, -179.999, { height: '30' }),
        way(3, 20, 10, { wikipedia: 'en:A' }),
        way(4, 20 + north(0.2), 10, { wikipedia: 'en:B' }),
      ],
    }),
  );
  assert.deepEqual(ids(result), [2, 3]);
});

test('the output line has the chosen tags, a signed id and a rounded point', () => {
  const [feature] = selectLargeDams(
    inputs({
      osm: [
        {
          type: 'relation',
          id: 7,
          center: { lat: 1.23456789, lon: -2.3456789 },
          tags: {
            start_date: '1950',
            website: 'https://example.test',
            height: '30',
            'name:en': 'Seven',
          },
        },
      ],
    }),
  ).features;
  assert.equal(
    JSON.stringify(feature),
    '{"id":-7,"type":"Feature","geometry":{"type":"Point","coordinates":[-2.345679,1.234568]},"properties":{"tags":{"name:en":"Seven","height":"30","start_date":"1950"},"osm_id":-7,"osm_type":"relation"}}',
  );
});

test('running twice gives the same file and keeps the first lines', () => {
  const first =
    '{"type":"Feature", "id":100,"geometry":{"type":"Point","coordinates":[0,0]},"properties":{"osm_id":100}}\n';
  const data = inputs({ osm: [way(1, 10, 10, { height: '30' })] });
  const once = buildDamsText(first, data);
  assert.ok(once.text.startsWith(first));
  assert.equal(once.counts.total, 2);
  assert.equal(buildDamsText(once.text, data).text, once.text);
});

test('the fetch asks for the five inputs and names only the script', async () => {
  const calls = [];
  const texts = await fetchAnswers({
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return new Response('answer');
    },
  });
  assert.deepEqual(Object.keys(texts), Object.keys(QUERIES));
  assert.equal(calls.length, 5);
  for (const { options } of calls)
    assert.equal(options.headers['User-Agent'], 'gods-eye-view-build-dams');
});

test('a cut-off or failed answer is refused', () => {
  const good = {
    'osm.json': JSON.stringify({ elements: [way(1, 0, 0)] }),
    'named.json': JSON.stringify({ elements: [way(2, 0, 0)] }),
    'wp.csv': `d,w\n${wiki('Q1', 'en')}\n`,
    'heights.csv': `d,h\n${height('Q1', 20)}\n`,
    'pos.csv': `d,c,l\n${position('Q1', 0, 0, 'A')}\n`,
  };
  assert.equal(parseInputs(good).positions.length, 1);
  assert.throws(
    () =>
      parseInputs({
        ...good,
        'named.json': '{"elements":[],"remark":"runtime error: timed out"}',
      }),
    /named\.json/,
  );
  assert.throws(
    () =>
      parseInputs({
        ...good,
        'wp.csv': `${good['wp.csv']}java.util.concurrent.TimeoutException\n`,
      }),
    /wp\.csv/,
  );
});
