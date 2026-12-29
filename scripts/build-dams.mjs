#!/usr/bin/env node
/**
 * Append the world's large and well-known dams to the bundled Dams layer:
 *
 *   src/data/local_data/dams/dams.geojsonl
 *
 * Positions, names and tags come from OpenStreetMap (ODbL 1.0), read through
 * Overpass. Wikidata (CC0) is used only to choose: heights, which dams have a
 * Wikipedia article, and where a dam is that OpenStreetMap does not link.
 *
 * Usage:
 *   node scripts/build-dams.mjs                 fetch the five inputs and build
 *   node scripts/build-dams.mjs --save DIR      also write the answers to DIR
 *   node scripts/build-dams.mjs --from DIR      build from saved answers
 *
 * Only the entries that have `osm_type` are replaced; every other line of the
 * file stays as it is, so the same inputs always give the same file.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseCsvRows } from '../src/library/formats.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/data/local_data/dams/dams.geojsonl');

const OVERPASS = 'https://overpass-api.de/api/interpreter';
const SPARQL = 'https://query.wikidata.org/sparql';
const USER_AGENT = 'gods-eye-view-build-dams';
const TIMEOUT_MS = 280_000;
const DAM_CLASS = '?d wdt:P31/wdt:P279* wd:Q12323 .';

/** The five requests, by the file name each answer is saved under. */
export const QUERIES = Object.freeze({
  'osm.json':
    '[out:json][timeout:240];(nwr["waterway"="dam"]["wikidata"];nwr["waterway"="dam"]["height"];nwr["waterway"="dam"]["wikipedia"];nwr["man_made"="dam"]["wikidata"];nwr["building"="dam"]["wikidata"];);out tags center;',
  'named.json':
    '[out:json][timeout:240][maxsize:1000000000];nwr["waterway"="dam"]["name"][!"wikidata"][!"height"][!"wikipedia"];out tags center;',
  'wp.csv': `SELECT ?d ?w WHERE { ${DAM_CLASS} ?a schema:about ?d ; schema:isPartOf ?w . FILTER(CONTAINS(STR(?w), "wikipedia.org")) }`,
  'heights.csv': `SELECT ?d ?h WHERE { ${DAM_CLASS} ?d p:P2048 ?s . ?s a wikibase:BestRank ; psn:P2048/wikibase:quantityAmount ?h }`,
  'pos.csv': `SELECT ?d ?c ?l WHERE { ${DAM_CLASS} ?d wdt:P625 ?c . OPTIONAL { ?d rdfs:label ?l FILTER(LANG(?l)="en") } }`,
});

const MIN_HEIGHT_M = 15;
const MAX_HEIGHT_M = 340;
const FEET_M = 0.3048;
const KM_PER_DEGREE = 111.195;
const NEAR_KM = 0.5;
const SAME_NAME_KM = 2;
const DUPLICATE_KM = 0.3;
/** Wikipedias with many bot-written articles: they do not make a dam known. */
const BOT_WIKIS = new Set(['ceb', 'sv', 'war']);
const TAGS = [
  'name',
  'name:en',
  'operator',
  'height',
  'waterway',
  'wikidata',
  'wikipedia',
  'start_date',
];

const within = (metres) => metres > 0 && metres < MAX_HEIGHT_M;

/**
 * The leading number of an OSM `height` tag in metres (feet when `ft` or `'`
 * follows), or null when there is none above 0 and below 340 m.
 */
