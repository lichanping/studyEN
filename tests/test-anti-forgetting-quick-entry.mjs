import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';

const source = (filename) => fs.readFileSync(new URL(`../${filename}`, import.meta.url), 'utf8');
const quick = await import('../anti-forgetting-quick-entry.mjs');

const ALIAS = { 小明哥: '小明' };
const normalizeName = (name) => ALIAS[String(name || '').trim()] || String(name || '').trim();

test('记录链接：带学员、平台、复习时间，中文编码；同一个命名标签复用', () => {
    const url = quick.buildRecordUrl({ name: '杨开迪', platform: 'baifendii', date: '2026-12-29', clock: '21:30' });
    assert.equal(url, 'anti-forgetting.html?student=%E6%9D%A8%E5%BC%80%E8%BF%AA&platform=baifendii&time=2026-12-29T21%3A30');
    assert.equal(quick.RECORD_TAB_NAME, 'anti-forgetting-record');
});

test('解析链接参数：缺学员返回 null；时间格式不对就不带时间', () => {
    assert.deepEqual(quick.parseRecordParams('?student=%E6%9D%A8%E5%BC%80%E8%BF%AA&platform=baifendii&time=2026-12-29T21%3A30'),
        { student: '杨开迪', platform: 'baifendii', time: '2026-12-29T21:30' });
    assert.deepEqual(quick.parseRecordParams('?student=%20%E8%83%A1%E8%B4%9D%E5%A6%AE%20&time=bad'),
        { student: '胡贝妮', platform: '', time: '' });
    assert.equal(quick.parseRecordParams(''), null);
    assert.equal(quick.parseRecordParams('?platform=baifendii'), null);
});

test('今日抗遗忘名单快照：按时间排序、同学员同平台去重，只在同一天读取', () => {
    const snapshot = quick.buildTodayReviewsSnapshot('2026-12-29', [
        { key: '何浩然|lixiaolaila', name: '何浩然', platform: 'lixiaolaila', clock: '21:35', books: 2, duration: 5 },
        { key: '胡贝妮|lixiaolaila', name: '胡贝妮', platform: 'lixiaolaila', clock: '20:30', books: 2 },
        { key: '杨开迪|baifendii', name: '杨开迪', platform: 'baifendii', clock: '21:30', books: 2, auto: true },
        { key: '胡贝妮|lixiaolaila', name: '胡贝妮', platform: 'lixiaolaila', clock: '20:30', books: 2 }
    ]);
    assert.deepEqual(snapshot, {
        date: '2026-12-29',
        reviews: [
            { name: '胡贝妮', platform: 'lixiaolaila', clock: '20:30', books: 2 },
            { name: '杨开迪', platform: 'baifendii', clock: '21:30', books: 2 },
            { name: '何浩然', platform: 'lixiaolaila', clock: '21:35', books: 2 }
        ]
    });
    assert.equal(quick.readTodayReviews(snapshot, '2026-12-29').length, 3);
    assert.deepEqual(quick.readTodayReviews(snapshot, '2026-12-30'), [], '隔天不显示前一天的名单');
    assert.deepEqual(quick.readTodayReviews(null, '2026-12-29'), []);
    assert.deepEqual(quick.readTodayReviews({ date: '2026-12-29', reviews: 'bad' }, '2026-12-29'), []);
});

test('草稿：按学员+平台保存当天内容；隔天保存时清掉前一天；空草稿不占空间', () => {
    const draft = {
        reviewWords: ['20', '18'], forgetCount: '2', forgetWords: 'apple 苹果', pronounceWords: 'banana',
        keyLanguagePoints: '', practiceArea: '', bfdExtraFee: false
    };
    const key = quick.draftKey('杨开迪', 'baifendii');
    assert.equal(key, '杨开迪|baifendii');

    let store = quick.saveDraft({ date: '2026-12-28', drafts: { '胡贝妮|lixiaolaila': draft } }, '2026-12-29', key, draft);
    assert.deepEqual(store, { date: '2026-12-29', drafts: { [key]: draft } }, '前一天的草稿被清掉');
    assert.deepEqual(quick.loadDraft(store, '2026-12-29', key), draft);
    assert.equal(quick.loadDraft(store, '2026-12-30', key), null, '第二天读不到');
    assert.equal(quick.loadDraft(store, '2026-12-29', '何浩然|lixiaolaila'), null);
    assert.equal(quick.loadDraft(null, '2026-12-29', key), null);

    const other = quick.saveDraft(store, '2026-12-29', '何浩然|lixiaolaila', { ...draft, forgetWords: 'cat 猫' });
    assert.deepEqual(Object.keys(other.drafts), [key, '何浩然|lixiaolaila'], '同一天多个学员各存一份');
    assert.deepEqual(store.drafts[key], draft, '不改原对象');

    const empty = { reviewWords: ['', ''], forgetCount: '0', forgetWords: ' ', pronounceWords: '', keyLanguagePoints: '', practiceArea: '', bfdExtraFee: false };
    assert.equal(quick.isDraftEmpty(empty), true);
    assert.equal(quick.isDraftEmpty({ ...empty, bfdExtraFee: true }), false);
    assert.equal(quick.isDraftEmpty({ ...empty, reviewWords: ['', '5'] }), false);
    const cleared = quick.saveDraft(other, '2026-12-29', key, empty);
    assert.deepEqual(Object.keys(cleared.drafts), ['何浩然|lixiaolaila'], '清空后删除该学员草稿');
    assert.equal(quick.hasDraft(cleared, '2026-12-29', '何浩然|lixiaolaila'), true);
    assert.equal(quick.hasDraft(cleared, '2026-12-29', key), false);
});

