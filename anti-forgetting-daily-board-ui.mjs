import {
    PLATFORM_ORDER,
    PLACEHOLDER_PLATFORMS,
    DEFAULT_REVIEW_RULES,
    REVIEW_RULES_STORAGE_KEY,
    MONITOR_OVERRIDES_STORAGE_KEY,
    REVIEW_SCHEDULE_STORAGE_KEY,
    REVIEW_DURATION_STORAGE_KEY,
    PRESET_TIMES_STORAGE_KEY,
    NO_REVIEW_COPIED_STORAGE_KEY,
    findAfterLessonClock,
    findAfterLessonIndex,
    buildAfterLessonReviews,
    markNoReviewCopied,
    isNoReviewCopied,
    resolveReviewTimeCell,
    BOARD_COLLAPSED_STORAGE_KEY,
    countPendingActions,
    resolveBoardCollapsed,
    splitBoardRows,
    compactActionLabel,
    shouldShowPlatformStatus,
    normalizeReviewDuration,
    normalizePresetClock,
    setPresetTime,
    resolveReviewRowAction,
    upsertScheduledReview,
    removeScheduledReview,
    listScheduledReviews,
    summarizeScheduledReviews,
    planReviewCards,
    REVIEW_KIND_LABELS,
    LXLL_PLATFORM_ID,
    parseLxllAntiForgetList,
    resolveReviewRules,
    parseReviewOffsets,
    formatReviewOffsets,
    normalizeOverrides,
    addManualStudent,
    removeMonitoredStudent,
    restoreMonitoredStudent,
    buildDailyReview,
    sortRowsByPresetTime,
    formatReviewHit,
    buildReviewNoticeMessage,
    addMinutesToClock
} from './anti-forgetting-daily-board.mjs?v=20261229-1';
import {
    RECORD_TAB_NAME,
    TODAY_REVIEWS_STORAGE_KEY,
    buildRecordUrl,
    buildTodayReviewsSnapshot
} from './anti-forgetting-quick-entry.mjs?v=20261229-1';

export { buildReviewNoticeMessage };

export function buildScheduledReviewNotice(review, meetingConfig) {
    return buildReviewNoticeMessage(review.clock, meetingConfig.getAntiForgettingTencentMeetingTagByPlatform(review.platform));
}

const WEEKDAYS = '日一二三四五六';
const SCHEDULE_BOARD_PROXY_URL = '/.netlify/functions/schedule-board';
const LXLL_X_UA = 'ct=2&v=5.0.96';

function isLoginExpired(status, body) {
    const payload = body?.payload || body || {};
    return [401, 403].includes(status) || [401, 403].includes(Number(body?.status))
        || String(payload.code ?? '') === '3' || String(payload.errorCode ?? '') === 'TOKEN_INVALID';
}

export async function fetchLxllPlatformReviews({ storage, fetchImpl, normalizeName }) {
    const token = String(storage.getItem('x-token-c') || '').trim();
    if (!token) return { status: 'not-logged-in' };
    try {
        const response = await fetchImpl(SCHEDULE_BOARD_PROXY_URL, {
            method: 'POST',
            headers: { accept: 'application/json', 'content-type': 'application/json' },
            body: JSON.stringify({
                token,
                userId: String(storage.getItem('x-user-id') || '').trim(),
                xUa: LXLL_X_UA,
                mode: 'anti-forgetting-list'
            })
        });
        const body = await response.json().catch(() => null);
        const schedule = response.ok ? parseLxllAntiForgetList(body, { normalizeName }) : null;
        if (schedule) return { status: 'ok', schedule };
        if (isLoginExpired(response.status, body)) return { status: 'error', message: '登录已失效' };
        return { status: 'error', message: response.ok ? '返回数据格式异常' : `接口异常（HTTP ${response.status}）` };
    } catch (_) {
        return { status: 'error', message: '网络异常' };
    }
}

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
}

