// نقطة دخول حزمة aman-core — الموجة 2أ + 2ب + 2ج.
export * from './rules.js';
export * from './convert.js';
export * from './audit.js';
export * from './mirror.js';
export * from './repositories.js';
export * from './normalize.js';
export * from './fileno.js';
export * from './shadow.js';
export { createDx, fm, mny, DX_EXPORTED, DX_FUNCTIONS } from './dx.js';
export { createSqlReader, fts5Available, searchCondition, FTS_TABLES, BY_RECENT_ORDER, S_ORDER } from './read-sql.js';
export { createDataService } from './data-service.js';
export { createOutbox, createReplay, makeEnvelope, resolveConflict, changedFields, syncFlipEnabled, syncOutboxEnabled, SYNC_OPS, SYNC_TABLES, SYNC_FLIP_KEYS, SYNC_BATCH_SIZE, SYNC_RETENTION_MS } from './sync.js';
