"use strict";
import _ from "lodash";
import jsonld from "jsonld";
//import axios from 'axios'

// old hard coded to geodex. now retrieved in state object
// const getJsonLD =  async function (object){
//
//     const fetchURL = `https://dx.geodex.org/id/summoned${object}`
//     console.log(fetchURL);
//     var url = new URL(fetchURL);
//     return axios.get(url).then (
//     //const content = await rawResponse.json();
//     function(r) {
//         var content = r.data;
//         //console.log(contentAsText);
//         if (typeof content === String) {
//             content = content.replace("http://schema.org/", "https://schema.org/")
//         } else {
//             content = JSON.stringify(content)
//             content = content.replace("http://schema.org/", "https://schema.org/")
//         }
//
//         var jsonldObject = JSON.parse(content)
//
//     //console.log(content);
//          return jsonldObject
//     }
//
//     )
//
// }

/**
 * JSON-LD @type may be compact ("Dataset"), expanded (https://schema.org/Dataset),
 * schema:Dataset, or an array of types.
 */
/** True if @type is schema:GeoShape (data may use "Geoshape" vs "GeoShape"). */
const isGeoShapeType = function (t) {
  if (typeof t !== "string") return false;
  const leaf = t.includes("#") ? t.split("#").pop() : t.split("/").pop();
  return (leaf || "").toLowerCase() === "geoshape";
};

const matchesSchemaType = function (typeVal, localName) {
  if (typeVal == null) return false;
  const candidates = new Set([
    localName,
    `schema:${localName}`,
    `https://schema.org/${localName}`,
    `http://schema.org/${localName}`,
  ]);
  const ok = (t) => {
    if (typeof t !== "string") return false;
    if (candidates.has(t)) return true;
    return t.endsWith(`/${localName}`) || t.endsWith(`#${localName}`);
  };
  if (Array.isArray(typeVal)) return typeVal.some(ok);
  return ok(typeVal);
};

const frameJsonLD = async function (jsonldObj, schemaType) {
  let frame = JSON.parse(`
{
  "@context": {
    "@vocab": "https://schema.org/",
        "rdf": "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
        "rdfs": "http://www.w3.org/2000/01/rdf-schema#",
        "schema": "https://schema.org/",
        "xsd": "http://www.w3.org/2001/XMLSchema#"
  },
  "@type": "schema:${schemaType}"
}`);

  return jsonld.frame(jsonldObj, frame);
};

const normalizeJsonLdValue = function (value) {
  if (Array.isArray(value)) {
    return value.map((v) => normalizeJsonLdValue(v));
  }
  if (value && typeof value === "object") {
    if (Object.prototype.hasOwnProperty.call(value, "@value")) {
      const literalValue = value["@value"];
      if (
        literalValue == null ||
        typeof literalValue === "string" ||
        typeof literalValue === "number" ||
        typeof literalValue === "boolean"
      ) {
        return literalValue;
      }
      return value;
    }
    if (
      Object.prototype.hasOwnProperty.call(value, "@id") &&
      Object.keys(value).length === 1
    ) {
      return value["@id"];
    }
  }
  return value;
};

const getFirstDisplayScalar = function (value) {
  const values = Array.isArray(value) ? value : [value];
  for (const v of values) {
    const normalized = normalizeJsonLdValue(v);
    if (
      typeof normalized === "string" ||
      typeof normalized === "number" ||
      typeof normalized === "boolean"
    ) {
      const s = String(normalized).trim();
      if (s) return s;
      continue;
    }
    if (normalized && typeof normalized === "object") {
      if (Object.prototype.hasOwnProperty.call(normalized, "value")) {
        const fromValue = getFirstDisplayScalar(normalized.value);
        if (fromValue) return fromValue;
      }
      if (Object.prototype.hasOwnProperty.call(normalized, "name")) {
        const fromName = getFirstDisplayScalar(normalized.name);
        if (fromName) return fromName;
      }
      if (Object.prototype.hasOwnProperty.call(normalized, "@id")) {
        const fromId = String(normalized["@id"] || "").trim();
        if (fromId) return fromId;
      }
      if (Object.prototype.hasOwnProperty.call(normalized, "@value")) {
        const fromAtValue = String(normalized["@value"] || "").trim();
        if (fromAtValue) return fromAtValue;
      }
    }
  }
  return "";
};