export function heightMetres(value) {
  const match = /^\s*(\d+(?:\.\d+)?|\.\d+)\s*(ft\b|')?/i.exec(value ?? '');
  if (!match) return null;
  const metres = Number(match[1]) * (match[2] ? FEET_M : 1);
  return within(metres) ? metres : null;
}

const qid = (url) => url.slice(url.lastIndexOf('/') + 1);
const linkedIds = (value) =>
  String(value ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
const plain = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Equirectangular distance, with the cosine of the reference's latitude. */
function km(reference, other) {
  let east = other.lon - reference.lon;
  if (east > 180) east -= 360;
  else if (east < -180) east += 360;
  return (
    KM_PER_DEGREE *
    Math.hypot(
      other.lat - reference.lat,
      east * Math.cos((reference.lat * Math.PI) / 180),
    )
  );
}

/** Points by latitude band, to look only at those that can be in reach. */
function latitudeIndex() {
  const BAND = 0.02;
  const bands = new Map();
  return {
    add(item) {
      const band = Math.floor(item.lat / BAND);
      if (!bands.has(band)) bands.set(band, []);
      bands.get(band).push(item);
    },
    /** Every item within `radius` km of `point`, with its distance. */
    near(point, radius) {
      const reach = radius / KM_PER_DEGREE;
      const last = Math.floor((point.lat + reach) / BAND);
      const found = [];
      for (let b = Math.floor((point.lat - reach) / BAND); b <= last; b++)
        for (const item of bands.get(b) ?? []) {
          const distance = km(point, item);
          if (distance <= radius) found.push({ item, distance });
        }
      return found;
    },
  };
}

const elementKey = (element) => `${element.type}/${element.id}`;
const signedId = (element) =>
  element.type === 'relation' ? -element.id : element.id;
const placeOf = (element) => element.center ?? element;
const hasPlace = (element) =>
  Number.isFinite(placeOf(element).lat) &&
  Number.isFinite(placeOf(element).lon);

/** Which element of a group stands for the dam: the lowest comes first. */
function elementRank(element) {
  const site = element.tags.type === 'site';
  if (element.type === 'relation') return site ? 2 : 0;
  return element.type === 'way' ? 1 : 3;
}

function wikidataFacts(wikipedia, heights) {
  const articles = new Set();
  for (const [dam, wiki] of wikipedia) {
    const language = /\/\/([^./]+)\.wikipedia\.org/.exec(wiki)?.[1];
    if (language && !BOT_WIKIS.has(language)) articles.add(qid(dam));
  }
  const lowest = new Map();
  for (const [dam, value] of heights) {
    const metres = Number(value);
    const id = qid(dam);
    if (within(metres))
      lowest.set(id, Math.min(metres, lowest.get(id) ?? Infinity));
  }
  return { articles, heights: lowest };
}

/** Rule 2: the OSM elements taken for their height or their article. */
function takeGroups(elements, facts) {
  const groups = new Map();
  for (const element of elements) {
    const key = element.tags.wikidata || elementKey(element);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(element);
  }
  const taken = [];
  const left = [];
  for (const [key, group] of groups) {
    const own = group
      .map((element) => heightMetres(element.tags.height))
      .filter((metres) => metres !== null);
    const height = own.length
      ? Math.max(...own)
      : (facts.heights.get(key) ?? null);
    const known =
      facts.articles.has(key) ||
      group.some((element) => element.tags.wikipedia);
    const placed = group
      .filter(hasPlace)
      .sort((a, b) => elementRank(a) - elementRank(b) || a.id - b.id);
    if (
      placed.length &&
      (height === null ? known : height >= MIN_HEIGHT_M) === true
    )
      taken.push({
        element: placed[0],
        group,
        height,
        rule: own.length
          ? 'osmHeight'
          : height === null
            ? 'article'
            : 'wikidataHeight',
        links: linkedIds(group[0].tags.wikidata),
      });
    else left.push(...group);
  }
  return { taken, left };
}

/**
 * Rule 3: Wikidata dams that no taken group links to, matched by position. Each
 * takes the nearest candidate that passes the distance or the name test.
 */
function matchPositions(candidates, positions, facts, linked) {
  const index = latitudeIndex();
  for (const element of candidates) {
    const own = heightMetres(element.tags.height);
    if (own !== null && own < MIN_HEIGHT_M) continue;
    const { lat, lon } = placeOf(element);
    index.add({ element, own, lat, lon });
  }
  const nearest = new Map();
  for (const [dam, coordinates, label] of positions) {
    const id = qid(dam);
    const height = facts.heights.get(id) ?? null;
    if (linked.has(id)) continue;
    if (height === null ? !facts.articles.has(id) : height < MIN_HEIGHT_M)
      continue;
    const point = /^Point\(([-+\d.eE]+) ([-+\d.eE]+)\)$/.exec(coordinates);
    if (!point) continue;
    const here = { lon: Number(point[1]), lat: Number(point[2]) };
    const wanted = plain(label);
    for (const { item, distance } of index.near(here, SAME_NAME_KM)) {
      const { tags } = item.element;
      const passes =
        distance <= NEAR_KM ||
        (wanted !== '' &&
          [tags.name, tags['name:en']].some((name) => plain(name) === wanted));
      if (!passes) continue;
      const pair = { q: id, item, distance, height };
      const best = nearest.get(id);
      if (
        !best ||
        distance < best.distance ||
        (distance === best.distance &&
          byText(elementKey(item.element), elementKey(best.item.element)) < 0)
      )
        nearest.set(id, pair);
    }
  }
  const used = new Set();
  const matched = [];
  for (const { q, item, distance, height } of [...nearest.values()].sort(
    (a, b) => a.distance - b.distance || byText(a.q, b.q),
  )) {
    const { element, own } = item;
    if (used.has(element)) continue;
    used.add(element);
    matched.push({
      element,
      height: own ?? height,
      rule: distance > NEAR_KM ? 'sameName' : 'position',
      links: [q, ...linkedIds(element.tags.wikidata)],
    });
  }
  return matched;
}

/** The centre of the bounding box of any GeoJSON geometry. */
function boxCentre(geometry) {
  const points = [];
  const visit = (value) => {
    if (typeof value?.[0] === 'number') points.push(value);
    else for (const inner of value ?? []) visit(inner);
  };
  visit(geometry?.coordinates);
  if (!points.length) return null;
  let lons = points.map((point) => point[0]);
  const lats = points.map((point) => point[1]);
  const span = (values) => [
    values.reduce((a, b) => Math.min(a, b)),
    values.reduce((a, b) => Math.max(a, b)),
  ];
  let [west, east] = span(lons);
  if (east - west > 180) {
    lons = lons.map((lon) => (lon < 0 ? lon + 360 : lon));
    [west, east] = span(lons);
  }
  const [south, north] = span(lats);
  const lon = (west + east) / 2;
  return { lat: (south + north) / 2, lon: lon > 180 ? lon - 360 : lon };
}

/** Rule 4: leave out dams already in the file, then close pairs among the new. */
function removeDuplicates(dams, existing) {
  const links = new Set();
  const ids = new Set();
  const centres = latitudeIndex();
  for (const feature of existing) {
    const { properties = {} } = feature;
    for (const link of linkedIds(
      properties.tags?.wikidata ?? properties.wikidata,
    ))
      links.add(link);
    ids.add(properties.osm_id ?? feature.id);
    const centre = boxCentre(feature.geometry);
    if (centre) centres.add(centre);
  }
  // The rule measures from the existing entry, so its latitude gives the
  // cosine: search a little wider, then measure again from the entry.
  const isOld = (dam) =>
    dam.links.some((link) => links.has(link)) ||
    ids.has(signedId(dam.element)) ||
    centres
      .near(dam, DUPLICATE_KM * 2)
      .some(({ item }) => km(item, dam) <= DUPLICATE_KM);
  const fresh = dams.filter((dam) => !isOld(dam));

  const kept = [];
  const taken = latitudeIndex();
  fresh.sort(
    (a, b) =>
      (b.height ?? 0) - (a.height ?? 0) ||
      signedId(a.element) - signedId(b.element),
  );
  for (const dam of fresh) {
    const close = taken
      .near(dam, DUPLICATE_KM * 2)
      .some(({ item }) => km(item, dam) <= DUPLICATE_KM);
    if (close) continue;
    taken.add(dam);
    kept.push(dam);
  }
  return {
    kept,
    alreadyInFile: dams.length - fresh.length,
    closeToNew: fresh.length - kept.length,
  };
}

const rounded = (value) => Number(value.toFixed(6));

function toFeature({ element }) {
  const id = signedId(element);
  const { lat, lon } = placeOf(element);
  const tags = {};
  for (const key of TAGS)
    if (element.tags[key] !== undefined) tags[key] = element.tags[key];
  return {
    id,
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [rounded(lon), rounded(lat)] },
    properties: {
      ...(tags.name !== undefined && { name: tags.name }),
      tags,
      osm_id: id,
      osm_type: element.type,
    },
  };
}

/**
 * Choose the dams to add. Pure: the same inputs give the same result in any
 * order.
 * @param {object} inputs
 * @param {object[]} inputs.osm Overpass elements with a height, article or link.
 * @param {object[]} inputs.named Other named Overpass dam elements.
 * @param {string[][]} inputs.wikipedia Wikidata rows `[dam, wiki]`.
 * @param {string[][]} inputs.heights Wikidata rows `[dam, metres]`.
 * @param {string[][]} inputs.positions Wikidata rows `[dam, Point, label]`.
 * @param {object[]} existing Features already in the file.
 * @returns {{features: object[], counts: object}} New point features by id.
 */
export function selectLargeDams(inputs, existing = []) {
  const facts = wikidataFacts(inputs.wikipedia, inputs.heights);
  const { taken, left } = takeGroups(inputs.osm, facts);
  const linked = new Set(taken.flatMap((dam) => dam.links));
  const inOsm = new Set(inputs.osm.map(elementKey));
  const candidates = [
    ...left,
    ...inputs.named.filter((element) => !inOsm.has(elementKey(element))),
  ].filter((element) => element.tags.name && hasPlace(element));
  const matched = matchPositions(candidates, inputs.positions, facts, linked);
  const dams = [...taken, ...matched].map((dam) => ({
    ...dam,
    lat: placeOf(dam.element).lat,
    lon: placeOf(dam.element).lon,
  }));
  const { kept, alreadyInFile, closeToNew } = removeDuplicates(dams, existing);
  const added = {
    osmHeight: 0,
    wikidataHeight: 0,
    article: 0,
    position: 0,
    sameName: 0,
  };
  for (const dam of kept) added[dam.rule] += 1;
  return {
    features: kept.map(toFeature).sort((a, b) => a.id - b.id),
    counts: {
      added,
      taken: taken.length,
      matched: matched.length,
      alreadyInFile,
      closeToNew,
    },
  };
}

/**
 * The new text of the dams file: its lines without `osm_type`, byte for byte,
 * then the chosen dams.
 */
export function buildDamsText(text, inputs) {
  const kept = [];
  const existing = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const feature = JSON.parse(line);
    if (feature.properties?.osm_type) continue;
    kept.push(line);
    existing.push(feature);
  }
  const { features, counts } = selectLargeDams(inputs, existing);
  const lines = [...kept, ...features.map((f) => JSON.stringify(f))];
  return {
    text: `${lines.join('\n')}\n`,
    counts: { ...counts, existing: kept.length, total: lines.length },
  };
}

