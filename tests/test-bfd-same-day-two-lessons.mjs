import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';

const source = (filename) => fs.readFileSync(new URL(`../${filename}`, import.meta.url), 'utf8');
const extract = (filename, name) => {
    const match = source(filename).match(new RegExp(`^([ \\t]*)(?:export )?((?:async )?function ${name}\\([\\s\\S]*?\\n\\1})`, 'm'));
    assert.ok(match, `${filename} 应定义 ${name}`);
    return match[2];
};

test('正式课时长下拉默认隐藏「2小时」，文案与排课页、学生管理一致', () => {
    const html = source('index.html');
    assert.match(html, /<option value="2" hidden disabled>2小时<\/option>/);
    assert.equal(html.includes('同日2节'), false);
});

test('仅百分缔可选 2 小时，切到其他平台时重置为 1 小时', () => {
    const option = {value: '2', hidden: true, disabled: true};
    const select = {value: '1', querySelector: () => option};
    let platform = 'baifendii';
    const sync = new Function('document', 'getCurrentPlatformId',
        `${extract('classFormal.js', 'syncClassDurationOptions')};return syncClassDurationOptions`)(
        {getElementById: () => select}, () => platform);

    sync();
    assert.deepEqual([option.hidden, option.disabled], [false, false]);
    select.value = '2';
    for (platform of ['lixiaolaila', 'maisuiyingyu', 'zhixiaoyi']) {
        sync();
        assert.deepEqual([option.hidden, option.disabled, select.value], [true, true, '1'], platform);
        select.value = '0.5';
        sync();
        assert.equal(select.value, '0.5', `${platform} 不应改动其他时长`);
        select.value = '2';
    }
});

