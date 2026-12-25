// 排课总览「今日抗遗忘」纯逻辑：名单、复习规则字典、命中计算与文案。

export const PLATFORM_ORDER = Object.freeze(['lixiaolaila', 'baifendii', 'maisuiyingyu', 'zhixiaoyi']);
export const PLACEHOLDER_PLATFORMS = Object.freeze(['maisuiyingyu', 'zhixiaoyi']);
export const REVIEW_RULES_STORAGE_KEY = 'anti-forgetting-review-rules-v1';
export const MONITOR_OVERRIDES_STORAGE_KEY = 'anti-forgetting-monitor-overrides-v1';
export const REVIEW_KIND_LABELS = Object.freeze({ regular: '正课', trial: '体验课', platform: '平台' });
export const LXLL_PLATFORM_ID = 'lixiaolaila';

const DEFAULT_PLATFORM_ID = 'lixiaolaila';
const LXLL_REGULAR_OFFSETS = Object.freeze([1, 2, 3, 6, 9, 12, 15, 17, 19, 21]);
const DEFAULT_TRIAL_OFFSETS = Object.freeze([1, 2, 3]);
const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_REVIEW_RULES = Object.freeze({
    lixiaolaila: Object.freeze({ regular: LXLL_REGULAR_OFFSETS, trial: DEFAULT_TRIAL_OFFSETS }),
    baifendii: Object.freeze({ regular: Object.freeze([1, 2, 3, 5, 7, 9, 12, 14, 17, 21]), trial: DEFAULT_TRIAL_OFFSETS }),
    maisuiyingyu: Object.freeze({ regular: LXLL_REGULAR_OFFSETS, trial: DEFAULT_TRIAL_OFFSETS }),
    zhixiaoyi: Object.freeze({ regular: LXLL_REGULAR_OFFSETS, trial: DEFAULT_TRIAL_OFFSETS })
});

function normalizePlatform(platformId) {
    return String(platformId || '').trim().toLowerCase() || DEFAULT_PLATFORM_ID;
}

function defaultRuleFor(platformId) {
    return DEFAULT_REVIEW_RULES[platformId] || DEFAULT_REVIEW_RULES[DEFAULT_PLATFORM_ID];
}

function isValidOffsetList(value) {
    return Array.isArray(value) && value.every((item) => Number.isInteger(item) && item > 0);
}

export function parseReviewOffsets(text) {
    const parts = String(text || '').split(/[,，\s]+/).map((part) => part.trim()).filter(Boolean);
    if (parts.some((part) => !/^\d+$/.test(part) || Number(part) <= 0)) {
        return { offsets: [], error: '请填写正整数天数，用逗号分隔' };
    }
    const offsets = Array.from(new Set(parts.map(Number))).sort((left, right) => left - right);
    return { offsets, error: '' };
}

export function formatReviewOffsets(offsets) {
    return (offsets || []).join(',');
}

export function resolveReviewRules(saved) {
    const source = saved && typeof saved === 'object' ? saved : {};
    const platforms = Array.from(new Set([...PLATFORM_ORDER, ...Object.keys(source)]));
    return Object.fromEntries(platforms.map((platformId) => {
        const fallback = defaultRuleFor(platformId);
        const savedRule = source[platformId] && typeof source[platformId] === 'object' ? source[platformId] : {};
        return [platformId, {
            regular: isValidOffsetList(savedRule.regular) ? [...savedRule.regular] : [...fallback.regular],
            trial: isValidOffsetList(savedRule.trial) ? [...savedRule.trial] : [...fallback.trial]
        }];
    }));
}

export function getReviewOffsets(rules, platformId, kind) {
    const platform = normalizePlatform(platformId);
    const rule = rules?.[platform] || defaultRuleFor(platform);
    return rule[kind] || [];
}

function studentKey(name, platform, normalizeName) {
    return `${normalizeName(name)}|${normalizePlatform(platform)}`;
}

function normalizeOverrideList(list) {
    return (Array.isArray(list) ? list : [])
        .map((item) => ({ name: String(item?.name || '').trim(), platform: normalizePlatform(item?.platform) }))
        .filter((item) => item.name);
}

export function normalizeOverrides(overrides) {
    return {
        added: normalizeOverrideList(overrides?.added),
        removed: normalizeOverrideList(overrides?.removed)
    };
}