function overpassElements(name, text) {
  const answer = JSON.parse(text);
  if (/runtime error/i.test(answer.remark ?? ''))
    throw new Error(`${name}: ${answer.remark}`);
  if (!answer.elements?.length) throw new Error(`${name}: no elements`);
  return answer.elements;
}

/** Data rows of a Wikidata CSV answer; refuses one that was cut off. */
function wikidataRows(name, text) {
  const [header = [], ...rows] = parseCsvRows(text);
  const whole = rows.every(
    (row) =>
      row.length === header.length &&
      row[0].startsWith('http://www.wikidata.org/entity/'),
  );
  if (!rows.length || !whole) throw new Error(`${name}: incomplete answer`);
  return rows;
}

/** Turn the five answers, by file name, into selectLargeDams's inputs. */
export function parseInputs(texts) {
  return {
    osm: overpassElements('osm.json', texts['osm.json']),
    named: overpassElements('named.json', texts['named.json']),
    wikipedia: wikidataRows('wp.csv', texts['wp.csv']),
    heights: wikidataRows('heights.csv', texts['heights.csv']),
    positions: wikidataRows('pos.csv', texts['pos.csv']),
  };
}

/** Ask Overpass and Wikidata, one request at a time. */
export async function fetchAnswers({
  fetchImpl = globalThis.fetch,
  save = null,
} = {}) {
  if (save) await mkdir(save, { recursive: true });
  const texts = {};
  for (const [name, query] of Object.entries(QUERIES)) {
    const overpass = name.endsWith('.json');
    const response = await fetchImpl(overpass ? OVERPASS : SPARQL, {
      method: 'POST',
      headers: {
        'User-Agent': USER_AGENT,
        ...(!overpass && { Accept: 'text/csv' }),
      },
      body: new URLSearchParams(overpass ? { data: query } : { query }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    texts[name] = await response.text();
    if (save) await writeFile(path.join(save, name), texts[name]);
    console.log(`fetched ${name}`);
  }
  return texts;
}

/** `--from DIR` or `--save DIR`; anything else is refused. */
export function parseArgs(argv) {
  const options = { from: null, save: null };
  for (let i = 0; i < argv.length; i += 2) {
    const key = { '--from': 'from', '--save': 'save' }[argv[i]];
    if (!key) throw new Error(`Unknown argument: ${argv[i]}`);
    if (!argv[i + 1] || argv[i + 1].startsWith('--'))
      throw new Error(`${argv[i]} takes a directory`);
    options[key] = argv[i + 1];
  }
  if (options.from && options.save)
    throw new Error('--save keeps fetched answers: not with --from');
  return options;
}

async function main(argv) {
  const { from, save } = parseArgs(argv);
  const texts = from
    ? Object.fromEntries(
        await Promise.all(
          Object.keys(QUERIES).map(async (name) => [
            name,
            await readFile(path.join(from, name), 'utf8'),
          ]),
        ),
      )
    : await fetchAnswers({ save });
  const { text, counts } = buildDamsText(
    await readFile(OUT, 'utf8'),
    parseInputs(texts),
  );
  await writeFile(OUT, text);
  console.log(JSON.stringify(counts, null, 2));
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  await main(process.argv.slice(2));
