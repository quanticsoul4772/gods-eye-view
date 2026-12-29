# Dams

The first 706 entries were extracted from local decoded OpenInfraMap/PostGIS layers
(two of them from the OpenStreetMap API, see below). The others are
[large dams added](#large-dams-added) from OpenStreetMap.

Filters of the extract: `waterway=dam`, `man_made=dam`, or `building=dam`.

Feature count: 5,945

Runtime output: `dams.geojsonl`

License: Open Database License (ODbL) 1.0. Keep the OpenStreetMap contributor
attribution and the Open Infrastructure Map source credit when redistributing
this derived database.

The public-release snapshot removes contact-oriented fields and note values
that contain email or phone identifiers. The runtime layer does not display or
depend on those fields.

## OSM API additions

Two dams come from the public OpenStreetMap API rather than the extract:

- Acaray: [way 262532166](https://www.openstreetmap.org/way/262532166), its closed outline of nine nodes.
- Represa Yacyretá-Apipé: [relation 5671745](https://www.openstreetmap.org/relation/5671745), its eight outer ways joined into one closed outline.

Both are under the same ODbL 1.0; the relation keeps the extract's negative ID (-5671745).
Keep both as polygons: the Dams layer skips LineStrings.

The layer puts a polygon's marker at the centre of its bounding sphere. The Yacyretá outline is L-shaped, so its
marker sits about 1.6 km from the outline, over the reservoir.

## Large dams added

The extract took mostly the power plant table, so most large dams were missing.
`node scripts/build-dams.mjs` adds 5,239 large or well-known dams from
OpenStreetMap, as points, after the first 706 lines. The data is of 2026-12-29.

Sources and licences:

- Positions, names and tags come from OpenStreetMap, read through the
  [Overpass API](https://overpass-api.de/) (ODbL 1.0, © OpenStreetMap contributors).
- [Wikidata](https://www.wikidata.org/) (CC0) was used only to choose: heights,
  which dams have a Wikipedia article, and where a dam is that OpenStreetMap does
  not link to it. No Wikidata value is stored in the file.

Rule:

- An OpenStreetMap dam (elements with the same `wikidata` tag count as one) is
  taken when its height is 15 m or more (its `height` tag, else the lowest
  Wikidata height), or when no height is known and it has a Wikipedia article or
  a `wikipedia` tag. Articles only on the `ceb`, `sv` or `war` Wikipedias,
  which have many bot articles, do not count.
- A Wikidata dam of 15 m or more (or of unknown height, with an article) that no
  taken element links to takes the nearest named OpenStreetMap dam that is
  within 0.5 km, or within 2 km and has the same name. A match this way has no
  link in OpenStreetMap, so it can be a neighbouring structure.
- A dam already in the file (same `wikidata` or OSM id, or within 0.3 km) is left
  out, and of two new dams within 0.3 km only the higher stays.

Dams with no height, no article and no Wikidata position are still missing. So are
dams that this rule cannot find in OpenStreetMap: for example one with no element
within 0.5 km of its Wikidata position and none of the same name within 2 km.

Rebuild: `node scripts/build-dams.mjs` fetches today's data, so the count changes.
`--save DIR` keeps the five answers and `--from DIR` builds from them again. Only
the entries with `osm_type` are replaced. Update the counts in this file and
where the documents state them.
