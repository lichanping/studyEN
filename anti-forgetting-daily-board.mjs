// 排课总览「今日抗遗忘」纯逻辑：名单、复习规则字典、命中计算与文案。

export const PLATFORM_ORDER = Object.freeze(['lixiaolaila', 'baifendii', 'maisuiyingyu', 'zhixiaoyi']);
export const PLACEHOLDER_PLATFORMS = Object.freeze(['maisuiyingyu', 'zhixiaoyi']);
export const REVIEW_RULES_STORAGE_KEY = 'anti-forgetting-review-rules-v1';
export const MONITOR_OVERRIDES_STORAGE_KEY = 'anti-forgetting-monitor-overrides-v1';
export const REVIEW_SCHEDULE_STORAGE_KEY = 'anti-forgetting-review-schedule-v1';
export const REVIEW_DURATION_STORAGE_KEY = 'anti-forgetting-review-duration-v1';
export const DEFAULT_REVIEW_DURATION = 5;
export const PRESET_TIMES_STORAGE_KEY = 'anti-forgetting-preset-times-v1';
export const NO_REVIEW_COPIED_STORAGE_KEY = 'anti-forgetting-no-review-copied-v1';
export const BOARD_COLLAPSED_STORAGE_KEY = 'anti-forgetting-board-collapsed-v1';
const REVIEW_SCHEDULE_KEEP_DAYS = 7;
export const REVIEW_KIND_LABELS = Object.freeze({ regular: '正课', trial: '体验课' });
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

// 李校「老师抗遗忘记录」接口：[{ time, students: [{ studentName, antiForgets: [{ trainTime, materialName }] }] }]
export function parseLxllAntiForgetList(payload, { normalizeName = (name) => name } = {}) {
    const days = payload?.data;
    if (!Array.isArray(days)) return null;
    const schedule = new Map();
    days.forEach((day) => {
        const reviewDate = timestampToYmd(day?.time);
        if (!reviewDate) return;
        (Array.isArray(day.students) ? day.students : []).forEach((student) => {
            const name = normalizeName(String(student?.studentName || '').trim());
            if (!name) return;
            (Array.isArray(student.antiForgets) ? student.antiForgets : []).forEach((record) => {
                const trainingDate = timestampToYmd(record?.trainTime);
                if (!trainingDate) return;
                const materialName = String(record?.materialName || '').trim();
                const items = schedule.get(name) || [];
                const existing = items.find((entry) => entry.reviewDate === reviewDate && entry.trainingDate === trainingDate);
                if (!existing) {
                    items.push({ reviewDate, trainingDate, materialName });
                } else if (materialName && !existing.materialName.split('、').includes(materialName)) {
                    existing.materialName = [existing.materialName, materialName].filter(Boolean).join('、');
                }
                schedule.set(name, items);
            });
        });
    });
    schedule.forEach((items) => items.sort((left, right) => left.reviewDate.localeCompare(right.reviewDate)
        || left.trainingDate.localeCompare(right.trainingDate)));
    return schedule;
}

