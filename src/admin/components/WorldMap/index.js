import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "@wordpress/element";
import { Button, Tooltip, VisuallyHidden } from "@wordpress/components";
import { __, _n, sprintf } from "@wordpress/i18n";
import { Choropleth, projectionById, useGeoMap } from "@nivo/geo";
import { scaleQuantize, scaleThreshold } from "d3-scale";

import useAdminEndpoint from "../../api/useAdminEndpoint";
import { createLogger } from "../../logger";
import DataState from "../DataState";
import BpaCard from "../BpaCard";
import { ADMIN_CONFIG } from "../../constants";
import {
  getCountryFlagClass,
  getCountryLabel,
  isUnknownCountryCode,
} from "../../lib/countryNames";
import {
  buildHeatmapThemeColorRange,
  DEFAULT_HEATMAP_THEME_COLOR,
  HEATMAP_THEME_COLOR_PROPERTY,
} from "../../lib/heatmapTheme";
import { getLocationLabel } from "../../lib/locationLabel";
import worldGeo from "../../data/world-countries.geojson";
import {
  CITY_CLUSTER_RADIUS_PX,
  CITY_SPIDER_DURATION_MS,
  CLUSTER_BURST_DURATION_MS,
  CLUSTER_GATHER_DURATION_MS,
  VIEWPORT_ZOOM_FACTOR,
  WHEEL_DELTA_PER_DOUBLING,
  clusterPoints,
  createZoomPath,
  easeInOutCubic,
  easeOutCubic,
  getClusterFocusTarget,
  getClusterRadius,
  getFlyDuration,
  getSingleCityRadius,
  getSpiderOffsets,
  placeCityLabels,
  prefersReducedMotion,
} from "./cityClusters";
import {
  findCountryAt,
  getCountryFocusViewport,
  unprojectMercator,
} from "./countryFocus";

const MAX_LEGEND_ITEMS = 5;
const MAX_DATA_BUCKETS = MAX_LEGEND_ITEMS - 1;
const DEFAULT_MAP_COLOR_RANGE = buildHeatmapThemeColorRange(
  DEFAULT_HEATMAP_THEME_COLOR,
);
const NO_DATA_COLOR = "#eeeeee";
const DEFAULT_COUNTRY_STROKE_COLOR = "#ffffff";
const MAP_ACCENT_COLOR = "var(--color-3)";
const CITY_MARKER_FILL_COLOR = MAP_ACCENT_COLOR;
const CITY_MARKER_MIN_RADIUS = 3;
const CITY_MARKER_MAX_RADIUS = 16;
const CITY_MARKER_MIN_OPACITY = 0.35;
const CITY_MARKER_MAX_OPACITY = 0.9;
const CITY_MARKER_MIN_PULSE_SCALE = 1.04;
const CITY_MARKER_MAX_PULSE_SCALE = 1.18;
const FALLBACK_MAP_WIDTH = 960;
const FALLBACK_MAP_HEIGHT = 420;
const VIEWPORT_ZOOM_MIN = 1;
// Each zoom step doubles the scale (cityClusters.js), up to a street-level view of a city.
const VIEWPORT_ZOOM_MAX = 64;
const DEFAULT_PROJECTION_TRANSLATION = {
  x: 0.5,
  y: 0.5,
};
const NIVO_FEATURE_LAYER_SELECTOR = "g.nivo-geo-features";
const LEGEND_LAYER_ATTRIBUTE = "data-bbpa-world-map-role";
const LEGEND_LAYER_VALUE = "legend";
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const DEBUG_FLAG = () =>
  Boolean(window.BBPA_DEBUG ?? ADMIN_CONFIG?.settings?.debugEnabled);
const MARKER_MAP_MODES = new Set(["cities", "realtime-markers"]);
const isMarkerMapMode = (mapMode) => MARKER_MAP_MODES.has(mapMode);
const WHOLE_WORLD_VIEWPORT = Object.freeze({
  scale: VIEWPORT_ZOOM_MIN,
  translateX: 0,
  translateY: 0,
});
// Longest flight to a country: a click must answer quickly, even from the other side of the world.
const COUNTRY_FLIGHT_MAX_DURATION_MS = 800;
// On a narrow map the figures cover the top of the map: the country goes under them.
const COUNTRY_FOCUS_NARROW_WIDTH = 560;
const COUNTRY_FOCUS_NARROW_TOP_INSET = 120;
const REALTIME_MARKER_AUTO_FOCUS_PADDING_RATIO = 0.28;
const REALTIME_MARKER_SINGLE_POINT_SPAN_RATIO = 0.34;
const REALTIME_MARKER_SINGLE_POINT_TARGET_SCALE = 2.25;

const resolveMapCssColor = (color) => {
  if (typeof document === "undefined" || !document.body) {
    return color;
  }

  const probe = document.createElement("span");
  probe.style.color = color;
  document.body.appendChild(probe);
  const resolvedColor = window.getComputedStyle(probe).color;
  probe.remove();

  return resolvedColor || color;
};

const resolveMapThemeColor = () => {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return DEFAULT_HEATMAP_THEME_COLOR;
  }

  const themeColor = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue(HEATMAP_THEME_COLOR_PROPERTY)
    .trim();

  return resolveMapCssColor(themeColor || DEFAULT_HEATMAP_THEME_COLOR);
};

const getBaseProjectionScale = (width, height) => {
  if (width <= 0 || height <= 0) {
    return 130;
  }

  const widthDrivenScale = width / 6.7;
  const heightDrivenScale = height / 2.95;

  return Math.max(
    110,
    Math.min(460, Math.max(widthDrivenScale, heightDrivenScale)),
  );
};

const clampViewportAxis = (value, min, max) => {
  if (min > max) {
    return (min + max) / 2;
  }

  return clamp(value, min, max);
};

export const clampViewportToMapBounds = (
  nextViewport,
  mapWidth,
  mapHeight,
  mapContentBounds,
) => {
  const width = Math.max(0, Number(mapWidth) || 0);
  const height = Math.max(0, Number(mapHeight) || 0);
  const scale = clamp(
    Number(nextViewport?.scale) || VIEWPORT_ZOOM_MIN,
    VIEWPORT_ZOOM_MIN,
    VIEWPORT_ZOOM_MAX,
  );

  if (width <= 0 || height <= 0) {
    return {
      scale,
      translateX: Number(nextViewport?.translateX) || 0,
      translateY: Number(nextViewport?.translateY) || 0,
    };
  }

  const hasMeasuredBounds =
    mapContentBounds &&
    Number.isFinite(mapContentBounds.left) &&
    Number.isFinite(mapContentBounds.right) &&
    Number.isFinite(mapContentBounds.top) &&
    Number.isFinite(mapContentBounds.bottom);

  /*
   * Bounds are expressed in unzoomed map coordinates. The projection scales
   * around the map center and then applies the translation, so a point at
   * `x` is rendered at `width / 2 + translateX + (x - width / 2) * scale`.
   */
  const bounds = hasMeasuredBounds
    ? mapContentBounds
    : { left: 0, right: width, top: 0, bottom: height };
  const centerX = width / 2;
  const centerY = height / 2;
  const minTranslateX = width - centerX - (bounds.right - centerX) * scale;
  const maxTranslateX = -centerX - (bounds.left - centerX) * scale;
  const minTranslateY = height - centerY - (bounds.bottom - centerY) * scale;
  const maxTranslateY = -centerY - (bounds.top - centerY) * scale;

  return {
    scale,
    translateX: clampViewportAxis(
      Number(nextViewport?.translateX) || 0,
      minTranslateX,
      maxTranslateX,
    ),
    translateY: clampViewportAxis(
      Number(nextViewport?.translateY) || 0,
      minTranslateY,
      maxTranslateY,
    ),
  };
};

const getNodeDepth = (node) => {
  let depth = 0;
  let currentNode = node?.parentElement || null;

  while (currentNode) {
    depth += 1;
    currentNode = currentNode.parentElement;
  }

  return depth;
};

const COUNTRY_CODE_ALIASES = {
  EL: "GR",
  FX: "FR",
  UK: "GB",
};

const COUNTRY_CODE_ALPHA3_TO_ALPHA2_OVERRIDES = {
  NOR: "NO",
};

const convertIsoA3ToA2 = (code) => {
  const normalized = normalizeCountryCode(code);

  if (normalized.length !== 3) {
    return "";
  }

  return COUNTRY_CODE_ALPHA3_TO_ALPHA2_OVERRIDES[normalized] || "";
};

const getMapFeatureLayerNode = (svg) => {
  if (!svg) {
    return null;
  }

  const nivoFeatureLayer = svg.querySelector(NIVO_FEATURE_LAYER_SELECTOR);
  if (nivoFeatureLayer) {
    return nivoFeatureLayer;
  }

  const candidateGroups = Array.from(svg.querySelectorAll("g")).filter(
    (group) => {
      if (
        group.getAttribute(LEGEND_LAYER_ATTRIBUTE) === LEGEND_LAYER_VALUE ||
        group.querySelector(
          `[${LEGEND_LAYER_ATTRIBUTE}="${LEGEND_LAYER_VALUE}"]`,
        )
      ) {
        return false;
      }

      if (group.closest("defs, clipPath, mask, pattern")) {
        return false;
      }

      return Boolean(group.querySelector("path"));
    },
  );

  const groupsWithoutText = candidateGroups.filter(
    (group) => !group.querySelector("text"),
  );
  const groupsToScore =
    groupsWithoutText.length > 0 ? groupsWithoutText : candidateGroups;

  const bestGroup = groupsToScore
    .map((group) => {
      const pathCount = group.querySelectorAll("path").length;
      const directPathCount = group.querySelectorAll(":scope > path").length;
      const hasLegendNodes = Boolean(group.querySelector("rect, text"));
      const depth = getNodeDepth(group);

      return {
        group,
        score:
          directPathCount * 1000 +
          pathCount * 10 +
          depth -
          (hasLegendNodes ? 1000 : 0),
      };
    })
    .sort((left, right) => right.score - left.score)[0];

  if (bestGroup?.score > 0) {
    return bestGroup.group;
  }

  const firstFeaturePath = svg.querySelector("path");
  if (!firstFeaturePath) {
    return null;
  }

  const pathParent = firstFeaturePath.parentElement;
  if (pathParent?.tagName?.toLowerCase() === "g") {
    return pathParent;
  }

  const closestGroup = firstFeaturePath.closest("g");
  if (closestGroup?.tagName?.toLowerCase() === "g") {
    return closestGroup;
  }

  return null;
};

const markLegendLayerNode = (svg) => {
  if (!svg) {
    return;
  }

  Array.from(svg.querySelectorAll("g")).forEach((group) => {
    if (group.closest("defs, clipPath, mask, pattern")) {
      return;
    }

    const hasText = Boolean(group.querySelector("text"));
    const hasRect = Boolean(group.querySelector("rect"));
    const hasPath = Boolean(group.querySelector("path"));

    if (hasText && hasRect && !hasPath) {
      group.setAttribute(LEGEND_LAYER_ATTRIBUTE, LEGEND_LAYER_VALUE);
      group.classList.add("bbpa-world-map__legend-layer");
    }
  });
};

const isMatchingPointer = (activePointerId, eventPointerId) => {
  if (Number.isFinite(activePointerId) && Number.isFinite(eventPointerId)) {
    return activePointerId === eventPointerId;
  }

  return true;
};

const getCssAttributeSelector = (attribute, value) => {
  if (!attribute || !value) {
    return "";
  }

  const escapedValue = String(value).replace(/[\\"]/g, "\\$&");

  return `[${attribute}="${escapedValue}"]`;
};

const getPathFeatureIdCandidates = (pathNode) => {
  if (!pathNode) {
    return [];
  }

  const datum = pathNode.__data__;

  return [
    pathNode.getAttribute("data-id"),
    pathNode.getAttribute("data-feature-id"),
    pathNode.getAttribute("data-country-id"),
    pathNode.getAttribute("id"),
    datum?.feature?.id,
    datum?.id,
    datum?.data?.id,
  ];
};

const findFeaturePathNode = (featureLayer, featureId) => {
  const normalizedFeatureId = normalizeCountryCode(featureId);

  if (!featureLayer || !normalizedFeatureId) {
    return null;
  }

  const selectorCandidates = [
    getCssAttributeSelector("data-id", normalizedFeatureId),
    getCssAttributeSelector("data-feature-id", normalizedFeatureId),
    getCssAttributeSelector("data-country-id", normalizedFeatureId),
    getCssAttributeSelector("id", normalizedFeatureId),
  ].filter(Boolean);

  const selectorPath = selectorCandidates
    .map((selector) => `path${selector}`)
    .join(", ");

  if (selectorPath) {
    const selectedPath = featureLayer.querySelector(selectorPath);
    if (selectedPath) {
      return selectedPath;
    }
  }

  return Array.from(featureLayer.querySelectorAll("path")).find((pathNode) =>
    getPathFeatureIdCandidates(pathNode)
      .map(normalizeCountryCode)
      .includes(normalizedFeatureId),
  );
};

const getReorderTargetNode = (featureLayer, pathNode) => {
  if (!featureLayer || !pathNode) {
    return null;
  }

  let reorderTarget = pathNode;

  while (
    reorderTarget.parentElement &&
    reorderTarget.parentElement !== featureLayer
  ) {
    reorderTarget = reorderTarget.parentElement;
  }

  if (reorderTarget.parentElement !== featureLayer) {
    return null;
  }

  return reorderTarget;
};

const movePathToForeground = (featureLayer, pathNode) => {
  if (!featureLayer || !pathNode) {
    return false;
  }

  const pathParent = pathNode.parentElement;
  if (!pathParent || !featureLayer.contains(pathParent)) {
    return false;
  }

  const directPathCount = Array.from(pathParent.children).filter(
    (node) => node?.tagName?.toLowerCase() === "path",
  ).length;
  if (directPathCount <= 1) {
    return false;
  }

  if (pathParent.lastElementChild === pathNode) {
    return true;
  }

  pathParent.appendChild(pathNode);

  return true;
};

const getSvgPointFromClient = (
  svg,
  clientX,
  clientY,
  fallbackWidth = 0,
  fallbackHeight = 0,
) => {
  if (svg && typeof svg.createSVGPoint === "function") {
    const point = svg.createSVGPoint();
    point.x = Number(clientX) || 0;
    point.y = Number(clientY) || 0;

    const matrix = svg.getScreenCTM?.();
    if (matrix && typeof matrix.inverse === "function") {
      return point.matrixTransform(matrix.inverse());
    }
  }

  const rect = svg?.getBoundingClientRect?.();
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return null;
  }

  return {
    x:
      (((Number(clientX) || 0) - rect.left) / rect.width) *
      Math.max(Number(fallbackWidth) || 0, rect.width),
    y:
      (((Number(clientY) || 0) - rect.top) / rect.height) *
      Math.max(Number(fallbackHeight) || 0, rect.height),
  };
};

const getZoomAnchorPointFromVisibleMapArea = (
  svg,
  layer,
  fallbackWidth,
  fallbackHeight,
) => {
  const fallbackPoint = {
    x: Math.max(Number(fallbackWidth) || 0, 0) / 2,
    y: Math.max(Number(fallbackHeight) || 0, 0) / 2,
  };
  const svgRect = svg?.getBoundingClientRect?.();
  if (!svgRect || svgRect.width <= 0 || svgRect.height <= 0) {
    return fallbackPoint;
  }

  let centerClientX = svgRect.left + svgRect.width / 2;
  let centerClientY = svgRect.top + svgRect.height / 2;
  const layerRect = layer?.getBoundingClientRect?.();

  if (layerRect && layerRect.width > 0 && layerRect.height > 0) {
    const visibleLeft = Math.max(svgRect.left, layerRect.left);
    const visibleRight = Math.min(svgRect.right, layerRect.right);
    const visibleTop = Math.max(svgRect.top, layerRect.top);
    const visibleBottom = Math.min(svgRect.bottom, layerRect.bottom);

    if (visibleRight > visibleLeft && visibleBottom > visibleTop) {
      centerClientX = visibleLeft + (visibleRight - visibleLeft) / 2;
      centerClientY = visibleTop + (visibleBottom - visibleTop) / 2;
    }
  }

  return (
    getSvgPointFromClient(
      svg,
      centerClientX,
      centerClientY,
      fallbackWidth,
      fallbackHeight,
    ) || fallbackPoint
  );
};

const sanitizeMapValue = (value) => {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue)) {
    return 0;
  }

  return Math.max(0, numericValue);
};

const getCityDataHits = (city) => {
  const metricCandidates = [
    city?.visits,
    city?.hits,
    city?.weight,
    city?.hit,
    city?.metric,
    city?.value,
    city?.count,
  ];
  const candidateMetric = metricCandidates.find((metricValue) => {
    const numericMetric = Number(metricValue);
    return Number.isFinite(numericMetric) && numericMetric > 0;
  });
  const numericHits = Number(candidateMetric ?? 0);

  if (!Number.isFinite(numericHits) || numericHits <= 0) {
    return 0;
  }

  return sanitizeMapValue(numericHits);
};

