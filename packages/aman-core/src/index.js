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
// الموجة 5، المرحلة 5-4: لوحة جودة البيانات + صفحة صحة النظام (W5-6، E6).
export * from './quality.js';
// رسايل الهيئة (NOSI) — تحليل رسايل SMS وتطبيق قواعدها (2026-12-06).
export * from './nosi.js';
// نموذج 2 — تحديث بيانات أجور المؤمن عليهم (تنفيذ 2026-12-02).
export * from './form2.js';
// تقارير المحاسب القانوني الشهرية — دخول/خروج + صور الاستمارات (15.11.15).
export * from './monthly.js';
// مشاركة عامة — واتساب ويب على الديسكتوب + ورقة مشاركة النظام على أندرويد (15.11.20).
export * from './share.js';
// المساعد الصوتي + الإملاء + «ابعتها لأمان» + وضع التأمينات + التسجيل بمحادثة (15.11.21).
export * from './voice.js';
export { createDataService } from './data-service.js';
export { normalizeMatchName, parseMatchConf, companyNameFor, rowMatchConfidence, itemMatchConfidence, classifyConfidence, defaultAccept, reviewQueueKey, buildReviewQueue, annotateRecon, reviewLogToken, reviewLogDetail, parseReviewLog, createReviewStore, MATCH_CONFIDENCE, MATCH_AUTO_DEFAULT, MATCH_REVIEW_LOG_ACTION, MATCH_REVIEW_DECISIONS, MATCH_DECISION_LABELS } from './matching.js';
export { createOutbox, createReplay, makeEnvelope, resolveConflict, changedFields, conflictCurrentSide, syncFlipEnabled, syncOutboxEnabled, syncV8Enabled, syncDocsEnabled, syncReviewEnabled, wireOp, applySyncBatch, buildResolution, findRowInStore, applyResolvedRow, validateDocMeta, SYNC_OPS, SYNC_TABLES, SYNC_FLIP_KEYS, SYNC_DATA_KEYS, SYNC_BATCH_SIZE, SYNC_RETENTION_MS, SYNC_LOG_CAP, SYNC_APPLIED_CAP, SYNC_SERVER_LOG_CAP, SYNC_REMOTE_CAP, DOC_MAX_BYTES, DOC_OWNER_TABLES, DOC_OWNER_LISTS } from './sync.js';
export { ALERT_CONFIRM_PENDING, ALERT_LICENSE_DAYS_DEFAULT, ALERT_CONFIRM_DAYS_DEFAULT, ALERT_PAY_DAYS_DEFAULT, ALERT_REPORT_FREQ_DEFAULT, ALERT_CHECK_MS, ALERT_KEYS, ALERT_REPORT_FREQS, parseAlertDays, parseReportFreq, alertsEnabled, parseAlertSettings, daysBetween, isoDay, licenseAlerts, confirmAlerts, payAlerts, reportDue, isoWeekKey, computeScheduledAlerts, scheduledAlertCount } from './alerts.js';
export { AI_RULES_KEYS, ALERT_RULE_FIELDS, ALERT_RULE_ACTIONS, ALERT_RULE_FIELD_LABELS, ALERT_RULE_ACTION_LABELS, aiRulesEnabled, parseAlertRule, parseAlertRules, serializeAlertRules, ruleLabel, evaluateAlertRules, previewAlertRule, IMPACTFUL_KINDS, IMPACTFUL_KIND_LABELS, SECOND_CONFIRM_KINDS, APPROVAL_CONFIRM_WORD, normalizeConfirmWord, matchesConfirmWord, requiresSecondConfirm, buildApproval, gateImpactful, executeImpactful, approvalLogDetail, approvalAuditEntry } from './ai-rules.js';
export { UPD_KEYS, UPD_ROLLOUT_STAGES, UPD_FAIL_MIN_REPORTS, UPD_FAIL_MAX_RATE, UPD_REPORT_CAP, UPD_HEALTH_REASONS, UPD_ELIGIBILITY_REASONS, UPD_SIG_ALG, UPD_SIG_FIELDS, UPD_SIG_REASONS, fnv1a32, deviceBucket, parseRolloutPct, parseManifestRollout, updatesEnabled, parseUpdSettings, isOwnerDevice, updateEligible, makeRunReport, aggregateReports, shouldPauseRollout, runUpdateHealthCheck, canonicalManifestString, parseUpdatePubkey, verifyManifestSignature } from './updates.js';
export { AI_WORK_PHONE, AI_DAILY_CAP_DEFAULT, AI_DAILY_QUOTA, AI_CTX_MAX_CHARS, AI_TOOLS_ALLOWLIST, AI_STRUCTURED_TYPES, AI_EVAL_THRESHOLDS, AI_EVAL_LOG_CAP, AI_TASK_PRI, AI_DATA_OPEN, AI_DATA_CLOSE, AI_INJECTION_PATTERNS, aiFNV1a, aiEmpId, aiComId, aiNormAr, aiWageBucket, aiWrapData, aiScanInjection, aiScrubText, aiBuildFullCtx, aiToolAllowed, aiValidateTask, aiParseStructured, aiDecideReply, aiCapValue, aiUsageRead, aiCapCheck, aiUsageBump, aiCloudAllowed, aiToolsEnabled, aiClassifyQuestion, aiEvalLogAppend, aiEvalReport } from './ai-hard.js';
