/* ------------------------------------------------------------------
 * Lingua — usage ledger
 *
 * Counts requests and tokens. No money, no currencies, no exchange rates:
 * pricing a request was always an estimate and it was the least reliable
 * number in the plugin, so it is gone on purpose.
 *
 * Three tiers, because plugin data storage is small:
 *   entries[]  last N raw requests (default 500) — the detail table
 *   days{}     400 daily rollups — never trimmed early
 *   totals{}   all-time counters — the header cards
 *
 * Nothing here stores message text.
 * ------------------------------------------------------------------ */

let _ledgerCache = null;

function defaultLedger() {
  return {
    v: DATA_VERSION,
    entries: [],
    days: {},
    totals: {
      requests: 0,
      promptTokens: 0,
      completionTokens: 0,
      byProvider: {},
      byModel: {},
      byCategory: {},
    },
    lastUpdated: 0,
  };
}

function loadLedger() {
  if (_ledgerCache) return _ledgerCache;

  const raw = Store.read(Store.KEYS.ledger, null);
  if (!isPlainObject(raw) || !raw.v) {
    _ledgerCache = defaultLedger();
    return _ledgerCache;
  }

  const base = defaultLedger();
  _ledgerCache = {
    ...base,
    entries: Array.isArray(raw.entries) ? raw.entries : [],
    days: isPlainObject(raw.days) ? raw.days : {},
    totals: { ...base.totals, ...(raw.totals || {}) },
    lastUpdated: raw.lastUpdated || 0,
  };
  _ledgerCache.totals.byProvider = raw.totals?.byProvider || {};
  _ledgerCache.totals.byModel = raw.totals?.byModel || {};
  _ledgerCache.totals.byCategory = raw.totals?.byCategory || {};

  // Drop fields older builds wrote that this ledger no longer tracks.
  for (const entry of _ledgerCache.entries) {
    delete entry.cost;
    delete entry.currency;
    delete entry.baseCost;
    delete entry.baseCurrency;
    delete entry.unverified;
    delete entry.cached;
  }
  for (const key of Object.keys(_ledgerCache.totals)) {
    if (key === "cost" || key === "cachedTokens") delete _ledgerCache.totals[key];
  }
  for (const day of Object.values(_ledgerCache.days)) {
    if (day && typeof day === "object") {
      delete day.cost;
      delete day.cached;
    }
  }

  return _ledgerCache;
}

const _ledgerWrite = debounce(() => {
  if (_ledgerCache) Store.write(Store.KEYS.ledger, _ledgerCache);
}, 800);

function persistLedger(immediate) {
  if (!_ledgerCache) return;
  _ledgerCache.lastUpdated = Date.now();
  if (immediate) {
    if (Store.write(Store.KEYS.ledger, _ledgerCache)) return;
  }
  _ledgerWrite();
}

function emptyBucket() {
  return { requests: 0, prompt: 0, completion: 0 };
}

function bumpBucket(bucket, key, usage) {
  if (!key) return;
  const cur = bucket[key] || emptyBucket();
  cur.requests += 1;
  cur.prompt += usage.prompt || 0;
  cur.completion += usage.completion || 0;
  bucket[key] = cur;
}

/**
 * Record one completed request.
 *
 * @param {object} record
 * @param {string} record.category       RequestCategory value
 * @param {string} record.providerId
 * @param {string} record.providerName
 * @param {string} record.modelId
 * @param {object} record.usage         { prompt, completion }
 * @param {boolean} [record.estimated]  usage was guessed, not reported
 * @param {boolean} [record.ok]
 * @param {string} [record.conversationId]
 */
