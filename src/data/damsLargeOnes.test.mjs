import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { featurePoint, parseGeojsonLines } from '../sources/infrastructureData.js';

const dir = new URL('./local_data/dams/', import.meta.url);
const features = parseGeojsonLines(
  fs.readFileSync(new URL('dams.geojsonl', dir), 'utf8'),
);

// [name, lat, lon]: large dams that the first extract missed.
const LARGE = [
  ['Hoover', 36.016, -114.737],
  ['Glen Canyon', 36.937, -111.484],
  ['Oroville', 39.539, -121.485],
  ['Aswan High Dam', 23.97, 32.878],
  ['Kariba', -16.522, 28.762],
  ['Tarbela', 34.089, 72.699],
  ['Nurek', 38.372, 69.348],
  ['Atatürk', 37.482, 38.317],
  ['Hirakud', 21.52, 83.854],
  ['Three Gorges', 30.824, 111.004],
  ['Baihetan', 27.223, 102.903],
  ['Guri', 7.766, -63.0],
  ['Sayano-Shushenskaya', 52.826, 91.37],
  ['Krasnoyarsk', 55.935, 92.294],
  ['Grand Ethiopian Renaissance', 11.214, 35.093],
  ['Bhakra', 31.411, 76.433],
  ['Cahora Bassa', -15.586, 32.705],
  ['Oahe', 44.451, -100.402],
];
const km = (aLat, aLon, bLat, bLon) => {
  const r = Math.PI / 180;
  return 6371 * Math.hypot(
    (aLat - bLat) * r,
    (aLon - bLon) * r * Math.cos(aLat * r),
  );
};

for (const [name, lat, lon] of LARGE)
  test(`${name} is in the Dams layer`, () => {
    const points = features.map(featurePoint).filter(Boolean);
    assert.ok(points.some((p) => km(lat, lon, p.lat, p.lon) < 5));
  });

test('feature ids are unique, except one relation with two shapes', () => {
  const ids = features.map((f) => f.id);
  assert.ok(ids.length - new Set(ids).size <= 1);
});

test('the README states the count of the file', () => {
  const readme = fs.readFileSync(new URL('README.md', dir), 'utf8');
  assert.match(
    readme,
    new RegExp(`Feature count: ${features.length.toLocaleString('en-US')}\\b`),
  );
});

test('the first extract is still there, and every added dam is a point', () => {
  assert.equal(features[0].id, -19953989);
  for (const id of [262532166, -5671745])
    assert.ok(features.slice(0, 706).some((f) => f.id === id), `${id}`);
  const added = features.slice(706);
  assert.ok(added.length > 4000);
  for (const f of added) {
    assert.equal(f.geometry.type, 'Point', `${f.id}`);
    assert.equal(f.properties.osm_id, f.id);
    assert.match(f.properties.osm_type, /^(node|way|relation)$/);
  }
});

test('added dams carry no contact or note fields', () => {
  for (const f of features.slice(706))
    for (const key of Object.keys(f.properties.tags))
      assert.doesNotMatch(key, /phone|email|contact|website|note/, `${f.id}`);
});
