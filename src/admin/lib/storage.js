import {
  ADMIN_CONFIG,
  ADVANCED_CONSENT_LAST_DIAGNOSTIC_STORAGE_PREFIX,
  ADVANCED_CONSENT_LAST_TEST_STORAGE_PREFIX,
  LIST_COLUMNS_STORAGE_PREFIX,
  LIST_DENSITY_OPTIONS,
  LIST_DENSITY_STORAGE_PREFIX,
  LIST_VIEW_STORAGE_PREFIX,
  MENU_PINNED_STORAGE_PREFIX,
  PAGE_LABEL_DISPLAY_OPTIONS,
  PAGE_LABEL_DISPLAY_STORAGE_PREFIX,
  RANGE_PRESET_OPTIONS,
  RANGE_PRESET_STORAGE_PREFIX,
  VISITORS_HIDE_PRIVATE_STORAGE_PREFIX,
} from "../constants";
import { isRangeWithinMaxDays, isValidDateString } from "./date";

const normalizeRangeSelection = (selection) => {
  if (!selection) {
    return null;
  }

  if (typeof selection === "string") {
    if (RANGE_PRESET_OPTIONS.includes(selection)) {
      return { type: "preset", preset: selection };
    }

    try {
      return normalizeRangeSelection(JSON.parse(selection));
    } catch (error) {
      return null;
    }
  }

  if (typeof selection !== "object") {
    return null;
  }

  if (selection.type === "preset") {
    return RANGE_PRESET_OPTIONS.includes(selection.preset)
      ? { type: "preset", preset: selection.preset }
      : null;
  }

  if (selection.type === "custom") {
    if (
      isValidDateString(selection.start) &&
      isValidDateString(selection.end) &&
      isRangeWithinMaxDays(selection.start, selection.end)
    ) {
      return {
        type: "custom",
        start: selection.start,
        end: selection.end,
      };
    }
  }

  return null;
};

/**
 * Return window.localStorage, or null when the browser blocks it.
 *
 * Reading the property itself throws a SecurityError when site data is
 * blocked (browser privacy settings, sandboxed frames), so it is read inside
 * try/catch: the admin then works without remembered preferences.
 *
 * @return {Storage|null} Local storage or null.
 */
const getLocalStorage = () => {
  try {
    return typeof window !== "undefined" && window.localStorage
      ? window.localStorage
      : null;
  } catch {
    return null;
  }
};

/**
 * Build a browser storage key for the current WordPress user.
 *
 * @param {string} prefix Storage key prefix.
 * @return {string} `{prefix}:{userId}`, or `{prefix}:default` without user.
 */
export const getUserScopedStorageKey = (prefix) => {
  const userId = ADMIN_CONFIG?.currentUserId
    ? String(ADMIN_CONFIG.currentUserId)
    : "default";
  return `${prefix}:${userId}`;
};

export const normalizePageLabelDisplay = (mode) =>
  PAGE_LABEL_DISPLAY_OPTIONS.includes(mode) ? mode : null;

export const getRangePresetStorageKey = () =>
  getUserScopedStorageKey(RANGE_PRESET_STORAGE_PREFIX);

export const getRangeSelectionFromUrl = () => {
  if (typeof window === "undefined") {
    return null;
  }

  const params = new URLSearchParams(window.location.search);
  return normalizeRangeSelection(params.get("period") || params.get("range"));
};

export const getStoredRangeSelection = () => {
  const storage = getLocalStorage();
  if (!storage) {
    return null;
  }

  try {
    return normalizeRangeSelection(
      storage.getItem(getRangePresetStorageKey()),
    );
  } catch (error) {
    return null;
  }
};

export const storeRangeSelection = (selection) => {
  const storage = getLocalStorage();
  if (!storage) {
    return;
  }

  try {
    if (selection?.type === "preset") {
      storage.setItem(getRangePresetStorageKey(), selection.preset);
      return;
    }

    if (selection?.type === "custom") {
      storage.setItem(
        getRangePresetStorageKey(),
        JSON.stringify({
          type: "custom",
          start: selection.start,
          end: selection.end,
        }),
      );
    }
  } catch (error) {
    // Ignore storage failures (e.g. privacy mode).
  }
};

export const isValidRangeSelection = (selection) =>
  Boolean(normalizeRangeSelection(selection));

export const getPageLabelDisplayStorageKey = () =>
  getUserScopedStorageKey(PAGE_LABEL_DISPLAY_STORAGE_PREFIX);

export const getStoredPageLabelDisplay = () => {
  const storage = getLocalStorage();
  if (!storage) {
    return null;
  }

  try {
    return normalizePageLabelDisplay(
      storage.getItem(getPageLabelDisplayStorageKey()),
    );
  } catch (error) {
    return null;
  }
};

export const storePageLabelDisplay = (mode) => {
  const storage = getLocalStorage();
  if (!storage) {
    return;
  }

  try {
    storage.setItem(getPageLabelDisplayStorageKey(), mode);
  } catch (error) {
    // Ignore storage failures (e.g. privacy mode).
  }
};

export const isValidPageLabelDisplay = (mode) =>
  Boolean(normalizePageLabelDisplay(mode));

