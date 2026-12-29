import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const DATA = new URL('./local_data/datacenters/', import.meta.url);
const read = (file) => readFileSync(new URL(file, DATA), 'utf8');

const features = read('datacenters.geojsonl')
  .split('\n')
  .filter((line) => line.trim())
  .map((line) => JSON.parse(line));
const ids = new Set(features.map((feature) => feature.id));

// The README lists every entry left out as "- `node/123`: name". Relations
// have negative ids in the data file.
const leftOut = [
  ...read('README.md').matchAll(/^- `(node|way|relation)\/(\d+)`: \S/gm),
].map(([, type, id]) => (type === 'relation' ? -Number(id) : Number(id)));

test('the entries the README leaves out are not in the datacenter file', () => {
  assert.equal(leftOut.length, 74);
  assert.equal(new Set(leftOut).size, leftOut.length);
  assert.deepEqual(
    leftOut.filter((id) => ids.has(id)),
    [],
  );
});

test('real datacenters with ordinary names stay in the file', () => {
  for (const [id, name] of [
    [190449012, 'British Telecom Computer Centre'],
    [203500066, 'BT Computer Centre'],
    [1391966326, 'Encompass Minneapolis Facility'],
    [942557184, 'Travelers Insurance'],
    // DataBank IAD4 since; the snapshot still has the building's old name.
    [300970761, 'Golds Gym Ashburn'],
  ])
    assert.equal(
      features.find((feature) => feature.id === id)?.properties.tags.name,
      name,
    );
});

test('the README states the number of features in the file', () => {
  const [, count] = read('README.md').match(/^- Feature count: ([\d,]+)$/m);
  assert.equal(Number(count.replace(',', '')), features.length);
});
