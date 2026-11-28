const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { test } = require('node:test');

const ROOT = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function loadMeetingConfig() {
    const window = {
        localStorage: { getItem: () => null },
        document: {
            getElementById: () => null,
            createElement: () => ({ appendChild() {} })
        }
    };
    window.window = window;
    vm.runInNewContext(read('meeting-config.js'), { window, console });
    return window.APP_MEETING_CONFIG;
}

const config = loadMeetingConfig();

assert.equal(
    typeof config.isSmartTrainingCabinRegularClassPlatform,
    'function',
    '应提供严格判断智练舱正课平台的方法'
);
assert.equal(config.isSmartTrainingCabinRegularClassPlatform('lixiaolaila'), true);
assert.equal(config.isSmartTrainingCabinRegularClassPlatform('baifendii'), false);
assert.equal(config.isSmartTrainingCabinRegularClassPlatform('maisuiyingyu'), false);
assert.equal(config.isSmartTrainingCabinRegularClassPlatform('unknown'), false);
assert.equal(config.isSmartTrainingCabinRegularClassPlatform(''), false);

const files = {
    formal: read('classFormal.js'),
    reading: read('classRead.js'),
    trial: read('classTrial.js'),
    schedule: read('schedule.html')
};

for (const [name, content] of Object.entries(files)) {
    if (name === 'schedule') continue;
    assert(
        content.includes('isSmartTrainingCabinRegularClassPlatform'),
        `${name} 通知入口应接入智练舱正课平台判断`
    );
}

assert(
    files.schedule.includes('可以正常上课请回复“确认”；无法参加请回复“请假/调课”'),
    '排课页主模板应要求明确回复是否上课'
);

const scheduleMessageStart = files.schedule.indexOf('function buildScheduleNotificationMessage(');
const scheduleMessageEnd = files.schedule.indexOf('\n    function getMondayOfWeek(', scheduleMessageStart);
const scheduleMessageSource = files.schedule.slice(scheduleMessageStart, scheduleMessageEnd);
assert(scheduleMessageSource.includes('准备好摄像头和一杯水'), '非 LXLL 排课通知应保持原文不变');

for (const content of Object.values(files)) {
    assert(
        content.includes('getCurrentTencentMeetingTag') || content.includes('getMeetingTagForEntry'),
        '非 LXLL 平台应保留原腾讯会议通知路径'
    );
}

console.log('test-lxll-smart-cabin-notification passed');

function loadSchedule(meetingConfig = config, storage = new Map(), storageError = false) {
    const notices = [];
    const context = vm.createContext({
        window: { APP_MEETING_CONFIG: meetingConfig },
        console: { warn() {} },
        localStorage: {
            getItem(key) {
                if (storageError) throw new Error('storage unavailable');
                return storage.get(key) ?? null;
            },
            setItem(key, value) {
                if (storageError) throw new Error('storage unavailable');
                storage.set(key, value);
            }
        },
        showToast: (message) => notices.push(message),
        resolveCourse: (entry) => entry.course,
        resolveDurationMinutes: (entry) => entry.durationMinutes,
        normalizeClockInput: (clock) => clock
    });
    const constantsStart = files.schedule.indexOf('    const WEEK_DAYS =');
    const constantsEnd = files.schedule.indexOf('    function getConfig()');
    vm.runInContext(files.schedule.slice(constantsStart, constantsEnd), context);
    for (const name of [
        'normalizePlatformId', 'resolveEntryPlatform', 'getEntryId', 'getMeetingTagForEntry',
        'toHoursText', 'getScheduleEntryModeKey', 'getScheduleEntryMode', 'setScheduleEntryMode',
        'buildScheduleNotificationMessage'
    ]) {
        const start = files.schedule.indexOf(`    function ${name}(`);
        if (start < 0) continue;
        const end = files.schedule.indexOf('\n    function ', start + 1);
        vm.runInContext(files.schedule.slice(start, end), context);
    }
    return { context, notices };
}

const lxllEntry = {
    id: 'regular-reading', student: '示例学员', platform: 'lixiaolaila',
    course: '阅读', durationMinutes: 60, time: '10:00'
};
const expectedHeader = '【2026-11-28（周六）10:00】\n亲爱的 ✨ 示例学员 家长您好！\n' +
    '🔤 课程：《阅读》｜⏰ 预计时长：1小时\n';
const expectedFooter = '🔔 如需调课或取消，请至少提前4小时联系学员服务中心，否则仍会消耗课时。\n' +
    '💬 请看到消息后回复上课安排：可以正常上课请回复“确认”；无法参加请回复“请假/调课”。';

test('LXLL defaults to the regular Tencent room, never the review room', () => {
    const { context } = loadSchedule();
    const text = context.buildScheduleNotificationMessage(lxllEntry, '2026-11-28', '10:00');
    assert.equal(text, expectedHeader + '🚪 上课入口：请准时进入腾讯会议室。\n' +
        '📞 #腾讯会议：' + config.getMeetingIdByPlatform('lixiaolaila') + '\n' + expectedFooter);
    assert(!text.includes(config.getAntiForgettingMeetingIdByPlatform('lixiaolaila')));
});