export const normalizeListDensity = (density) =>
  LIST_DENSITY_OPTIONS.includes(density) ? density : null;

export const getListDensityStorageKey = () =>
  getUserScopedStorageKey(LIST_DENSITY_STORAGE_PREFIX);

export const getStoredListDensity = () => {
  const storage = getLocalStorage();
  if (!storage) {
    return null;
  }

  try {
    return normalizeListDensity(storage.getItem(getListDensityStorageKey()));
  } catch (error) {
    return null;
  }
};

export const storeListDensity = (density) => {
  const storage = getLocalStorage();
  if (!storage || !normalizeListDensity(density)) {
    return;
  }

  try {
    storage.setItem(getListDensityStorageKey(), density);
  } catch (error) {
    // Ignore storage failures (e.g. privacy mode).
  }
};

const normalizeFieldIdList = (value) =>
  Array.isArray(value)
    ? value.filter(
        (id, index) =>
          typeof id === "string" && id !== "" && value.indexOf(id) === index,
      )
    : null;

/**
 * Normalize saved list columns.
 *
 * @param {*} value Saved value.
 * @return {{fields: string[], hidden: string[]}|null} Visible field ids in their order and the
 *                                                     field ids hidden by the user, or null.
 */
export const normalizeListColumns = (value) => {
  if (!value || typeof value !== "object") {
    return null;
  }
  const fields = normalizeFieldIdList(value.fields);
  if (!fields) {
    return null;
  }

  return {
    fields,
    hidden: (normalizeFieldIdList(value.hidden) || []).filter(
      (id) => !fields.includes(id),
    ),
  };
};

export const getListColumnsStorageKey = (listId) =>
  getUserScopedStorageKey(`${LIST_COLUMNS_STORAGE_PREFIX}:${listId}`);

/**
 * Read the columns (order and visibility) saved for a list by the current user.
 *
 * @param {string} listId List identifier.
 * @return {{fields: string[], hidden: string[]}|null} Saved columns, or null.
 */
export const getStoredListColumns = (listId) => {
  const storage = getLocalStorage();
  if (!storage || !listId) {
    return null;
  }

  try {
    const rawValue = storage.getItem(getListColumnsStorageKey(listId));
    return rawValue ? normalizeListColumns(JSON.parse(rawValue)) : null;
  } catch (error) {
    return null;
  }
};

export const storeListColumns = (listId, columns) => {
  const storage = getLocalStorage();
  const normalizedColumns = normalizeListColumns(columns);
  if (!storage || !listId || !normalizedColumns) {
    return;
  }

  try {
    storage.setItem(
      getListColumnsStorageKey(listId),
      JSON.stringify(normalizedColumns),
    );
  } catch (error) {
    // Ignore storage failures (e.g. privacy mode).
  }
};

/**
 * Normalize the saved view options of a list.
 *
 * @param {*} value Saved value.
 * @return {{sort?: {field: string, direction: string}, perPage?: number, density?: string}|null}
 *         Valid options only, or null.
 */
export const normalizeListView = (value) => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const normalized = {};
  const sort = value.sort;
  if (
    sort &&
    typeof sort === "object" &&
    typeof sort.field === "string" &&
    sort.field !== "" &&
    (sort.direction === "asc" || sort.direction === "desc")
  ) {
    normalized.sort = { field: sort.field, direction: sort.direction };
  }
  const perPage = Number(value.perPage);
  if (Number.isInteger(perPage) && perPage > 0 && perPage <= 1000) {
    normalized.perPage = perPage;
  }
  if (value.density) {
    const density = normalizeListDensity(value.density);
    if (density) {
      normalized.density = density;
    }
  }

  return Object.keys(normalized).length ? normalized : null;
};

export const getListViewStorageKey = (listId) =>
  getUserScopedStorageKey(`${LIST_VIEW_STORAGE_PREFIX}:${listId}`);

/**
 * Read the view options (sort, items per page, density) saved for a list by the current user.
 *
 * @param {string} listId List identifier.
 * @return {Object|null} Saved options, or null.
 */
export const getStoredListView = (listId) => {
  const storage = getLocalStorage();
  if (!storage || !listId) {
    return null;
  }

  try {
    const rawValue = storage.getItem(getListViewStorageKey(listId));
    return rawValue ? normalizeListView(JSON.parse(rawValue)) : null;
  } catch (error) {
    return null;
  }
};

/**
 * Merge view options into those saved for a list by the current user.
 *
 * @param {string} listId  List identifier.
 * @param {Object} options `sort`, `perPage` and/or `density`.
 */
export const storeListView = (listId, options) => {
  const storage = getLocalStorage();
  const normalizedOptions = normalizeListView({
    ...(getStoredListView(listId) || {}),
    ...(options || {}),
  });
  if (!storage || !listId || !normalizedOptions) {
    return;
  }

  try {
    storage.setItem(
      getListViewStorageKey(listId),
      JSON.stringify(normalizedOptions),
    );
  } catch (error) {
    // Ignore storage failures (e.g. privacy mode).
  }
};

