import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';

const source = (filename) => fs.readFileSync(new URL(`../${filename}`, import.meta.url), 'utf8');
const extract = (filename, name) => {
    const match = source(filename).match(new RegExp(`(?:export )?(function ${name}\\([\\s\\S]*?\\n})`));
    assert.ok(match, `${filename} 应定义 ${name}`);
    return match[1];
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