function recordUsage(record) {
  const ledger = loadLedger();
  const now = Date.now();
  const usage = record.usage || { prompt: 0, completion: 0 };

  const entry = {
    id: uuid(),
    ts: now,
    day: dayKeyOf(now),
    category: record.category || RequestCategory.CHAT,
    providerId: record.providerId || "",
    providerName: record.providerName || "",
    modelId: record.modelId || "",
    prompt: usage.prompt || 0,
    completion: usage.completion || 0,
    estimated: !!record.estimated,
    ok: record.ok !== false,
    conversationId: record.conversationId || null,
  };

  ledger.entries.push(entry);

  const settings = getSettings();
  const rawLimit = clamp(settings.advanced.ledgerRawLimit || 500, 100, 5000);
  if (ledger.entries.length > rawLimit) {
    ledger.entries.splice(0, ledger.entries.length - rawLimit);
  }

  const day = ledger.days[entry.day] || {
    requests: 0,
    prompt: 0,
    completion: 0,
    byProvider: {},
    byModel: {},
    byCategory: {},
  };
  day.requests += 1;
  day.prompt += entry.prompt;
  day.completion += entry.completion;
  bumpBucket(day.byProvider, entry.providerId, usage);
  bumpBucket(day.byModel, entry.providerId + "::" + entry.modelId, usage);
  bumpBucket(day.byCategory, entry.category, usage);
  ledger.days[entry.day] = day;

  // Keep 400 distinct days, dropping the oldest.
  const dayKeys = Object.keys(ledger.days).sort();
  if (dayKeys.length > 400) {
    for (const k of dayKeys.slice(0, dayKeys.length - 400)) delete ledger.days[k];
  }

  const totals = ledger.totals;
  totals.requests += 1;
  totals.promptTokens += entry.prompt;
  totals.completionTokens += entry.completion;
  bumpBucket(totals.byProvider, entry.providerId, usage);
  bumpBucket(totals.byModel, entry.providerId + "::" + entry.modelId, usage);
  bumpBucket(totals.byCategory, entry.category, usage);

  persistLedger(false);
  return entry;
}

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

function ledgerEntriesForConversation(conversationId) {
  if (!conversationId) return [];
  return loadLedger().entries.filter((e) => e.conversationId === conversationId);
}

function conversationUsageSummary(conversationId) {
  const entries = ledgerEntriesForConversation(conversationId);
  let requests = 0;
  let prompt = 0;
  let completion = 0;
  for (const e of entries) {
    requests += 1;
    prompt += e.prompt;
    completion += e.completion;
  }
  return { requests, prompt, completion };
}

function emptyDay() {
  return { requests: 0, prompt: 0, completion: 0, byProvider: {}, byModel: {}, byCategory: {} };
}

function ledgerToday() {
  return loadLedger().days[dayKeyOf(Date.now())] || emptyDay();
}

function ledgerThisMonth() {
  const prefix = monthKeyOf(Date.now());
  const days = loadLedger().days;
  const out = emptyDay();
  for (const [key, day] of Object.entries(days)) {
    if (!key.startsWith(prefix)) continue;
    out.requests += day.requests || 0;
    out.prompt += day.prompt || 0;
    out.completion += day.completion || 0;
    mergeBuckets(out.byProvider, day.byProvider);
    mergeBuckets(out.byModel, day.byModel);
    mergeBuckets(out.byCategory, day.byCategory);
  }
  return out;
}

function mergeBuckets(target, source) {
  if (!isPlainObject(source)) return target;
  for (const [k, v] of Object.entries(source)) {
    const cur = target[k] || emptyBucket();
    cur.requests += v.requests || 0;
    cur.prompt += v.prompt || 0;
    cur.completion += v.completion || 0;
    target[k] = cur;
  }
  return target;
}

/** Ordered series for the trend chart: [{ day, requests, tokens }] */
function ledgerSeries(daysBack) {
  const ledger = loadLedger();
  const n = clamp(daysBack || 14, 1, 90);
  const out = [];
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    const key = dayKeyOf(d.getTime());
    const day = ledger.days[key];
    out.push({
      day: key,
      requests: day ? day.requests : 0,
      tokens: day ? (day.prompt || 0) + (day.completion || 0) : 0,
    });
  }
  return out;
}

/** Sorted rows for the breakdown lists. */
function bucketRows(bucket, labelFn) {
  const rows = Object.entries(bucket || {}).map(([key, v]) => ({
    key,
    label: labelFn ? labelFn(key, v) : key,
    requests: v.requests || 0,
    prompt: v.prompt || 0,
    completion: v.completion || 0,
    tokens: (v.prompt || 0) + (v.completion || 0),
  }));
  rows.sort((a, b) => b.requests - a.requests);
  return rows;
}

/* ------------------------------------------------------------------ */
/* Housekeeping                                                        */
/* ------------------------------------------------------------------ */

function clearLedger() {
  _ledgerCache = defaultLedger();
  persistLedger(true);
}

function exportLedger() {
  return {
    exportedAt: new Date().toISOString(),
    pluginVersion: PLUGIN_VERSION,
    ledger: loadLedger(),
  };
}

function importLedger(payload) {
  const incoming = payload && payload.ledger;
  if (!isPlainObject(incoming)) throw new Error("ERR_BAD_LEDGER_FILE");
  const base = defaultLedger();
  _ledgerCache = {
    ...base,
    entries: Array.isArray(incoming.entries) ? incoming.entries : [],
    days: isPlainObject(incoming.days) ? incoming.days : {},
    totals: { ...base.totals, ...(incoming.totals || {}) },
  };
  persistLedger(true);
  return _ledgerCache;
}