test('草稿：表单内容是前一天填的（页面隔夜未关/浏览器恢复表单），今天保存时不能记成今天的草稿', () => {
    const key = quick.draftKey('杨开迪', 'baifendii');
    const lastNight = { reviewWords: ['46', '45'], forgetCount: '5', forgetWords: 'steadily', pronounceWords: 'thief', keyLanguagePoints: '', practiceArea: '', bfdExtraFee: false };
    const yesterdayStore = { date: '2027-01-01', drafts: { [key]: lastNight } };

    const store = quick.saveDraft(yesterdayStore, '2027-01-02', key, lastNight, '2027-01-01');
    assert.equal(quick.hasDraft(store, '2027-01-02', key), false, '昨晚的内容不能让今天显示 ✓已填');

    const todayStore = { date: '2027-01-02', drafts: { '何浩然|lixiaolaila': lastNight } };
    assert.deepEqual(quick.saveDraft(todayStore, '2027-01-02', key, lastNight, '2027-01-01'), todayStore, '也不影响今天其他学员的草稿');
    assert.equal(quick.hasDraft(quick.saveDraft(null, '2027-01-02', key, lastNight, '2027-01-02'), '2027-01-02', key), true, '当天填写照常保存');
});

test('抗遗忘页：表单内容绑定填写日期；跨天后不暂存旧内容，回到页面时清空旧表单', () => {
    const html = source('anti-forgetting.html');
    const save = html.slice(html.indexOf('function saveCurrentDraft('), html.indexOf('function restoreCurrentDraft('));
    assert.match(save, /saveDraft\([^;]*activeDraftDate\)/, '保存时带上表单内容的日期');
    const restore = html.slice(html.indexOf('function restoreCurrentDraft('), html.indexOf('function getStudentOptionNames('));
    assert.match(restore, /activeDraftDate = /, '载入学员时记下表单所属日期');
    const init = html.slice(html.indexOf('loadStudentOptions().then(() => {'));
    assert.ok(init.indexOf('clearFormFields()') > -1 && init.indexOf('clearFormFields()') < init.indexOf('restoreCurrentDraft()'), '首次载入先清掉浏览器恢复的旧表单值');
    assert.match(html, /addEventListener\('visibilitychange', resetFormIfDayChanged\)/, '隔夜回到页面时清空旧表单');
});

test('选中学员：优先同名，其次别名；都没有返回空串', () => {
    assert.equal(quick.pickStudentOption(['小明哥', '杨开迪'], '杨开迪', normalizeName), '杨开迪');
    assert.equal(quick.pickStudentOption(['小明哥', '杨开迪'], '小明', normalizeName), '小明哥');
    assert.equal(quick.pickStudentOption(['小明', '小明哥'], '小明哥', normalizeName), '小明哥');
    assert.equal(quick.pickStudentOption(['杨开迪'], '何浩然', normalizeName), '');
});

test('排课内置学员缓存：只留学员名和平台，去重', () => {
    assert.deepEqual(quick.buildBaseStudentList([
        { student: '杨开迪', platform: 'baifendii', course: '单词', days: [1] },
        { student: '杨开迪', platform: 'baifendii', course: '阅读' },
        { student: ' 胡贝妮 ' },
        { student: '' },
        null
    ]), [
        { student: '杨开迪', platform: 'baifendii' },
        { student: '胡贝妮', platform: '' }
    ]);
    assert.equal(quick.BASE_STUDENTS_STORAGE_KEY, 'schedule-base-students-v1');
});

