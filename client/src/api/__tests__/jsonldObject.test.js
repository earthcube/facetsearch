import test from "node:test";
import assert from "node:assert/strict";
import {
  schemaItem,
  getDistributions,
  getFirstDisplayScalar,
  formatDateToYYYYMMDD,
  getTemporalRange,
} from "../jsonldObject.js";

test("schemaItem unwraps JSON-LD @value and simple @id objects", () => {
  const obj = {
    name: { "@language": "en", "@value": "PANGAEA" },
    url: { "@id": "https://doi.pangaea.de/10.1594/PANGAEA.887477" },
  };

  assert.equal(schemaItem("name", obj), "PANGAEA");
  assert.equal(schemaItem("url", obj), "https://doi.pangaea.de/10.1594/PANGAEA.887477");
});

test("getDistributions builds display-friendly strings from language-tagged values", () => {
  const downloads = getDistributions({
    name: { "@language": "en", "@value": "Dataset package" },
    contentUrl: { "@id": "https://example.org/file.zip" },
    encodingFormat: { "@language": "en", "@value": "application/zip" },
  });

  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].name, "Dataset package");
  assert.equal(downloads[0].encodingFormat, "application/zip");
  assert.equal(downloads[0].linkName, "Dataset package format:application/zip");
  assert.equal(downloads[0].contentUrl, "https://example.org/file.zip");
});

test("getFirstDisplayScalar selects a string from array/object identifier shapes", () => {
  const identifier = [
    { value: { "@language": "en", "@value": " " } },
    { value: { "@language": "en", "@value": "https://doi.org/10.1594/PANGAEA.887477" } },
  ];
  assert.equal(
    getFirstDisplayScalar(identifier),
    "https://doi.org/10.1594/PANGAEA.887477"
  );
});

test("formatDateToYYYYMMDD returns empty for missing, placeholder or invalid dates", () => {
  for (const v of [undefined, null, "", "None", "null", "..", "not a date"]) {
    assert.equal(formatDateToYYYYMMDD(v), "", `value ${JSON.stringify(v)}`);
  }
});

test("formatDateToYYYYMMDD keeps ISO dates as written (no timezone shift)", () => {
  assert.equal(formatDateToYYYYMMDD("2022-05-31"), "2022-05-31");
  assert.equal(formatDateToYYYYMMDD("2022-05-31T00:00:00Z"), "2022-05-31");
  assert.equal(formatDateToYYYYMMDD("2015"), "2015");
  assert.equal(formatDateToYYYYMMDD("2015-06"), "2015-06");
});

test("getTemporalRange prefers start_datetime/end_datetime", () => {
  const ds = {
    "https://schema.org/start_datetime": "2022-05-31",
    "https://schema.org/end_datetime": "2024-03-09",
    temporalCoverage: "2000/2001",
  };
  assert.deepEqual(getTemporalRange(ds), { start: "2022-05-31", end: "2024-03-09" });
});

test("getTemporalRange falls back to the temporalCoverage interval", () => {
  assert.deepEqual(getTemporalRange({ temporalCoverage: "2010/2011" }), { start: "2010", end: "2011" });
  assert.deepEqual(getTemporalRange({ temporalCoverage: "1970-02-17/2017-10-26" }), { start: "1970-02-17", end: "2017-10-26" });
  assert.deepEqual(getTemporalRange({ temporalCoverage: "2022-09-15/" }), { start: "2022-09-15", end: "" });
  assert.deepEqual(getTemporalRange({ temporalCoverage: "None/None" }), { start: "", end: "" });
  assert.deepEqual(getTemporalRange({ temporalCoverage: "2019-06-01" }), { start: "2019-06-01", end: "" });
});

test("getTemporalRange returns empty dates when nothing is available", () => {
  assert.deepEqual(getTemporalRange({}), { start: "", end: "" });
  assert.deepEqual(getTemporalRange(null), { start: "", end: "" });
});
