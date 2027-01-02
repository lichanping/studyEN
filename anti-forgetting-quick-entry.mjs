export const RECORD_TAB_NAME = 'anti-forgetting-record';
export const TODAY_REVIEWS_STORAGE_KEY = 'anti-forgetting-today-reviews-v1';
export const DRAFTS_STORAGE_KEY = 'anti-forgetting-drafts-v1';
export const BASE_STUDENTS_STORAGE_KEY = 'schedule-base-students-v1';

const TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function buildRecordUrl({ name, platform, date, clock }) {
    const params = new URLSearchParams({ student: name, platform, time: `${date}T${clock}` });
    return `anti-forgetting.html?${params.toString().replace(/\+/g, '%20')}`;
}

export function parseRecordParams(search) {
    const params = new URLSearchParams(search || '');
    const student = String(params.get('student') || '').trim();
    if (!student) return null;
    const time = String(params.get('time') || '').trim();
    return {
        student,
        platform: String(params.get('platform') || '').trim(),
        time: TIME_PATTERN.test(time) ? time : ''
    };
}

export function buildTodayReviewsSnapshot(date, reviews) {
    const byKey = new Map();
    (reviews || []).forEach((review) => {
        const key = `${review.name}|${review.platform}`;
        if (!review.name || byKey.has(key)) return;
        byKey.set(key, { name: review.name, platform: review.platform, clock: review.clock, books: Number(review.books) || 0 });
    });
    const sorted = Array.from(byKey.values()).sort((left, right) => String(left.clock).localeCompare(String(right.clock)));
    return { date, reviews: sorted };
}

export function readTodayReviews(snapshot, date) {
    if (!snapshot || snapshot.date !== date || !Array.isArray(snapshot.reviews)) return [];
    return snapshot.reviews;
}

export function draftKey(name, platform) {
    return `${name}|${platform}`;
}

export function isDraftEmpty(draft) {
    if (!draft) return true;
    const filled = (value) => String(value ?? '').trim() !== '';
    const hasReviewWords = (draft.reviewWords || []).some(filled);
    const hasForgetCount = !['', '0'].includes(String(draft.forgetCount ?? '').trim());
    const hasText = ['forgetWords', 'pronounceWords', 'keyLanguagePoints', 'practiceArea'].some((field) => filled(draft[field]));
    return !hasReviewWords && !hasForgetCount && !hasText && !draft.bfdExtraFee;
}

export function saveDraft(store, date, key, draft, formDate = date) {
    // 表单内容不是当天填的（页面隔夜未关、浏览器恢复表单），不能记成当天的草稿
    if (formDate !== date) return store;
    const drafts = store?.date === date ? { ...(store.drafts || {}) } : {};
    if (isDraftEmpty(draft)) delete drafts[key];
    else drafts[key] = draft;
    return { date, drafts };
}

export function loadDraft(store, date, key) {
    if (store?.date !== date) return null;
    return store.drafts?.[key] || null;
}

export function hasDraft(store, date, key) {
    return Boolean(loadDraft(store, date, key));
}

export function pickStudentOption(optionNames, name, normalize = (value) => String(value || '').trim()) {
    const target = String(name || '').trim();
    if (optionNames.includes(target)) return target;
    const canonical = normalize(target);
    return optionNames.find((option) => normalize(option) === canonical) || '';
}

export function buildBaseStudentList(entries) {
    const seen = new Set();
    const list = [];
    (entries || []).forEach((entry) => {
        const student = String(entry?.student || '').trim();
        if (!student) return;
        const platform = String(entry?.platform || '').trim();
        const key = `${student}|${platform}`;
        if (seen.has(key)) return;
        seen.add(key);
        list.push({ student, platform });
    });
    return list;
}