test('LXLL cabin selection only changes the entrance for all regular course types', () => {
    const { context } = loadSchedule();
    for (const course of ['单词', '阅读', '体验']) {
        const text = context.buildScheduleNotificationMessage(
            { ...lxllEntry, course }, '2026-11-28', '10:00', 'cabin'
        );
        assert.equal(text, expectedHeader.replace('《阅读》', `《${course}》`) +
            '🚪 上课入口：请准时进入【智练舱】上课。\n' + expectedFooter);
    }
});

test('entry choices survive reload, share recurring entries, and remain isolated', () => {
    const storage = new Map();
    const { context } = loadSchedule(config, storage);
    assert.equal(typeof context.setScheduleEntryMode, 'function', '应提供条目入口记忆');
    assert.equal(context.getScheduleEntryMode(lxllEntry), 'tencent');
    context.setScheduleEntryMode(lxllEntry, 'cabin');
    const reloaded = loadSchedule(config, storage).context;
    assert.equal(reloaded.getScheduleEntryMode({ ...lxllEntry }), 'cabin');
    assert.equal(reloaded.getScheduleEntryMode({ ...lxllEntry, id: 'new-entry' }), 'tencent');
    assert.equal(reloaded.getScheduleEntryMode({ ...lxllEntry, platform: 'baifendii' }), 'tencent');
    reloaded.setScheduleEntryMode(lxllEntry, 'tencent');
    assert.equal(loadSchedule(config, storage).context.getScheduleEntryMode(lxllEntry), 'tencent');
});

test('unavailable storage warns and keeps the visible choice for this session', () => {
    const { context, notices } = loadSchedule(config, new Map(), true);
    assert.equal(typeof context.setScheduleEntryMode, 'function', '应处理入口记忆失败');
    assert.equal(context.getScheduleEntryMode(lxllEntry), 'tencent');
    assert(notices.some((message) => message.includes('读取')));
    context.setScheduleEntryMode(lxllEntry, 'cabin');
    assert.equal(context.getScheduleEntryMode(lxllEntry), 'cabin');
    assert(notices.some((message) => message.includes('未保存')));
});

test('missing regular room and invalid choices cannot generate a misleading notice', () => {
    const { context } = loadSchedule({ ...config, getMeetingIdByPlatform: () => '' });
    assert.throws(
        () => context.buildScheduleNotificationMessage(lxllEntry, '2026-11-28', '10:00'),
        /正课会议号/
    );
    assert.throws(
        () => context.buildScheduleNotificationMessage(lxllEntry, '2026-11-28', '10:00', 'invalid'),
        /上课入口/
    );
    assert(context.buildScheduleNotificationMessage(lxllEntry, '2026-11-28', '10:00', 'cabin').includes('智练舱'));
});

test('unavailable meeting configuration cannot fall back to a hardcoded room', () => {
    const { context } = loadSchedule(null);
    assert.throws(
        () => context.buildScheduleNotificationMessage(lxllEntry, '2026-11-28', '10:00'),
        /正课会议号/
    );
});

test('other platforms retain their original notice even when passed a cabin choice', () => {
    const { context } = loadSchedule();
    for (const platform of ['baifendii', 'maisuiyingyu']) {
        const entry = { ...lxllEntry, platform };
        const text = context.buildScheduleNotificationMessage(entry, '2026-11-28', '10:00', 'cabin');
        assert(text.includes('准备好摄像头和一杯水'));
        assert(text.endsWith('📞 ' + config.getTencentMeetingTagByPlatform(platform)));
        assert(!text.includes('智练舱'));
    }
});

test('selector is LXLL-only, compact, accessible and grouped with the send button', () => {
    const render = files.schedule.slice(
        files.schedule.indexOf('    function renderDayEntries('),
        files.schedule.indexOf('    function renderToday(')
    );
    assert.match(render, /resolveEntryPlatform\(item\) === "lixiaolaila"/);
    assert.match(render, /entryModeSelect\.disabled = disabled/);
    assert.match(render, /entryModeSelect\.setAttribute\("aria-label", "上课入口"\)/);
    assert.match(render, /entryModeSelect\.title = "上课入口"/);
    assert.match(render, /setScheduleEntryMode\(item, entryModeSelect\.value\)/);
    assert.match(render, /noticeGroup\.append\(entryModeSelect, notifyButton\)/);
    const optionsSource = render.match(/for \(const \[value, label\] of (\[\[.*?\]\])\)/);
    assert(optionsSource, '入口选项应存在');
    const options = JSON.parse(optionsSource[1]);
    assert(options.every(([, label]) => [...label].length <= 3), '入口选项文字不得超过 3 字');
    const selectorWidth = files.schedule.match(/\.inline-entry-mode-select\s*\{[^}]*width:\s*(\d+)px/);
    assert(selectorWidth && Number(selectorWidth[1]) <= 60, '入口选择框应缩窄到不超过 60px');
    const selectorStyle = files.schedule.match(/\.inline-entry-mode-select\s*\{([^}]*width:[^}]*)\}/)[1];
    assert.match(selectorStyle, /appearance:\s*none/, '移除原生箭头预留的不可控间距');
    assert.match(selectorStyle, /background-image:/, '压缩间距后仍应保留下拉箭头');
    assert.match(files.schedule, /\.action-group\.has-entry-mode\s*\{[^}]*flex-wrap:\s*wrap/);
});