const formatCityDisplayName = (value) => {
  if (typeof value !== "string") {
    return "";
  }

  const trimmedValue = value.trim();

  if (trimmedValue === "") {
    return "";
  }

  return trimmedValue.charAt(0).toLocaleUpperCase() + trimmedValue.slice(1);
};

const removeUnknownRegionFromCityLabel = (value) => {
  if (typeof value !== "string") {
    return "";
  }

  const normalizedLabel = value
    .replace(/\(\s*unknown\s*,\s*([^)]+?)\s*\)$/i, "($1)")
    .replace(/\(\s*unknown\s*\)$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return normalizedLabel;
};

const getCityCoordinate = (city, axis) => {
  const coordinateValue =
    axis === "latitude"
      ? city?.latitude ?? city?.lat
      : city?.longitude ?? city?.lng ?? city?.lon;

  if (coordinateValue === null || coordinateValue === "") {
    return Number.NaN;
  }

  if (typeof coordinateValue === "string") {
    const normalizedCoordinate = coordinateValue.trim();

    if (normalizedCoordinate === "") {
      return Number.NaN;
    }

    if (/^-?\d+,\d+$/.test(normalizedCoordinate)) {
      return Number(normalizedCoordinate.replace(",", "."));
    }

    return Number(normalizedCoordinate);
  }

  return Number(coordinateValue);
};

const resolveCityCoordinates = (
  city,
  fallbackCountryCenter,
  allowCountryFallback,
) => {
  const rawLatitude = getCityCoordinate(city, "latitude");
  const rawLongitude = getCityCoordinate(city, "longitude");
  const hasRawCoordinates =
    Number.isFinite(rawLatitude) && Number.isFinite(rawLongitude);

  if (hasRawCoordinates) {
    return {
      latitude: rawLatitude,
      longitude: rawLongitude,
      usedCountryFallback: false,
    };
  }

  if (allowCountryFallback && fallbackCountryCenter) {
    return {
      latitude: fallbackCountryCenter.latitude,
      longitude: fallbackCountryCenter.longitude,
      usedCountryFallback: true,
    };
  }

  return {
    latitude: rawLatitude,
    longitude: rawLongitude,
    usedCountryFallback: false,
  };
};

// Real-time markers: a visit seen less than a minute ago is "fresh" (it emits a wave), and older
// visits fade until REALTIME_MARKER_FADE_SECONDS, never below REALTIME_MARKER_MIN_FRESHNESS.
const REALTIME_MARKER_FRESH_SECONDS = 60;
const REALTIME_MARKER_FADE_SECONDS = 420;
const REALTIME_MARKER_MIN_FRESHNESS = 0.35;
const REALTIME_MARKER_MIN_RADIUS = 5;
const REALTIME_MARKER_MAX_RADIUS = 9;
// Every real-time point beats (map-markers.css); each location gets its own offset within the beat, so
// that the points never beat together.
const REALTIME_MARKER_BEAT_SECONDS = 2.4;
// A new action sends waves from its point, up to this multiple of the point radius.
export const REALTIME_MARKER_HALO_RADIUS_RATIO = 3;

const getRealtimeMarkerPhase = (locationKey) => {
  let hash = 0;
  for (let index = 0; index < locationKey.length; index += 1) {
    hash = (hash * 31 + locationKey.charCodeAt(index)) % 100000;
  }

  return -((hash % 1000) / 1000) * REALTIME_MARKER_BEAT_SECONDS;
};

export const getRealtimeMarkerLastViewSeconds = (lastViewAt) => {
  const timestamp = Number(lastViewAt);
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    return null;
  }

  return timestamp > 1e12 ? timestamp / 1000 : timestamp;
};

/**
 * Marks the real-time markers whose location received an action since the previous data: their `burstKey`
 * changes, which remounts and replays their halo. The first data only records the locations, so the actions
 * already there when the map opens send no halo, like the feed bullets.
 *
 * @param {Object[]} markers Markers with `locationKey`, `lastViewAt` and `isFresh`.
 * @param {Object}   state   Mutable state kept between calls: `{ views: Map|null, bursts: Map }`.
 * @return {Object[]} Markers, with `burstKey` on the fresh ones that received an action.
 */
export const applyRealtimeMarkerBursts = (markers, state) => {
  const isFirstData = state.views === null;
  const views = state.views || new Map();

  markers.forEach((marker) => {
    if (!Number.isFinite(marker.lastViewAt) || !marker.locationKey) {
      return;
    }

    const previous = views.get(marker.locationKey);
    if (!isFirstData && marker.isFresh && (previous === undefined || marker.lastViewAt > previous)) {
      state.bursts.set(marker.locationKey, `${marker.locationKey}@${marker.lastViewAt}`);
    }

    views.set(marker.locationKey, Math.max(previous || 0, marker.lastViewAt));
  });
  state.views = views;

  return markers.map((marker) => {
    const burstKey = marker.isFresh ? state.bursts.get(marker.locationKey) : undefined;
    return burstKey ? { ...marker, burstKey } : marker;
  });
};

export const getRealtimeMarkerAgeSeconds = (lastViewAt, nowSeconds) => {
  const timestamp = Number(lastViewAt);
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    return null;
  }

  const seconds = timestamp > 1e12 ? timestamp / 1000 : timestamp;
  return Math.max(0, nowSeconds - seconds);
};

export const getRealtimeMarkerFreshness = (ageSeconds) => {
  if (!Number.isFinite(ageSeconds)) {
    return null;
  }

  return Math.max(
    REALTIME_MARKER_MIN_FRESHNESS,
    1 - ageSeconds / REALTIME_MARKER_FADE_SECONDS,
  );
};

const getRealtimeMarkerRadius = (hits, maxHits) => {
  const ratio = maxHits > 0 ? Math.min(1, Math.max(0, hits / maxHits)) : 0;
  return (
    REALTIME_MARKER_MIN_RADIUS +
    (REALTIME_MARKER_MAX_RADIUS - REALTIME_MARKER_MIN_RADIUS) * Math.sqrt(ratio)
  );
};

const getCityMarkerRadius = (hits, maxHits) => {
  const sanitizedHits = sanitizeMapValue(hits);
  const sanitizedMaxHits = sanitizeMapValue(maxHits);

  if (sanitizedHits <= 0 || sanitizedMaxHits <= 0) {
    return CITY_MARKER_MIN_RADIUS;
  }

  if (sanitizedHits >= sanitizedMaxHits) {
    return CITY_MARKER_MAX_RADIUS;
  }

  const sizeRatio = Math.sqrt(sanitizedHits / sanitizedMaxHits);

  return (
    CITY_MARKER_MIN_RADIUS +
    (CITY_MARKER_MAX_RADIUS - CITY_MARKER_MIN_RADIUS) * sizeRatio
  );
};

const getCityMarkerOpacity = (hits, maxHits) => {
  const sanitizedHits = sanitizeMapValue(hits);
  const sanitizedMaxHits = sanitizeMapValue(maxHits);

  if (sanitizedHits <= 0 || sanitizedMaxHits <= 0) {
    return CITY_MARKER_MIN_OPACITY;
  }

  if (sanitizedHits >= sanitizedMaxHits) {
    return CITY_MARKER_MAX_OPACITY;
  }

  const opacityRatio = Math.sqrt(sanitizedHits / sanitizedMaxHits);

  return (
    CITY_MARKER_MIN_OPACITY +
    (CITY_MARKER_MAX_OPACITY - CITY_MARKER_MIN_OPACITY) * opacityRatio
  );
};

const getCityMarkerPulseScale = (hits, maxHits) => {
  const sanitizedHits = sanitizeMapValue(hits);
  const sanitizedMaxHits = sanitizeMapValue(maxHits);

  if (sanitizedHits <= 0 || sanitizedMaxHits <= 0) {
    return CITY_MARKER_MIN_PULSE_SCALE;
  }

  if (sanitizedHits >= sanitizedMaxHits) {
    return CITY_MARKER_MAX_PULSE_SCALE;
  }

  const pulseRatio = Math.sqrt(sanitizedHits / sanitizedMaxHits);

  return (
    CITY_MARKER_MIN_PULSE_SCALE +
    (CITY_MARKER_MAX_PULSE_SCALE - CITY_MARKER_MIN_PULSE_SCALE) * pulseRatio
  );
};

export const summarizeCityMarkerDiagnostics = (cities = []) => {
  const reasonCounts = {
    invalidCoordinates: 0,
    zeroCoordinates: 0,
    nonPositiveHits: 0,
  };
  const excludedCities = [];

  cities.forEach((city, index) => {
    const latitude = getCityCoordinate(city, "latitude");
    const longitude = getCityCoordinate(city, "longitude");
    const hits = getCityDataHits(city);
    let reason = "";

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      reasonCounts.invalidCoordinates += 1;
      reason = "invalid_coordinates";
    } else if (Math.abs(latitude) < 0.0001 && Math.abs(longitude) < 0.0001) {
      reasonCounts.zeroCoordinates += 1;
      reason = "zero_coordinates";
    } else if (hits <= 0) {
      reasonCounts.nonPositiveHits += 1;
      reason = "non_positive_hits";
    }

    if (reason === "") {
      return;
    }

    excludedCities.push({
      index,
      reason,
      label: getLocationLabel(city),
      countryCode: city?.country_code || "",
      regionCode: city?.region_code || "",
      hits,
      latitude: Number.isFinite(latitude) ? Number(latitude.toFixed(5)) : null,
      longitude: Number.isFinite(longitude)
        ? Number(longitude.toFixed(5))
        : null,
    });
  });

  return {
    totalCities: cities.length,
    renderableCities: cities.length - excludedCities.length,
    excludedCitiesCount: excludedCities.length,
    reasonCounts,
    topExcludedCities: excludedCities
      .sort((left, right) => right.hits - left.hits)
      .slice(0, 10),
  };
};

const getLegendRoundingStep = (maxValue) => {
  const sanitizedMaxValue = sanitizeMapValue(maxValue);

  if (sanitizedMaxValue <= 0) {
    return 10;
  }

  if (sanitizedMaxValue < 100) {
    return 10;
  }

  return 10 ** Math.floor(Math.log10(sanitizedMaxValue));
};

const sampleLegendColors = (count, colorRange = DEFAULT_MAP_COLOR_RANGE) => {
  const availableColors =
    Array.isArray(colorRange) && colorRange.length > 0
      ? colorRange
      : DEFAULT_MAP_COLOR_RANGE;

  if (count >= availableColors.length) {
    return availableColors;
  }

  return Array.from({ length: count }, (_, index) => {
    if (count <= 1) {
      return availableColors[availableColors.length - 1];
    }

    const colorIndex = Math.round(
      (index / (count - 1)) * (availableColors.length - 1),
    );

    return availableColors[colorIndex];
  });
};

const buildLegendRanges = (roundedDomainMax, bucketCount, roundingStep) => {
  const ranges = [];
  let previousEnd = 0;

  for (let index = 0; index < bucketCount; index += 1) {
    const isLastBucket = index === bucketCount - 1;
    const rawEnd =
      Math.ceil(((index + 1) * roundedDomainMax) / bucketCount / roundingStep) *
      roundingStep;
    const end = isLastBucket
      ? roundedDomainMax
      : Math.min(
          roundedDomainMax,
          Math.max(previousEnd + roundingStep, rawEnd),
        );
    const start = previousEnd + 1;

    if (start > end) {
      break;
    }

    ranges.push([start, end]);
    previousEnd = end;

    if (end >= roundedDomainMax) {
      break;
    }
  }

  return ranges;
};

const buildCompactLegendRanges = (roundedDomainMax) =>
  buildLegendRanges(
    roundedDomainMax,
    Math.max(1, Math.min(MAX_DATA_BUCKETS, Math.ceil(roundedDomainMax / 20))),
    10,
  );

const buildMapColorBuckets = (
  maxValue,
  colorRange = DEFAULT_MAP_COLOR_RANGE,
) => {
  const sanitizedMaxValue = sanitizeMapValue(maxValue);
  const domainMax = Math.max(1, sanitizedMaxValue);
  const legendRoundingStep = getLegendRoundingStep(domainMax);
  const roundedDomainMax =
    Math.ceil(domainMax / legendRoundingStep) * legendRoundingStep;

  if (domainMax < 100) {
    const ranges = buildCompactLegendRanges(roundedDomainMax);
    const colors = sampleLegendColors(ranges.length, colorRange);

    return {
      ranges,
      colors,
      openEndedLastLabel: false,
    };
  }

  const ranges = buildLegendRanges(
    roundedDomainMax,
    MAX_DATA_BUCKETS,
    legendRoundingStep,
  );

  return {
    ranges,
    colors: sampleLegendColors(ranges.length, colorRange),
    openEndedLastLabel: true,
  };
};

const normalizeCountryCode = (code) => {
  if (typeof code !== "string") {
    return "";
  }

  const normalized = code.trim().toUpperCase();
  const normalizedAlias = COUNTRY_CODE_ALIASES[normalized];
  const resolvedCode = normalizedAlias || normalized;
  if (resolvedCode === "-99") {
    return "";
  }

  return resolvedCode;
};

const GEO_JOIN_KEYS = {
  FEATURE_ID: "id",
  ISO_A2: "ISO_A2",
  ISO_A3: "ISO_A3",
};

const detectGeoJoinKey = (features) => {
  if (!Array.isArray(features) || features.length === 0) {
    return GEO_JOIN_KEYS.ISO_A2;
  }

  const isIsoLikeCountryCode = (code) => {
    const normalized = normalizeCountryCode(code);

    if (!normalized || isUnknownCountryCode(normalized)) {
      return false;
    }

    return /^[A-Z]{2,3}$/.test(normalized);
  };

  const hasFeatureId = features.some((feature) =>
    isIsoLikeCountryCode(feature?.id || ""),
  );
  if (hasFeatureId) {
    return GEO_JOIN_KEYS.FEATURE_ID;
  }

  const hasIsoA2 = features.some((feature) =>
    normalizeCountryCode(feature?.properties?.ISO_A2 || ""),
  );
  if (hasIsoA2) {
    return GEO_JOIN_KEYS.ISO_A2;
  }

  return GEO_JOIN_KEYS.ISO_A3;
};

const getFeatureJoinCode = (feature, joinKey) => {
  const isoA2CodeCandidates = [
    feature?.properties?.ISO_A2,
    feature?.properties?.WB_A2,
  ];
  const isoA3CodeCandidates = [
    feature?.properties?.ISO_A3,
    feature?.properties?.ADM0_A3,
    feature?.properties?.WB_A3,
    feature?.properties?.BRK_A3,
    feature?.properties?.GU_A3,
    feature?.properties?.SU_A3,
  ];

  const firstKnownCode = (candidates) =>
    candidates
      .map(normalizeCountryCode)
      .find((code) => code && !isUnknownCountryCode(code)) || "";

  if (joinKey === GEO_JOIN_KEYS.FEATURE_ID) {
    const featureId = normalizeCountryCode(feature?.id || "");
    if (featureId && !isUnknownCountryCode(featureId)) {
      return featureId;
    }

    return firstKnownCode([...isoA2CodeCandidates, ...isoA3CodeCandidates]);
  }

  if (joinKey === GEO_JOIN_KEYS.ISO_A3) {
    return firstKnownCode(isoA3CodeCandidates);
  }

  const isoA2 = firstKnownCode(isoA2CodeCandidates);
  if (isoA2) {
    return isoA2;
  }

  return convertIsoA3ToA2(firstKnownCode(isoA3CodeCandidates));
};

const getFeatureCountryCodes = (feature) => {
  const candidates = [
    feature?.id,
    feature?.properties?.ISO_A2,
    feature?.properties?.WB_A2,
    feature?.properties?.ISO_A3,
    feature?.properties?.ADM0_A3,
    feature?.properties?.WB_A3,
    feature?.properties?.BRK_A3,
    feature?.properties?.GU_A3,
    feature?.properties?.SU_A3,
  ];

  return candidates
    .map(normalizeCountryCode)
    .filter((code) => code && !isUnknownCountryCode(code));
};

const accumulateGeometryBounds = (coordinates, bounds) => {
  if (!Array.isArray(coordinates)) {
    return;
  }

  if (
    coordinates.length >= 2 &&
    Number.isFinite(coordinates[0]) &&
    Number.isFinite(coordinates[1])
  ) {
    const longitude = Number(coordinates[0]);
    const latitude = Number(coordinates[1]);

    bounds.minLongitude = Math.min(bounds.minLongitude, longitude);
    bounds.maxLongitude = Math.max(bounds.maxLongitude, longitude);
    bounds.minLatitude = Math.min(bounds.minLatitude, latitude);
    bounds.maxLatitude = Math.max(bounds.maxLatitude, latitude);
    return;
  }

  coordinates.forEach((nestedCoordinates) =>
    accumulateGeometryBounds(nestedCoordinates, bounds),
  );
};