const schemaItem = function (name, json_compacted, noSchemaMessage = "") {
  if (json_compacted == null) return noSchemaMessage;
  let s_name = json_compacted["https://schema.org/" + name]
    ? json_compacted["https://schema.org/" + name]
    : json_compacted["http://schema.org/" + name]
    ? json_compacted["http://schema.org/" + name]
    : json_compacted[name]
    ? json_compacted[name]
    : noSchemaMessage;
  return normalizeJsonLdValue(s_name);
};
const hasSchemaProperty = function (name, jsonObj) {
  if (jsonObj === undefined) return false;
   
  if (
    Object.prototype.hasOwnProperty.call(jsonObj, "https://schema.org/" + name) ||
    Object.prototype.hasOwnProperty.call(jsonObj, "http://schema.org/" + name) ||
    Object.prototype.hasOwnProperty.call(jsonObj, name)
  )
    return true;
};
const geoplacename = function (s_spatialCoverage) {
  var placename = "";
  if (Array.isArray(s_spatialCoverage)) {
    var s_place = s_spatialCoverage.find((obj) =>
      hasSchemaProperty("name", obj)
    );
    placename = s_place ? schemaItem("name", s_place) : "";
  } else {
    placename = hasSchemaProperty("name", s_spatialCoverage)
      ? schemaItem("name", s_spatialCoverage)
      : null;
  }
  return placename;
};
const getFirstGeoShape = function (s_spatialCoverage, shapetype) {
  let geo;
  // box, poly
  if (Array.isArray(s_spatialCoverage)) {
    //geo = s_spatialCoverage.find((obj) => hasSchemaProperty('geo',obj) );
    let spatialC = s_spatialCoverage.filter((obj) =>
      hasSchemaProperty("geo", obj)
    );
    let spatialCofType = spatialC.find(function (obj) {
      let geoInternal = schemaItem("geo", obj);
      return hasSchemaProperty(shapetype, geoInternal);
    });
    if (spatialCofType) geo = schemaItem("geo", spatialCofType);
  } else {
    geo = hasSchemaProperty("geo", s_spatialCoverage)
      ? schemaItem("geo", s_spatialCoverage)
      : null;
  }
  if (Array.isArray(geo)) {
    // get first match
    geo = geo.find(
      (obj) =>
        isGeoShapeType(obj["@type"]) && hasSchemaProperty(shapetype, obj)
    );
  }
  if (geo) {
    //console.log(geo['@type'])
    if (isGeoShapeType(geo["@type"]) && hasSchemaProperty(shapetype, geo)) {
      var g = schemaItem(shapetype, geo);
      var coords = g
        .replaceAll(",", " ")
        .split(" ")
        .filter((e) => e.trim().length > 0);

      var forLeaflet = [];
      for (var i = 0; i < coords.length; i = i + 2) {
        forLeaflet.push([parseFloat(coords[i]), parseFloat(coords[i + 1])]);
      }
      return forLeaflet;
    }
  }
  return null;
};