test('排课页时长选项：百分缔有 2 小时，其他平台没有；已有 2 小时条目不显示空白', () => {
    const build = new Function('normalizePlatformId',
        `${extract('schedule.html', 'buildDurationOptionsHtml')};return buildDurationOptionsHtml`)(id => id);
    const twoHour = '<option value="120">2小时</option>';
    assert.ok(build('baifendii', 60).includes(twoHour));
    assert.ok(build('baifendii', 60).includes('<option value="30">0.5小时</option><option value="60">1小时</option>'));
    for (const id of ['lixiaolaila', 'maisuiyingyu', 'zhixiaoyi']) {
        assert.equal(build(id, 60).includes('value="120"'), false, id);
    }
    assert.ok(build('lixiaolaila', 120).includes(twoHour));
    const html = source('schedule.html');
    assert.equal((html.match(/buildDurationOptionsHtml\(/g) || []).length >= 4, true, '当天课程行和临时加课都应使用统一选项');
    assert.equal(html.includes('<option value="30">0.5小时</option><option value="60">1小时</option>\';'), false);
});

test('排课页按日改为 2 小时后能保存并读回 120 分钟', () => {
    const state = {};
    const scope = new Function('lessonOverrideState', 'getLessonOverrideKey', 'saveLessonOverrides',
        `${extract('schedule.html', 'getLessonOverride')}
         ${extract('schedule.html', 'resolveDurationMinutes')}
         ${extract('schedule.html', 'setLessonOverride')}
         return {resolveDurationMinutes, setLessonOverride};`)(state, () => 'k', () => {});
    const entry = {course: '单词', durationMinutes: 60};
    scope.setLessonOverride(entry, '2026-12-24', {course: '单词', durationMinutes: 120});
    assert.equal(state.k.durationMinutes, 120);
    assert.equal(scope.resolveDurationMinutes(entry, '2026-12-24'), 120);
});

test('反馈校验读取排课按日覆盖的 120 分钟', () => {
    const resolve = new Function('getEntryId',
        `${extract('commonFunctions.js', 'resolveEntryByOverride')};return resolveEntryByOverride`)(() => 'id');
    const entry = {course: '单词', durationMinutes: 60};
    assert.equal(resolve(entry, '2026-12-24', {'2026-12-24::id': {durationMinutes: 120}}).durationMinutes, 120);
});

test('百分缔反馈时长与当天排课不一致时报错拦截，其他平台不变', () => {
    const build = new Function('normalizeSchedulePlatformId', 'toUniqueList',
        `${extract('commonFunctions.js', 'buildDurationMismatchError')};return buildDurationMismatchError`)(
        id => id, list => [...new Set(list)]);
    const msg = build('baifendii', [{durationMinutes: 60}, {durationMinutes: 60}], 120);
    assert.match(msg, /提交 2小时/);
    assert.match(msg, /排课 1小时/);
    assert.match(build('baifendii', [{durationMinutes: 120}], 60), /提交 1小时.*排课 2小时/s);
    assert.equal(build('baifendii', [{durationMinutes: 120}], 120), '');
    assert.equal(build('baifendii', [], 120), '', '未排课沿用原有提示');
    assert.equal(build('lixiaolaila', [{durationMinutes: 60}], 30), '');
    const validator = source('commonFunctions.js');
    assert.ok(validator.includes('buildDurationMismatchError(currentPlatformId, courseEntries, submittedDurationMinutes)'));
    assert.equal(validator.includes('matchEntriesBySubmittedDuration'), false, '时长需完全一致，不再按合计匹配');
});

test('学生管理页：时长按小时显示，仅百分缔可存 2 小时，其他平台仍归一为 0.5/1 小时', () => {
    const file = 'schedule-students-manage.js';
    const fns = new Function('normalizePlatformId', `${extract(file, 'normalizeDurationMinutes')}
        ${extract(file, 'formatDurationHours')}
        ${extract(file, 'buildDurationOptionsHtml')}
        return {normalizeDurationMinutes, formatDurationHours, buildDurationOptionsHtml};`)(id => id);
    assert.equal(fns.normalizeDurationMinutes(120, 'baifendii'), 120);
    assert.equal(fns.normalizeDurationMinutes(120, 'lixiaolaila'), 60);
    assert.equal(fns.normalizeDurationMinutes(30, 'zhixiaoyi'), 30);
    assert.equal(fns.normalizeDurationMinutes(undefined, 'baifendii'), 60);
    assert.deepEqual([30, 60, 120].map(fns.formatDurationHours), ['0.5小时', '1小时', '2小时']);
    assert.ok(fns.buildDurationOptionsHtml('baifendii').includes('<option value="120">2小时</option>'));
    assert.equal(fns.buildDurationOptionsHtml('lixiaolaila'), '<option value="30">0.5小时</option><option value="60">1小时</option>');

    const js = source(file);
    assert.ok(js.includes('durationMinutes: normalizeDurationMinutes(entry.durationMinutes, platform)'));
    assert.ok(js.includes('<td>${formatDurationHours(item.durationMinutes)}</td>'));
    assert.match(js, /function fillForm[\s\S]*?syncDurationOptions\(\);\s*durationSelect\.value = String\(item\.durationMinutes\)/);
    assert.match(js, /platformSelect\.addEventListener\("change", syncDurationOptions\)/);
    const html = source('schedule-students-manage.html');
    assert.ok(html.includes('<label for="durationSelect">时长</label>'));
    assert.ok(html.includes('<option value="30">0.5小时</option>'));
    assert.equal(html.includes('时长(分钟)'), false);
});

test('学生管理页切换平台：离开百分缔时 2 小时重置为 1 小时，其他时长保留', () => {
    const file = 'schedule-students-manage.js';
    const durationSelect = {value: '60', innerHTML: '',
        querySelector(selector) { return this.innerHTML.includes(selector.match(/value="\d+"/)[0]) ? {} : null; }};
    const platformSelect = {value: 'baifendii'};
    const sync = new Function('normalizePlatformId', 'durationSelect', 'platformSelect',
        `${extract(file, 'buildDurationOptionsHtml')}
         ${extract(file, 'syncDurationOptions')}
         return syncDurationOptions;`)(id => id, durationSelect, platformSelect);
    sync();
    durationSelect.value = '120';
    sync();
    assert.equal(durationSelect.value, '120');
    platformSelect.value = 'lixiaolaila';
    sync();
    assert.equal(durationSelect.value, '60');
    durationSelect.value = '30';
    sync();
    assert.equal(durationSelect.value, '30');
});

test('按日期读取百分缔排课时长：含每周、临时课与按日覆盖，排除请假和其他平台', async () => {
    const weekly = [
        {student: '复习', platform: 'baifendii', course: '单词', durationMinutes: 120, days: ['周四']},
        {student: '复习', platform: 'lixiaolaila', course: '单词', durationMinutes: 30, days: ['周四']},
        {student: '复习', platform: 'baifendii', course: '阅读', durationMinutes: 60, days: ['周四']},
        {student: '复习', platform: 'baifendii', course: '单词', durationMinutes: 60, days: ['周五']}
    ];
    let extras = [];
    let cancelled = () => false;
    const resolve = new Function('loadScheduleEntries', 'getDayFromDateValue', 'loadExtraEntriesForDate', 'parseStorageObject',
        'resolveEntryByOverride', 'entryBelongsToCurrentPlatform', 'isCancelledEntry', 'getCurrentSchedulePlatformId',
        'normalizeSubmittedCourseType', 'toUniqueList', 'CANCELLATION_STORAGE_KEY', 'LESSON_OVERRIDE_STORAGE_KEY',
        `${extract('commonFunctions.js', 'resolveScheduledDurationMinutes')};return resolveScheduledDurationMinutes`)(
        async () => weekly, () => '周四', () => extras, () => ({}), entry => entry,
        (entry, platform) => entry.platform === platform, entry => cancelled(entry), () => 'baifendii',
        () => '单词', list => [...new Set(list)], 'c', 'o');
    assert.equal(await resolve('复习', '2026-12-24', '词汇课'), 120);
    assert.equal(await resolve('无排课', '2026-12-24', '词汇课'), null);
    extras = [{student: '复习', platform: 'baifendii', course: '单词', durationMinutes: 60}];
    assert.equal(await resolve('复习', '2026-12-24', '词汇课'), null, '当天时长不唯一时不自动带出');
    cancelled = entry => entry.durationMinutes === 120;
    assert.equal(await resolve('复习', '2026-12-24', '词汇课'), 60, '请假的课不参与');
});

test('正式课选百分缔学员或改日期时，按当天排课自动带出时长', async () => {
    const option = {value: '2', hidden: false, disabled: false};
    const elements = {
        userName: {value: '复习'},
        classDateTime: {value: '2026-12-24T19:00'},
        classDuration: {value: '1', querySelector: (selector) => (/value="(2|1|0\.5)"/.test(selector) ? option : null)}
    };
    let platform = 'baifendii';
    let minutes = 120;
    const calls = [];
    const apply = new Function('document', 'getCurrentPlatformId', 'resolveScheduledDurationMinutes', 'formatLocalDateYmd', 'syncClassDurationOptions',
        `${extract('classFormal.js', 'applyScheduledDuration')};return applyScheduledDuration`)(
        {getElementById: id => elements[id]}, () => platform,
        async (...args) => { calls.push(args); return minutes; }, value => value.slice(0, 10), () => {});
    await apply('复习');
    assert.equal(elements.classDuration.value, '2');
    assert.deepEqual(calls[0], ['复习', '2026-12-24', '词汇课']);
    minutes = null;
    await apply('复习');
    assert.equal(elements.classDuration.value, '2', '无唯一排课时长时保持原值');
    platform = 'lixiaolaila';
    minutes = 30;
    await apply('复习');
    assert.equal(elements.classDuration.value, '2', '其他平台不自动改时长');
    platform = 'baifendii';
    elements.userName.value = '别人';
    await apply('复习');
    assert.equal(elements.classDuration.value, '2', '已切换学员时丢弃旧结果');

    const formal = source('classFormal.js');
    assert.match(formal, /if \(!userDataForSelectedUser\) applyScheduledDuration\(userName\);/);
    assert.match(formal, /getElementById\("classDateTime"\)\?\.addEventListener\("change", \(\) => applyScheduledDuration\(/);
});