const getFeatureGeometryCenter = (feature) => {
  const geometry = feature?.geometry;
  if (!geometry) {
    return null;
  }

  const bounds = {
    minLongitude: Number.POSITIVE_INFINITY,
    maxLongitude: Number.NEGATIVE_INFINITY,
    minLatitude: Number.POSITIVE_INFINITY,
    maxLatitude: Number.NEGATIVE_INFINITY,
  };

  accumulateGeometryBounds(geometry.coordinates, bounds);

  if (
    !Number.isFinite(bounds.minLongitude) ||
    !Number.isFinite(bounds.maxLongitude) ||
    !Number.isFinite(bounds.minLatitude) ||
    !Number.isFinite(bounds.maxLatitude)
  ) {
    return null;
  }

  return {
    longitude: (bounds.minLongitude + bounds.maxLongitude) / 2,
    latitude: (bounds.minLatitude + bounds.maxLatitude) / 2,
  };
};

const resolveFeatureId = (feature) => {
  const isoA2 = getFeatureJoinCode(feature, GEO_JOIN_KEYS.ISO_A2);
  if (isoA2 && !isUnknownCountryCode(isoA2)) {
    return isoA2;
  }

  const isoA3 = getFeatureJoinCode(feature, GEO_JOIN_KEYS.ISO_A3);
  if (isoA3 && !isUnknownCountryCode(isoA3)) {
    return isoA3;
  }

  return "";
};

const getCountryDataCode = (country) =>
  normalizeCountryCode(
    country?.code ||
      country?.id ||
      country?.iso2 ||
      country?.iso3 ||
      country?.countryCodeAlpha2 ||
      country?.countryCodeAlpha3 ||
      country?.country?.code ||
      country?.country_code ||
      country?.countryCode ||
      country?.country ||
      country?.country?.name ||
      country?.label ||
      "",
  );

const normalizeCountryNameKey = (value) => {
  if (typeof value !== "string") {
    return "";
  }

  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "")
    .replace(/\s+/g, " ");

  return normalized;
};

const getCountryDataHits = (country) => {
  const numericHits = Number(
    country?.visitors ??
      country?.visits ??
      country?.hits ??
      country?.hit ??
      country?.metric ??
      country?.value ??
      country?.count ??
      0,
  );

  if (!Number.isFinite(numericHits) || numericHits <= 0) {
    return 0;
  }

  return sanitizeMapValue(numericHits);
};

const isUnknownCityValue = (value) => {
  if (typeof value !== "string") {
    return true;
  }

  const normalizedValue = value.trim().toLowerCase();
  return normalizedValue === "" || normalizedValue === "unknown city";
};

const CITY_SPIDER_BACKGROUND_OPACITY = 0.3;
const IDLE_CLUSTER_STATE = Object.freeze({ mode: "idle", refScale: 0, progress: 1 });

const formatClusterCount = (value) => {
  const number = Math.max(0, Number(value) || 0);
  try {
    return new Intl.NumberFormat(undefined, {
      notation: number >= 10000 ? "compact" : "standard",
      maximumFractionDigits: 1,
    }).format(number);
  } catch (error) {
    return String(Math.round(number));
  }
};

const getClusterCitiesLabel = (count) =>
  sprintf(
    /* translators: %s: number of cities. */
    _n("%s city", "%s cities", count, "bimbeau-privacy-analytics"),
    new Intl.NumberFormat().format(count),
  );

const stopEventPropagation = (event) => event.stopPropagation();

/*
 * Cities map: nearby cities share a bubble with their total visitors, the cities that stand alone
 * keep their point and, where there is room, their name. While the view flies, the bubbles keep the
 * grouping of the start (`travel`); on arrival they split from the point of their old bubble
 * (`burst`); before zooming out they first slide into the bubble they join (`gather`). Cities that
 * still share a bubble at the maximum zoom open as a fan (`spider`).
 */
const renderCityClusterLayers = ({
  cityMarkers,
  projection,
  width,
  height,
  viewportScale,
  clusterState,
  spider,
  labelObstacles,
  onClusterActivate,
  onCityMarkerEnter,
  onCityMarkerMove,
  onCityMarkerLeave,
}) => {
  const points = [];
  cityMarkers.forEach((marker, order) => {
    const point = projection([marker.longitude, marker.latitude]);
    if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
      return;
    }
    points.push({ id: marker.id, x: point[0], y: point[1], hits: marker.hits, marker, order });
  });

  const totalHits = points.reduce((sum, point) => sum + point.hits, 0);
  const maxHits = points.reduce((max, point) => Math.max(max, point.hits), 0);
  const spiderIds = spider ? new Set(spider.memberIds) : null;
  const freePoints = spiderIds ? points.filter((point) => !spiderIds.has(point.id)) : points;
  const scale = Math.max(Number(viewportScale) || VIEWPORT_ZOOM_MIN, 1e-6);
  const state = clusterState || IDLE_CLUSTER_STATE;
  const mode = state.mode || "idle";
  const refFactor = state.refScale > 0 ? state.refScale / scale : 1;
  const progress = clamp(Number(state.progress) || 0, 0, 1);
  const shownClusters = clusterPoints(
    freePoints,
    mode === "travel" ? refFactor : 1,
    CITY_CLUSTER_RADIUS_PX,
  );
  const owners = new Map();
  if (mode === "burst" || mode === "gather") {
    clusterPoints(freePoints, refFactor, CITY_CLUSTER_RADIUS_PX).forEach((cluster) =>
      cluster.members.forEach((member) => owners.set(member.id, cluster.lead)),
    );
  }

  const items = shownClusters.map((cluster) => {
    let { x, y } = cluster.lead;
    let fade = 1;
    const owner = owners.get(cluster.lead.id);
    if (owner && owner.id !== cluster.lead.id) {
      if (mode === "burst") {
        const eased = easeOutCubic(progress);
        x = owner.x + (x - owner.x) * eased;
        y = owner.y + (y - owner.y) * eased;
        fade = 0.3 + 0.7 * eased;
      } else {
        const eased = easeInOutCubic(progress);
        x += (owner.x - x) * eased;
        y += (owner.y - y) * eased;
        fade = 1 - 0.6 * eased;
      }
    }
    return { ...cluster, x, y, fade };
  });
  const singles = [];
  const bubbles = [];
  items.forEach((item) => {
    if (item.members.length === 1) {
      singles.push({ ...item, radius: getSingleCityRadius(item.hits, maxHits) });
    } else {
      bubbles.push({ ...item, radius: getClusterRadius(item.hits, totalHits) });
    }
  });

  const renderCityPoint = (point, x, y, radius, fade, extraClassName = "") => (
    <circle
      key={point.id}
      className={`bbpa-world-map__city-marker${extraClassName}`}
      cx={x}
      cy={y}
      r={radius}
      fill={point.marker.color}
      style={{ pointerEvents: "all", opacity: fade < 1 ? fade : undefined }}
      data-city-marker-id={point.id}
      data-highlighted={point.marker.isHighlighted ? "true" : undefined}
      tabIndex={0}
      role="img"
      aria-label={point.marker.tooltipLabel}
      title={point.marker.tooltipLabel}
      onPointerEnter={(event) => onCityMarkerEnter?.(point.marker, event)}
      onPointerMove={(event) => onCityMarkerMove?.(point.marker, event)}
      onPointerLeave={onCityMarkerLeave}
      onMouseEnter={(event) => onCityMarkerEnter?.(point.marker, event)}
      onMouseMove={(event) => onCityMarkerMove?.(point.marker, event)}
      onMouseLeave={onCityMarkerLeave}
      onFocus={(event) => onCityMarkerEnter?.(point.marker, event)}
      onBlur={onCityMarkerLeave}
    />
  );

  // Fan of the cities that cannot separate: around the busiest of them, each at the end of a leg.
  let spiderNode = null;
  const spiderLabels = [];
  const spiderBoxes = [];
  if (spiderIds) {
    const spiderPoints = points
      .filter((point) => spiderIds.has(point.id))
      .sort((first, second) => second.hits - first.hits);
    const center = spiderPoints.find((point) => point.id === spider.leadId) || spiderPoints[0];
    if (center && spiderPoints.length > 0) {
      const opening = easeOutCubic(clamp(Number(spider.progress ?? 1), 0, 1));
      const offsets = getSpiderOffsets(spiderPoints.length);
      const legs = spiderPoints.map((point, index) => {
        const x = center.x + offsets[index].x * opening;
        const y = center.y + offsets[index].y * opening;
        const radius = getSingleCityRadius(point.hits, maxHits) + 1;
        spiderBoxes.push({ left: x - radius - 2, right: x + radius + 2, top: y - radius - 2, bottom: y + radius + 2 });
        return { point, x, y, radius, offset: offsets[index] };
      });
      if (opening > 0.95) {
        // Names of the fan, the busiest first: on the outer side of each city, else on the other side,
        // else left out (the tooltip still names the city) so that two names never overlap.
        const markerBoxes = spiderBoxes.slice();
        legs.forEach((leg, index) => {
          const text = leg.point.marker.mapLabel || leg.point.marker.label;
          const textWidth = Math.min(160, 6.4 * String(text).length + 4);
          const sides = leg.offset.x >= 0 ? [true, false] : [false, true];
          const ownBox = markerBoxes[index];
          for (const onRight of sides) {
            const labelX = onRight ? leg.x + leg.radius + 4 : leg.x - leg.radius - 4;
            const box = {
              left: onRight ? labelX : labelX - textWidth,
              right: onRight ? labelX + textWidth : labelX,
              top: leg.y - 7,
              bottom: leg.y + 7,
            };
            const blocked = spiderBoxes.some(
              (other) => other !== ownBox &&
                box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top,
            );
            if (!blocked && box.left >= 0 && box.right <= width) {
              spiderLabels.push({ id: leg.point.id, x: labelX, y: leg.y + 4, anchor: onRight ? "start" : "end", text });
              spiderBoxes.push(box);
              break;
            }
          }
        });
      }
      spiderNode = (
        <g className="bbpa-world-map__city-spider">
          {legs.map((leg) => (
            <line
              key={`leg-${leg.point.id}`}
              className="bbpa-world-map__city-spider-leg"
              x1={center.x}
              y1={center.y}
              x2={leg.x}
              y2={leg.y}
              aria-hidden="true"
            />
          ))}
          <circle
            className="bbpa-world-map__city-spider-center"
            cx={center.x}
            cy={center.y}
            r={3}
            aria-hidden="true"
          />
          {legs.map((leg) =>
            renderCityPoint(leg.point, leg.x, leg.y, leg.radius, 1, " bbpa-world-map__city-marker--spider"),
          )}
        </g>
      );
    }
  }

  // While a fan is open, the other cities and bubbles step back so that the fan reads on its own.
  const backgroundFade = spiderNode ? CITY_SPIDER_BACKGROUND_OPACITY : 1;

  // Names of the single cities, only once the view is still, so that they never slide or flicker.
  const labels =
    mode === "idle"
      ? placeCityLabels(
          singles
            .slice()
            .sort((first, second) => second.hits - first.hits)
            .map((single) => ({
              id: single.lead.id,
              x: single.x,
              y: single.y,
              radius: single.radius,
              text: single.lead.marker.mapLabel || single.lead.marker.label,
            })),
          {
            width,
            height,
            obstacles: [
              ...(labelObstacles || []),
              ...spiderBoxes,
              ...[...singles, ...bubbles].map((item) => ({
                left: item.x - item.radius - 1,
                right: item.x + item.radius + 1,
                top: item.y - item.radius - 1,
                bottom: item.y + item.radius + 1,
              })),
            ],
          },
        )
      : [];

  return {
    // Lone cities keep the order of the data, the busiest first.
    singlesNode: singles
      .slice()
      .sort((first, second) => first.lead.order - second.lead.order)
      .map((single) =>
      renderCityPoint(single.lead, single.x, single.y, single.radius, single.fade * backgroundFade),
    ),
    bubblesNode: (
      <g className="bbpa-world-map__city-clusters">
        {bubbles
          .slice()
          .sort((first, second) => first.hits - second.hits)
          .map((bubble) => {
            const citiesLabel = getClusterCitiesLabel(bubble.members.length);
            const hoverMarker = {
              id: `cluster:${bubble.lead.id}`,
              label: citiesLabel,
              hits: bubble.hits,
              color: bubble.lead.marker.color,
              currentPageLabel: "",
            };
            const activate = () =>
              onClusterActivate?.({
                lead: { id: bubble.lead.id },
                members: bubble.members.map((member) => ({
                  id: member.id,
                  x: member.x,
                  y: member.y,
                  hits: member.hits,
                })),
              });
            return (
              <g
                key={`cluster-${bubble.lead.id}`}
                className="bbpa-world-map__city-cluster"
                data-city-cluster-id={bubble.lead.id}
                style={{
                  opacity: bubble.fade * backgroundFade < 1 ? bubble.fade * backgroundFade : undefined,
                }}
                role="button"
                tabIndex={0}
                aria-label={sprintf(
                  /* translators: 1: location label, 2: visit count. */
                  __("%1$s: %2$s visits", "bimbeau-privacy-analytics"),
                  citiesLabel,
                  new Intl.NumberFormat().format(bubble.hits),
                )}
                onPointerDown={stopEventPropagation}
                onDoubleClick={stopEventPropagation}
                onClick={(event) => {
                  event.stopPropagation();
                  onCityMarkerLeave?.();
                  activate();
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    event.stopPropagation();
                    activate();
                  }
                }}
                onPointerEnter={(event) => onCityMarkerEnter?.(hoverMarker, event)}
                onPointerLeave={onCityMarkerLeave}
                onFocus={(event) => onCityMarkerEnter?.(hoverMarker, event)}
                onBlur={onCityMarkerLeave}
              >
                <circle
                  className="bbpa-world-map__city-cluster-disc"
                  cx={bubble.x}
                  cy={bubble.y}
                  r={bubble.radius}
                  fill={bubble.lead.marker.color}
                />
                <text
                  className="bbpa-world-map__city-cluster-count"
                  x={bubble.x}
                  y={bubble.y}
                  dy="0.35em"
                  textAnchor="middle"
                  aria-hidden="true"
                >
                  {formatClusterCount(bubble.hits)}
                </text>
              </g>
            );
          })}
      </g>
    ),
    spiderNode,
    labelsNode: (
      <g className="bbpa-world-map__city-labels" aria-hidden="true">
        {[...spiderLabels, ...labels].map((label) => (
          <text
            key={`label-${label.id}`}
            className="bbpa-world-map__city-label"
            x={label.x}
            y={label.y}
            textAnchor={label.anchor}
          >
            {label.text}
          </text>
        ))}
      </g>
    ),
  };
};

