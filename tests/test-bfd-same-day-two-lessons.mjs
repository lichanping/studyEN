import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';

const source = (filename) => fs.readFileSync(new URL(`../${filename}`, import.meta.url), 'utf8');
const extract = (filename, name) => {
    const match = source(filename).match(new RegExp(`^([ \\t]*)(?:export )?(function ${name}\\([\\s\\S]*?\\n\\1})`, 'm'));
    assert.ok(match, `${filename} 应定义 ${name}`);
    return match[2];
};

test('正式课时长下拉默认隐藏「2小时（同日2节）」', () => {
    assert.match(source('index.html'), /<option value="2" hidden disabled>2小时（同日2节）<\/option>/);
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