export function collectMonitoredStudents(entries, { overrides, isExcluded = () => false, normalizeName = (name) => name } = {}) {
    const { added, removed } = normalizeOverrides(overrides);
    const removedKeys = new Set(removed.map((item) => studentKey(item.name, item.platform, normalizeName)));
    const students = new Map();

    (Array.isArray(entries) ? entries : []).forEach((entry) => {
        const name = String(entry?.student || '').trim();
        if (!name || isExcluded(name)) return;
        const platform = normalizePlatform(entry?.platform);
        const key = studentKey(name, platform, normalizeName);
        if (removedKeys.has(key)) return;
        const existing = students.get(key);
        if (existing) {
            existing.stopped = existing.stopped && Boolean(entry?.disabled);
            return;
        }
        students.set(key, { key, name, platform, stopped: Boolean(entry?.disabled), manual: false });
    });

    added.forEach((item) => {
        const key = studentKey(item.name, item.platform, normalizeName);
        if (students.has(key) || removedKeys.has(key)) return;
        students.set(key, { key, name: item.name, platform: item.platform, stopped: false, manual: true });
    });

    return Array.from(students.values());
}

function sameStudent(left, right) {
    return left.name === String(right?.name || '').trim() && left.platform === normalizePlatform(right?.platform);
}

export function addManualStudent(overrides, student) {
    const next = normalizeOverrides(overrides);
    const target = { name: String(student?.name || '').trim(), platform: normalizePlatform(student?.platform) };
    if (!target.name) return next;
    if (next.removed.some((item) => sameStudent(item, target))) {
        next.removed = next.removed.filter((item) => !sameStudent(item, target));
        return next;
    }
    if (!next.added.some((item) => sameStudent(item, target))) next.added.push(target);
    return next;
}

export function removeMonitoredStudent(overrides, student) {
    const next = normalizeOverrides(overrides);
    const target = { name: String(student?.name || '').trim(), platform: normalizePlatform(student?.platform) };
    if (student?.manual) {
        next.added = next.added.filter((item) => !sameStudent(item, target));
        return next;
    }
    if (!next.removed.some((item) => sameStudent(item, target))) next.removed.push(target);
    return next;
}

export function restoreMonitoredStudent(overrides, student) {
    const next = normalizeOverrides(overrides);
    next.removed = next.removed.filter((item) => !sameStudent(item, student));
    return next;
}