export const MarkerMapLayer = ({
  width,
  height,
  projectionScale,
  projectionTranslation,
  geoFeatures,
  cityMarkers,
  onCountryMouseEnter,
  onCountryMouseMove,
  onCountryMouseLeave,
  onCityMarkerEnter,
  onCityMarkerMove,
  onCityMarkerLeave,
  clusterCities = false,
  viewportScale = VIEWPORT_ZOOM_MIN,
  clusterState = IDLE_CLUSTER_STATE,
  spider = null,
  labelObstacles = [],
  onClusterActivate,
}) => {
  const { projection, path } = useGeoMap({
    width,
    height,
    projectionType: "mercator",
    projectionScale,
    projectionTranslation,
    projectionRotation: [0, 0, 0],
    fillColor: NO_DATA_COLOR,
    borderWidth: 1.5,
    borderColor: DEFAULT_COUNTRY_STROKE_COLOR,
  });
  const clusterLayers = clusterCities
    ? renderCityClusterLayers({
        cityMarkers,
        projection,
        width,
        height,
        viewportScale,
        clusterState,
        spider,
        labelObstacles,
        onClusterActivate,
        onCityMarkerEnter,
        onCityMarkerMove,
        onCityMarkerLeave,
      })
    : null;

  return (
    <>
      <g className="nivo-geo-features bbpa-world-map__projected-features">
        {geoFeatures.map((feature, index) => (
          <path
            key={feature.id || `feature-${index}`}
            d={path(feature) || undefined}
            fill={NO_DATA_COLOR}
            stroke={DEFAULT_COUNTRY_STROKE_COLOR}
            strokeWidth={1.5}
            strokeLinejoin="bevel"
            onMouseEnter={(event) => onCountryMouseEnter(feature, event)}
            onMouseMove={(event) => onCountryMouseMove(feature, event)}
            onMouseLeave={onCountryMouseLeave}
          />
        ))}
      </g>
      {/* Halos of the latest actions, under every point so that a halo never covers a neighbour. */}
      <g className="bbpa-world-map__city-marker-halos" aria-hidden="true">
        {cityMarkers.map((marker) => {
          if (!marker.burstKey) {
            return null;
          }

          const point = projection([marker.longitude, marker.latitude]);
          if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
            return null;
          }

          const haloRadius = marker.radius * REALTIME_MARKER_HALO_RADIUS_RATIO;
          const haloStyle = {
            "--bbpa-city-marker-halo-start": 1 / REALTIME_MARKER_HALO_RADIUS_RATIO,
          };

          // Keyed by action: a new action remounts the halo and replays its waves.
          return (
            <g key={marker.burstKey} data-city-marker-id={marker.id}>
              <circle
                className="bbpa-world-map__city-marker-halo bbpa-world-map__city-marker-halo--disc"
                cx={point[0]}
                cy={point[1]}
                r={haloRadius}
                fill={marker.color}
                style={haloStyle}
              />
              <circle
                className="bbpa-world-map__city-marker-halo bbpa-world-map__city-marker-halo--ring"
                cx={point[0]}
                cy={point[1]}
                r={haloRadius}
                fill="none"
                stroke={marker.color}
                style={haloStyle}
              />
            </g>
          );
        })}
      </g>
      <g
        className={`bbpa-world-map__city-markers${
          clusterCities ? " bbpa-world-map__city-markers--clustered" : ""
        }`}
        style={{ pointerEvents: "all" }}
      >
        {clusterLayers ? clusterLayers.singlesNode : cityMarkers.map((marker) => {
          const point = projection([marker.longitude, marker.latitude]);
          if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
            return null;
          }

          return (
            <circle
              key={marker.id}
              className="bbpa-world-map__city-marker"
              cx={point[0]}
              cy={point[1]}
              r={marker.radius}
              fill={marker.color}
              style={{
                pointerEvents: "all",
                "--bbpa-city-marker-opacity": marker.opacity,
                "--bbpa-city-marker-pulse-scale": marker.pulseScale,
                ...(Number.isFinite(marker.freshness)
                  ? { "--bbpa-city-marker-freshness": marker.freshness }
                  : {}),
                ...(Number.isFinite(marker.beatPhase)
                  ? { "--bbpa-city-marker-phase": `${marker.beatPhase.toFixed(2)}s` }
                  : {}),
              }}
              data-city-marker-id={marker.id}
              data-fresh={marker.isFresh ? "true" : undefined}
              data-highlighted={marker.isHighlighted ? "true" : undefined}
              tabIndex={0}
              role="img"
              aria-label={marker.tooltipLabel}
              title={marker.tooltipLabel}
              onPointerEnter={(event) => onCityMarkerEnter?.(marker, event)}
              onPointerMove={(event) => onCityMarkerMove?.(marker, event)}
              onPointerLeave={onCityMarkerLeave}
              onMouseEnter={(event) => onCityMarkerEnter?.(marker, event)}
              onMouseMove={(event) => onCityMarkerMove?.(marker, event)}
              onMouseLeave={onCityMarkerLeave}
              onFocus={(event) => onCityMarkerEnter?.(marker, event)}
              onBlur={onCityMarkerLeave}
            />
          );
        })}
      </g>
      {clusterLayers ? clusterLayers.bubblesNode : null}
      {clusterLayers ? clusterLayers.spiderNode : null}
      {clusterLayers ? clusterLayers.labelsNode : null}
    </>
  );
};

/**
 * Points of the cities drawn on the map, without the cities that have no usable coordinates.
 *
 * @param {Object[]} cities                       Rows of the report.
 * @param {Object}   options                      Map options.
 * @param {string}   options.mapMode              Marker mode of the map.
 * @param {Map}      options.countryCenterByCode  Center of each country.
 * @param {string}   options.highlightedVisitorId Visitor whose point stands out.
 * @return {Object[]} Markers.
 */
const buildCityMarkers = (
  cities,
  { mapMode, countryCenterByCode, highlightedVisitorId = "" },
) => {
  const markerMaxHits = Math.max(
    ...cities.map((city) => getCityDataHits(city)),
    0,
  );

  return cities
    .map((city, index) => {
      const fallbackCountryCenter =
        countryCenterByCode.get(
          normalizeCountryCode(city?.country_code || ""),
        ) || null;
      const rawLatitude = getCityCoordinate(city, "latitude");
      const rawLongitude = getCityCoordinate(city, "longitude");
      const hasInvalidCoordinates =
        !Number.isFinite(rawLatitude) || !Number.isFinite(rawLongitude);
      const hasZeroCoordinates =
        Math.abs(rawLatitude) < 0.0001 && Math.abs(rawLongitude) < 0.0001;
      const cityNameCandidate =
        typeof city?.city_name === "string"
          ? city.city_name
          : typeof city?.city === "string"
          ? city.city
          : city?.label || "";
      const hasUnknownCity = isUnknownCityValue(cityNameCandidate);
      const canUseCountryFallback = Boolean(fallbackCountryCenter);
      const shouldUseCountryFallback =
        mapMode !== "cities" &&
        mapMode !== "realtime-markers" &&
        canUseCountryFallback &&
        (hasInvalidCoordinates || hasZeroCoordinates);
      const resolvedCoordinates = resolveCityCoordinates(
        city,
        fallbackCountryCenter,
        shouldUseCountryFallback,
      );
      const latitude = resolvedCoordinates.latitude;
      const longitude = resolvedCoordinates.longitude;
      const hits = getCityDataHits(city);
      const displayLabel =
        typeof city?.label === "string" && city.label.trim() !== ""
          ? city.label.trim()
          : getLocationLabel(city);
      const formattedDisplayLabel =
        mapMode === "cities"
          ? formatCityDisplayName(
              removeUnknownRegionFromCityLabel(displayLabel),
            )
          : displayLabel;

      if (
        mapMode === "cities" &&
        hasUnknownCity &&
        (hasInvalidCoordinates || hasZeroCoordinates)
      ) {
        return null;
      }

      if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        hits <= 0
      ) {
        return null;
      }

      if (Math.abs(latitude) < 0.0001 && Math.abs(longitude) < 0.0001) {
        return null;
      }

      const normalizedLatitude = Number(latitude.toFixed(4));
      const normalizedLongitude = Number(longitude.toFixed(4));
      const markerIdentityParts = [
        city?.visitor_id || city?.visitorId || "",
        city?.country_code || "",
        city?.region_code || "",
        city?.city_name || city?.city || "",
        normalizedLatitude,
        normalizedLongitude,
        city?.currentPageLabel || city?.current_page || "",
      ];

      const isRealtimeMarker = mapMode === "realtime-markers";
      const ageSeconds = isRealtimeMarker
        ? getRealtimeMarkerAgeSeconds(
            city?.last_view_at ?? city?.lastViewAt,
            Date.now() / 1000,
          )
        : null;
      const locationKey = `${normalizedLatitude},${normalizedLongitude}`;
      const markerVisitorIds = String(city?.visitor_ids || city?.visitor_id || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);

      return {
        id: markerIdentityParts.join("|") || `city-${index}`,
        latitude,
        longitude,
        hits,
        color: CITY_MARKER_FILL_COLOR,
        radius: isRealtimeMarker
          ? getRealtimeMarkerRadius(hits, markerMaxHits)
          : getCityMarkerRadius(hits, markerMaxHits),
        freshness: getRealtimeMarkerFreshness(ageSeconds),
        ...(isRealtimeMarker
          ? {
              locationKey,
              lastViewAt: getRealtimeMarkerLastViewSeconds(
                city?.last_view_at ?? city?.lastViewAt,
              ),
              beatPhase: getRealtimeMarkerPhase(locationKey),
            }
          : {}),
        isFresh:
          Number.isFinite(ageSeconds) &&
          ageSeconds < REALTIME_MARKER_FRESH_SECONDS,
        isHighlighted:
          highlightedVisitorId !== "" &&
          markerVisitorIds.includes(String(highlightedVisitorId)),
        opacity: getCityMarkerOpacity(hits, markerMaxHits),
        pulseScale: getCityMarkerPulseScale(hits, markerMaxHits),
        label: formattedDisplayLabel,
        mapLabel:
          mapMode === "cities"
            ? formatCityDisplayName(cityNameCandidate) || formattedDisplayLabel
            : formattedDisplayLabel,
        currentPageLabel:
          typeof city?.currentPageLabel === "string" &&
          city.currentPageLabel.trim() !== ""
            ? city.currentPageLabel.trim()
            : "",
        tooltipLabel: resolvedCoordinates.usedCountryFallback
          ? sprintf(
              /* translators: 1: location label, 2: visit count. */
              __(
                "%1$s: %2$s visits (approximate country area)",
                "bimbeau-privacy-analytics",
              ),
              formattedDisplayLabel,
              new Intl.NumberFormat().format(hits),
            )
          : sprintf(
              /* translators: 1: location label, 2: visit count. */
              __("%1$s: %2$s visits", "bimbeau-privacy-analytics"),
              formattedDisplayLabel,
              new Intl.NumberFormat().format(hits),
            ),
      };
    })
    .filter(Boolean);
};

/*
 * Countries that stand out, redrawn over the map: Nivo gives its shapes no identifier and reorders
 * them on hover, so they cannot be styled one by one. The country left on a new choice stays drawn
 * while its color fades back. The cities of the chosen country, when there are some, come on top.
 */
const CountryFocusLayer = ({
  width,
  height,
  projectionScale,
  projectionTranslation,
  drawnFeatures,
  selectedFeature,
  hoveredFeature,
  getCountryColor,
  selectedTint,
  cityMarkers,
  areCitiesShown,
  viewportScale,
  clusterState,
  spider,
  labelObstacles,
  onClusterActivate,
  onCityMarkerEnter,
  onCityMarkerMove,
  onCityMarkerLeave,
}) => {
  const { projection, path } = useGeoMap({
    width,
    height,
    projectionType: "mercator",
    projectionScale,
    projectionTranslation,
    projectionRotation: [0, 0, 0],
    fillColor: NO_DATA_COLOR,
    borderWidth: 1.5,
    borderColor: DEFAULT_COUNTRY_STROKE_COLOR,
  });
  const cityLayers =
    cityMarkers.length > 0
      ? renderCityClusterLayers({
          cityMarkers,
          projection,
          width,
          height,
          viewportScale,
          clusterState,
          spider,
          labelObstacles,
          onClusterActivate,
          onCityMarkerEnter,
          onCityMarkerMove,
          onCityMarkerLeave,
        })
      : null;

  return (
    <g className="bbpa-world-map__focus">
      {drawnFeatures.map((feature) => (
        <path
          key={feature.id}
          className={`bbpa-world-map__focus-country${
            feature === selectedFeature ? " is-selected" : ""
          }`}
          data-country={feature.id}
          d={path(feature) || undefined}
          style={{
            "--bbpa-focus-country-color": getCountryColor(feature),
            "--bbpa-focus-country-tint": selectedTint,
          }}
        />
      ))}
      {hoveredFeature && hoveredFeature !== selectedFeature ? (
        <path
          key={`hover-${hoveredFeature.id}`}
          className="bbpa-world-map__focus-hover"
          data-country={hoveredFeature.id}
          d={path(hoveredFeature) || undefined}
        />
      ) : null}
      {cityLayers ? (
        <g
          className={`bbpa-world-map__focus-cities${
            areCitiesShown ? " is-shown" : ""
          }`}
        >
          <g className="bbpa-world-map__city-markers bbpa-world-map__city-markers--clustered">
            {cityLayers.singlesNode}
          </g>
          {cityLayers.bubblesNode}
          {cityLayers.spiderNode}
          {cityLayers.labelsNode}
        </g>
      ) : null}
    </g>
  );
};

export const WorldChoropleth = ({
  data,
  geoFeatures,
  maxDomainValue,
  countryColorScale = null,
  countryColorRange = DEFAULT_MAP_COLOR_RANGE,
  tooltipRenderer,
  width = FALLBACK_MAP_WIDTH,
  height = FALLBACK_MAP_HEIGHT,
  mapSvgRef,
  mapMode = "countries",
  cityMarkers = [],
  viewport = {
    scale: VIEWPORT_ZOOM_MIN,
    translateX: 0,
    translateY: 0,
  },
  onCityMarkerEnter,
  onCityMarkerMove,
  onCityMarkerLeave,
  clusterState = IDLE_CLUSTER_STATE,
  spider = null,
  labelObstacles = [],
  onClusterActivate,
  countryFocus = null,
  onCountryHover,
}) => {
  const bringFeaturePathToFront = useCallback(
    (featureId, eventTarget) => {
      const svg = mapSvgRef?.current;
      const featureLayer = getMapFeatureLayerNode(svg);
      const pathNode =
        findFeaturePathNode(featureLayer, featureId) ||
        eventTarget?.closest?.("path") ||
        null;

      if (movePathToForeground(featureLayer, pathNode)) {
        return;
      }

      const reorderTarget = getReorderTargetNode(featureLayer, pathNode);

      if (!reorderTarget) {
        return;
      }

      if (featureLayer.lastElementChild === reorderTarget) {
        return;
      }

      featureLayer.appendChild(reorderTarget);
    },
    [mapSvgRef],
  );
  const baseProjectionScale = useMemo(() => {
    return getBaseProjectionScale(width, height);
  }, [width, height]);
  const projectionScale = useMemo(
    () =>
      baseProjectionScale *
      clamp(
        Number(viewport.scale) || VIEWPORT_ZOOM_MIN,
        VIEWPORT_ZOOM_MIN,
        VIEWPORT_ZOOM_MAX,
      ),
    [baseProjectionScale, viewport.scale],
  );
  const projectionTranslation = useMemo(
    () => [
      DEFAULT_PROJECTION_TRANSLATION.x +
        (Number(viewport.translateX) || 0) / Math.max(width, 1),
      DEFAULT_PROJECTION_TRANSLATION.y +
        (Number(viewport.translateY) || 0) / Math.max(height, 1),
    ],
    [height, viewport.translateY, viewport.translateX, width],
  );
  const colorScale = useMemo(() => {
    if (typeof countryColorScale === "function") {
      const copiedScale =
        typeof countryColorScale.copy === "function"
          ? countryColorScale.copy()
          : countryColorScale;

      if (
        copiedScale !== countryColorScale &&
        typeof copiedScale.domain === "function"
      ) {
        const readDomain = copiedScale.domain.bind(copiedScale);
        copiedScale.domain = (nextDomain) =>
          nextDomain === undefined ? readDomain() : copiedScale;
      }

      return copiedScale;
    }

    const domainMax = Math.max(1, sanitizeMapValue(maxDomainValue));
    return scaleQuantize().domain([0, domainMax]).range(countryColorRange);
  }, [countryColorRange, countryColorScale, maxDomainValue]);
  const neutralColorScale = useMemo(
    () => scaleQuantize().domain([0, 1]).range([NO_DATA_COLOR, NO_DATA_COLOR]),
    [],
  );

  const handleCountryMouseEnter = useCallback(
    (feature, event) => {
      const normalizedFeatureId = normalizeCountryCode(feature?.id || "");
      bringFeaturePathToFront(normalizedFeatureId, event?.nativeEvent?.target);
      onCountryHover?.(feature);
    },
    [bringFeaturePathToFront, onCountryHover],
  );

  const handleCountryMouseMove = useCallback(
    (feature, event) => {
      const normalizedFeatureId = normalizeCountryCode(feature?.id || "");
      bringFeaturePathToFront(normalizedFeatureId, event?.nativeEvent?.target);
    },
    [bringFeaturePathToFront],
  );

  const handleCountryMouseLeave = useCallback(
    () => onCountryHover?.(null),
    [onCountryHover],
  );

  const countryBorderColor = useCallback(
    () => DEFAULT_COUNTRY_STROKE_COLOR,
    [],
  );

  const markerMapLayer = useMemo(
    () => () => (
      <MarkerMapLayer
        width={width}
        height={height}
        projectionScale={projectionScale}
        projectionTranslation={projectionTranslation}
        geoFeatures={geoFeatures}
        cityMarkers={cityMarkers}
        onCountryMouseEnter={handleCountryMouseEnter}
        onCountryMouseMove={handleCountryMouseMove}
        onCountryMouseLeave={handleCountryMouseLeave}
        onCityMarkerEnter={onCityMarkerEnter}
        onCityMarkerMove={onCityMarkerMove}
        onCityMarkerLeave={onCityMarkerLeave}
        clusterCities={mapMode === "cities"}
        viewportScale={Number(viewport.scale) || VIEWPORT_ZOOM_MIN}
        clusterState={clusterState}
        spider={spider}
        labelObstacles={labelObstacles}
        onClusterActivate={onClusterActivate}
      />
    ),
    [cityMarkers, clusterState, geoFeatures, handleCountryMouseEnter,
      handleCountryMouseLeave, handleCountryMouseMove, height, labelObstacles,
      mapMode, onCityMarkerEnter, onCityMarkerLeave, onCityMarkerMove,
      onClusterActivate, projectionScale, projectionTranslation, spider,
      viewport.scale, width],
  );
  const countryFocusLayer = () => (
    <CountryFocusLayer
      width={width}
      height={height}
      projectionScale={projectionScale}
      projectionTranslation={projectionTranslation}
      {...countryFocus}
      viewportScale={Number(viewport.scale) || VIEWPORT_ZOOM_MIN}
      clusterState={clusterState}
      spider={spider}
      labelObstacles={labelObstacles}
      onClusterActivate={onClusterActivate}
      onCityMarkerEnter={onCityMarkerEnter}
      onCityMarkerMove={onCityMarkerMove}
      onCityMarkerLeave={onCityMarkerLeave}
    />
  );
  const countryLayers = countryFocus
    ? ["graticule", "features", countryFocusLayer, "legends"]
    : ["graticule", "features", "legends"];

  return (
    <Choropleth
      /* Keep interactivity enabled so custom city markers still receive reliable hover hit-testing. */
      width={width}
      height={height}
      data={data}
      features={geoFeatures}
      margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
      colors={isMarkerMapMode(mapMode) ? neutralColorScale : colorScale}
      domain={[0, Math.max(1, sanitizeMapValue(maxDomainValue))]}
      valueScale={{ type: "linear" }}
      unknownColor={NO_DATA_COLOR}
      borderWidth={1.5}
      borderColor={countryBorderColor}
      layers={
        isMarkerMapMode(mapMode)
          ? ["graticule", markerMapLayer]
          : countryLayers
      }
      projectionType="mercator"
      projectionScale={projectionScale}
      projectionTranslation={projectionTranslation}
      projectionRotation={[0, 0, 0]}
      enableGraticule={false}
      isInteractive={true}
      onMouseEnter={handleCountryMouseEnter}
      onMouseMove={handleCountryMouseMove}
      onMouseLeave={handleCountryMouseLeave}
      tooltip={tooltipRenderer}
    />
  );
};