function parseYmd(value) {
    const match = String(value || '').trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (!match) return null;
    const [, year, month, day] = match.map(Number);
    return { ymd: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`, utc: Date.UTC(year, month - 1, day) };
}

function byTrainingDate(left, right) {
    return left.trainingDate.localeCompare(right.trainingDate);
}

// 本地上课记录：每个上课日期一条（同日多节记 1 次），只取指定平台。
function collectLocalRecords(classStats, platform) {
    const records = new Map();
    Object.entries(classStats && typeof classStats === 'object' ? classStats : {}).forEach(([key, stats]) => {
        if (!stats || typeof stats !== 'object') return;
        const trainingDate = parseYmd(key.includes('_') ? stats.date : key);
        if (!trainingDate || normalizePlatform(stats.platform) !== platform || records.has(trainingDate.ymd)) return;
        records.set(trainingDate.ymd, { ...trainingDate, kind: String(stats.type || '').trim() === '体验课' ? 'trial' : 'regular' });
    });
    return records;
}

function buildHit(training, kind, { target, platform, rules }) {
    const offset = Math.round((target.utc - training.utc) / DAY_MS);
    const order = getReviewOffsets(rules, platform, kind || 'regular').indexOf(offset) + 1;
    return { trainingDate: training.ymd, kind, offset, order };
}

export function findReviewHits(classStats, { date, platformId, rules }) {
    const target = parseYmd(date);
    if (!target) return [];
    const platform = normalizePlatform(platformId);
    return Array.from(collectLocalRecords(classStats, platform).values())
        .map((record) => buildHit(record, record.kind, { target, platform, rules }))
        .filter((hit) => hit.order > 0)
        .sort(byTrainingDate);
}

export function formatReviewHit(hit) {
    const count = hit.order > 0 ? `第${hit.order}次(+${hit.offset})` : `(+${hit.offset})`;
    return [hit.trainingDate.slice(5), REVIEW_KIND_LABELS[hit.kind], count].filter(Boolean).join(' ');
}

// 平台已排为准：两边都有记 both；仅平台记 platform（本地没有这节课记录为他人课，有则为平台加排）；
// 仅本地记 local，不计入册数，并附平台之后排到的日期。
function mergeWithPlatform({ localHits, localRecords, platformItems, context }) {
    if (!platformItems) return localHits.map((hit) => ({ ...hit, source: 'local', counted: true }));
    const todayItems = new Map(platformItems.filter((entry) => entry.reviewDate === context.target.ymd)
        .map((entry) => [entry.trainingDate, entry]));
    const localHitDates = new Set(localHits.map((hit) => hit.trainingDate));
    const findNextPlatformDate = (trainingDate) => platformItems
        .find((entry) => entry.trainingDate === trainingDate && entry.reviewDate > context.target.ymd)?.reviewDate || '';
    return [
        ...localHits.map((hit) => todayItems.has(hit.trainingDate)
            ? { ...hit, source: 'both', counted: true, materialName: todayItems.get(hit.trainingDate).materialName }
            : { ...hit, source: 'local', counted: false, nextPlatformDate: findNextPlatformDate(hit.trainingDate) }),
        ...Array.from(todayItems.values()).filter((entry) => !localHitDates.has(entry.trainingDate)).map((entry) => {
            const localRecord = localRecords.get(entry.trainingDate);
            return {
                ...buildHit(localRecord || parseYmd(entry.trainingDate), localRecord?.kind || null, context),
                source: 'platform',
                counted: true,
                platformReason: localRecord ? 'extra' : 'other-teacher',
                materialName: entry.materialName
            };
        })
    ].sort(byTrainingDate);
}

function platformRank(platformId) {
    const index = PLATFORM_ORDER.indexOf(platformId);
    return index === -1 ? PLATFORM_ORDER.length : index;
}

export function sortRowsByPresetTime(rows, presets) {
    return (Array.isArray(rows) ? rows : []).slice().sort((left, right) => {
        const platformDifference = platformRank(left.platform) - platformRank(right.platform);
        if (platformDifference) return platformDifference;
        const leftClock = normalizePresetClock(presets?.[left.key]);
        const rightClock = normalizePresetClock(presets?.[right.key]);
        if (!leftClock) return rightClock ? 1 : 0;
        if (!rightClock) return -1;
        return leftClock.localeCompare(rightClock);
    });
}

export function buildDailyReview({ entries, overrides, rules, date, getClassStats, isExcluded, normalizeName = (name) => name, platformReviews }) {
    const students = collectMonitoredStudents(entries, { overrides, isExcluded, normalizeName });
    const target = parseYmd(date);
    const lxllSchedule = target && platformReviews?.[LXLL_PLATFORM_ID]?.status === 'ok'
        ? platformReviews[LXLL_PLATFORM_ID].schedule
        : null;
    const rows = students.map((student) => {
        const classStats = getClassStats(student.name, student.platform);
        const localHits = findReviewHits(classStats, { date, platformId: student.platform, rules });
        const usePlatform = student.platform === LXLL_PLATFORM_ID && lxllSchedule;
        const hits = mergeWithPlatform({
            localHits,
            localRecords: usePlatform ? collectLocalRecords(classStats, student.platform) : null,
            platformItems: usePlatform ? lxllSchedule.get(normalizeName(student.name)) || [] : null,
            context: { target, platform: student.platform, rules }
        });
        const bookCount = hits.filter((hit) => hit.counted).length;
        return { ...student, hits, bookCount, hasReview: bookCount > 0 };
    }).sort((left, right) => platformRank(left.platform) - platformRank(right.platform)
        || Number(right.hasReview) - Number(left.hasReview)
        || left.name.localeCompare(right.name, 'zh-CN'));

    const reviewRows = rows.filter((row) => row.hasReview);
    const knownLxllNames = new Set([
        ...rows.filter((row) => row.platform === LXLL_PLATFORM_ID).map((row) => normalizeName(row.name)),
        ...normalizeOverrides(overrides).removed.filter((item) => item.platform === LXLL_PLATFORM_ID).map((item) => normalizeName(item.name))
    ]);
    const platformOnlyStudents = lxllSchedule
        ? Array.from(lxllSchedule.entries())
            .filter(([name, items]) => items.some((entry) => entry.reviewDate === target.ymd)
                && !knownLxllNames.has(name) && !isExcluded?.(name))
            .map(([name]) => name)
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

export function normalizeReviewDuration(value) {
    const text = String(value ?? '').trim();
    const minutes = /^\d+$/.test(text) ? Number(text) : NaN;
    return minutes >= 1 && minutes <= 180 ? minutes : DEFAULT_REVIEW_DURATION;
}

export function normalizePresetClock(value) {
    const match = String(value ?? '').trim().match(/^(\d{2}):(\d{2})$/);
    return match && Number(match[1]) <= 23 && Number(match[2]) <= 59 ? `${match[1]}:${match[2]}` : '';
}

export function setPresetTime(presets, key, clock) {
    const next = { ...(presets && typeof presets === 'object' ? presets : {}) };
    const normalized = normalizePresetClock(clock);
    if (normalized) next[key] = normalized;
    else delete next[key];
    return next;
}

export function resolveReviewRowAction({ hasReview, preset, meetingConfigured, copiedClock, noReviewCopied, afterLessonClock }) {
    if (afterLessonClock && !(hasReview && copiedClock)) {
        return hasReview
            ? { action: 'after-lesson', label: '课后复习 · 已排入 ✓', disabled: true, done: false }
            : { action: 'lesson-day', label: '有正课 · 无需发送', disabled: true, done: false };
    }
    if (!hasReview) {
        return { action: 'copy-no-review', label: noReviewCopied ? '已复制 ✓' : '复制无复习', disabled: false, done: Boolean(noReviewCopied) };
    }
    if (!meetingConfigured) return { action: 'meeting-missing', label: '⚠️ 会议号未配置', disabled: true, done: false };
    const disabled = !normalizePresetClock(preset);
    if (copiedClock) return { action: 'copy-notice', label: `已复制 ✓ ${copiedClock}`, disabled, done: true };
    return { action: 'copy-notice', label: disabled ? '先填预设' : '复制会议通知', disabled, done: false };
}

function clockToMinutes(clock) {
    const match = String(clock || '').match(/^(\d{1,2}):(\d{2})$/);
    return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

// 记录按「提醒日期 → 学员键」存放；写入时顺带清掉 7 天前的记录，避免无限增长。
export function upsertScheduledReview(schedule, date, review) {
    const cutoff = parseYmd(date);
    const next = {};
    Object.entries(schedule && typeof schedule === 'object' ? schedule : {}).forEach(([day, reviews]) => {
        const parsed = parseYmd(day);
        if (parsed && cutoff && (cutoff.utc - parsed.utc) / DAY_MS <= REVIEW_SCHEDULE_KEEP_DAYS) next[day] = { ...reviews };
    });
    next[date] = { ...(next[date] || {}), [review.key]: { ...review } };
    return next;
}

export function removeScheduledReview(schedule, date, key) {
    const reviews = { ...(schedule?.[date] || {}) };
    delete reviews[key];
    const next = { ...(schedule || {}), [date]: reviews };
    if (Object.keys(reviews).length === 0) delete next[date];
    return next;
}

export function listScheduledReviews(schedule, date) {
    return Object.entries(schedule?.[date] || {})
        .map(([key, review]) => ({ ...review, key }))
        .sort((left, right) => clockToMinutes(left.clock) - clockToMinutes(right.clock) || String(left.name).localeCompare(String(right.name), 'zh-CN'));
}

export function summarizeScheduledReviews(reviews) {
    return { students: reviews.length, books: reviews.reduce((sum, review) => sum + (Number(review.books) || 0), 0) };
}

// lessons 为课表现有顺序（有效正课按时间在前，请假/停排在后）；返回每张抗遗忘卡片应插在第几行之前及冲突的正课。
export function planReviewCards(lessons, reviews) {
    const activeLessons = lessons.map((lesson, index) => {
        const start = clockToMinutes(lesson.start);
        const rawEnd = clockToMinutes(lesson.end);
        return { ...lesson, index, startMinutes: start, endMinutes: rawEnd <= start ? rawEnd + 1440 : rawEnd };
    }).filter((lesson) => lesson.active && Number.isFinite(lesson.startMinutes) && Number.isFinite(lesson.endMinutes));
    const firstInactiveIndex = lessons.findIndex((lesson) => !lesson.active);
    const tailIndex = firstInactiveIndex === -1 ? lessons.length : firstInactiveIndex;

    return [...reviews].sort((left, right) => clockToMinutes(left.clock) - clockToMinutes(right.clock)).map((review) => {
        const start = clockToMinutes(review.clock);
        const end = start + normalizeReviewDuration(review.duration);
        const conflict = activeLessons.find((lesson) => start < lesson.endMinutes && lesson.startMinutes < end);
        return {
            review,
            beforeIndex: activeLessons.find((lesson) => lesson.startMinutes > start)?.index ?? tailIndex,
            end: addMinutesToClock(review.clock, normalizeReviewDuration(review.duration)),
            conflict: conflict ? { student: conflict.student, start: conflict.start, end: conflict.end } : null
        };
    });
}

export function findAfterLessonIndex(lessons, name, normalizeName = (value) => String(value || '').trim()) {
    const target = normalizeName(name);
    let latest = null;
    (Array.isArray(lessons) ? lessons : []).forEach((lesson, index) => {
        if (!lesson.active || normalizeName(lesson.student) !== target) return;
        const start = clockToMinutes(lesson.start);
        const end = clockToMinutes(lesson.end);
        if (!Number.isFinite(start) || !Number.isFinite(end)) return;
        const endMinutes = end <= start ? end + 1440 : end;
        if (!latest || endMinutes > latest.endMinutes) latest = { endMinutes, index };
    });
    return latest ? latest.index : -1;
}

export function findAfterLessonClock(lessons, name, normalizeName) {
    const index = findAfterLessonIndex(lessons, name, normalizeName);
    return index === -1 ? '' : lessons[index].end;
}

export function buildAfterLessonReviews({ rows, lessons, copiedKeys = [], duration, normalizeName }) {
    const copied = new Set(copiedKeys);
    return (Array.isArray(rows) ? rows : []).filter((row) => row.hasReview && !copied.has(row.key)).map((row) => {
        const clock = findAfterLessonClock(lessons, row.name, normalizeName);
        return clock ? {
            key: row.key, name: row.name, platform: row.platform, clock,
            duration: normalizeReviewDuration(duration), books: row.bookCount, auto: true
        } : null;
    }).filter(Boolean);
}

export function markNoReviewCopied(store, date, key) {
    const cutoff = parseYmd(date);
    const next = {};
    Object.entries(store && typeof store === 'object' ? store : {}).forEach(([day, keys]) => {
        const parsed = parseYmd(day);
        if (parsed && cutoff && (cutoff.utc - parsed.utc) / DAY_MS <= REVIEW_SCHEDULE_KEEP_DAYS) next[day] = { ...keys };
    });
    next[date] = { ...(next[date] || {}), [key]: true };
    return next;
}

export function isNoReviewCopied(store, date, key) {
    return Boolean(store && typeof store === 'object' && store[date]?.[key]);
}

export function resolveReviewTimeCell({ hasReview, afterLessonClock, preset }) {
    const normalizedPreset = normalizePresetClock(preset);
    return hasReview && afterLessonClock
        ? { mode: 'after-lesson', clock: afterLessonClock, preset: normalizedPreset }
        : { mode: 'preset', preset: normalizedPreset };
}

export function countPendingActions(states) {
    return (Array.isArray(states) ? states : [])
        .filter((state) => !state.done && (state.action === 'copy-notice' || state.action === 'copy-no-review')).length;
}

export function resolveBoardCollapsed({ stored, date, pending }) {
    if (stored && stored.date === date && typeof stored.collapsed === 'boolean') return stored.collapsed;
    return pending === 0;
}

export function isRowSettled(state) {
    return Boolean(state && (state.done || state.action === 'after-lesson' || state.action === 'lesson-day'));
}

export function splitBoardRows(rows, getState) {
    const pending = [];
    const settled = [];
    (Array.isArray(rows) ? rows : []).forEach((row) => (isRowSettled(getState(row)) ? settled : pending).push(row));
    return { pending, settled };
}

export function compactActionLabel(state) {
    if (state.action === 'after-lesson') return '已排入 ✓';
    if (state.action === 'lesson-day') return '无需发送';
    return state.label;
}

export function shouldShowPlatformStatus({ status, platformOnlyCount }) {
    if (status === 'loading') return false;
    return status !== 'ok' || platformOnlyCount > 0;
}