function formatLocalYmd(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function readJson(storage, key) {
    try {
        const raw = storage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch (_) {
        return null;
    }
}

function sameOffsets(left, right) {
    return formatReviewOffsets(left) === formatReviewOffsets(right);
}

function renderRecordLink(review, date) {
    const href = buildRecordUrl({ name: review.name, platform: review.platform, date, clock: review.clock });
    return `<a class="daily-review-record-link" href="${escapeHtml(href)}" target="${RECORD_TAB_NAME}" title="在抗遗忘页记录 ${escapeHtml(review.name)}">记录 ↗</a>`;
}

export function mountDailyReviewBoard({
    document = window.document,
    storage = window.localStorage,
    meetingConfig = window.APP_MEETING_CONFIG,
    getEntries = () => window.getConfig?.()?.entries || [],
    isExcluded = () => false,
    aliasApi = window.StudentNameAlias,
    buildNoReviewMessage,
    copyText = window.copyTextToClipboard,
    showCopied = window.showCopiedContentToast,
    showToast = window.showToast,
    today = () => formatLocalYmd(new Date()),
    fetchImpl = window.fetch.bind(window)
} = {}) {
    const board = document.getElementById('dailyReviewBoard');
    if (!board) return null;

    const summaryEl = document.getElementById('dailyReviewSummary');
    const platformStatusEl = document.getElementById('dailyReviewPlatformStatus');
    const tableEl = document.getElementById('dailyReviewTable');
    const rulesEditor = document.getElementById('dailyReviewRulesEditor');
    const listEditor = document.getElementById('dailyReviewListEditor');
    const durationInput = document.getElementById('dailyReviewDuration');
    const scheduleLists = ['todayList', 'tomorrowList'].map((id) => document.getElementById(id)).filter(Boolean);
    const normalizeName = (name) => aliasApi?.normalizeStudentName?.(name) || String(name || '').trim();
    let currentRows = [];
    let currentLessons = [];
    let currentSummary = null;
    const expandedKeys = new Set();
    let autoCollapse = true;
    const toggleButton = document.getElementById('dailyReviewToggle');
    let lxllResult = null;

    const platformName = (platformId) => meetingConfig?.getPlatformDisplayName?.(platformId) || platformId;

    function getTargetDate() {
        return today();
    }

    function loadPresets() {
        return readJson(storage, PRESET_TIMES_STORAGE_KEY) || {};
    }

    function loadNoReviewCopied() {
        return readJson(storage, NO_REVIEW_COPIED_STORAGE_KEY) || {};
    }

    function readTodayLessons() {
        const list = scheduleLists.find((item) => item.dataset.date === getTargetDate());
        return list ? readLessons(list) : [];
    }

    function getAfterLessonClock(row) {
        return findAfterLessonClock(currentLessons, row.name, normalizeName);
    }

    function loadRules() {
        return resolveReviewRules(readJson(storage, REVIEW_RULES_STORAGE_KEY));
    }

    function loadOverrides() {
        return normalizeOverrides(readJson(storage, MONITOR_OVERRIDES_STORAGE_KEY));
    }

    function saveOverrides(overrides) {
        storage.setItem(MONITOR_OVERRIDES_STORAGE_KEY, JSON.stringify(normalizeOverrides(overrides)));
    }

    function loadClassStats(name, platform) {
        const canonical = normalizeName(name);
        const aliases = Object.keys(aliasApi?.STUDENT_NAME_ALIAS || {}).filter((alias) => normalizeName(alias) === canonical);
        const merged = {};
        new Set([name, canonical, ...aliases]).forEach((candidate) => {
            const key = meetingConfig.studentDataKey(`${candidate}_classStatistics`, platform);
            const stats = readJson(storage, key);
            if (stats && typeof stats === 'object') Object.assign(merged, stats);
        });
        return merged;
    }

    function getPendingCount(date) {
        return countPendingActions(currentRows.map((row) => getRowState(row, date)));
    }

    function applyCollapsed(collapsed) {
        board.classList.toggle('collapsed', collapsed);
        if (toggleButton) {
            toggleButton.textContent = collapsed ? '▸' : '▾';
            toggleButton.setAttribute('aria-expanded', String(!collapsed));
        }
    }

    function renderSummary(date, summary) {
        const [year, month, day] = date.split('-').map(Number);
        const weekday = WEEKDAYS.charAt(new Date(year, month - 1, day).getDay());
        const pending = getPendingCount(date);
        summaryEl.innerHTML = `
            <span class="pill">${date.slice(5)} 周${weekday}</span>
            ${pending ? `<span class="pill daily-review-pending">待处理 ${pending}</span>` : '<span class="pill daily-review-pill-ok">全部处理完 ✓</span>'}
            <span class="pill daily-review-pill-ok">有复习 ${summary.reviewStudents} 人 · 共 ${summary.books} 册</span>
            <span class="pill">无复习 ${summary.noReviewStudents} 人</span>`;
        if (autoCollapse) {
            applyCollapsed(resolveBoardCollapsed({ stored: readJson(storage, BOARD_COLLAPSED_STORAGE_KEY), date, pending }));
        }
    }

    function renderPlatformStatus(rows, summary, result) {
        const hasLxllRows = rows.some((row) => row.platform === LXLL_PLATFORM_ID);
        platformStatusEl.hidden = !hasLxllRows || !result
            || !shouldShowPlatformStatus({ status: result.status, platformOnlyCount: summary.platformOnlyStudents.length });
        if (platformStatusEl.hidden) return;
        const platformOnly = summary.platformOnlyStudents.map((name) => `<button type="button" class="daily-review-link" data-action="platform-add" data-name="${escapeHtml(name)}">＋${escapeHtml(name)}</button>`).join('');
        platformStatusEl.innerHTML = {
            ok: `李校平台：已按平台已排核对，本地有但平台未排的不计入。${platformOnly ? ` 平台还有 ${summary.platformOnlyStudents.length} 人不在名单，点击加入：${platformOnly}` : ''}`,
            loading: '李校平台：查询中…（暂按本地记录）',
            'not-logged-in': '李校平台：未登录，李校学员暂按本地记录。<button type="button" class="daily-review-link" data-action="lxll-login">去登录</button> 登录后点「↻」刷新。'
        }[result.status] ?? `李校平台：查询失败（${escapeHtml(result.message)}），李校学员暂按本地记录，点「刷新」重试。`;
        platformStatusEl.classList.toggle('warn', !['ok', 'loading'].includes(result.status));
    }

    const PLATFORM_REASON_TAGS = { 'other-teacher': '他人课', extra: '平台加排' };

    function renderHit(hit) {
        const label = `<span class="daily-review-hit-label">${escapeHtml(formatReviewHit(hit))}</span>`;
        const material = hit.materialName
            ? `<span class="daily-review-material" title="${escapeHtml(hit.materialName)}">${escapeHtml(hit.materialName)}</span>`
            : '';
        if (!hit.counted) {
            const next = hit.nextPlatformDate ? `<span class="daily-review-next">平台下次 ${hit.nextPlatformDate.slice(5)}</span>` : '';
            return `<span class="daily-review-hit uncounted">${label}<span class="daily-review-tag warn">平台未排</span>${next}</span>`;
        }
        const reason = PLATFORM_REASON_TAGS[hit.platformReason];
        return `<span class="daily-review-hit">${label}${material}${reason ? `<span class="daily-review-tag info">${reason}</span>` : ''}</span>`;
    }

    function renderNameCell(row) {
        return `${escapeHtml(row.name)}${row.stopped ? '<span class="daily-review-tag">停排</span>' : ''}${row.manual ? '<span class="daily-review-tag manual">手动</span>' : ''}`;
    }

    function renderPlatformChip(platformId) {
        return `<span class="daily-review-platform platform-${escapeHtml(platformId)}">${escapeHtml(platformName(platformId))}</span>`;
    }

    function getRowState(row, date) {
        return resolveReviewRowAction({
            hasReview: row.hasReview,
            preset: loadPresets()[row.key],
            meetingConfigured: Boolean(meetingConfig.getAntiForgettingMeetingIdByPlatform(row.platform)),
            copiedClock: row.hasReview ? loadSchedule()[date]?.[row.key]?.clock || '' : '',
            noReviewCopied: isNoReviewCopied(loadNoReviewCopied(), date, row.key),
            afterLessonClock: getAfterLessonClock(row)
        });
    }

    function renderAction(row, date) {
        const state = getRowState(row, date);
        if (state.action === 'meeting-missing') return `<span class="daily-review-status warn">${state.label}</span>`;
        if (state.action === 'after-lesson' || state.action === 'lesson-day') {
            return `<span class="daily-review-lesson-mark ${state.action}">${escapeHtml(state.label)}</span>`;
        }
        const classes = `action-btn daily-review-copy ${state.done ? 'done' : state.disabled ? 'need-preset' : 'todo'}`;
        return `<button type="button" class="${classes}" data-action="${state.action}" data-key="${escapeHtml(row.key)}"${state.disabled ? ' disabled' : ''}>${escapeHtml(state.label)}</button>`;
    }

    function renderPreset(row) {
        const cell = resolveReviewTimeCell({ hasReview: row.hasReview, afterLessonClock: getAfterLessonClock(row), preset: loadPresets()[row.key] });
        const preset = cell.preset;
        if (cell.mode === 'after-lesson') {
            return `<span class="daily-review-after">课后 ${escapeHtml(cell.clock)}</span>${preset ? `<span class="daily-review-preset-sub">预设 ${preset}</span>` : ''}`;
        }
        return `<input type="time" class="daily-review-preset${preset ? ' set' : ''}" data-action="preset-time" data-key="${escapeHtml(row.key)}" value="${preset}" aria-label="${escapeHtml(row.name)} 预设复习时间">`;
    }

    function renderTable(rows, date) {
        if (rows.length === 0) {
            tableEl.innerHTML = '<div class="empty">名单为空：请到排课学生管理添加学员，或点「编辑名单」手动添加。</div>';
            return;
        }
        const { pending, settled } = splitBoardRows(rows, (row) => getRowState(row, date));
        const presets = loadPresets();
        const sortedPending = sortRowsByPresetTime(pending, presets);
        const sortedSettled = sortRowsByPresetTime(settled, presets);
        let previousPlatform = '';
        const renderFullRow = (row, settledRow) => {
            const groupClass = !settledRow && previousPlatform && previousPlatform !== row.platform ? ' daily-review-group-start' : '';
            previousPlatform = row.platform;
            const status = row.hasReview
                ? `<span class="daily-review-status ok">有复习 · ${row.bookCount} 册</span>`
                : '<span class="daily-review-status none">无复习</span>';
            const sources = row.hits.length ? row.hits.map(renderHit).join('') : '—';
            const toggle = settledRow ? '<span class="daily-review-row-toggle">▾</span>' : '';
            return `<tr class="${settledRow ? 'daily-review-settled expanded' : ''}${groupClass}" data-key="${escapeHtml(row.key)}">
                <td class="daily-review-name">${renderNameCell(row)}</td>
                <td>${renderPlatformChip(row.platform)}</td>
                <td>${status}</td>
                <td class="daily-review-sources">${sources}</td>
                <td>${renderPreset(row)}</td>
                <td class="daily-review-action">${renderAction(row, date)}${toggle}</td>
            </tr>`;
        };
        const renderSettledRow = (row) => {
            if (expandedKeys.has(row.key)) return renderFullRow(row, true);
            const sourceText = row.hits.filter((hit) => hit.counted !== false).map((hit) => formatReviewHit(hit)).join(' · ') || '—';
            const afterClock = row.hasReview ? getAfterLessonClock(row) : '';
            const time = afterClock ? `课后 ${afterClock}` : normalizePresetClock(loadPresets()[row.key]) || '—';
            return `<tr class="daily-review-settled" data-key="${escapeHtml(row.key)}" title="点击展开">
                <td class="daily-review-name">${renderNameCell(row)}</td>
                <td>${renderPlatformChip(row.platform)}</td>
                <td>${row.hasReview ? `${row.bookCount} 册` : '无复习'}</td>
                <td><span class="daily-review-sources-line" title="${escapeHtml(sourceText)}">${escapeHtml(sourceText)}</span></td>
                <td>${escapeHtml(time)}</td>
                <td class="daily-review-action"><span class="daily-review-settled-label">${escapeHtml(compactActionLabel(getRowState(row, date)))}</span><span class="daily-review-row-toggle">▸</span></td>
            </tr>`;
        };
        const divider = settled.length
            ? `<tr class="daily-review-settled-divider"><td colspan="6">已处理 · ${settled.length} 人</td></tr>`
            : '';
        const body = sortedPending.map((row) => renderFullRow(row, false)).join('') + divider + sortedSettled.map(renderSettledRow).join('');
        tableEl.innerHTML = `<table class="quota-result-table daily-review-table">
            <thead><tr><th>学员</th><th>平台</th><th>今日复习</th><th>来源课</th><th>复习时间</th><th>操作</th></tr></thead>
            <tbody>${body}</tbody>
        </table>`;
    }

    function reorderPresetRows(editedRow, presets) {
        const settled = editedRow.classList.contains('daily-review-settled');
        const renderedRows = new Map(Array.from(tableEl.querySelectorAll('tbody tr[data-key]'))
            .filter((row) => row.classList.contains('daily-review-settled') === settled)
            .map((row) => [row.dataset.key, row]));
        const sorted = sortRowsByPresetTime(currentRows.filter((row) => renderedRows.has(row.key)), presets);
        const body = editedRow.parentElement;
        let next = settled ? null : tableEl.querySelector('.daily-review-settled-divider');
        for (let index = sorted.length - 1; index >= 0; index--) {
            const { key, platform } = sorted[index];
            const row = renderedRows.get(key);
            // Keep the native time input in place so selecting or typing minutes keeps focus.
            if (row !== editedRow && row.nextElementSibling !== next) body.insertBefore(row, next);
            row.classList.toggle('daily-review-group-start', !settled && index > 0 && sorted[index - 1].platform !== platform);
            next = row;
        }
    }

    function renderRulesEditor() {
        const rules = loadRules();
        const rows = PLATFORM_ORDER.map((platformId) => {
            const rule = rules[platformId];
            const placeholder = PLACEHOLDER_PLATFORMS.includes(platformId)
                && sameOffsets(rule.regular, DEFAULT_REVIEW_RULES.lixiaolaila.regular)
                ? '<span class="daily-review-tag">占位</span>' : '';
            return `<tr>
                <td>${renderPlatformChip(platformId)}</td>
                <td><input class="daily-review-rule-input" data-rule-platform="${platformId}" data-rule-kind="regular" value="${formatReviewOffsets(rule.regular)}"> <span class="daily-review-muted">${rule.regular.length}次</span>${placeholder}</td>
                <td><input class="daily-review-rule-input short" data-rule-platform="${platformId}" data-rule-kind="trial" value="${formatReviewOffsets(rule.trial)}"> <span class="daily-review-muted">${rule.trial.length}次</span></td>
            </tr>`;
        }).join('');
        rulesEditor.innerHTML = `
            <div class="daily-review-editor-head">
                <strong>复习规则</strong>
                <span class="daily-review-muted">填“上课后第几天复习”，逗号分隔；留空表示不复习</span>
                <span class="daily-review-spacer"></span>
                <button type="button" data-action="rules-reset">恢复默认</button>
                <button type="button" class="important-primary-btn" data-action="rules-save">保存</button>
            </div>
            <table class="quota-result-table daily-review-table">
                <thead><tr><th>平台</th><th>正课（体验课以外全部）</th><th>体验课</th></tr></thead>
                <tbody>${rows}</tbody>
            </table>
            <div class="daily-review-muted">「占位」= 暂按李校默认，接到真实学生后再改；未列出的平台按李校默认。</div>`;
    }

    function renderListEditor() {
        const overrides = loadOverrides();
        const rows = currentRows.map((row) => `<tr>
            <td class="daily-review-name">${renderNameCell(row)}</td>
            <td>${renderPlatformChip(row.platform)}</td>
            <td class="daily-review-muted">${row.manual ? '手动添加' : row.stopped ? '停排' : '排课中'}</td>
            <td><button type="button" class="daily-review-danger" data-action="list-remove" data-key="${escapeHtml(row.key)}">移出</button></td>
        </tr>`).join('');
        const platformOptions = PLATFORM_ORDER.map((platformId) => `<option value="${platformId}">${escapeHtml(platformName(platformId))}</option>`).join('');
        const removed = overrides.removed.map((item) => `<span class="daily-review-removed-item">${escapeHtml(item.name)}（${escapeHtml(platformName(item.platform))}）<button type="button" class="daily-review-link" data-action="list-restore" data-name="${escapeHtml(item.name)}" data-platform="${escapeHtml(item.platform)}">恢复</button></span>`).join('');
        listEditor.innerHTML = `
            <div class="daily-review-editor-head">
                <strong>编辑监测名单</strong>
                <span class="daily-review-muted">只影响本名单，不改排课、不改隐藏学生</span>
                <span class="daily-review-muted">名单：排课学生管理全部学员（全平台、全课型、正常 + 停排）− 隐藏学生 ± 手动调整 · 共 ${currentSummary?.total ?? currentRows.length} 人</span>
                <span class="daily-review-spacer"></span>
                <button type="button" class="important-primary-btn" data-action="list-done">完成</button>
            </div>
            <table class="quota-result-table daily-review-table">
                <thead><tr><th>学员</th><th>平台</th><th>来源</th><th>操作</th></tr></thead>
                <tbody>${rows}
                    <tr>
                        <td><input id="dailyReviewAddName" type="text" placeholder="输入学员名"></td>
                        <td><select id="dailyReviewAddPlatform">${platformOptions}</select></td>
                        <td class="daily-review-muted">不在排课里、但还要复习的学员</td>
                        <td><button type="button" class="action-btn notice" data-action="list-add">＋ 添加</button></td>
                    </tr>
                </tbody>
            </table>
            <div class="daily-review-muted">已移出：${removed || '无'}</div>`;
    }

    function loadLxllReviews() {
        const pending = { status: 'loading' };
        lxllResult = pending;
        render();
        fetchLxllPlatformReviews({ storage, fetchImpl, normalizeName }).then((result) => {
            if (lxllResult !== pending) return;
            lxllResult = result;
            render();
        });
    }

    function render() {
        const date = getTargetDate();
        currentLessons = readTodayLessons();
        const { rows, summary } = buildDailyReview({
            entries: getEntries(),
            overrides: loadOverrides(),
            rules: loadRules(),
            date,
            getClassStats: loadClassStats,
            isExcluded,
            normalizeName,
            platformReviews: lxllResult ? { [LXLL_PLATFORM_ID]: lxllResult } : undefined
        });
        currentRows = rows;
        currentSummary = summary;
        renderSummary(date, summary);
        renderPlatformStatus(rows, summary, lxllResult);
        renderTable(rows, date);
        if (!listEditor.hidden) renderListEditor();
        renderScheduleCards();
        if (!lxllResult && rows.some((row) => row.platform === LXLL_PLATFORM_ID)) loadLxllReviews();
    }

    async function copyForRow(row, action) {
        const date = getTargetDate();
        let message;
        let clock = '';
        if (action === 'copy-notice') {
            clock = normalizePresetClock(loadPresets()[row.key]);
            if (!clock) {
                showToast?.(`请先填写 ${row.name} 的预设时间`);
                return;
            }
            message = buildReviewNoticeMessage(clock, meetingConfig.getAntiForgettingTencentMeetingTagByPlatform(row.platform));
        } else {
            message = buildNoReviewMessage();
        }
        const copied = await copyText(message);
        showCopied?.(copied, message, `已复制 ${row.name} 的${action === 'copy-notice' ? '抗遗忘通知' : '无复习提示'}：`);
        if (!copied) return;
        if (action === 'copy-notice') {
            saveSchedule(upsertScheduledReview(loadSchedule(), date, {
                key: row.key, name: row.name, platform: row.platform, clock, duration: getReviewDuration(), books: row.bookCount
            }));
        } else {
            storage.setItem(NO_REVIEW_COPIED_STORAGE_KEY, JSON.stringify(markNoReviewCopied(loadNoReviewCopied(), date, row.key)));
        }
        render();
    }

    function getReviewDuration() {
        return normalizeReviewDuration(durationInput?.value);
    }

    function loadSchedule() {
        return readJson(storage, REVIEW_SCHEDULE_STORAGE_KEY) || {};
    }

    function saveSchedule(schedule) {
        storage.setItem(REVIEW_SCHEDULE_STORAGE_KEY, JSON.stringify(schedule));
    }

    function readLessons(list) {
        return Array.from(list.children).filter((element) => element.classList.contains('class-item')
            && !element.classList.contains('daily-review-schedule-card')).map((element) => ({
            element,
            student: element.dataset.student || '',
            start: element.dataset.start || '',
            end: element.dataset.end || '',
            active: element.dataset.active === '1'
        }));
    }

    function buildScheduleCard(item, date) {
        const { review, end, conflict } = item;
        const card = document.createElement('div');
        card.className = 'class-item daily-review-schedule-card';
        card.dataset.reviewKey = review.key;
        card.dataset.start = review.clock;
        card.dataset.end = end;
        const actions = `<button type="button" class="action-btn notice" data-action="schedule-notify" data-date="${escapeHtml(date)}" data-key="${escapeHtml(review.key)}">发送通知</button>
            <button type="button" class="action-btn" data-action="schedule-remove" data-date="${escapeHtml(date)}" data-key="${escapeHtml(review.key)}">移除</button>`;
        const conflictText = conflict ? `<span class="daily-review-tag warn" title="与 ${escapeHtml(conflict.student)} ${conflict.start}–${conflict.end} 重叠">⚠️ 与${escapeHtml(conflict.student)}重叠</span>` : '';
        const recordLink = date === getTargetDate() ? renderRecordLink(review, date) : '';
        card.innerHTML = `<div class="class-main">
            <span class="time">${escapeHtml(review.clock)}</span>
            <span class="daily-review-schedule-tag">抗遗忘</span>
            <span class="student">${escapeHtml(review.name)}</span>
            ${renderPlatformChip(review.platform)}
            <span class="end-time">→ ${end}</span>
            <span class="daily-review-muted">${Number(review.books) || 0} 册</span>
            ${conflictText}
            <span class="daily-review-past-label"></span>
        </div>
        ${recordLink}
        <div class="daily-review-card-actions">${actions}</div>`;
        return card;
    }

    function renderTitlePill(list, reviews) {
        const title = document.getElementById(list.id === 'todayList' ? 'todayColumnTitle' : 'tomorrowColumnTitle');
        if (!title) return;
        title.querySelector('.daily-review-title-pill')?.remove();
        if (!reviews.length) return;
        const { students, books } = summarizeScheduledReviews(reviews);
        const pill = document.createElement('span');
        pill.className = 'pill daily-review-title-pill';
        pill.textContent = `抗遗忘 ${students} 人 · ${books} 册`;
        title.insertBefore(pill, title.querySelector('.add-extra-btn'));
    }

    function renderScheduleCards() {
        const schedule = loadSchedule();
        scheduleLists.forEach((list) => {
            list.querySelectorAll('.daily-review-schedule-card, .daily-review-after-line').forEach((element) => element.remove());
            const date = list.dataset.date;
            const copiedReviews = date ? listScheduledReviews(schedule, date) : [];
            const afterLessonReviews = date && date === getTargetDate() ? buildAfterLessonReviews({
                rows: currentRows,
                lessons: readLessons(list),
                copiedKeys: copiedReviews.map((review) => review.key),
                duration: getReviewDuration(),
                normalizeName
            }) : [];
            const reviews = [...copiedReviews, ...afterLessonReviews];
            if (date && date === getTargetDate()) {
                try {
                    storage.setItem(TODAY_REVIEWS_STORAGE_KEY, JSON.stringify(buildTodayReviewsSnapshot(date, reviews)));
                } catch (_) {
                    // 快照只是抗遗忘页切换条的数据源，写入失败不影响排课页
                }
            }
            renderTitlePill(list, reviews);
            if (!reviews.length) {
                if (!list.children.length) list.innerHTML = '<div class="empty">这一天没有排课。</div>';
                return;
            }
            list.querySelector(':scope > .empty')?.remove();
            const lessons = readLessons(list);
            afterLessonReviews.forEach((review) => {
                const lesson = lessons[findAfterLessonIndex(lessons, review.name, normalizeName)];
                if (!lesson) return;
                const line = document.createElement('div');
                line.className = 'daily-review-after-line';
                line.dataset.reviewKey = review.key;
                line.innerHTML = `<span>${escapeHtml(`${review.clock}–${addMinutesToClock(review.clock, review.duration)} 抗遗忘 ${Number(review.books) || 0} 册 · 课后`)}</span>${renderRecordLink(review, date)}`;
                lesson.element.appendChild(line);
            });
            planReviewCards(lessons, copiedReviews).forEach((item) => {
                list.insertBefore(buildScheduleCard(item, date), lessons[item.beforeIndex]?.element || null);
            });
        });
        window.dispatchEvent(new Event('schedule-review-cards-rendered'));
    }

    function saveRules() {
        const rules = {};
        const errors = [];
        rulesEditor.querySelectorAll('[data-rule-platform]').forEach((input) => {
            const platformId = input.dataset.rulePlatform;
            const kind = input.dataset.ruleKind;
            const { offsets, error } = parseReviewOffsets(input.value);
            input.classList.toggle('invalid', Boolean(error));
            if (error) errors.push(`${platformName(platformId)}${REVIEW_KIND_LABELS[kind]}：${error}`);
            rules[platformId] = { ...rules[platformId], [kind]: offsets };
        });
        if (errors.length) {
            showToast?.(errors[0], 3500);
            return;
        }
        storage.setItem(REVIEW_RULES_STORAGE_KEY, JSON.stringify(rules));
        rulesEditor.hidden = true;
        render();
        showToast?.('复习规则已保存');
    }

    function updateOverrides(update) {
        saveOverrides(update(loadOverrides()));
        render();
    }

    board.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button || !board.contains(button)) return;
        const action = button.dataset.action || button.id;
        const row = currentRows.find((item) => item.key === button.dataset.key);
        autoCollapse = false;

        if (action === 'dailyReviewToggle') {
            const collapsed = !board.classList.contains('collapsed');
            applyCollapsed(collapsed);
            storage.setItem(BOARD_COLLAPSED_STORAGE_KEY, JSON.stringify({ date: getTargetDate(), collapsed }));
        } else if (action === 'copy-notice' || action === 'copy-no-review') {
            if (row) copyForRow(row, action);
        } else if (action === 'lxll-login') {
            document.getElementById('setupLxLoginButton')?.click();
        } else if (action === 'dailyReviewRefreshButton') {
            lxllResult = null;
            render();
            showToast?.('今日抗遗忘名单已刷新');
        } else if (action === 'dailyReviewRulesButton') {
            rulesEditor.hidden = !rulesEditor.hidden;
            if (!rulesEditor.hidden) renderRulesEditor();
        } else if (action === 'dailyReviewEditListButton') {
            listEditor.hidden = !listEditor.hidden;
            if (!listEditor.hidden) renderListEditor();
        } else if (action === 'rules-save') {
            saveRules();
        } else if (action === 'rules-reset') {
            storage.removeItem(REVIEW_RULES_STORAGE_KEY);
            renderRulesEditor();
            render();
            showToast?.('已恢复默认复习规则');
        } else if (action === 'list-done') {
            listEditor.hidden = true;
        } else if (action === 'list-remove' && row) {
            updateOverrides((overrides) => removeMonitoredStudent(overrides, row));
        } else if (action === 'platform-add') {
            updateOverrides((overrides) => addManualStudent(overrides, { name: button.dataset.name, platform: LXLL_PLATFORM_ID }));
        } else if (action === 'list-restore') {
            updateOverrides((overrides) => restoreMonitoredStudent(overrides, { name: button.dataset.name, platform: button.dataset.platform }));
        } else if (action === 'list-add') {
            const nameInput = document.getElementById('dailyReviewAddName');
            const name = String(nameInput?.value || '').trim();
            if (!name) {
                showToast?.('请输入学员名');
                return;
            }
            const platform = document.getElementById('dailyReviewAddPlatform')?.value;
            updateOverrides((overrides) => addManualStudent(overrides, { name, platform }));
        }
    });

    tableEl.addEventListener('click', (event) => {
        if (event.target.closest('button, input, select, a')) return;
        const tr = event.target.closest('tr.daily-review-settled');
        if (!tr) return;
        const { key } = tr.dataset;
        if (expandedKeys.has(key)) expandedKeys.delete(key);
        else expandedKeys.add(key);
        renderTable(currentRows, getTargetDate());
    });

    board.addEventListener('change', (event) => {
        const input = event.target.closest('input[data-action="preset-time"]');
        if (!input) return;
        const { key } = input.dataset;
        const presets = setPresetTime(loadPresets(), key, input.value);
        storage.setItem(PRESET_TIMES_STORAGE_KEY, JSON.stringify(presets));
        input.classList.toggle('set', Boolean(presets[key]));
        const row = currentRows.find((item) => item.key === key);
        const editedRow = input.closest('tr');
        const cell = editedRow.querySelector('.daily-review-action');
        const date = getTargetDate();
        if (row && cell) cell.innerHTML = renderAction(row, date);
        reorderPresetRows(editedRow, presets);
        autoCollapse = false;
        if (currentSummary) renderSummary(date, currentSummary);
    });
    if (durationInput) {
        durationInput.value = String(normalizeReviewDuration(storage.getItem(REVIEW_DURATION_STORAGE_KEY)));
        durationInput.addEventListener('change', () => {
            durationInput.value = String(getReviewDuration());
            storage.setItem(REVIEW_DURATION_STORAGE_KEY, durationInput.value);
            renderScheduleCards();
        });
    }
    scheduleLists.forEach((list) => list.addEventListener('click', async (event) => {
        if (event.target.closest('a')) return;
        const button = event.target.closest('button[data-action^="schedule-"]');
        const pastCard = event.target.closest('.daily-review-schedule-card.lesson-past');
        if (!button && pastCard) {
            pastCard.classList.toggle('expanded');
            window.dispatchEvent(new Event('schedule-review-cards-rendered'));
            return;
        }
        if (!button) return;
        const { date, key } = button.dataset;
        if (button.dataset.action === 'schedule-notify') {
            const review = loadSchedule()[date]?.[key];
            if (!review) return;
            const message = buildScheduledReviewNotice(review, meetingConfig);
            showCopied?.(await copyText(message), message, `已复制 ${review.name} 的抗遗忘通知：`);
            return;
        }
        saveSchedule(removeScheduledReview(loadSchedule(), date, key));
        render();
    }));
    window.addEventListener('schedule-updated', render);
    window.addEventListener('schedule-lesson-time-changed', render);
    render();
    return { refresh: render };
}