const WorldMapTooltip = ({ data }) => (
  <div className="bbpa-world-map__tooltip">
    <div className="bbpa-world-map__tooltip-title">
      {data.flagClass ? (
        <span
          className={`bbpa-country-flag ${data.flagClass}`}
          aria-hidden="true"
        />
      ) : (
        <span
          className="bbpa-country-flag bbpa-country-flag--unknown"
          aria-hidden="true"
        />
      )}
      <span>{data.countryName}</span>
    </div>
    <div className="bbpa-world-map__tooltip-value">
      <span
        className={`bbpa-world-map__tooltip-dot${
          data.hasData ? "" : " bbpa-world-map__tooltip-dot--muted"
        }`}
        style={{ "--bbpa-world-map-tooltip-dot-color": data.dotColor }}
        aria-hidden="true"
      />
      <span>{data.visitsLabel}</span>
    </div>
    {data.shareLabel && (
      <div className="bbpa-world-map__tooltip-share">{data.shareLabel}</div>
    )}
  </div>
);

const WorldMapCityTooltip = ({ data, x, y }) => (
  <div
    className="bbpa-world-map__tooltip"
    style={{
      position: "absolute",
      left: x,
      top: y,
      transform: "translate(-50%, calc(-100% - 12px))",
      pointerEvents: "none",
      zIndex: 2,
    }}
  >
    <div className="bbpa-world-map__tooltip-title">
      <span>{data.cityName}</span>
    </div>
    <div className="bbpa-world-map__tooltip-value">
      <span
        className="bbpa-world-map__tooltip-dot"
        style={{ "--bbpa-world-map-tooltip-dot-color": data.dotColor }}
        aria-hidden="true"
      />
      <span>{data.visitsLabel}</span>
    </div>
    {data.currentPageLabel && (
      <div className="bbpa-world-map__tooltip-page">
        {data.currentPageLabel}
      </div>
    )}
  </div>
);

