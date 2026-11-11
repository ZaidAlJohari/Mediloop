# Nearby offline directory

`uae-health-places.json` is a derived database of OpenStreetMap data.

- Data © OpenStreetMap contributors, available under the Open Database License (ODbL 1.0):
  https://www.openstreetmap.org/copyright
- Source: Geofabrik `gcc-states` extract. The data date is stored in the file (`dataDate`) and shown in the app.
- Contents: hospitals, clinics, doctors and pharmacies (`amenity` / `healthcare` tags) inside an approximate UAE
  outline, with only the tags the app displays. Nothing here is MediLoop-verified; it is community-mapped data.
- This derived database is offered under the ODbL. Regenerate it with:

```
curl -L -o /tmp/gcc-states.osm.pbf https://download.geofabrik.de/asia/gcc-states-latest.osm.pbf
node scripts/build-nearby-snapshot.mjs /tmp/gcc-states.osm.pbf
```