function formatLocalYmd(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function timestampToYmd(value) {
    const date = new Date(Number(value));
    return value !== null && value !== '' && Number.isFinite(date.getTime()) ? formatLocalYmd(date) : '';
}

// 李校「老师抗遗忘记录」接口：[{ time, students: [{ studentName, antiForgets: [{ trainTime }] }] }]
export function parseLxllAntiForgetList(payload, { date, normalizeName = (name) => name }) {
    const days = payload?.data;
    if (!Array.isArray(days)) return null;
    const byStudent = new Map();
    days.filter((day) => timestampToYmd(day?.time) === date).forEach((day) => {
        (Array.isArray(day.students) ? day.students : []).forEach((student) => {
            const name = normalizeName(String(student?.studentName || '').trim());
            const trainingDates = (Array.isArray(student?.antiForgets) ? student.antiForgets : [])
                .map((item) => timestampToYmd(item?.trainTime)).filter(Boolean);
            if (!name || trainingDates.length === 0) return;
            byStudent.set(name, Array.from(new Set([...(byStudent.get(name) || []), ...trainingDates])).sort());
        });
    });
    return byStudent;
}

function parseYmd(value) {
    const match = String(value || '').trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (!match) return null;
    const [, year, month, day] = match.map(Number);
    return { ymd: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`, utc: Date.UTC(year, month - 1, day) };
}

export function findReviewHits(classStats, { date, platformId, rules }) {
    const target = parseYmd(date);
    if (!target) return [];
    const platform = normalizePlatform(platformId);
    const hitsByDate = new Map();

    Object.entries(classStats && typeof classStats === 'object' ? classStats : {}).forEach(([key, stats]) => {
        if (!stats || typeof stats !== 'object') return;
        const trainingDate = parseYmd(key.includes('_') ? stats.date : key);
        if (!trainingDate || normalizePlatform(stats.platform) !== platform) return;
        if (hitsByDate.has(trainingDate.ymd)) return;
        const kind = String(stats.type || '').trim() === '体验课' ? 'trial' : 'regular';
        const offsets = getReviewOffsets(rules, platform, kind);
        const offset = Math.round((target.utc - trainingDate.utc) / DAY_MS);
        const order = offsets.indexOf(offset) + 1;
        if (order > 0) hitsByDate.set(trainingDate.ymd, { trainingDate: trainingDate.ymd, kind, offset, order });
    });

    return Array.from(hitsByDate.values()).sort((left, right) => left.trainingDate.localeCompare(right.trainingDate));
}

export function formatReviewHit(hit) {
    const order = hit.order > 0 ? ` 第${hit.order}次` : ' ';
    return `${hit.trainingDate.slice(5)} ${REVIEW_KIND_LABELS[hit.kind]}${order}(+${hit.offset})`;
}

function buildPlatformHit(trainingDate, { date, rules }) {
    const offset = Math.round((parseYmd(date).utc - parseYmd(trainingDate).utc) / DAY_MS);
    const order = getReviewOffsets(rules, LXLL_PLATFORM_ID, 'regular').indexOf(offset) + 1;
    return { trainingDate, kind: 'platform', offset, order };
}

// 平台已排为准：两边都有记 both，仅平台记 platform，仅本地记 local 且不计入册数。
function mergeWithPlatform(localHits, platformDates, context) {
    if (!platformDates) return localHits.map((hit) => ({ ...hit, source: 'local', counted: true }));
    const platformSet = new Set(platformDates);
    const localDates = new Set(localHits.map((hit) => hit.trainingDate));
    return [
        ...localHits.map((hit) => platformSet.has(hit.trainingDate)
            ? { ...hit, source: 'both', counted: true }
            : { ...hit, source: 'local', counted: false }),
        ...platformDates.filter((day) => !localDates.has(day))
            .map((day) => ({ ...buildPlatformHit(day, context), source: 'platform', counted: true }))
    ].sort((left, right) => left.trainingDate.localeCompare(right.trainingDate));
}

function platformRank(platformId) {
    const index = PLATFORM_ORDER.indexOf(platformId);
    return index === -1 ? PLATFORM_ORDER.length : index;
}

export function buildDailyReview({ entries, overrides, rules, date, getClassStats, isExcluded, normalizeName = (name) => name, platformReviews }) {
    const students = collectMonitoredStudents(entries, { overrides, isExcluded, normalizeName });
    const lxllReviews = platformReviews?.[LXLL_PLATFORM_ID]?.status === 'ok' ? platformReviews[LXLL_PLATFORM_ID].byStudent : null;
    const rows = students.map((student) => {
        const localHits = findReviewHits(getClassStats(student.name, student.platform), { date, platformId: student.platform, rules });
        const platformDates = student.platform === LXLL_PLATFORM_ID && lxllReviews
            ? lxllReviews.get(normalizeName(student.name)) || []
            : null;
        const hits = mergeWithPlatform(localHits, platformDates, { date, rules });
        const bookCount = hits.filter((hit) => hit.counted).length;
        return { ...student, hits, bookCount, hasReview: bookCount > 0 };
    }).sort((left, right) => platformRank(left.platform) - platformRank(right.platform)
        || Number(right.hasReview) - Number(left.hasReview)
        || left.name.localeCompare(right.name, 'zh-CN'));

    const reviewRows = rows.filter((row) => row.hasReview);
    const monitoredLxllNames = new Set(rows.filter((row) => row.platform === LXLL_PLATFORM_ID).map((row) => normalizeName(row.name)));
    const platformOnlyStudents = lxllReviews
        ? Array.from(lxllReviews.keys()).filter((name) => !monitoredLxllNames.has(name) && !isExcluded?.(name))
        : [];
    return {
        rows,
        summary: {
            total: rows.length,
            reviewStudents: reviewRows.length,
            books: reviewRows.reduce((sum, row) => sum + row.bookCount, 0),
            noReviewStudents: rows.length - reviewRows.length,
            platformOnlyStudents
        }
    };
}

export function buildReviewNoticeMessage(clock, meetingTag) {
    return "【抗遗忘温馨提醒-" + clock + "】\n" +
        "👍 " + meetingTag + "\n" +
        "⏰ 请准时参加会议，如有特殊情况无法参加，请提前告知！\n" +
        "🔔 若未按约定时间参加复习，请自主复习并打卡至学习群📱\n" +
        "🔒 仅在当天有收到提醒通知才需入会。\n" +
        "📢 请在抗遗忘时及时反馈是否需要取消下次安排的正课，以便妥善安排教学计划，老师为你骄傲🌹";
}

export function addMinutesToClock(clock, deltaMinutes) {
    const [hours, minutes] = String(clock || '').split(':').map(Number);
    const total = (((hours * 60 + minutes + deltaMinutes) % 1440) + 1440) % 1440;
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