const WorldMap = ({
  range,
  endpoint = "/geo-countries",
  emptyLabel,
  emptyStateNoticeStatus,
  unknownCountryLabel = __("Unknown country", "bimbeau-privacy-analytics"),
  mapMode = "countries",
  dataOverride,
  isLoadingOverride,
  errorOverride,
  topLeftOverlay = null,
  controlsSlot = null,
  showGeolocationHelperMessage = true,
  highlightedVisitorId = "",
  asideSlot = null,
  selectedCountry = "",
  hoveredCountry = "",
  countryCities = null,
  onCountrySelect,
  onCountryHover,
}) => {
  const mapContainerRef = useRef(null);
  const [mapDimensions, setMapDimensions] = useState({
    width: 0,
    height: 0,
  });
  const [viewport, setViewport] = useState({
    scale: VIEWPORT_ZOOM_MIN,
    translateX: 0,
    translateY: 0,
  });
  const mapSvgRef = useRef(null);
  const mapLayerRef = useRef(null);
  const mapContentBoundsRef = useRef(null);
  const hasAppliedInitialResetRef = useRef(false);
  const lastRealtimeAutoFocusKeyRef = useRef("");
  const hasUserMovedViewportRef = useRef(false);
  const [realtimeAutoFocusRequest, setRealtimeAutoFocusRequest] = useState(0);
  const unresolvedCountryCodeCountsRef = useRef(new Map());
  const lastCityMarkerDiagnosticRef = useRef("");
  const dragStateRef = useRef(null);
  const pinchStateRef = useRef(null);
  const activePointersRef = useRef(new Map());
  const [isDragging, setIsDragging] = useState(false);
  const [activeCityTooltip, setActiveCityTooltip] = useState(null);
  const [clusterState, setClusterState] = useState(IDLE_CLUSTER_STATE);
  const [citySpider, setCitySpider] = useState(null);
  const [labelObstacles, setLabelObstacles] = useState([]);
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const animationFrameRef = useRef(0);
  const spiderFrameRef = useRef(0);
  const dragMovedRef = useRef(false);
  // Countries map only: the parent holds the chosen country, the map flies to it.
  const isCountrySelectable =
    mapMode === "countries" && typeof onCountrySelect === "function";
  // Country the view is flying to ("" for the whole world), null when it is not flying.
  const countryFlightRef = useRef(null);
  const isCountryFlightInterruptedRef = useRef(false);
  const lastCountryFlightRef = useRef({ country: "", width: 0, height: 0 });
  const [arrivedCountry, setArrivedCountry] = useState("");
  const [mapThemeColor, setMapThemeColor] = useState(resolveMapThemeColor);
  const mapThemeColorRef = useRef(mapThemeColor);
  const logger = useMemo(() => createLogger({ debugEnabled: DEBUG_FLAG }), []);
  const zoomInLabel = __("Zoom in map", "bimbeau-privacy-analytics");
  const zoomOutLabel = __("Zoom out map", "bimbeau-privacy-analytics");
  const resetZoomLabel = __("Reset map zoom", "bimbeau-privacy-analytics");
  const isZoomInDisabled = viewport.scale >= VIEWPORT_ZOOM_MAX;
  const isZoomOutDisabled = viewport.scale <= VIEWPORT_ZOOM_MIN;
  const choroplethWidth =
    mapDimensions.width > 0 ? mapDimensions.width : FALLBACK_MAP_WIDTH;
  const choroplethHeight =
    mapDimensions.height > 0 ? mapDimensions.height : FALLBACK_MAP_HEIGHT;

  const mapColorRange = useMemo(
    () => buildHeatmapThemeColorRange(mapThemeColor),
    [mapThemeColor],
  );

  useEffect(() => {
    mapThemeColorRef.current = mapThemeColor;
  }, [mapThemeColor]);

  const clampViewport = useCallback(
    (nextViewport) =>
      clampViewportToMapBounds(
        nextViewport,
        choroplethWidth,
        choroplethHeight,
        mapContentBoundsRef.current,
      ),
    [choroplethHeight, choroplethWidth],
  );

  const updateMapContentBounds = useCallback(() => {
    const svg = mapSvgRef.current;
    const layer = mapLayerRef.current;
    if (!svg || !layer) {
      return;
    }

    const svgRect = svg.getBoundingClientRect?.();
    const layerRect = layer.getBoundingClientRect?.();
    if (!svgRect || !layerRect || svgRect.width <= 0 || svgRect.height <= 0) {
      return;
    }

    const scale = clamp(
      Number(viewport.scale) || VIEWPORT_ZOOM_MIN,
      VIEWPORT_ZOOM_MIN,
      VIEWPORT_ZOOM_MAX,
    );
    const translateX = Number(viewport.translateX) || 0;
    const translateY = Number(viewport.translateY) || 0;
    const centerX = svgRect.width / 2;
    const centerY = svgRect.height / 2;
    // Convert the rendered layer box back to unzoomed map coordinates.
    const toMapX = (clientX) =>
      centerX + (clientX - svgRect.left - centerX - translateX) / scale;
    const toMapY = (clientY) =>
      centerY + (clientY - svgRect.top - centerY - translateY) / scale;
    const rawBounds = {
      left: toMapX(layerRect.left),
      right: toMapX(layerRect.right),
      top: toMapY(layerRect.top),
      bottom: toMapY(layerRect.bottom),
    };
    // Keep the content box centered on the map so the bounds stay stable
    // regardless of the current pan position.
    const centerOffsetX = (rawBounds.left + rawBounds.right) / 2 - centerX;
    const centerOffsetY = (rawBounds.top + rawBounds.bottom) / 2 - centerY;

    mapContentBoundsRef.current = {
      left: rawBounds.left - centerOffsetX,
      right: rawBounds.right - centerOffsetX,
      top: rawBounds.top - centerOffsetY,
      bottom: rawBounds.bottom - centerOffsetY,
    };
  }, [viewport]);

  const applyZoomAtPoint = useCallback(
    (nextScale, pointX, pointY) => {
      const projectionOriginX =
        choroplethWidth * DEFAULT_PROJECTION_TRANSLATION.x;
      const projectionOriginY =
        choroplethHeight * DEFAULT_PROJECTION_TRANSLATION.y;
      setViewport((previousViewport) => {
        const previousScale = clamp(
          Number(previousViewport?.scale) || VIEWPORT_ZOOM_MIN,
          VIEWPORT_ZOOM_MIN,
          VIEWPORT_ZOOM_MAX,
        );
        const targetScale = clamp(
          Number(nextScale) || previousScale,
          VIEWPORT_ZOOM_MIN,
          VIEWPORT_ZOOM_MAX,
        );

        if (targetScale === previousScale) {
          return previousViewport;
        }

        hasUserMovedViewportRef.current = true;
        const anchorX = Number(pointX) || 0;
        const anchorY = Number(pointY) || 0;
        const previousTranslateX = Number(previousViewport?.translateX) || 0;
        const previousTranslateY = Number(previousViewport?.translateY) || 0;

        return clampViewport({
          scale: targetScale,
          translateX:
            anchorX -
            projectionOriginX -
            ((anchorX - projectionOriginX - previousTranslateX) /
              previousScale) *
              targetScale,
          translateY:
            anchorY -
            projectionOriginY -
            ((anchorY - projectionOriginY - previousTranslateY) /
              previousScale) *
              targetScale,
        });
      });
    },
    [clampViewport, choroplethHeight, choroplethWidth],
  );

  // Viewport after zooming to `nextScale` around a point of the map, the point staying in place.
  const getViewportZoomedAtPoint = useCallback(
    (fromViewport, nextScale, pointX, pointY) => {
      const previousScale = clamp(
        Number(fromViewport?.scale) || VIEWPORT_ZOOM_MIN,
        VIEWPORT_ZOOM_MIN,
        VIEWPORT_ZOOM_MAX,
      );
      const targetScale = clamp(
        Number(nextScale) || previousScale,
        VIEWPORT_ZOOM_MIN,
        VIEWPORT_ZOOM_MAX,
      );
      const originX = choroplethWidth * DEFAULT_PROJECTION_TRANSLATION.x;
      const originY = choroplethHeight * DEFAULT_PROJECTION_TRANSLATION.y;
      const anchorX = Number(pointX) || 0;
      const anchorY = Number(pointY) || 0;
      const translateX = Number(fromViewport?.translateX) || 0;
      const translateY = Number(fromViewport?.translateY) || 0;

      return clampViewport({
        scale: targetScale,
        translateX:
          anchorX - originX - ((anchorX - originX - translateX) / previousScale) * targetScale,
        translateY:
          anchorY - originY - ((anchorY - originY - translateY) / previousScale) * targetScale,
      });
    },
    [clampViewport, choroplethHeight, choroplethWidth],
  );

  const stopViewportAnimation = useCallback(() => {
    if (typeof window !== "undefined" && animationFrameRef.current) {
      window.cancelAnimationFrame(animationFrameRef.current);
    }
    animationFrameRef.current = 0;
    setClusterState((previous) =>
      previous.mode === "idle" ? previous : IDLE_CLUSTER_STATE,
    );
    // The visitor took over the map during a flight: it stops where it is and shows its cities.
    if (countryFlightRef.current !== null) {
      isCountryFlightInterruptedRef.current = true;
      setArrivedCountry(countryFlightRef.current);
      countryFlightRef.current = null;
    }
  }, []);

  const closeCitySpider = useCallback(() => {
    if (typeof window !== "undefined" && spiderFrameRef.current) {
      window.cancelAnimationFrame(spiderFrameRef.current);
    }
    spiderFrameRef.current = 0;
    setCitySpider(null);
  }, []);

  const openCitySpider = useCallback(
    (leadId, memberIds) => {
      closeCitySpider();
      setActiveCityTooltip(null);
      if (prefersReducedMotion()) {
        setCitySpider({ leadId, memberIds, progress: 1 });
        return;
      }
      const startedAt = window.performance.now();
      const step = (now) => {
        const progress = Math.min(1, (now - startedAt) / CITY_SPIDER_DURATION_MS);
        setCitySpider({ leadId, memberIds, progress });
        spiderFrameRef.current = progress < 1 ? window.requestAnimationFrame(step) : 0;
      };
      setCitySpider({ leadId, memberIds, progress: 0 });
      spiderFrameRef.current = window.requestAnimationFrame(step);
    },
    [closeCitySpider],
  );

  /*
   * Flies the view to `target` along a smooth pan-and-zoom path whose length sets the duration. On the
   * Cities map the bubbles keep their grouping during the flight and split on arrival; when zooming
   * out, they first gather into the bubbles they join. Reduced motion jumps straight to the end.
   */
  const flyToViewport = useCallback(
    (
      target,
      { onDone, maxDuration = Infinity, country = null, isImmediate = false } = {},
    ) => {
      stopViewportAnimation();
      isCountryFlightInterruptedRef.current = false;
      if (country !== null) {
        countryFlightRef.current = country;
        setArrivedCountry(null);
      }
      closeCitySpider();
      setActiveCityTooltip(null);
      hasUserMovedViewportRef.current = true;
      const from = viewportRef.current;
      const to = clampViewport(target);
      const finish = () => {
        animationFrameRef.current = 0;
        if (country !== null) {
          countryFlightRef.current = null;
          setArrivedCountry(country);
        }
        if (onDone) {
          onDone();
        }
      };

      if (isImmediate || prefersReducedMotion()) {
        setViewport(to);
        setClusterState(IDLE_CLUSTER_STATE);
        finish();
        return;
      }

      const width = Math.max(choroplethWidth, 1);
      const toView = (viewportValue) => {
        const scale = Number(viewportValue.scale) || VIEWPORT_ZOOM_MIN;
        return [
          -(Number(viewportValue.translateX) || 0) / scale,
          -(Number(viewportValue.translateY) || 0) / scale,
          width / scale,
        ];
      };
      const zoomPath = createZoomPath(toView(from), toView(to));
      const duration = Math.min(maxDuration, getFlyDuration(zoomPath.pathLength));
      const clusters = mapMode === "cities";
      const zoomsIn = to.scale > from.scale * 1.02;
      const zoomsOut = to.scale < from.scale * 0.98;
      const runPhase = (phaseDuration, onFrame, onEnd) => {
        const startedAt = window.performance.now();
        const step = (now) => {
          const progress = Math.min(1, (now - startedAt) / phaseDuration);
          onFrame(progress);
          if (progress < 1) {
            animationFrameRef.current = window.requestAnimationFrame(step);
          } else {
            onEnd();
          }
        };
        animationFrameRef.current = window.requestAnimationFrame(step);
      };
      const travel = () => {
        if (clusters) {
          setClusterState({
            mode: "travel",
            refScale: zoomsOut ? to.scale : from.scale,
            progress: 0,
          });
        }
        runPhase(
          duration,
          (progress) => {
            if (progress >= 1) {
              setViewport(to);
              return;
            }
            const [centerX, centerY, visibleWidth] = zoomPath(easeInOutCubic(progress));
            const scale = width / visibleWidth;
            setViewport(
              clampViewport({ scale, translateX: -centerX * scale, translateY: -centerY * scale }),
            );
          },
          () => {
            if (!clusters || !zoomsIn) {
              setClusterState(IDLE_CLUSTER_STATE);
              finish();
              return;
            }
            setClusterState({ mode: "burst", refScale: from.scale, progress: 0 });
            runPhase(
              CLUSTER_BURST_DURATION_MS,
              (progress) => setClusterState({ mode: "burst", refScale: from.scale, progress }),
              () => {
                setClusterState(IDLE_CLUSTER_STATE);
                finish();
              },
            );
          },
        );
      };

      if (clusters && zoomsOut) {
        setClusterState({ mode: "gather", refScale: to.scale, progress: 0 });
        runPhase(
          CLUSTER_GATHER_DURATION_MS,
          (progress) => setClusterState({ mode: "gather", refScale: to.scale, progress }),
          travel,
        );
        return;
      }

      travel();
    },
    [choroplethWidth, clampViewport, closeCitySpider, mapMode, stopViewportAnimation],
  );

  const zoomAroundVisibleCenter = useCallback(
    (factor) => {
      const anchorPoint = getZoomAnchorPointFromVisibleMapArea(
        mapSvgRef.current,
        mapLayerRef.current,
        choroplethWidth,
        choroplethHeight,
      );
      const current = viewportRef.current;
      flyToViewport(
        getViewportZoomedAtPoint(current, current.scale * factor, anchorPoint.x, anchorPoint.y),
      );
    },
    [choroplethHeight, choroplethWidth, flyToViewport, getViewportZoomedAtPoint],
  );

  const handleZoomIn = useCallback(
    () => zoomAroundVisibleCenter(VIEWPORT_ZOOM_FACTOR),
    [zoomAroundVisibleCenter],
  );

  const handleZoomOut = useCallback(
    () => zoomAroundVisibleCenter(1 / VIEWPORT_ZOOM_FACTOR),
    [zoomAroundVisibleCenter],
  );

  const handleResetViewport = useCallback(() => {
    stopViewportAnimation();
    closeCitySpider();
    hasUserMovedViewportRef.current = false;
    lastRealtimeAutoFocusKeyRef.current = "";
    setRealtimeAutoFocusRequest((request) => request + 1);
    setViewport({
      scale: VIEWPORT_ZOOM_MIN,
      translateX: 0,
      translateY: 0,
    });
  }, [closeCitySpider, stopViewportAnimation]);

  // The button flies back to the whole world; real time refocuses on its live points at once.
  const handleResetClick = useCallback(() => {
    if (mapMode === "realtime-markers") {
      handleResetViewport();
      return;
    }
    // Back to the whole world: the country is left too, and the change flies the view out.
    if (isCountrySelectable && selectedCountry) {
      onCountrySelect("");
      return;
    }
    flyToViewport(
      WHOLE_WORLD_VIEWPORT,
      {
        onDone: () => {
          hasUserMovedViewportRef.current = false;
        },
      },
    );
  }, [
    flyToViewport,
    handleResetViewport,
    isCountrySelectable,
    mapMode,
    onCountrySelect,
    selectedCountry,
  ]);

  const stopDrag = useCallback(() => {
    dragStateRef.current = null;
    pinchStateRef.current = null;
    setIsDragging(false);
  }, []);

  const handleMapDoubleClick = useCallback(
    (event) => {
      event.preventDefault();
      // The first click of the double click chose a country: let its flight end.
      if (countryFlightRef.current !== null) {
        return;
      }
      const svg = mapSvgRef.current;
      const pointer = getSvgPointFromClient(svg, event.clientX, event.clientY);
      const anchorX = pointer?.x ?? choroplethWidth / 2;
      const anchorY = pointer?.y ?? choroplethHeight / 2;
      const current = viewportRef.current;

      flyToViewport(
        getViewportZoomedAtPoint(current, current.scale * VIEWPORT_ZOOM_FACTOR, anchorX, anchorY),
      );
    },
    [choroplethHeight, choroplethWidth, flyToViewport, getViewportZoomedAtPoint],
  );

  // A click on a bubble flies onto its cities until they separate; at the maximum zoom they open as a fan.
  const handleClusterActivate = useCallback(
    (cluster) => {
      const members = Array.isArray(cluster?.members) ? cluster.members : [];
      if (members.length < 2) {
        return;
      }
      const current = viewportRef.current;
      const scale = Number(current.scale) || VIEWPORT_ZOOM_MIN;
      const originX = choroplethWidth * DEFAULT_PROJECTION_TRANSLATION.x;
      const originY = choroplethHeight * DEFAULT_PROJECTION_TRANSLATION.y;
      // Screen points back to unzoomed map coordinates centred on the map.
      const mapPoints = members.map((member) => ({
        id: member.id,
        hits: member.hits,
        x: (member.x - originX - (Number(current.translateX) || 0)) / scale,
        y: (member.y - originY - (Number(current.translateY) || 0)) / scale,
      }));
      const target = getClusterFocusTarget(mapPoints, {
        width: choroplethWidth,
        height: choroplethHeight,
        scale,
        min: VIEWPORT_ZOOM_MIN,
        max: VIEWPORT_ZOOM_MAX,
        radius: CITY_CLUSTER_RADIUS_PX,
      });
      const memberIds = members.map((member) => member.id);
      const leadId = cluster.lead?.id || memberIds[0];

      if (target.immediate) {
        hasUserMovedViewportRef.current = true;
        openCitySpider(leadId, memberIds);
        return;
      }

      flyToViewport(
        {
          scale: target.scale,
          translateX: -target.centerX * target.scale,
          translateY: -target.centerY * target.scale,
        },
        { onDone: target.spider ? () => openCitySpider(leadId, memberIds) : undefined },
      );
    },
    [choroplethHeight, choroplethWidth, flyToViewport, openCitySpider],
  );

  const handleMapClick = useCallback(() => {
    if (!dragMovedRef.current) {
      closeCitySpider();
    }
  }, [closeCitySpider]);

  const handleMapKeyDown = useCallback(
    (event) => {
      if (event.key === "Escape") {
        // An open fan closes first; the next Escape leaves the country.
        if (citySpider) {
          event.stopPropagation();
        }
        closeCitySpider();
      }
    },
    [citySpider, closeCitySpider],
  );

  const endpointState = useAdminEndpoint(
    endpoint,
    {
      ...range,
      per_page: isMarkerMapMode(mapMode) ? 1000 : 250,
      orderby: "hits",
      order: "desc",
    },
    {
      namespace: ADMIN_CONFIG?.settings?.restNamespace,
      // The parent provides the data (Real-time, countries): no own request.
      enabled: dataOverride === undefined,
    },
  );
  const hasDataOverride = dataOverride !== undefined;
  const data = hasDataOverride ? dataOverride : endpointState.data;
  const isLoading =
    isLoadingOverride !== undefined
      ? isLoadingOverride
      : endpointState.isLoading;
  const error =
    errorOverride !== undefined ? errorOverride : endpointState.error;

  const handleMapPointerDown = useCallback(
    (event) => {
      if (Number.isFinite(event.button) && event.button !== 0) {
        return;
      }

      stopViewportAnimation();
      dragMovedRef.current = false;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      activePointersRef.current.set(event.pointerId, {
        x: Number(event.clientX) || 0,
        y: Number(event.clientY) || 0,
      });

      if (activePointersRef.current.size >= 2) {
        const pointers = Array.from(activePointersRef.current.values());
        const first = pointers[0];
        const second = pointers[1];
        pinchStateRef.current = {
          distance: Math.hypot(second.x - first.x, second.y - first.y),
          startScale: viewportRef.current.scale,
        };
        closeCitySpider();
        setIsDragging(false);
        return;
      }

      dragStateRef.current = {
        pointerId: event.pointerId,
        startClientX: Number(event.clientX) || 0,
        startClientY: Number(event.clientY) || 0,
        lastClientX: Number(event.clientX) || 0,
        lastClientY: Number(event.clientY) || 0,
      };
      setIsDragging(true);
    },
    [closeCitySpider, stopViewportAnimation],
  );

  const handleMapPointerMove = useCallback(
    (event) => {
      if (activePointersRef.current.has(event.pointerId)) {
        activePointersRef.current.set(event.pointerId, {
          x: Number(event.clientX) || 0,
          y: Number(event.clientY) || 0,
        });
      }

      if (activePointersRef.current.size >= 2) {
        const pointers = Array.from(activePointersRef.current.values());
        const first = pointers[0];
        const second = pointers[1];
        const nextDistance = Math.hypot(second.x - first.x, second.y - first.y);
        const pinchState = pinchStateRef.current;
        if (pinchState && pinchState.distance > 0) {
          const svg = mapSvgRef.current;
          const centerClientX = (first.x + second.x) / 2;
          const centerClientY = (first.y + second.y) / 2;
          const centerPoint = getSvgPointFromClient(
            svg,
            centerClientX,
            centerClientY,
          );
          if (centerPoint) {
            const ratio = nextDistance / pinchState.distance;
            applyZoomAtPoint(
              pinchState.startScale * ratio,
              centerPoint.x,
              centerPoint.y,
            );
          }
        }
        return;
      }

      const activeDragState = dragStateRef.current;
      if (
        !activeDragState ||
        !isMatchingPointer(activeDragState.pointerId, event.pointerId)
      ) {
        return;
      }

      event.preventDefault();
      const nextClientX = Number(event.clientX) || activeDragState.lastClientX;
      const nextClientY = Number(event.clientY) || activeDragState.lastClientY;
      const deltaX = nextClientX - activeDragState.lastClientX;
      const deltaY = nextClientY - activeDragState.lastClientY;
      dragStateRef.current = {
        ...activeDragState,
        lastClientX: nextClientX,
        lastClientY: nextClientY,
      };

      if (deltaX !== 0 || deltaY !== 0) {
        hasUserMovedViewportRef.current = true;
      }
      if (
        Math.hypot(
          nextClientX - (activeDragState.startClientX ?? nextClientX),
          nextClientY - (activeDragState.startClientY ?? nextClientY),
        ) > 4
      ) {
        dragMovedRef.current = true;
      }

      setViewport((previousViewport) =>
        clampViewport({
          ...previousViewport,
          translateX: (Number(previousViewport?.translateX) || 0) + deltaX,
          translateY: (Number(previousViewport?.translateY) || 0) + deltaY,
        }),
      );
    },
    [applyZoomAtPoint, clampViewport],
  );

  const handleMapPointerUp = useCallback(
    (event) => {
      activePointersRef.current.delete(event.pointerId);
      event.currentTarget.releasePointerCapture?.(event.pointerId);

      if (activePointersRef.current.size < 2) {
        pinchStateRef.current = null;
      }

      if (
        dragStateRef.current &&
        isMatchingPointer(dragStateRef.current.pointerId, event.pointerId)
      ) {
        stopDrag();
      }
    },
    [stopDrag],
  );

  /*
   * Wheel zoom around the pointer, about one doubling per notch. At the whole-world view a wheel
   * towards the user still scrolls the page, so the map never traps the admin page.
   */
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || isLoading || error) {
      return undefined;
    }

    const handleWheel = (event) => {
      const current = viewportRef.current;
      const deltaUnit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      const delta = (Number(event.deltaY) || 0) * deltaUnit;
      if (delta === 0) {
        return;
      }
      if (delta > 0 && current.scale <= VIEWPORT_ZOOM_MIN + 1e-6) {
        return;
      }
      event.preventDefault();
      stopViewportAnimation();
      closeCitySpider();
      const pointer = getSvgPointFromClient(
        mapSvgRef.current,
        event.clientX,
        event.clientY,
        choroplethWidth,
        choroplethHeight,
      );
      const factor = Math.pow(2, -clamp(delta, -240, 240) / WHEEL_DELTA_PER_DOUBLING);
      applyZoomAtPoint(
        current.scale * factor,
        pointer?.x ?? choroplethWidth / 2,
        pointer?.y ?? choroplethHeight / 2,
      );
    };

    container.addEventListener("wheel", handleWheel, { passive: false });
    return () => container.removeEventListener("wheel", handleWheel);
  }, [
    applyZoomAtPoint,
    choroplethHeight,
    choroplethWidth,
    closeCitySpider,
    error,
    isLoading,
    stopViewportAnimation,
  ]);

  // City names keep clear of the summary and of the zoom buttons drawn over the map.
  useEffect(() => {
    const container = mapContainerRef.current;
    if (
      !container ||
      isLoading ||
      error ||
      (mapMode !== "cities" && !arrivedCountry)
    ) {
      return;
    }
    const chartRect = container.getBoundingClientRect?.();
    const mapRoot = container.parentElement;
    if (!chartRect || !mapRoot) {
      return;
    }
    const nextObstacles = Array.from(
      mapRoot.querySelectorAll(
        ".bbpa-world-map__overlay--top-left, .bbpa-world-map__controls",
      ),
    )
      .map((node) => node.getBoundingClientRect?.())
      .filter((rect) => rect && rect.width > 0 && rect.height > 0)
      .map((rect) => ({
        left: rect.left - chartRect.left - 6,
        right: rect.right - chartRect.left + 6,
        top: rect.top - chartRect.top - 6,
        bottom: rect.bottom - chartRect.top + 6,
      }));
    setLabelObstacles((previous) =>
      JSON.stringify(previous) === JSON.stringify(nextObstacles)
        ? previous
        : nextObstacles,
    );
  }, [arrivedCountry, error, isLoading, mapDimensions, mapMode]);

  useEffect(
    () => () => {
      if (typeof window !== "undefined") {
        window.cancelAnimationFrame(animationFrameRef.current);
        window.cancelAnimationFrame(spiderFrameRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return undefined;
    }

    const updateMapThemeColor = () => {
      const nextMapThemeColor = resolveMapThemeColor();

      if (mapThemeColorRef.current === nextMapThemeColor) {
        return;
      }

      mapThemeColorRef.current = nextMapThemeColor;
      setMapThemeColor(nextMapThemeColor);
    };

    updateMapThemeColor();
    window.addEventListener("focus", updateMapThemeColor);

    if (typeof window.MutationObserver === "undefined") {
      return () => {
        window.removeEventListener("focus", updateMapThemeColor);
      };
    }

    const observer = new window.MutationObserver(updateMapThemeColor);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    });

    return () => {
      observer.disconnect();
      window.removeEventListener("focus", updateMapThemeColor);
    };
  }, []);

  useEffect(() => {
    if (isLoading || error) {
      return undefined;
    }

    const container = mapContainerRef.current;
    if (!container) {
      return undefined;
    }

    let frameId = 0;
    const timeoutIds = [];

    const updateMapDimensions = () => {
      const rect = container.getBoundingClientRect();
      const nextDimensions = {
        width: Math.max(0, Math.round(rect.width)),
        height: Math.max(0, Math.round(rect.height)),
      };

      setMapDimensions((previousDimensions) =>
        previousDimensions.width === nextDimensions.width &&
        previousDimensions.height === nextDimensions.height
          ? previousDimensions
          : nextDimensions,
      );
    };

    updateMapDimensions();

    frameId = window.requestAnimationFrame(updateMapDimensions);
    timeoutIds.push(window.setTimeout(updateMapDimensions, 120));
    timeoutIds.push(window.setTimeout(updateMapDimensions, 400));

    const handleWindowResize = () => updateMapDimensions();
    window.addEventListener("resize", handleWindowResize);

    if (window.ResizeObserver) {
      const observer = new window.ResizeObserver(() => updateMapDimensions());
      observer.observe(container);

      return () => {
        observer.disconnect();
        window.removeEventListener("resize", handleWindowResize);
        window.cancelAnimationFrame(frameId);
        timeoutIds.forEach((id) => window.clearTimeout(id));
      };
    }

    return () => {
      window.removeEventListener("resize", handleWindowResize);
      window.cancelAnimationFrame(frameId);
      timeoutIds.forEach((id) => window.clearTimeout(id));
    };
  }, [isLoading, error]);

  const countries = useMemo(() => {
    if (Array.isArray(data?.countries) && data.countries.length > 0) {
      return data.countries;
    }

    if (Array.isArray(data?.items)) {
      return data.items;
    }

    return [];
  }, [data?.countries, data?.items]);

  const countryCenterByCode = useMemo(() => {
    const centerLookup = new Map();
    const features = Array.isArray(worldGeo?.features) ? worldGeo.features : [];

    features.forEach((feature) => {
      const center = getFeatureGeometryCenter(feature);
      if (!center) {
        return;
      }

      getFeatureCountryCodes(feature).forEach((code) => {
        if (!centerLookup.has(code)) {
          centerLookup.set(code, center);
        }
      });
    });

    return centerLookup;
  }, []);

  const cityMarkers = useMemo(
    () =>
      isMarkerMapMode(mapMode)
        ? buildCityMarkers(countries, {
            mapMode,
            countryCenterByCode,
            highlightedVisitorId,
          })
        : [],
    [countries, mapMode, countryCenterByCode, highlightedVisitorId],
  );
  const realtimeMarkerBurstsRef = useRef({ views: null, bursts: new Map() });
  const displayedCityMarkers = useMemo(() => {
    if (mapMode !== "realtime-markers") {
      realtimeMarkerBurstsRef.current = { views: null, bursts: new Map() };
      return cityMarkers;
    }

    return applyRealtimeMarkerBursts(cityMarkers, realtimeMarkerBurstsRef.current);
  }, [cityMarkers, mapMode]);
  const cityMarkerDiagnostics = useMemo(
    () =>
      isMarkerMapMode(mapMode)
        ? summarizeCityMarkerDiagnostics(countries)
        : null,
    [countries, mapMode],
  );

  const geoFeatures = useMemo(() => worldGeo?.features || [], []);
  const geoJoinKey = useMemo(
    () => detectGeoJoinKey(geoFeatures),
    [geoFeatures],
  );
  const normalizedGeoFeatures = useMemo(
    () =>
      geoFeatures.map((feature) => {
        const normalizedId =
          getFeatureJoinCode(feature, geoJoinKey) ||
          resolveFeatureId(feature) ||
          normalizeCountryCode(feature?.id || "");

        if (!normalizedId) {
          return feature;
        }

        return {
          ...feature,
          id: normalizedId,
        };
      }),
    [geoFeatures, geoJoinKey],
  );

  const { isoA3ToA2, isoA2ToA3 } = useMemo(() => {
    const a3ToA2 = new Map();
    const a2ToA3 = new Map();
    normalizedGeoFeatures.forEach((feature) => {
      const isoA2 = getFeatureJoinCode(feature, GEO_JOIN_KEYS.ISO_A2);
      const isoA3 = getFeatureJoinCode(feature, GEO_JOIN_KEYS.ISO_A3);
      if (
        isoA2 &&
        isoA3 &&
        !isUnknownCountryCode(isoA2) &&
        !isUnknownCountryCode(isoA3)
      ) {
        a3ToA2.set(isoA3, isoA2);
        a2ToA3.set(isoA2, isoA3);
      }
    });

    return {
      isoA3ToA2: a3ToA2,
      isoA2ToA3: a2ToA3,
    };
  }, [normalizedGeoFeatures]);

  const countryNameToJoinCode = useMemo(() => {
    const namesLookup = new Map();

    normalizedGeoFeatures.forEach((feature) => {
      const joinCode = getFeatureJoinCode(feature, geoJoinKey);
      if (!joinCode || isUnknownCountryCode(joinCode)) {
        return;
      }

      [
        feature?.properties?.NAME_EN,
        feature?.properties?.NAME,
        feature?.properties?.ADMIN,
        feature?.properties?.NAME_LONG,
      ].forEach((name) => {
        const key = normalizeCountryNameKey(name);
        if (key) {
          namesLookup.set(key, joinCode);
        }
      });
    });

    return namesLookup;
  }, [normalizedGeoFeatures, geoJoinKey]);

  const supportedJoinCodes = useMemo(() => {
    const codes = new Set();
    normalizedGeoFeatures.forEach((feature) => {
      const joinCode = getFeatureJoinCode(feature, geoJoinKey);
      if (joinCode && !isUnknownCountryCode(joinCode)) {
        codes.add(joinCode);
      }
    });
    return codes;
  }, [normalizedGeoFeatures, geoJoinKey]);

  const normalizeCountryForJoinKey = useCallback(
    (code) => {
      const normalized = normalizeCountryCode(code);
      if (!normalized || isUnknownCountryCode(normalized)) {
        return "";
      }

      if (supportedJoinCodes.has(normalized)) {
        return normalized;
      }

      if (geoJoinKey === GEO_JOIN_KEYS.ISO_A2 && normalized.length === 3) {
        return isoA3ToA2.get(normalized) || "";
      }

      if (geoJoinKey === GEO_JOIN_KEYS.ISO_A3 && normalized.length === 2) {
        return isoA2ToA3.get(normalized) || "";
      }

      const byName = countryNameToJoinCode.get(normalizeCountryNameKey(code));
      if (byName) {
        return byName;
      }

      return "";
    },
    [
      geoJoinKey,
      supportedJoinCodes,
      isoA3ToA2,
      isoA2ToA3,
      countryNameToJoinCode,
    ],
  );

  const { hitLookup, chartData, unresolvedCountryCodeCounts } = useMemo(() => {
    const lookup = new Map();
    const unresolvedCounts = new Map();

    countries.forEach((country) => {
      const rawCode = getCountryDataCode(country);
      const resolvedCode = normalizeCountryForJoinKey(rawCode);

      // GeoJSON/data join key (id, ISO_A2, or ISO_A3) is detected from the embedded file.
      // Unknown or non-convertible country codes are ignored to keep map rendering stable.
      if (!resolvedCode) {
        const unresolvedCode = normalizeCountryCode(rawCode);
        if (unresolvedCode && !isUnknownCountryCode(unresolvedCode)) {
          const currentCount = unresolvedCounts.get(unresolvedCode) || 0;
          unresolvedCounts.set(unresolvedCode, currentCount + 1);
        }
        return;
      }

      const hits = getCountryDataHits(country);
      if (hits <= 0) {
        return;
      }

      const currentValue = lookup.get(resolvedCode) || 0;
      const nextValue = sanitizeMapValue(currentValue + hits);
      lookup.set(resolvedCode, nextValue);
    });

    const baseData = normalizedGeoFeatures
      .map((feature) => getFeatureJoinCode(feature, geoJoinKey))
      .map(normalizeCountryCode)
      .filter((id) => !isUnknownCountryCode(id))
      .filter(Boolean)
      .filter((id) => sanitizeMapValue(lookup.get(id)) > 0)
      .map((id) => ({
        id,
        value: sanitizeMapValue(lookup.get(id)),
      }));

    return {
      hitLookup: lookup,
      chartData: baseData,
      unresolvedCountryCodeCounts: unresolvedCounts,
    };
  }, [
    countries,
    normalizedGeoFeatures,
    geoJoinKey,
    normalizeCountryForJoinKey,
  ]);

  const featureByJoinCode = useMemo(() => {
    const features = new Map();
    normalizedGeoFeatures.forEach((feature) => {
      const joinCode = getFeatureJoinCode(feature, geoJoinKey);
      if (joinCode && !features.has(joinCode)) {
        features.set(joinCode, feature);
      }
    });
    return features;
  }, [normalizedGeoFeatures, geoJoinKey]);

  // Code of each country with visitors, as the report writes it: only these can be chosen.
  const reportCodeByJoinCode = useMemo(() => {
    const codes = new Map();
    countries.forEach((country) => {
      const joinCode = normalizeCountryForJoinKey(getCountryDataCode(country));
      if (joinCode && !codes.has(joinCode) && getCountryDataHits(country) > 0) {
        codes.set(
          joinCode,
          String(country?.code || country?.country_code || joinCode),
        );
      }
    });
    return codes;
  }, [countries, normalizeCountryForJoinKey]);

  const getCountryFeature = (code) =>
    (isCountrySelectable &&
      code &&
      featureByJoinCode.get(normalizeCountryForJoinKey(code))) ||
    null;
  const selectedFeature = getCountryFeature(selectedCountry);
  const hoveredFeature = getCountryFeature(hoveredCountry);
  // The chosen country and the one before it, whose color fades back.
  const drawnFeaturesRef = useRef([]);
  if (selectedFeature && !drawnFeaturesRef.current.includes(selectedFeature)) {
    drawnFeaturesRef.current = [
      ...drawnFeaturesRef.current.slice(-1),
      selectedFeature,
    ];
  }

  const countryCityMarkers = useMemo(
    () =>
      isCountrySelectable && Array.isArray(countryCities)
        ? buildCityMarkers(countryCities, {
            mapMode: "cities",
            countryCenterByCode,
          })
        : [],
    [countryCenterByCode, countryCities, isCountrySelectable],
  );
  const areCitiesShown =
    Boolean(selectedCountry) && arrivedCountry === selectedCountry;
  // Cities on the map: they wait for the end of the flight, and fade out while the view leaves.
  const drawnCitiesRef = useRef([]);
  if (areCitiesShown) {
    drawnCitiesRef.current = countryCityMarkers;
  } else if (arrivedCountry !== null) {
    drawnCitiesRef.current = [];
  }

  const flyToSelectedCountry = useCallback(
    (isImmediate = false) => {
      const target = selectedFeature
        ? getCountryFocusViewport(selectedFeature, {
            width: choroplethWidth,
            height: choroplethHeight,
            baseScale: getBaseProjectionScale(choroplethWidth, choroplethHeight),
            topInset:
              choroplethWidth < COUNTRY_FOCUS_NARROW_WIDTH
                ? COUNTRY_FOCUS_NARROW_TOP_INSET
                : 0,
          })
        : null;

      flyToViewport(target || WHOLE_WORLD_VIEWPORT, {
        country: selectedCountry,
        isImmediate,
        maxDuration: COUNTRY_FLIGHT_MAX_DURATION_MS,
        onDone: () => {
          if (!selectedCountry) {
            hasUserMovedViewportRef.current = false;
          }
        },
      });
    },
    [
      choroplethHeight,
      choroplethWidth,
      flyToViewport,
      selectedCountry,
      selectedFeature,
    ],
  );

  const handleCountryClick = (event) => {
    if (!isCountrySelectable || dragMovedRef.current) {
      return;
    }

    const point = getSvgPointFromClient(
      mapSvgRef.current,
      event.clientX,
      event.clientY,
      choroplethWidth,
      choroplethHeight,
    );
    let code = "";
    if (point) {
      const current = viewportRef.current;
      const scale =
        getBaseProjectionScale(choroplethWidth, choroplethHeight) * current.scale;
      const feature = findCountryAt(
        normalizedGeoFeatures,
        ...unprojectMercator(
          (point.x -
            choroplethWidth * DEFAULT_PROJECTION_TRANSLATION.x -
            current.translateX) /
            scale,
          (point.y -
            choroplethHeight * DEFAULT_PROJECTION_TRANSLATION.y -
            current.translateY) /
            scale,
        ),
      );
      code =
        (feature &&
          reportCodeByJoinCode.get(getFeatureJoinCode(feature, geoJoinKey))) ||
        "";
    }

    if (code && code !== selectedCountry) {
      onCountrySelect(code);
      return;
    }
    // Pressing the map stopped the flight; without a drag nobody asked for that.
    if (isCountryFlightInterruptedRef.current) {
      flyToSelectedCountry();
    }
  };

  const handleCountryHover = useCallback(
    (feature) =>
      onCountryHover?.(
        (feature &&
          reportCodeByJoinCode.get(getFeatureJoinCode(feature, geoJoinKey))) ||
          "",
      ),
    [geoJoinKey, onCountryHover, reportCodeByJoinCode],
  );

  const joinDebugMetrics = useMemo(() => {
    const lookupKeys = Array.from(hitLookup.keys());
    const matchedCodes = lookupKeys.filter((code) =>
      supportedJoinCodes.has(code),
    );
    const unresolvedSample = Array.from(unresolvedCountryCodeCounts.entries())
      .sort((left, right) => right[1] - left[1])
      .slice(0, 20)
      .map(([id, count]) => ({ id, count }));

    return {
      featuresCount: normalizedGeoFeatures.length,
      countriesCount: countries.length,
      resolvedCodesCount: lookupKeys.length,
      matchedCount: matchedCodes.length,
      topUnmatchedIds: unresolvedSample,
    };
  }, [
    countries.length,
    normalizedGeoFeatures.length,
    hitLookup,
    supportedJoinCodes,
    unresolvedCountryCodeCounts,
  ]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "development") {
      return;
    }

    unresolvedCountryCodeCountsRef.current = new Map(
      unresolvedCountryCodeCounts,
    );

    if (unresolvedCountryCodeCountsRef.current.size === 0) {
      return;
    }

    const summary = Array.from(unresolvedCountryCodeCountsRef.current).map(
      ([code, count]) => `${code}:${count}`,
    );

    // eslint-disable-next-line no-console
    console.debug(
      "[BimBeau Privacy Analytics] WorldMap unresolved country codes",
      summary.join(", "),
    );
  }, [unresolvedCountryCodeCounts]);

  const totalHits = useMemo(
    () => sanitizeMapValue(data?.totalHits),
    [data?.totalHits],
  );

  useEffect(() => {
    if (process.env.NODE_ENV !== "development") {
      return;
    }

    if (
      joinDebugMetrics.countriesCount <= 0 ||
      totalHits <= 0 ||
      joinDebugMetrics.matchedCount !== 0 ||
      joinDebugMetrics.topUnmatchedIds.length === 0
    ) {
      return;
    }

    // eslint-disable-next-line no-console
    console.warn(
      "[BimBeau Privacy Analytics] WorldMap country join mismatch detected",
      {
        geoJoinKey,
        totalHits,
        featuresCount: joinDebugMetrics.featuresCount,
        countriesCount: joinDebugMetrics.countriesCount,
        resolvedCodesCount: joinDebugMetrics.resolvedCodesCount,
        matchedCount: joinDebugMetrics.matchedCount,
        topUnmatchedIdsSample: joinDebugMetrics.topUnmatchedIds,
      },
    );
  }, [geoJoinKey, joinDebugMetrics, totalHits]);
  useEffect(() => {
    if (!isMarkerMapMode(mapMode) || !cityMarkerDiagnostics) {
      return;
    }

    if (cityMarkerDiagnostics.excludedCitiesCount <= 0) {
      return;
    }

    const diagnosticSignature = JSON.stringify(cityMarkerDiagnostics);
    if (lastCityMarkerDiagnosticRef.current === diagnosticSignature) {
      return;
    }
    lastCityMarkerDiagnosticRef.current = diagnosticSignature;

    logger.debug("WorldMap city marker exclusions detected", {
      action: "worldmap.city_markers.excluded",
      endpoint,
      range,
      requestedPerPage: 1000,
      totalItems: Number(data?.pagination?.totalItems || countries.length || 0),
      totalCities: cityMarkerDiagnostics.totalCities,
      renderableCities: cityMarkerDiagnostics.renderableCities,
      excludedCitiesCount: cityMarkerDiagnostics.excludedCitiesCount,
      reasonCounts: cityMarkerDiagnostics.reasonCounts,
      topExcludedCities: cityMarkerDiagnostics.topExcludedCities,
    });
  }, [
    cityMarkerDiagnostics,
    countries.length,
    data?.pagination?.totalItems,
    endpoint,
    logger,
    mapMode,
    range,
  ]);
  const formatHits = useCallback(
    (value) => new Intl.NumberFormat().format(value),
    [],
  );
  const formatShare = useCallback(
    (value) =>
      new Intl.NumberFormat(undefined, {
        style: "percent",
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }).format(value),
    [],
  );

  const maxDomainValue = useMemo(() => {
    const apiMax = sanitizeMapValue(data?.maxHits);
    if (apiMax > 0) {
      return apiMax;
    }

    if (isMarkerMapMode(mapMode)) {
      return Math.max(
        ...cityMarkers.map((marker) => sanitizeMapValue(marker.hits)),
        0,
      );
    }

    return Math.max(...chartData.map((value) => value.value), 0);
  }, [data, chartData, cityMarkers, mapMode]);

  const mapColorBuckets = useMemo(
    () => buildMapColorBuckets(maxDomainValue, mapColorRange),
    [mapColorRange, maxDomainValue],
  );

  const colorScale = useMemo(() => {
    if (mapColorBuckets.ranges.length <= 0) {
      return scaleQuantize().domain([0, 1]).range([NO_DATA_COLOR]);
    }

    const thresholds = mapColorBuckets.ranges
      .slice(0, -1)
      .map(([, end]) => end + 1);

    return scaleThreshold().domain(thresholds).range(mapColorBuckets.colors);
  }, [mapColorBuckets]);

  const tooltipColorScale = colorScale;

  const mapLegendItems = useMemo(() => {
    const sanitizedMaxValue = sanitizeMapValue(maxDomainValue);

    if (sanitizedMaxValue <= 0) {
      return [
        {
          color: NO_DATA_COLOR,
          label: formatHits(0),
        },
      ];
    }

    return [
      {
        color: NO_DATA_COLOR,
        label: formatHits(0),
      },
      ...mapColorBuckets.ranges.map(([start, end], index) => ({
        color: mapColorBuckets.colors[index],
        label:
          mapColorBuckets.openEndedLastLabel &&
          index === mapColorBuckets.ranges.length - 1
            ? `${formatHits(start)}+`
            : `${formatHits(start)}–${formatHits(end)}`,
      })),
    ];
  }, [formatHits, mapColorBuckets, maxDomainValue]);

  const hasData = isMarkerMapMode(mapMode)
    ? cityMarkers.length > 0
    : totalHits > 0;
  const hasCitiesWithoutRenderableMarkers =
    mapMode === "cities" && countries.length > 0 && cityMarkers.length === 0;
  const effectiveEmptyLabel = hasCitiesWithoutRenderableMarkers
    ? __(
        "City data is available for the selected period, but none of the cities have usable coordinates yet.",
        "bimbeau-privacy-analytics",
      )
    : emptyLabel;

  useEffect(() => {
    if (isLoading || error) {
      return;
    }

    const container = mapContainerRef.current;
    if (!container) {
      return undefined;
    }

    const svg = container.querySelector("svg");
    if (!svg) {
      return undefined;
    }

    markLegendLayerNode(svg);

    // The chart library draws an unnamed image; the cities inside it can be reached with the keyboard.
    svg.setAttribute("role", "group");
    svg.setAttribute("aria-label", __("World map", "bimbeau-privacy-analytics"));

    const featureLayer = getMapFeatureLayerNode(svg);

    mapSvgRef.current = svg;

    if (!featureLayer) {
      mapLayerRef.current = null;
      return undefined;
    }

    if (mapLayerRef.current !== featureLayer) {
      mapLayerRef.current = featureLayer;
      mapContentBoundsRef.current = null;
    }

    return undefined;
  }, [choroplethWidth, choroplethHeight, chartData.length, isLoading, error]);

  useEffect(() => {
    if (isLoading || error) {
      return;
    }

    const layer = mapLayerRef.current;
    const svg = mapSvgRef.current;
    markLegendLayerNode(svg);
    const activeLayer = layer?.isConnected
      ? layer
      : getMapFeatureLayerNode(svg);
    if (!activeLayer) {
      return;
    }

    if (mapLayerRef.current !== activeLayer) {
      mapLayerRef.current = activeLayer;
    }

    activeLayer.querySelectorAll("path").forEach((path) => {
      path.setAttribute("vector-effect", "non-scaling-stroke");
      if (isMarkerMapMode(mapMode)) {
        path.style.pointerEvents = "none";
      } else {
        path.style.pointerEvents = "";
      }
    });

    activeLayer.style.pointerEvents = "";

    updateMapContentBounds();
  }, [viewport, isLoading, error, mapMode, updateMapContentBounds]);

  const updateMapContentBoundsRef = useRef(updateMapContentBounds);
  updateMapContentBoundsRef.current = updateMapContentBounds;

  // The size of the map changed: the land is measured again first, otherwise the view would be held
  // inside the limits of the previous size and slide to one side.
  useEffect(() => {
    updateMapContentBoundsRef.current();
    setViewport((previousViewport) => clampViewport(previousViewport));
  }, [clampViewport]);

  useEffect(() => {
    if (isLoading || error || hasAppliedInitialResetRef.current) {
      return;
    }

    if (!mapSvgRef.current) {
      return;
    }

    hasAppliedInitialResetRef.current = true;
    handleResetViewport();
  }, [handleResetViewport, isLoading, error]);

  // The chosen country changed: fly to it, or back to the whole world. When only the size of the map
  // changed, the country is framed again at once.
  useEffect(() => {
    if (
      !isCountrySelectable ||
      isLoading ||
      error ||
      mapDimensions.width <= 0 ||
      mapDimensions.height <= 0
    ) {
      return;
    }

    const last = lastCountryFlightRef.current;
    const isSameCountry = last.country === selectedCountry;
    if (
      isSameCountry &&
      (!selectedCountry ||
        (last.width === mapDimensions.width &&
          last.height === mapDimensions.height))
    ) {
      return;
    }

    const isFlying = countryFlightRef.current !== null;
    lastCountryFlightRef.current = { country: selectedCountry, ...mapDimensions };
    flyToSelectedCountry(isSameCountry && !isFlying);
  }, [
    error,
    flyToSelectedCountry,
    isCountrySelectable,
    isLoading,
    mapDimensions,
    selectedCountry,
  ]);

  useEffect(() => {
    if (mapMode !== "realtime-markers") {
      lastRealtimeAutoFocusKeyRef.current = "";
      return;
    }

    if (isLoading || error || hasUserMovedViewportRef.current) {
      return;
    }

    const width = Math.max(choroplethWidth, 1);
    const height = Math.max(choroplethHeight, 1);
    // Follow the live markers: refocus whenever their positions or the map
    // size change, until the user pans or zooms manually.
    const autoFocusKey = [
      width,
      height,
      ...cityMarkers
        .map(
          (marker) =>
            `${Number(marker.latitude).toFixed(2)},${Number(
              marker.longitude,
            ).toFixed(2)}`,
        )
        .sort(),
    ].join("|");

    if (lastRealtimeAutoFocusKeyRef.current === autoFocusKey) {
      return;
    }

    if (cityMarkers.length <= 0) {
      if (lastRealtimeAutoFocusKeyRef.current !== "") {
        lastRealtimeAutoFocusKeyRef.current = autoFocusKey;
        setViewport({
          scale: VIEWPORT_ZOOM_MIN,
          translateX: 0,
          translateY: 0,
        });
      }
      return;
    }
    const baseScale = getBaseProjectionScale(width, height);
    const defaultProjection = projectionById
      .mercator()
      .scale(baseScale)
      .translate([width * 0.5, height * 0.5])
      .rotate([0, 0, 0]);

    const projectedPoints = cityMarkers
      .map((marker) => defaultProjection([marker.longitude, marker.latitude]))
      .filter(
        (point) =>
          Array.isArray(point) &&
          Number.isFinite(point[0]) &&
          Number.isFinite(point[1]),
      );

    if (projectedPoints.length <= 0) {
      return;
    }

    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    projectedPoints.forEach(([x, y]) => {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    });

    const spanX = Math.max(
      maxX - minX,
      width * REALTIME_MARKER_SINGLE_POINT_SPAN_RATIO,
    );
    const spanY = Math.max(
      maxY - minY,
      height * REALTIME_MARKER_SINGLE_POINT_SPAN_RATIO,
    );
    const paddedSpanX = spanX * (1 + REALTIME_MARKER_AUTO_FOCUS_PADDING_RATIO);
    const paddedSpanY = spanY * (1 + REALTIME_MARKER_AUTO_FOCUS_PADDING_RATIO);
    const fittedScale = clamp(
      Math.min(
        width / Math.max(paddedSpanX, 1),
        height / Math.max(paddedSpanY, 1),
      ),
      VIEWPORT_ZOOM_MIN,
      VIEWPORT_ZOOM_MAX,
    );
    const targetScale =
      projectedPoints.length === 1
        ? Math.max(fittedScale, REALTIME_MARKER_SINGLE_POINT_TARGET_SCALE)
        : fittedScale;
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    lastRealtimeAutoFocusKeyRef.current = autoFocusKey;
    setViewport(() =>
      clampViewport({
        scale: targetScale,
        translateX: (width / 2 - centerX) * targetScale,
        translateY: (height / 2 - centerY) * targetScale,
      }),
    );
  }, [
    choroplethHeight,
    choroplethWidth,
    cityMarkers,
    clampViewport,
    error,
    isLoading,
    mapMode,
    realtimeAutoFocusRequest,
  ]);

  useEffect(() => stopDrag, [stopDrag]);

  useEffect(() => {
    setActiveCityTooltip(null);
    closeCitySpider();
  }, [closeCitySpider, endpoint, mapMode, range]);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") {
      return;
    }

    if (isLoading || error) {
      return;
    }

    const container = mapContainerRef.current;
    if (!container) {
      return;
    }

    const computedHeight = window.getComputedStyle(container).height;
    const numericHeight = Number.parseFloat(computedHeight);

    if (!Number.isFinite(numericHeight) || numericHeight > 0) {
      return;
    }

    // eslint-disable-next-line no-console
    console.warn(
      "[BimBeau Privacy Analytics] World map container height resolves to 0px. Check that admin styles are loaded.",
      {
        computedHeight,
      },
    );
  }, [isLoading, error, hasData]);

  const mapCursor = isDragging ? "grabbing" : "grab";
  const shouldShowGeolocationHelperMessage =
    showGeolocationHelperMessage && mapMode !== "realtime-markers";
  const noGeolocatedVisitsLabel = isMarkerMapMode(mapMode)
    ? __(
        "No geolocated visits are available. Check your geolocation settings to start collecting city data.",
        "bimbeau-privacy-analytics",
      )
    : __(
        "No geolocated visits are available. Check your geolocation settings to start collecting country data.",
        "bimbeau-privacy-analytics",
      );

  const getTooltipData = (feature) => {
    const code =
      getFeatureJoinCode(feature, geoJoinKey) || resolveFeatureId(feature);
    const flagCode =
      code && code.length === 3 ? isoA3ToA2.get(code) || code : code;
    const isUnknown = !code || isUnknownCountryCode(code);
    // Country names follow the admin locale, like the country lists; the map file only has English names.
    const localizedName =
      !isUnknown && flagCode && flagCode.length === 2
        ? getCountryLabel(flagCode)
        : "";
    const countryName = !isUnknown
      ? (localizedName && localizedName !== flagCode ? localizedName : "") ||
        feature?.properties?.NAME_EN ||
        feature?.properties?.NAME ||
        ""
      : "";
    const resolvedName = countryName || unknownCountryLabel;
    const hits = !isUnknown && code ? sanitizeMapValue(hitLookup.get(code)) : 0;
    // A country without visitors says so: "0 visitors, 0.0% of the total" reads like a measure.
    const visitsLabel =
      hits > 0
        ? sprintf(
            /* translators: %s: visitor count. */
            __("%s visitors", "bimbeau-privacy-analytics"),
            formatHits(hits),
          )
        : __("No visitors", "bimbeau-privacy-analytics");
    const shareLabel =
      hits > 0 && totalHits > 0
        ? sprintf(
            /* translators: %s: share of total visitors. */
            __("%s of total visitors", "bimbeau-privacy-analytics"),
            formatShare(hits / totalHits),
          )
        : "";
    const flagClass = getCountryFlagClass(flagCode);

    return {
      countryName: resolvedName,
      value: hits,
      visitsLabel,
      shareLabel,
      hasData: hits > 0,
      dotColor: hits > 0 ? tooltipColorScale(hits) : NO_DATA_COLOR,
      code,
      flagClass,
    };
  };

  const updateCityTooltipPosition = useCallback(
    (marker, event) => {
      const container = mapContainerRef.current;
      if (!container || !marker) {
        return;
      }

      const containerRect = container.getBoundingClientRect();
      const targetRect = event?.currentTarget?.getBoundingClientRect?.();
      const markerCenterX = targetRect
        ? targetRect.left - containerRect.left + targetRect.width / 2
        : 0;
      const markerTopY = targetRect ? targetRect.top - containerRect.top : 0;

      setActiveCityTooltip({
        id: marker.id,
        x: markerCenterX,
        y: markerTopY,
        cityName: marker.label,
        dotColor: marker.color,
        visitsLabel: sprintf(
          /* translators: %s: visit count. */
          __("%s visits", "bimbeau-privacy-analytics"),
          formatHits(marker.hits),
        ),
        currentPageLabel: marker.currentPageLabel,
      });
    },
    [formatHits, mapMode],
  );

  const handleCityMarkerLeave = useCallback(() => {
    setActiveCityTooltip(null);
  }, []);

  // Optional side column in the same card (Geolocation: ranking next to the map).
  const withMapAside = (mapNode) =>
    asideSlot ? (
      <div className="bbpa-world-map__with-aside">
        {mapNode}
        <aside className="bbpa-world-map__aside">{asideSlot}</aside>
      </div>
    ) : (
      mapNode
    );

  return (
    <BpaCard
      className="bbpa-world-map-card"
    >
      <DataState
        isLoading={isLoading}
        error={error}
        isEmpty={!isLoading && !error && !hasData}
        emptyLabel={effectiveEmptyLabel}
        emptyAsNotice={Boolean(emptyStateNoticeStatus)}
        emptyNoticeStatus={emptyStateNoticeStatus || "warning"}
        loadingLabel={__("Loading world map", "bimbeau-privacy-analytics")}
      />
      {!isLoading && !error && (
        <>
          {hasData === false &&
            !effectiveEmptyLabel &&
            shouldShowGeolocationHelperMessage && (
              <p className="bbpa-world-map__empty-message" role="status">
                {noGeolocatedVisitsLabel}
              </p>
            )}
          {withMapAside(
          <div className="bbpa-world-map">
            {topLeftOverlay ? (
              <div className="bbpa-world-map__overlay bbpa-world-map__overlay--top-left">
                {topLeftOverlay}
              </div>
            ) : null}
            {isCountrySelectable && selectedCountry && !selectedFeature ? (
              <p className="bbpa-world-map__note bbpa-rise" role="status">
                {__(
                  "This country is too small to be drawn on this map.",
                  "bimbeau-privacy-analytics",
                )}
              </p>
            ) : null}
            <div className="bbpa-world-map__controls">
              <Tooltip text={resetZoomLabel}>
                <Button
                  variant="tertiary"
                  className="bbpa-world-map__reset"
                  onClick={handleResetClick}
                  aria-label={resetZoomLabel}
                >
                  {__("Reset", "bimbeau-privacy-analytics")}
                </Button>
              </Tooltip>
              <div
                className="components-button-group"
                aria-label={__(
                  "Map zoom controls",
                  "bimbeau-privacy-analytics",
                )}
              >
                <Tooltip text={zoomOutLabel}>
                  <Button
                    variant="secondary"
                    onClick={handleZoomOut}
                    disabled={isZoomOutDisabled}
                    aria-label={zoomOutLabel}
                  >
                    <span aria-hidden="true">−</span>
                    <VisuallyHidden>{zoomOutLabel}</VisuallyHidden>
                  </Button>
                </Tooltip>
                <Tooltip text={zoomInLabel}>
                  <Button
                    variant="secondary"
                    onClick={handleZoomIn}
                    disabled={isZoomInDisabled}
                    aria-label={zoomInLabel}
                  >
                    <span aria-hidden="true">+</span>
                    <VisuallyHidden>{zoomInLabel}</VisuallyHidden>
                  </Button>
                </Tooltip>
              </div>
              {controlsSlot}
            </div>
            <div
              className={`bbpa-world-map__chart${
                mapMode === "realtime-markers"
                  ? " bbpa-world-map__chart--realtime-markers"
                  : ""
              }${isCountrySelectable ? " bbpa-world-map__chart--selectable" : ""}${
                selectedFeature ? " has-selected-country" : ""
              }`}
              ref={mapContainerRef}
              onDoubleClick={handleMapDoubleClick}
              onClick={(event) => {
                handleMapClick();
                handleCountryClick(event);
              }}
              onKeyDown={handleMapKeyDown}
              onPointerDown={handleMapPointerDown}
              onPointerMove={handleMapPointerMove}
              onPointerUp={handleMapPointerUp}
              onPointerCancel={handleMapPointerUp}
              style={{
                touchAction: "none",
                userSelect: isDragging ? "none" : undefined,
                cursor: mapCursor,
              }}
            >
              <WorldChoropleth
                data={chartData}
                geoFeatures={normalizedGeoFeatures}
                maxDomainValue={maxDomainValue}
                countryColorScale={colorScale}
                countryColorRange={mapColorRange}
                width={choroplethWidth}
                height={choroplethHeight}
                mapSvgRef={mapSvgRef}
                mapMode={mapMode}
                cityMarkers={displayedCityMarkers}
                viewport={viewport}
                onCityMarkerEnter={updateCityTooltipPosition}
                onCityMarkerMove={updateCityTooltipPosition}
                onCityMarkerLeave={handleCityMarkerLeave}
                clusterState={clusterState}
                spider={citySpider}
                labelObstacles={labelObstacles}
                onClusterActivate={handleClusterActivate}
                countryFocus={
                  isCountrySelectable
                    ? {
                        drawnFeatures: drawnFeaturesRef.current,
                        selectedFeature,
                        hoveredFeature,
                        getCountryColor: (feature) => {
                          const hits = sanitizeMapValue(
                            hitLookup.get(getFeatureJoinCode(feature, geoJoinKey)),
                          );
                          return hits > 0 ? colorScale(hits) : NO_DATA_COLOR;
                        },
                        selectedTint: mapColorRange[2],
                        cityMarkers: drawnCitiesRef.current,
                        areCitiesShown,
                      }
                    : null
                }
                onCountryHover={
                  isCountrySelectable ? handleCountryHover : undefined
                }
                tooltipRenderer={({ feature }) => {
                  if (isMarkerMapMode(mapMode)) {
                    return null;
                  }
                  // The figures of the chosen country are already in the corner of the map.
                  if (
                    selectedFeature &&
                    getFeatureJoinCode(feature, geoJoinKey) ===
                      getFeatureJoinCode(selectedFeature, geoJoinKey)
                  ) {
                    return null;
                  }
                  const tooltipData = getTooltipData(feature);

                  return (
                    <WorldMapTooltip
                      key={tooltipData.code || tooltipData.countryName}
                      data={tooltipData}
                    />
                  );
                }}
              />
              {activeCityTooltip && (isMarkerMapMode(mapMode) || areCitiesShown) && (
                <WorldMapCityTooltip
                  data={activeCityTooltip}
                  x={activeCityTooltip.x}
                  y={activeCityTooltip.y}
                />
              )}
              {!isMarkerMapMode(mapMode) && (
                <div
                  className="bbpa-world-map__legend"
                  aria-label={__("Map legend", "bimbeau-privacy-analytics")}
                >
                  {mapLegendItems.map((item) => (
                    <div
                      className="bbpa-world-map__legend-item"
                      key={item.color}
                    >
                      <span
                        className="bbpa-world-map__legend-swatch"
                        style={{
                          backgroundColor: item.color,
                        }}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>,
          )}
        </>
      )}
    </BpaCard>
  );
};

export default WorldMap;
