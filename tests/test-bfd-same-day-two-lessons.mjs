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

test('排课页时长选项：仅百分缔单词课有 2 小时；已有 2 小时条目不显示空白', () => {
    const build = new Function('normalizePlatformId',
        `${extract('schedule.html', 'buildDurationOptionsHtml')};return buildDurationOptionsHtml`)(id => id);
    const twoHour = '<option value="120">2小时</option>';
    assert.ok(build('baifendii', '单词', 60).includes(twoHour));
    assert.ok(build('baifendii', '单词', 60).includes('<option value="30">0.5小时</option><option value="60">1小时</option>'));
    assert.equal(build('baifendii', '阅读', 60).includes('value="120"'), false, '百分缔阅读课没有 2 小时');
    assert.equal(build('baifendii', '体验', 60).includes('value="120"'), false, '百分缔体验课没有 2 小时');
    for (const id of ['lixiaolaila', 'maisuiyingyu', 'zhixiaoyi']) {
        assert.equal(build(id, '单词', 60).includes('value="120"'), false, id);
    }
    assert.ok(build('lixiaolaila', '阅读', 120).includes(twoHour), '已有 120 分钟条目保留选项');
    const html = source('schedule.html');
    assert.equal((html.match(/buildDurationOptionsHtml\(/g) || []).length >= 5, true, '课程行、临时加课在平台或课型变化时都应重建选项');
    assert.match(html, /course\.addEventListener\("change", \(\) => \{[\s\S]*?buildDurationOptionsHtml\(resolveEntryPlatform\(item\), course\.value/);
    assert.match(html, /courseSelect\.addEventListener\("change", refreshDurationOptions\)/);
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

test('所有平台反馈时长与当天排课不一致时报错拦截', () => {
    const build = new Function('toUniqueList',
        `${extract('commonFunctions.js', 'buildDurationMismatchError')};return buildDurationMismatchError`)(
        list => [...new Set(list)]);
    const msg = build([{durationMinutes: 60}, {durationMinutes: 60}], 120);
    assert.match(msg, /提交 2小时/);
    assert.match(msg, /排课 1小时/);
    assert.match(build([{durationMinutes: 120}], 60), /提交 1小时.*排课 2小时/s);
    assert.match(build([{durationMinutes: 60}], 30), /提交 0\.5小时.*排课 1小时/s, '李校、麦穗、芝小忆同样拦截');
    assert.equal(build([{durationMinutes: 120}], 120), '');
    assert.equal(build([], 120), '', '未排课沿用原有提示');
    const validator = source('commonFunctions.js');
    assert.ok(validator.includes('buildDurationMismatchError(courseEntries, submittedDurationMinutes)'));
    assert.equal(validator.includes('matchEntriesBySubmittedDuration'), false, '时长需完全一致，不再按合计匹配');
});

test('学生管理页：时长按小时显示，仅百分缔单词课可存 2 小时，其他归一为 0.5/1 小时', () => {
    const file = 'schedule-students-manage.js';
    const fns = new Function('normalizePlatformId', `${extract(file, 'allowsTwoHours')}
        ${extract(file, 'normalizeDurationMinutes')}
        ${extract(file, 'formatDurationHours')}
        ${extract(file, 'buildDurationOptionsHtml')}
        return {normalizeDurationMinutes, formatDurationHours, buildDurationOptionsHtml};`)(id => id);
    assert.equal(fns.normalizeDurationMinutes(120, 'baifendii', '单词'), 120);
    assert.equal(fns.normalizeDurationMinutes(120, 'baifendii', '阅读'), 60);
    assert.equal(fns.normalizeDurationMinutes(120, 'lixiaolaila', '单词'), 60);
    assert.equal(fns.normalizeDurationMinutes(30, 'zhixiaoyi', '单词'), 30);
    assert.equal(fns.normalizeDurationMinutes(undefined, 'baifendii', '单词'), 60);
    assert.deepEqual([30, 60, 120].map(fns.formatDurationHours), ['0.5小时', '1小时', '2小时']);
    assert.ok(fns.buildDurationOptionsHtml('baifendii', '单词').includes('<option value="120">2小时</option>'));
    assert.equal(fns.buildDurationOptionsHtml('baifendii', '体验'), '<option value="30">0.5小时</option><option value="60">1小时</option>');
    assert.equal(fns.buildDurationOptionsHtml('lixiaolaila', '单词'), '<option value="30">0.5小时</option><option value="60">1小时</option>');

    const js = source(file);
    assert.ok(js.includes('durationMinutes: normalizeDurationMinutes(entry.durationMinutes, platform, course)'));
    assert.ok(js.includes('<td>${formatDurationHours(item.durationMinutes)}</td>'));
    assert.match(js, /function fillForm[\s\S]*?syncDurationOptions\(\);\s*durationSelect\.value = String\(item\.durationMinutes\)/);
    assert.match(js, /platformSelect\.addEventListener\("change", syncDurationOptions\)/);
    assert.match(js, /courseSelect\.addEventListener\("change", syncDurationOptions\)/);
    const html = source('schedule-students-manage.html');
    assert.ok(html.includes('<label for="durationSelect">时长</label>'));
    assert.ok(html.includes('<option value="30">0.5小时</option>'));
    assert.equal(html.includes('时长(分钟)'), false);
});

test('学生管理页切换平台或课型：离开百分缔单词课时 2 小时重置为 1 小时，其他时长保留', () => {
    const file = 'schedule-students-manage.js';
    const durationSelect = {value: '60', innerHTML: '',
        querySelector(selector) { return this.innerHTML.includes(selector.match(/value="\d+"/)[0]) ? {} : null; }};
    const platformSelect = {value: 'baifendii'};
    const courseSelect = {value: '单词'};
    const sync = new Function('normalizePlatformId', 'durationSelect', 'platformSelect', 'courseSelect',
        `${extract(file, 'allowsTwoHours')}
         ${extract(file, 'buildDurationOptionsHtml')}
         ${extract(file, 'syncDurationOptions')}
         return syncDurationOptions;`)(id => id, durationSelect, platformSelect, courseSelect);
    sync();
    durationSelect.value = '120';
    sync();
    assert.equal(durationSelect.value, '120');
    courseSelect.value = '阅读';
    sync();
    assert.equal(durationSelect.value, '60', '改成阅读课后不能保留 2 小时');
    courseSelect.value = '单词';
    sync();
    durationSelect.value = '120';
    platformSelect.value = 'lixiaolaila';
    sync();
    assert.equal(durationSelect.value, '60');
    durationSelect.value = '30';
    sync();
    assert.equal(durationSelect.value, '30');
});

test('按日期读取排课时长：每周课与临时课同等对待，含按日覆盖，排除请假、停排和其他平台', async () => {
    const weekly = [
        {student: '复习', platform: 'baifendii', course: '单词', durationMinutes: 120, days: ['周四']},
        {student: '复习', platform: 'lixiaolaila', course: '单词', durationMinutes: 30, days: ['周四']},
        {student: '复习', platform: 'baifendii', course: '阅读', durationMinutes: 60, days: ['周四']},
        {student: '复习', platform: 'baifendii', course: '单词', durationMinutes: 60, days: ['周五']},
        {student: '复习', platform: 'baifendii', course: '单词', durationMinutes: 30, days: ['周四'], disabled: true}
    ];
    let extras = [];
    let cancelled = () => false;
    const resolve = new Function('loadScheduleEntries', 'getDayFromDateValue', 'loadExtraEntriesForDate', 'parseStorageObject',
        'resolveEntryByOverride', 'entryBelongsToCurrentPlatform', 'isCancelledEntry', 'getCurrentSchedulePlatformId',
        'normalizeSubmittedCourseType', 'toUniqueList', 'CANCELLATION_STORAGE_KEY', 'LESSON_OVERRIDE_STORAGE_KEY',
        `${extract('commonFunctions.js', 'isScheduledOn')}
         ${extract('commonFunctions.js', 'resolveScheduledDurationMinutes')};return resolveScheduledDurationMinutes`)(
        async () => weekly, () => '周四', () => extras, () => ({}), entry => entry,
        (entry, platform) => entry.platform === platform, entry => cancelled(entry), () => 'baifendii',
        () => '单词', list => [...new Set(list)], 'c', 'o');
    assert.equal(await resolve('复习', '2026-12-24', '词汇课'), 120, '停排的 30 分钟不参与');
    assert.equal(await resolve('无排课', '2026-12-24', '词汇课'), null);
    extras = [{student: '复习', platform: 'baifendii', course: '单词', durationMinutes: 60}];
    assert.equal(await resolve('复习', '2026-12-24', '词汇课'), null, '当天时长不唯一时不自动带出');
    cancelled = entry => entry.durationMinutes === 120;
    assert.equal(await resolve('复习', '2026-12-24', '词汇课'), 60, '请假的课不参与，临时课照常');

    const common = source('commonFunctions.js');
    const validator = extract('commonFunctions.js', 'validateBeforeClassFeedbackSubmit');
    const feedbackHours = extract('commonFunctions.js', 'resolveClassFeedbackDurationHours');
    for (const body of [validator, feedbackHours]) {
        assert.ok(body.includes('isScheduledOn(entry, weekDay)'), '校验与课时统计同样排除停排');
    }
    assert.equal(common.includes('export function resolveTrialDurationMinutes'), false, '体验课不再使用不看日期的旧逻辑');
    assert.equal(common.includes('export function resolveStudentDurationMinutes'), false, '正式课、阅读课不再使用不看日期的旧逻辑');
});

test('三页共用：按新课时间当天排课带出时长，带不出时恢复页面默认', async () => {
    const options = ['0.5', '1'];
    const elements = {
        userName: {value: '复习'},
        classDateTime: {value: '2026-12-24T19:00'},
        classDuration: {value: '1', querySelector: (selector) => (options.includes(selector.match(/value="([^"]+)"/)[1]) ? {} : null)}
    };
    let minutes = 30;
    const calls = [];
    const apply = new Function('document', 'resolveScheduledDurationMinutes', 'getDateValueFromDateTime',
        `${extract('commonFunctions.js', 'applyScheduledDurationToForm')};return applyScheduledDurationToForm`)(
        {getElementById: id => elements[id]},
        async (...args) => { calls.push(args); return minutes; }, value => value.slice(0, 10));
    await apply('阅读课', '1');
    assert.equal(elements.classDuration.value, '0.5');
    assert.deepEqual(calls[0], ['复习', '2026-12-24', '阅读课']);
    minutes = null;
    await apply('体验课', '0.5');
    assert.equal(elements.classDuration.value, '0.5', '当天没排课 → 页面默认（麦穗体验课 0.5）');
    await apply('阅读课', '1');
    assert.equal(elements.classDuration.value, '1', '当天没排课 → 页面默认 1 小时');
    minutes = 120;
    await apply('阅读课', '1');
    assert.equal(elements.classDuration.value, '1', '本页没有该时长选项时用默认');
    minutes = 30;
    elements.userName.value = '别人';
    const pending = apply('阅读课', '1');
    elements.userName.value = '复习';
    await pending;
    assert.equal(elements.classDuration.value, '1', '查询期间切换了学员则丢弃旧结果');
});

test('正式课、阅读课、体验课都接入共用带出逻辑，并在改新课时间时重新带出', () => {
    const formal = source('classFormal.js');
    assert.match(extract('classFormal.js', 'applyScheduledDuration'), /await applyScheduledDurationToForm\('词汇课', '1'\);\s*syncClassDurationOptions\(\);/);
    assert.match(formal, /reviewTime"\)\.value = formattedCurrentDate;\n    applyScheduledDuration\(\);/);
    assert.match(formal, /getElementById\("classDateTime"\)\?\.addEventListener\("change", applyScheduledDuration\)/);
    assert.equal(formal.includes('resolveStudentDurationMinutes'), false);

    const read = source('classRead.js');
    assert.match(read, /reviewTime"\)\.value = formattedCurrentDate;\n    applyScheduledDurationToForm\("阅读课", "1"\);/);
    assert.match(read, /getElementById\("classDateTime"\)\?\.addEventListener\("change", \(\) => applyScheduledDurationToForm\("阅读课", "1"\)\)/);
    assert.equal(read.includes('resolveStudentDurationMinutes'), false);

    const trial = source('classTrial.js');
    assert.match(extract('classTrial.js', 'syncTrialDurationForSelectedStudent'),
        /applyScheduledDurationToForm\("体验课", getDefaultTrialDurationHours\(getCurrentPlatformId\(\)\)\)/);
    assert.match(trial, /getElementById\("classDateTime"\)\?\.addEventListener\("change", syncTrialDurationForSelectedStudent\)/);
    assert.equal(trial.includes('resolveTrialDurationMinutes'), false);
});