test('排课总览：今天的抗遗忘卡和课后行都有「记录 ↗」，放在可折叠按钮区外，点它不触发卡片折叠', () => {
    const ui = source('anti-forgetting-daily-board-ui.mjs');
    assert.match(ui, /from '\.\/anti-forgetting-quick-entry\.mjs/);
    assert.match(ui, /function renderRecordLink\(/);
    assert.match(ui, /target="\$\{RECORD_TAB_NAME\}"/);
    assert.match(ui, /daily-review-record-link/);
    const card = ui.slice(ui.indexOf('function buildScheduleCard('), ui.indexOf('function renderTitlePill('));
    assert.match(card, /renderRecordLink\(/, '独立抗遗忘卡有记录入口');
    assert.ok(card.indexOf('renderRecordLink(') < card.indexOf('daily-review-card-actions">'), '记录入口不在已过时会隐藏的按钮区里');
    const render = ui.slice(ui.indexOf('function renderScheduleCards('), ui.indexOf('function renderScheduleCards(') + 3000);
    assert.match(render, /line\.innerHTML = [^;]*renderRecordLink\(/, '课后复习行有记录入口');
    assert.match(render, /TODAY_REVIEWS_STORAGE_KEY/, '渲染今天课表时保存今日名单快照');
    assert.match(ui, /if \(event\.target\.closest\('a'\)\) return;/, '点链接不折叠卡片');
    const html = source('schedule.html');
    assert.ok(!/lesson-past:not\(\.expanded\)[^{]*daily-review-record-link/.test(html), '已过的卡片也常驻记录入口');
    assert.match(html, /\.daily-review-record-link \{/);
});

test('排课总览：打开时缓存内置学员名单，供抗遗忘页秒出名单', () => {
    const html = source('schedule.html');
    assert.match(html, /BASE_STUDENTS_STORAGE_KEY/);
    assert.match(html, /buildBaseStudentList\(/);
});

test('抗遗忘页提速：公共脚本只加载一次；有缓存时不再下载排课页', () => {
    const html = source('anti-forgetting.html');
    const versions = new Set(Array.from(html.matchAll(/commonFunctions\.js\?v=([\w-]+)/g), ([, version]) => version));
    assert.equal(versions.size, 1, 'commonFunctions.js 只用一个版本号，避免下载两次');
    const load = html.slice(html.indexOf('async function loadStudentOptions('), html.indexOf("fetch('./schedule.html'") + 200);
    assert.match(load, /BASE_STUDENTS_STORAGE_KEY/, '先读排课总览缓存');
    assert.match(load, /if \(!cachedBaseStudents\)/, '缓存缺失才下载排课页');
});

test('抗遗忘页：读取链接参数、今日切换条、按学员暂存草稿、标题带学员名、光标进遗忘词', () => {
    const html = source('anti-forgetting.html');
    assert.match(html, /from '\.\/anti-forgetting-quick-entry\.mjs/);
    assert.match(html, /id="todayReviewSwitcher"/);
    assert.match(html, /parseRecordParams\(window\.location\.search\)/);
    assert.match(html, /function applyRecordSelection\(/);
    assert.match(html, /DRAFTS_STORAGE_KEY/);
    assert.match(html, /function saveCurrentDraft\(/);
    assert.match(html, /function restoreCurrentDraft\(/);
    assert.match(html, /document\.title = /);
    assert.match(html, /getElementById\('forgetWords'\)\.focus\(\)/);
    assert.ok(!html.includes('切换学员会自动清空表单'), '说明文字不再写「切换学员会自动清空表单」');
    assert.match(html, /切换学员会自动暂存已填内容（当天有效）/);
});

test('切换条点一次就切换：输入框失焦/变更时只就地更新「✓已填」，不重建按钮（否则 mousedown 后按钮被替换，click 丢失）', () => {
    const html = source('anti-forgetting.html');
    assert.match(html, /function refreshSwitcherFilledMarks\(/);
    const listeners = html.slice(html.indexOf("draftFieldsRoot.addEventListener('change'"), html.indexOf("window.addEventListener('pagehide'"));
    assert.ok(listeners.includes("draftFieldsRoot.addEventListener('focusout'"), '仍在失焦时保存草稿');
    assert.ok(!listeners.includes('renderTodaySwitcher()'), '失焦/变更时不能重建切换条按钮');
    assert.match(listeners, /refreshSwitcherFilledMarks\(\)/);
    const refresh = html.slice(html.indexOf('function refreshSwitcherFilledMarks('), html.indexOf('function syncAfterSelection('));
    assert.ok(!/innerHTML\s*=/.test(refresh), '就地更新标记，不替换按钮节点');
});