export const getVisitorsHidePrivateStorageKey = () =>
  getUserScopedStorageKey(VISITORS_HIDE_PRIVATE_STORAGE_PREFIX);

/**
 * Read the "Hide private visitors" preference of the current user.
 *
 * @return {boolean|null} Stored preference, or null when none is stored.
 */
export const getStoredVisitorsHidePrivate = () => {
  const storage = getLocalStorage();
  if (!storage) {
    return null;
  }

  try {
    const rawValue = storage.getItem(getVisitorsHidePrivateStorageKey());
    if (rawValue === "1") {
      return true;
    }

    return rawValue === "0" ? false : null;
  } catch (error) {
    return null;
  }
};

export const storeVisitorsHidePrivate = (hidePrivate) => {
  const storage = getLocalStorage();
  if (!storage) {
    return;
  }

  try {
    storage.setItem(getVisitorsHidePrivateStorageKey(), hidePrivate ? "1" : "0");
  } catch (error) {
    // Ignore storage failures (e.g. privacy mode).
  }
};

export const getMenuPinnedStorageKey = () =>
  getUserScopedStorageKey(MENU_PINNED_STORAGE_PREFIX);

/**
 * Whether the current user keeps the menu open beside the reports.
 *
 * @return {boolean} False when nothing is stored.
 */
export const getStoredMenuPinned = () => {
  try {
    return getLocalStorage()?.getItem(getMenuPinnedStorageKey()) === "1";
  } catch (error) {
    return false;
  }
};

export const storeMenuPinned = (isPinned) => {
  try {
    getLocalStorage()?.setItem(getMenuPinnedStorageKey(), isPinned ? "1" : "0");
  } catch (error) {
    // Ignore storage failures (e.g. privacy mode).
  }
};

export const getAdvancedConsentLastTestStorageKey = () =>
  getUserScopedStorageKey(ADVANCED_CONSENT_LAST_TEST_STORAGE_PREFIX);

export const getStoredAdvancedConsentLastTestAt = () => {
  const storage = getLocalStorage();
  if (!storage) {
    return null;
  }

  try {
    const rawValue = storage.getItem(
      getAdvancedConsentLastTestStorageKey(),
    );
    const timestamp = Number(rawValue);
    if (!Number.isFinite(timestamp) || timestamp <= 0) {
      return null;
    }

    const parsedDate = new Date(timestamp);
    return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
  } catch (error) {
    return null;
  }
};

export const storeAdvancedConsentLastTestAt = (value) => {
  const storage = getLocalStorage();
  if (!storage) {
    return;
  }

  const timestamp = Number(value instanceof Date ? value.getTime() : value);
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    return;
  }

  try {
    storage.setItem(
      getAdvancedConsentLastTestStorageKey(),
      String(timestamp),
    );
  } catch (error) {
    // Ignore storage failures (e.g. privacy mode).
  }
};

export const getAdvancedConsentLastDiagnosticStorageKey = () =>
  getUserScopedStorageKey(ADVANCED_CONSENT_LAST_DIAGNOSTIC_STORAGE_PREFIX);

const normalizeStoredAdvancedConsentDiagnostic = (value) => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const status = typeof value.status === "string" ? value.status : "unknown";
  const reason = typeof value.reason === "string" ? value.reason : "";
  const evidence = value.evidence && typeof value.evidence === "object"
    ? value.evidence
    : {};
  const meta = value.meta && typeof value.meta === "object" ? value.meta : {};

  return {
    status,
    reason,
    evidence: {
      matchedScripts: Array.isArray(evidence.matchedScripts)
        ? evidence.matchedScripts
        : [],
      cmpMarkers: Array.isArray(evidence.cmpMarkers) ? evidence.cmpMarkers : [],
      consentSignals: Array.isArray(evidence.consentSignals)
        ? evidence.consentSignals
        : [],
      runtimeSignals: Array.isArray(evidence.runtimeSignals)
        ? evidence.runtimeSignals
        : [],
    },
    meta: {
      source: typeof meta.source === "string" ? meta.source : "unknown",
      observedDurationMs: Number.isFinite(Number(meta.observedDurationMs))
        ? Number(meta.observedDurationMs)
        : 0,
    },
  };
};

export const getStoredAdvancedConsentLastDiagnostic = () => {
  const storage = getLocalStorage();
  if (!storage) {
    return null;
  }

  try {
    const rawValue = storage.getItem(
      getAdvancedConsentLastDiagnosticStorageKey(),
    );
    if (!rawValue) {
      return null;
    }

    return normalizeStoredAdvancedConsentDiagnostic(JSON.parse(rawValue));
  } catch (error) {
    return null;
  }
};

export const storeAdvancedConsentLastDiagnostic = (value) => {
  const storage = getLocalStorage();
  if (!storage) {
    return;
  }

  const normalizedDiagnostic = normalizeStoredAdvancedConsentDiagnostic(value);
  if (!normalizedDiagnostic) {
    return;
  }

  try {
    storage.setItem(
      getAdvancedConsentLastDiagnosticStorageKey(),
      JSON.stringify(normalizedDiagnostic),
    );
  } catch (error) {
    // Ignore storage failures (e.g. privacy mode).
  }
};