// "@type": "https://schema.org/GeoCoordinates",
//     "https://schema.org/latitude": 43.10841,
//     "https://schema.org/longitude": -118.25872000000001
const getGeoCoordinates = function (s_spatialCoverage) {
  // box, poly
  var geo = [];
  var coords = null;
  if (Array.isArray(s_spatialCoverage)) {
    // geo = s_spatialCoverage.find((obj) => hasSchemaProperty('geo',obj) )
    let spatialC = s_spatialCoverage.filter((obj) =>
      hasSchemaProperty("geo", obj)
    );
    let spatialCofType = spatialC.filter(function (obj) {
      let geoInternal = schemaItem("geo", obj);
      const gt = geoInternal && geoInternal["@type"];
      return typeof gt === "string" && gt.endsWith("GeoCoordinates");
    });
    if (spatialCofType) {
      spatialCofType = spatialCofType.map(function (obj) {
        let geoInternal = schemaItem("geo", obj);
        if (geoInternal["@type"].endsWith("GeoCoordinates")) {
          return geoInternal;
        }
      });
    }
    if (spatialCofType) geo = spatialCofType;
  } else {
    if (hasSchemaProperty("geo", s_spatialCoverage)) {
      geo = schemaItem("geo", s_spatialCoverage);
    }
  }
  // sometimes obj has no @type..

  if (Array.isArray(geo)) {
    geo = geo.filter((obj) => obj["@type"].endsWith("GeoCoordinates"));

    coords = geo.map(function (obj) {
      var lat = schemaItem("latitude", obj);
      var lon = schemaItem("longitude", obj);
      if (lat && lon) {
        return [parseFloat(lat), parseFloat(lon)];
      }
    });
  } else {
    if (geo["@type"].endsWith("GeoCoordinates")) {
      var lat = schemaItem("latitude", geo);
      var lon = schemaItem("longitude", geo);
      if (lat && lon) {
        coords = [[parseFloat(lat), parseFloat(lon)]];
      }
    }
  }
  return coords;
};
const matchDistributions = function (s_distribution, s_encodingFormatArray) {
  var downloads = [];
  if (s_encodingFormatArray === undefined || s_encodingFormatArray.length < 1)
    return downloads;
  //if (! s_distribution &&  ! s_url) return [];
  if (!s_distribution) return downloads;
  if (Array.isArray(s_distribution)) {
    let matched = s_distribution.filter((obj) => {
      let encodingFormats = schemaItem("encodingFormat", obj);
      if (encodingFormats == undefined) return null; // in filter

      if (Array.isArray(encodingFormats)) {
        return encodingFormats.find((ef) => s_encodingFormatArray.includes(ef));
      } else {
        if (s_encodingFormatArray.contains(encodingFormats)) return obj;
      }
      return null; // in filter
    });
    if (matched) {
      return downloads.concat(makeLinkObj(matched));
    }
    return downloads;
  } else {
    let encodingFormats = schemaItem("encodingFormat", s_distribution);
    if (encodingFormats == undefined) return downloads;
    if (Array.isArray(encodingFormats)) {
      let matchesAFormat = encodingFormats.find((aFormat) =>
        s_encodingFormatArray.includes(aFormat)
      );
      if (matchesAFormat)
        downloads = downloads.concat(makeLinkObj(s_distribution));
    } else {
      if (s_encodingFormatArray.includes(encodingFormats))
        downloads = downloads.concat(makeLinkObj(s_distribution));
    }
  }
  // if (s_url) {
  //    var link =  {
  //         distType: "URL",
  //             contentUrl: s_url,
  //         encodingFormat: "Website",
  //         name: "Document URL"
  //     }
  //     downloads.push(link)
  // }
  return downloads;
};
/** Drop duplicate distribution rows (same URL + format), e.g. from expanded JSON-LD / SPARQL. */
function dedupeDistributionDownloads(downloads) {
  if (!Array.isArray(downloads) || downloads.length < 2) return downloads;
  const seen = new Set();
  const out = [];
  for (const d of downloads) {
    const url = String(d.contentUrl ?? "").trim();
    const fmt = String(d.encodingFormat ?? "").trim();
    const key =
      url !== ""
        ? `${url}\0${fmt}`
        : `__nourl__\0${String(d.linkName ?? "")}\0${fmt}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}

const getDistributions = function (s_distribution) {
  var downloads = [];
  //if (! s_distribution &&  ! s_url) return [];
  if (!s_distribution) return [];
  if (Array.isArray(s_distribution)) {
    s_distribution.map(
      (obj) => (downloads = downloads.concat(makeLinkObj(obj)))
    );
  } else {
    downloads = downloads.concat(makeLinkObj(s_distribution));
  }
  // if (s_url) {
  //    var link =  {
  //         distType: "URL",
  //             contentUrl: s_url,
  //         encodingFormat: "Website",
  //         name: "Document URL"
  //     }
  //     downloads.push(link)
  // }
  return dedupeDistributionDownloads(downloads);
};

// Placeholder values seen in harvested JSON-LD (e.g. temporalCoverage "None/None").
const EMPTY_DATE_TOKENS = new Set(["", "none", "null", "unknown", ".."]);

/**
 * Format a date value for display as YYYY-MM-DD.
 * Returns "" for missing, placeholder or unparseable values so callers can hide the row.
 * ISO dates are kept as written (no timezone shift); year or year-month precision is kept.
 */
const formatDateToYYYYMMDD = function (value) {
  if (value === null || value === undefined) return "";
  const s = String(value).trim();
  if (EMPTY_DATE_TOKENS.has(s.toLowerCase())) return "";
  const iso = s.match(/^\d{4}(-\d{2}){0,2}(?=$|[T\s])/);
  if (iso) return iso[0];
  const date = new Date(s);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Start and end date of a dataset for display.
 * Uses start_datetime/end_datetime (STAC-style, e.g. ecological forecasts), then
 * startDate/endDate, then the schema.org temporalCoverage ISO interval ("start/end").
 */
const getTemporalRange = function (json_compacted) {
  const pick = (name) =>
    formatDateToYYYYMMDD(getFirstDisplayScalar(schemaItem(name, json_compacted)));
  let start = pick("start_datetime") || pick("startDate");
  let end = pick("end_datetime") || pick("endDate");
  if (!start && !end) {
    const tc = getFirstDisplayScalar(schemaItem("temporalCoverage", json_compacted));
    if (tc) {
      const [from, to] = String(tc).split("/");
      start = formatDateToYYYYMMDD(from);
      end = formatDateToYYYYMMDD(to);
    }
  }
  return { start, end };
};

const makeLinkObj = function (obj_dist) {
  var downloads = [];
  let url = "";
  let name = "";
  let linkName = "";
  let encodingFormats = "";
  let description = "";
  if (hasSchemaProperty("url", obj_dist)) {
    url = schemaItem("url", obj_dist);
  } else if (hasSchemaProperty("contentUrl", obj_dist)) {
    let contentUrl = schemaItem("contentUrl", obj_dist);
    if (_.isString(contentUrl)) {
      url = contentUrl;
    } else {
      if (_.isObject(contentUrl)) {
        if (Object.prototype.hasOwnProperty.call(contentUrl, "@id")) {
          url = contentUrl["@id"];
        }
      }
    }
  }
  encodingFormats = schemaItem("encodingFormat", obj_dist);
  description = schemaItem("description", obj_dist);

  if (Array.isArray(encodingFormats)) {
    // for (let e=0 ; e < encodingFormats.length; e++ )
    // {
    //     name =  schemaItem('name', obj_dist);
    //     linkName = hasSchemaProperty('name',obj_dist)?
    //         `${schemaItem('name', obj_dist)} format:${encodingFormats[e]}`:
    //         `${encodingFormats[e]}`;
    //     downloads.push ({
    //             distType: name,
    //             contentUrl: url,
    //             encodingFormat: encodingFormats[e],
    //             name: name,
    //             linkName:encodingFormats[e]
    //         }
    //     )
    // }
    let encodingFormatString = encodingFormats.join(" ; ");
    name = schemaItem("name", obj_dist);
    linkName = hasSchemaProperty("name", obj_dist)
      ? `${schemaItem("name", obj_dist)} format:${encodingFormatString}`
      : `${encodingFormatString}`;
    downloads.push({
      distType: name,
      contentUrl: url,
      encodingFormat: encodingFormatString,
      name: name,
      linkName: linkName,
      description: description,
    });
  } else {
    name = hasSchemaProperty("name", obj_dist)
      ? schemaItem("name", obj_dist)
      : encodingFormats;

    if (_.isEmpty(encodingFormats)) {
      linkName = name;
    } else {
      //linkName= encodingFormats
      linkName = hasSchemaProperty("name", obj_dist)
        ? `${schemaItem("name", obj_dist)} format:${encodingFormats}`
        : `${encodingFormats}`;
    }
    downloads.push({
      distType: name,
      contentUrl: url,
      encodingFormat: encodingFormats,
      name: name,
      linkName: linkName,
      description: description,
    });
  }
  return downloads;
};

// module.exports.getJsonLD = getJsonLD;
// module.exports.schemaItem =schemaItem
// module.exports.hasSchemaProperty =hasSchemaProperty
// module.exports.geoplacename=geoplacename
// module.exports.getFirstGeoShape=getFirstGeoShape
// module.exports.getGeoCoordinates=getGeoCoordinates
// module.exports.getDistributions=getDistributions
// module.exports.makeLinkObj=makeLinkObj

export {
  //  getJsonLD,
  frameJsonLD,
  matchesSchemaType,
  schemaItem,
  hasSchemaProperty,
  getGeoCoordinates,
  geoplacename,
  getFirstGeoShape,
  getDistributions,
  makeLinkObj,
  matchDistributions,
  formatDateToYYYYMMDD,
  getTemporalRange,
  getFirstDisplayScalar,
};
