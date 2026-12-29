import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';

const source = (filename) => fs.readFileSync(new URL(`../${filename}`, import.meta.url), 'utf8');
const board = await import('../anti-forgetting-daily-board.mjs');

const LX = [1, 2, 3, 6, 9, 12, 15, 17, 19, 21];
const BFD = [1, 2, 3, 5, 7, 9, 12, 14, 17, 21];
const ALIAS = { 小明哥: '小明' };
const normalizeName = (name) => ALIAS[String(name || '').trim()] || String(name || '').trim();

test('复习规则：百分缔正课用自己的天数，其他平台和未知平台按李校，体验课默认 1/2/3', () => {
    const rules = board.resolveReviewRules(null);
    assert.deepEqual(board.getReviewOffsets(rules, 'lixiaolaila', 'regular'), LX);
    assert.deepEqual(board.getReviewOffsets(rules, 'baifendii', 'regular'), BFD);
    assert.deepEqual(board.getReviewOffsets(rules, 'maisuiyingyu', 'regular'), LX);
    assert.deepEqual(board.getReviewOffsets(rules, 'zhixiaoyi', 'regular'), LX);
    assert.deepEqual(board.getReviewOffsets(rules, 'new-platform', 'regular'), LX);
    for (const platform of board.PLATFORM_ORDER) {
        assert.deepEqual(board.getReviewOffsets(rules, platform, 'trial'), [1, 2, 3]);
    }
});

test('复习规则：保存的字典覆盖默认值，缺失或非法的格子回退默认', () => {
    const rules = board.resolveReviewRules({
        baifendii: { trial: [1, 4] },
        maisuiyingyu: { regular: 'bad', trial: [2] },
        zhixiaoyi: 'bad'
    });
    assert.deepEqual(rules.baifendii, { regular: BFD, trial: [1, 4] });
    assert.deepEqual(rules.maisuiyingyu, { regular: LX, trial: [2] });
    assert.deepEqual(rules.zhixiaoyi, { regular: LX, trial: [1, 2, 3] });
});

test('复习天数输入：支持中英文逗号和空格，去重排序；空白表示不复习；非法输入报错', () => {
    assert.deepEqual(board.parseReviewOffsets('3, 1，6 ,3'), { offsets: [1, 3, 6], error: '' });
    assert.deepEqual(board.parseReviewOffsets('  '), { offsets: [], error: '' });
    assert.ok(board.parseReviewOffsets('1,a').error);
    assert.ok(board.parseReviewOffsets('0,2').error);
    assert.ok(board.parseReviewOffsets('1.5').error);
    assert.equal(board.formatReviewOffsets([1, 2, 3]), '1,2,3');
});

test('监测名单：全平台全课型，正常+停排，排除隐藏学生，同名同平台合并，手动调整生效', () => {
    const entries = [
        { student: '小明', platform: 'lixiaolaila', course: '单词', disabled: false },
        { student: '小明哥', platform: 'lixiaolaila', course: '阅读', disabled: true },
        { student: '小红', platform: 'baifendii', course: '单词', disabled: false },
        { student: '小美', platform: 'baifendii', course: '单词', disabled: true },
        { student: '小林', platform: 'maisuiyingyu', course: '体验', disabled: false },
        { student: '小周', platform: 'zhixiaoyi', course: '阅读', disabled: false },
        { student: '小旧', platform: 'lixiaolaila', course: '单词', disabled: true },
        { student: '小吴', platform: 'lixiaolaila', course: '单词', disabled: false },
        { student: '小默', course: '单词' }
    ];
    const students = board.collectMonitoredStudents(entries, {
        normalizeName,
        isExcluded: (name) => name === '小旧',
        overrides: {
            removed: [{ name: '小吴', platform: 'lixiaolaila' }],
            added: [{ name: '小王', platform: 'baifendii' }, { name: '小红', platform: 'baifendii' }]
        }
    });
    const simplified = students.map(({ name, platform, stopped, manual }) => [name, platform, stopped, manual]);
    assert.deepEqual(simplified, [
        ['小明', 'lixiaolaila', false, false],
        ['小红', 'baifendii', false, false],
        ['小美', 'baifendii', true, false],
        ['小林', 'maisuiyingyu', false, false],
        ['小周', 'zhixiaoyi', false, false],
        ['小默', 'lixiaolaila', false, false],
        ['小王', 'baifendii', false, true]
    ]);
});

test('名单手动调整：移出自动学员记入已移出；移出手动学员直接删除；恢复与再次添加互相抵消', () => {
    let overrides = board.removeMonitoredStudent({}, { name: '小吴', platform: 'lixiaolaila', manual: false });
    assert.deepEqual(overrides, { added: [], removed: [{ name: '小吴', platform: 'lixiaolaila' }] });
    overrides = board.addManualStudent(overrides, { name: '小王', platform: 'baifendii' });
    overrides = board.removeMonitoredStudent(overrides, { name: '小王', platform: 'baifendii', manual: true });
    assert.deepEqual(overrides.added, []);
    overrides = board.addManualStudent(overrides, { name: '小吴', platform: 'lixiaolaila' });
    assert.deepEqual(overrides, { added: [], removed: [] });
    overrides = board.removeMonitoredStudent(overrides, { name: '小吴', platform: 'lixiaolaila', manual: false });
    overrides = board.restoreMonitoredStudent(overrides, { name: '小吴', platform: 'lixiaolaila' });
    assert.deepEqual(overrides.removed, []);
});

test('命中计算：按记录平台和课型查规则，阅读算正课，体验课单独 3 次，其他平台记录不计', () => {
    const rules = board.resolveReviewRules(null);
    const lxStats = {
        '2026-12-09': { platform: 'lixiaolaila', type: '词汇课' },
        '2026-12-18': { platform: 'lixiaolaila', type: '阅读完型语法课' },
        '2026-12-21': { type: '词汇课' },
        '2026-12-17': { platform: 'baifendii', type: '词汇课' },
        '2026-12-20': { platform: 'lixiaolaila', type: '体验课' },
        '2026-12-10_old': { platform: 'lixiaolaila', type: '词汇课', date: '2026-12-12' },
        bad: { platform: 'lixiaolaila', type: '词汇课' }
    };
    const lxHits = board.findReviewHits(lxStats, { date: '2026-12-24', platformId: 'lixiaolaila', rules });
    assert.deepEqual(lxHits.map((hit) => board.formatReviewHit(hit)), [
        '12-09 正课 第7次(+15)',
        '12-12 正课 第6次(+12)',
        '12-18 正课 第4次(+6)',
        '12-21 正课 第3次(+3)'
    ]);

    const bfdStats = {
        '2026-12-17': { platform: 'baifendii', type: '词汇课', duration: 2 },
        '2026-12-22': { platform: 'baifendii', type: '体验课' },
        '2026-12-21': { platform: 'baifendii', type: '体验课' }
    };
    const bfdHits = board.findReviewHits(bfdStats, { date: '2026-12-24', platformId: 'baifendii', rules });
    assert.deepEqual(bfdHits.map((hit) => board.formatReviewHit(hit)), [
        '12-17 正课 第5次(+7)',
        '12-21 体验课 第3次(+3)',
        '12-22 体验课 第2次(+2)'
    ]);

    const customRules = board.resolveReviewRules({ baifendii: { trial: [] } });
    assert.equal(board.findReviewHits(bfdStats, { date: '2026-12-24', platformId: 'baifendii', rules: customRules }).length, 1);
});

test('今日名单：按平台分组排序，组内有复习在前；册数=命中的上课日期数；统计人数和总册数', () => {
    const entries = [
        { student: '小周', platform: 'zhixiaoyi', course: '阅读' },
        { student: '小刚', platform: 'baifendii', course: '单词' },
        { student: '小李', platform: 'lixiaolaila', course: '单词' },
        { student: '小红', platform: 'baifendii', course: '单词' },
        { student: '小明', platform: 'lixiaolaila', course: '单词' },
        { student: '小林', platform: 'maisuiyingyu', course: '体验' }
    ];
    const statsByKey = {
        '小明|lixiaolaila': { '2026-12-21': { platform: 'lixiaolaila', type: '词汇课' }, '2026-12-18': { platform: 'lixiaolaila', type: '词汇课' } },
        '小红|baifendii': { '2026-12-22': { platform: 'baifendii', type: '词汇课' } },
        '小林|maisuiyingyu': { '2026-12-22': { platform: 'maisuiyingyu', type: '体验课' } },
        '小周|zhixiaoyi': { '2026-12-21': { platform: 'zhixiaoyi', type: '阅读完型语法课' } }
    };
    const calls = [];
    const { rows, summary } = board.buildDailyReview({
        entries,
        date: '2026-12-24',
        rules: board.resolveReviewRules(null),
        normalizeName,
        getClassStats: (name, platform) => {
            calls.push(`${name}|${platform}`);
            return statsByKey[`${name}|${platform}`] || {};
        }
    });
    assert.deepEqual(rows.map((row) => [row.name, row.platform, row.bookCount]), [
        ['小明', 'lixiaolaila', 2],
        ['小李', 'lixiaolaila', 0],
        ['小红', 'baifendii', 1],
        ['小刚', 'baifendii', 0],
        ['小林', 'maisuiyingyu', 1],
        ['小周', 'zhixiaoyi', 1]
    ]);
    assert.ok(calls.includes('小周|zhixiaoyi'));
    assert.deepEqual(summary, { total: 6, reviewStudents: 4, books: 5, noReviewStudents: 2, platformOnlyStudents: [] });
});

test('看板排序：同一平台按预设时间升序，未设置时间排最后，其他平台仍保持分组', () => {
    const rows = [
        { key: '小红|baifendii', name: '小红', platform: 'baifendii' },
        { key: '小明|lixiaolaila', name: '小明', platform: 'lixiaolaila' },
        { key: '小周|baifendii', name: '小周', platform: 'baifendii' },
        { key: '小蓝|baifendii', name: '小蓝', platform: 'baifendii' },
        { key: '小紫|baifendii', name: '小紫', platform: 'baifendii' }
    ];
    const presets = {
        '小红|baifendii': '22:00',
        '小蓝|baifendii': '21:30',
        '小紫|baifendii': '22:00'
    };

    const sorted = board.sortRowsByPresetTime(rows, presets);

    assert.deepEqual(sorted.map((row) => row.name), ['小明', '小蓝', '小红', '小紫', '小周']);
    assert.deepEqual(rows.map((row) => row.name), ['小红', '小明', '小周', '小蓝', '小紫'], '不应修改原名单顺序');
});

test('看板：修改预设时间后立即重排，不移走正在编辑的行；重新挂载仍使用保存的时间', async () => {
    const { mountDailyReviewBoard } = await import('../anti-forgetting-daily-board-ui.mjs');
    const storage = new Map([[board.PRESET_TIMES_STORAGE_KEY, JSON.stringify({
        'A|baifendii': '22:00', 'B|baifendii': '22:30', 'C|baifendii': '23:00'
    })]]);
    let change;
    let rows;
    const movedRows = [];
    const tbody = {
        insertBefore(row, next) {
            movedRows.push(row);
            rows.splice(rows.indexOf(row), 1);
            rows.splice(next ? rows.indexOf(next) : rows.length, 0, row);
        }
    };
    const element = () => ({ addEventListener() {}, classList: { toggle() {} } });
    const table = {
        ...element(),
        set innerHTML(html) {
            rows = Array.from(html.matchAll(/<tr class="[^"]*" data-key="([^"]+)"/g), ([, key]) => ({
                dataset: { key },
                classList: { contains: () => false, toggle() {} },
                parentElement: tbody,
                querySelector: () => ({}),
                get nextElementSibling() { return rows[rows.indexOf(this) + 1] ?? null; }
            }));
        },
        querySelectorAll: () => rows,
        querySelector: () => null
    };
    const elements = {
        dailyReviewBoard: { ...element(), addEventListener(type, handler) { if (type === 'change') change = handler; } },
        dailyReviewTable: table,
        dailyReviewSummary: {},
        dailyReviewPlatformStatus: element(),
        dailyReviewListEditor: { hidden: true }
    };
    const options = {
        document: { getElementById: (id) => elements[id] },
        storage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        getEntries: () => ['A', 'B', 'C'].map((student) => ({ student, platform: 'baifendii', course: '单词' })),
        meetingConfig: { studentDataKey: (key) => key, getAntiForgettingMeetingIdByPlatform: () => '100' },
        aliasApi: null, copyText: null, showCopied: null, showToast: null, fetchImpl: null,
        today: () => '2026-12-29'
    };
    const previousWindow = globalThis.window;
    globalThis.window = { addEventListener() {}, dispatchEvent() {} };
    try {
        mountDailyReviewBoard(options);
        const edited = rows[2];
        const input = { ...element(), value: '21:30', dataset: edited.dataset, closest: () => edited };
        change({ target: { closest: () => input } });
        const expected = ['C|baifendii', 'A|baifendii', 'B|baifendii'];
        assert.deepEqual(rows.map((row) => row.dataset.key), expected, '不用点击刷新就应按新时间排序');
        assert.equal(rows[0], edited);
        assert.ok(!movedRows.includes(edited), '应保留原输入节点及焦点');

        mountDailyReviewBoard(options);
        assert.deepEqual(rows.map((row) => row.dataset.key), expected);
    } finally {
        if (previousWindow === undefined) delete globalThis.window;
        else globalThis.window = previousWindow;
    }
});

test('会议通知文案：复用排课页抗遗忘通知内容，会议号由调用方按平台传入', () => {
    const message = board.buildReviewNoticeMessage('19:30', '#腾讯会议：684-1587-8369');
    assert.equal(message, '【抗遗忘温馨提醒-19:30】\n' +
        '👍 #腾讯会议：684-1587-8369\n' +
        '⏰ 请准时参加会议，如有特殊情况无法参加，请提前告知！\n' +
        '🔔 若未按约定时间参加复习，请自主复习并打卡至学习群📱\n' +
        '🔒 仅在当天有收到提醒通知才需入会。\n' +
        '📢 请在抗遗忘时及时反馈是否需要取消下次安排的正课，以便妥善安排教学计划，老师为你骄傲🌹');
    assert.equal(board.addMinutesToClock('23:58', 5), '00:03');
});

test('无复习文案：抽成共用函数，原「今日无复习」按钮与新面板文案一致', () => {
    const common = source('commonFunctions.js');
    const fn = common.match(/export (function buildNoReviewReminderMessage\(\) \{[\s\S]*?\n\})/);
    assert.ok(fn, 'commonFunctions.js 应导出 buildNoReviewReminderMessage');
    const build = new Function(`${fn[1]}; return buildNoReviewReminderMessage;`)();
    assert.equal(build(), '尊敬的家长，您好！\n\n今天咱们没有特定的抗遗忘学习安排，正好利用这段时间把之前学过的内容拿出来复习复习，加深印象～ 🌟');
    const handler = common.match(/export function handleReviewLateReminderClick\(\) \{[\s\S]*?\n\}/)[0];
    assert.ok(handler.includes('buildNoReviewReminderMessage()'));
});

test('排课页：今日抗遗忘面板只保留标题行（含复习时长），删除不分平台的提醒时间和抗遗忘通知按钮', () => {
    const html = source('schedule.html');
    const panelStart = html.indexOf('id="dailyReviewBoard"');
    assert.ok(panelStart > 0, '应有 #dailyReviewBoard 面板');
    const panelEnd = html.indexOf('</section>', panelStart);
    const panel = html.slice(panelStart, panelEnd);
    for (const id of ['dailyReviewRulesButton', 'dailyReviewEditListButton', 'dailyReviewRefreshButton',
        'dailyReviewPlatformStatus', 'dailyReviewTable', 'dailyReviewDuration']) {
        assert.ok(panel.includes(`id="${id}"`), `面板内应包含 #${id}`);
    }
    const head = panel.slice(panel.indexOf('daily-review-head'), panel.indexOf('</div>', panel.indexOf('daily-review-head')));
    assert.ok(head.includes('id="dailyReviewDuration"'), '复习时长应在标题行');
    for (const id of ['antiForgettingStartTime', 'antiForgettingNotifyButton']) {
        assert.ok(!html.includes(id), `#${id} 应删除`);
    }
    assert.ok(!html.includes('buildAntiForgettingNoticeMessage'), '旧抗遗忘通知处理逻辑应删除');
    const quotaStart = html.indexOf('课时余额检查');
    const quotaPanel = html.slice(quotaStart, html.indexOf('</section>', quotaStart));
    for (const id of ['salaryPeriodType', 'generateScheduleSalaryButton', 'viewTotalHoursButton', 'platformSelect', 'setupLxLoginButton']) {
        assert.ok(quotaPanel.includes(`id="${id}"`), `课时余额检查面板应保留 #${id}`);
    }
    assert.match(html, /import \{[^}]*mountDailyReviewBoard[^}]*\} from '\.\/anti-forgetting-daily-board-ui\.mjs\?v=[\w-]+'/);
    const ui = source('anti-forgetting-daily-board-ui.mjs');
    assert.ok(!ui.includes('antiForgettingStartTime'), '看板不再读取提醒时间');
    assert.match(ui, /data-action="preset-time"/, '表格应有预设时间输入');
});

test('预设时间：只接受 HH:mm（00:00–23:59），按「学员|平台」保存，清空即删除，不改原对象', () => {
    assert.equal(board.PRESET_TIMES_STORAGE_KEY, 'anti-forgetting-preset-times-v1');
    assert.equal(board.normalizePresetClock('21:30'), '21:30');
    assert.equal(board.normalizePresetClock(' 09:05 '), '09:05');
    for (const bad of [null, undefined, '', '9:30', '24:00', '12:60', 'abc', '2026-12-26T21:30']) {
        assert.equal(board.normalizePresetClock(bad), '', `非法值 ${bad} 应视为未设置`);
    }
    const original = { '何浩然|lixiaolaila': '19:30' };
    const next = board.setPresetTime(original, '李启晨|baifendii', '21:30');
    assert.deepEqual(next, { '何浩然|lixiaolaila': '19:30', '李启晨|baifendii': '21:30' });
    assert.deepEqual(original, { '何浩然|lixiaolaila': '19:30' });
    assert.deepEqual(board.setPresetTime(next, '何浩然|lixiaolaila', ''), { '李启晨|baifendii': '21:30' });
    assert.deepEqual(board.setPresetTime(null, 'a|b', 'bad'), {});
});

test('行操作按钮：有复习用预设复制会议通知，没预设置灰「先填预设」；无复习不需要预设', () => {
    const resolve = (overrides) => board.resolveReviewRowAction({
        hasReview: true, preset: '21:30', meetingConfigured: true, copiedClock: '', noReviewCopied: false, ...overrides
    });
    assert.deepEqual(resolve(), { action: 'copy-notice', label: '复制会议通知', disabled: false, done: false });
    assert.deepEqual(resolve({ copiedClock: '21:30' }), { action: 'copy-notice', label: '已复制 ✓ 21:30', disabled: false, done: true });
    assert.deepEqual(resolve({ preset: '' }), { action: 'copy-notice', label: '先填预设', disabled: true, done: false });
    assert.deepEqual(resolve({ preset: '', copiedClock: '20:00' }), { action: 'copy-notice', label: '已复制 ✓ 20:00', disabled: true, done: true });
    assert.deepEqual(resolve({ meetingConfigured: false }), { action: 'meeting-missing', label: '⚠️ 会议号未配置', disabled: true, done: false });
    assert.deepEqual(resolve({ hasReview: false, preset: '' }), { action: 'copy-no-review', label: '复制无复习', disabled: false, done: false });
    assert.deepEqual(resolve({ hasReview: false, noReviewCopied: true }), { action: 'copy-no-review', label: '已复制 ✓', disabled: false, done: true });
});

const ts = (year, month, day) => new Date(year, month - 1, day).getTime();
const lxllPayload = {
    data: [
        { time: ts(2026, 12, 24), students: [{ studentName: '何浩然', antiForgets: [{ trainTime: ts(2026, 12, 23) }] }] },
        {
            time: ts(2026, 12, 25),
            students: [
                { studentName: '何浩然', antiForgets: [{ trainTime: ts(2026, 12, 19) }, { trainTime: ts(2026, 12, 10), materialName: 'A' }, { trainTime: ts(2026, 12, 10), materialName: 'B' }] },
                { studentName: '小明哥', antiForgets: [{ trainTime: ts(2026, 12, 22) }] },
                { studentName: '空学员', antiForgets: [] }
            ]
        }
    ]
};

const item = (reviewDate, trainingDate, materialName = '') => ({ reviewDate, trainingDate, materialName });
const parsedPayload = {
    何浩然: [item('2026-12-24', '2026-12-23'), item('2026-12-25', '2026-12-10', 'A、B'), item('2026-12-25', '2026-12-19')],
    小明: [item('2026-12-25', '2026-12-22')]
};

test('李校平台数据：按学员（含别名）整理全部排期，同日同课合并教材名；结构不对返回 null', () => {
    assert.deepEqual(Object.fromEntries(board.parseLxllAntiForgetList(lxllPayload, { normalizeName })), parsedPayload);
    assert.equal(board.parseLxllAntiForgetList({ data: [] }, { normalizeName }).size, 0);
    assert.equal(board.parseLxllAntiForgetList({ data: { list: [] } }, { normalizeName }), null);
    assert.equal(board.parseLxllAntiForgetList(null, { normalizeName }), null);
});

const mixedEntries = [
    { student: '何浩然', platform: 'lixiaolaila', course: '单词' },
    { student: '胡贝妮', platform: 'lixiaolaila', course: '阅读' },
    { student: '小明', platform: 'lixiaolaila', course: '单词' },
    { student: '杨开迪', platform: 'baifendii', course: '单词' }
];
const mixedStats = {
    '何浩然|lixiaolaila': { '2026-12-20': { platform: 'lixiaolaila', type: '词汇课' } },
    '胡贝妮|lixiaolaila': Object.fromEntries(['2026-12-06', '2026-12-13', '2026-12-19'].map((day) => [day, { platform: 'lixiaolaila', type: '阅读完型语法课' }])),
    '小明|lixiaolaila': { '2026-12-22': { platform: 'lixiaolaila', type: '词汇课' } },
    '杨开迪|baifendii': { '2026-12-20': { platform: 'baifendii', type: '词汇课' } }
};
const describeRows = (rows) => rows.map((row) => [row.name, row.bookCount, row.hits.map((hit) => [
    board.formatReviewHit(hit), hit.source, hit.counted, hit.platformReason || '', hit.materialName || '', hit.nextPlatformDate || ''
].join('|'))]);
const buildMixed = (platformReviews, overrides) => board.buildDailyReview({
    entries: mixedEntries,
    overrides,
    date: '2026-12-25',
    rules: board.resolveReviewRules(null),
    normalizeName,
    getClassStats: (name, platform) => mixedStats[`${name}|${platform}`] || {},
    platformReviews
});

test('李校已登录：以平台为准；平台独有分他人课/平台加排并带教材名；本地独有不计入并提示平台下次；其他平台不受影响', () => {
    const schedule = new Map([
        ['何浩然', [item('2026-12-25', '2026-12-10', '小学考纲词库（新版）'), item('2026-12-25', '2026-12-20')]],
        ['小明', [item('2026-12-25', '2026-12-22', 'K1')]],
        ['胡贝妮', [item('2026-12-27', '2026-12-19')]],
        ['平台外', [item('2026-12-25', '2026-12-24')]],
        ['已移出', [item('2026-12-25', '2026-12-23')]],
        ['明天外', [item('2026-12-26', '2026-12-24')]]
    ]);
    const { rows, summary } = buildMixed(
        { lixiaolaila: { status: 'ok', schedule } },
        { removed: [{ name: '已移出', platform: 'lixiaolaila' }] }
    );
    assert.deepEqual(describeRows(rows), [
        ['何浩然', 2, ['12-10 第7次(+15)|platform|true|other-teacher|小学考纲词库（新版）|', '12-20 正课 (+5)|platform|true|extra||']],
        ['小明', 1, ['12-22 正课 第3次(+3)|both|true||K1|']],
        ['胡贝妮', 0, ['12-06 正课 第9次(+19)|local|false|||', '12-13 正课 第6次(+12)|local|false|||', '12-19 正课 第4次(+6)|local|false|||2026-12-27']],
        ['杨开迪', 1, ['12-20 正课 第4次(+5)|local|true|||']]
    ]);
    assert.deepEqual(summary, { total: 4, reviewStudents: 3, books: 4, noReviewStudents: 1, platformOnlyStudents: ['平台外'] });
});

test('李校未登录或查询失败：李校学员按本地记录计算，与原逻辑一致', () => {
    for (const platformReviews of [undefined, { lixiaolaila: { status: 'not-logged-in' } }, { lixiaolaila: { status: 'error', message: 'x' } }]) {
        const { rows, summary } = buildMixed(platformReviews);
        assert.deepEqual(rows.map((row) => [row.name, row.bookCount]), [['胡贝妮', 3], ['小明', 1], ['何浩然', 0], ['杨开迪', 1]]);
        assert.ok(rows.every((row) => row.hits.every((hit) => hit.source === 'local' && hit.counted)));
        assert.deepEqual(summary.platformOnlyStudents, []);
    }
});

test('拉取李校平台：无 token 不发请求；成功解析；登录失效、接口失败、结构异常都返回错误状态', async () => {
    const { fetchLxllPlatformReviews } = await import('../anti-forgetting-daily-board-ui.mjs');
    const storage = (token) => ({ getItem: (key) => ({ 'x-token-c': token, 'x-user-id': 'u1' })[key] ?? null });
    const calls = [];
    const respond = (status, body) => async (url, init) => {
        calls.push([url, JSON.parse(init.body)]);
        return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    };
    const load = (token, fetchImpl) => fetchLxllPlatformReviews({ storage: storage(token), fetchImpl, normalizeName });

    assert.deepEqual(await load('', respond(200, lxllPayload)), { status: 'not-logged-in' });
    assert.equal(calls.length, 0);

    const ok = await load('t1', respond(200, lxllPayload));
    assert.equal(ok.status, 'ok');
    assert.deepEqual(Object.fromEntries(ok.schedule), parsedPayload);
    assert.deepEqual(calls[0], ['/.netlify/functions/schedule-board', { token: 't1', userId: 'u1', xUa: 'ct=2&v=5.0.96', mode: 'anti-forgetting-list' }]);

    assert.deepEqual(await load('t1', respond(502, { status: 401 })), { status: 'error', message: '登录已失效' });
    assert.deepEqual(await load('t1', respond(500, {})), { status: 'error', message: '接口异常（HTTP 500）' });
    assert.deepEqual(await load('t1', respond(200, { data: { x: 1 } })), { status: 'error', message: '返回数据格式异常' });
    assert.deepEqual(await load('t1', async () => { throw new Error('offline'); }), { status: 'error', message: '网络异常' });
});

test('复习时长：默认 5 分钟，只接受 1–180 的整数', () => {
    assert.equal(board.DEFAULT_REVIEW_DURATION, 5);
    assert.equal(board.normalizeReviewDuration('10'), 10);
    for (const bad of [null, '', '0', '-3', '2.5', 'abc', '181']) {
        assert.equal(board.normalizeReviewDuration(bad), 5, `非法值 ${bad} 应回退 5`);
    }
});

test('日程记录：同学员同日覆盖、按时间排序、移除、只保留近 7 天', () => {
    const rec = (key, clock, books = 1) => ({ key, name: key.split('|')[0], platform: key.split('|')[1], clock, duration: 5, books });
    let schedule = board.upsertScheduledReview({ '2026-12-10': { 'x|lixiaolaila': rec('x|lixiaolaila', '20:00') } }, '2026-12-26', rec('何浩然|lixiaolaila', '21:30'));
    schedule = board.upsertScheduledReview(schedule, '2026-12-26', rec('杨开迪|baifendii', '12:00'));
    schedule = board.upsertScheduledReview(schedule, '2026-12-26', rec('何浩然|lixiaolaila', '21:40', 2));
    assert.equal(schedule['2026-12-10'], undefined);
    assert.deepEqual(board.listScheduledReviews(schedule, '2026-12-26').map((item) => `${item.name} ${item.clock} ${item.books}`),
        ['杨开迪 12:00 1', '何浩然 21:40 2']);
    schedule = board.removeScheduledReview(schedule, '2026-12-26', '杨开迪|baifendii');
    assert.deepEqual(board.listScheduledReviews(schedule, '2026-12-26').map((item) => item.name), ['何浩然']);
    assert.deepEqual(board.listScheduledReviews(schedule, '2026-12-27'), []);
    assert.deepEqual(board.summarizeScheduledReviews(board.listScheduledReviews(schedule, '2026-12-26')), { students: 1, books: 2 });
});

test('并入课表：与正常正课按时间穿插，请假/停排仍沉底；时间段重叠才提醒', () => {
    const lessons = [
        { student: '胡贝妮', start: '10:00', end: '11:00', active: true },
        { student: '朱毅烜', start: '13:30', end: '15:30', active: true },
        { student: '王展晨', start: '22:00', end: '23:00', active: true },
        { student: '李启晨', start: '16:00', end: '', active: false }
    ];
    const review = (name, clock, duration = 5) => ({ key: name, name, clock, duration });
    const plan = board.planReviewCards(lessons, [
        review('杨开迪', '12:00'), review('李启晨', '15:20'), review('甲', '15:30'), review('何浩然', '21:58'), review('乙', '23:30'), review('丙', '13:30')
    ]);
    assert.deepEqual(plan.map((item) => [item.review.name, item.beforeIndex, item.end, item.conflict ? `${item.conflict.student} ${item.conflict.start}–${item.conflict.end}` : '']), [
        ['杨开迪', 1, '12:05', ''],
        ['丙', 2, '13:35', '朱毅烜 13:30–15:30'],
        ['李启晨', 2, '15:25', '朱毅烜 13:30–15:30'],
        ['甲', 2, '15:35', ''],
        ['何浩然', 2, '22:03', '王展晨 22:00–23:00'],
        ['乙', 3, '23:35', '']
    ]);
    assert.deepEqual(board.planReviewCards([], [review('甲', '09:00')]).map((item) => item.beforeIndex), [0]);
});

test('排课页课表：每行带开始/结束/是否有效，列带日期；改单节时间时通知抗遗忘卡片重排', () => {
    const html = source('schedule.html');
    const start = html.indexOf('function renderDayEntries(');
    const body = html.slice(start, html.indexOf('\n    function ', start + 30));
    assert.match(body, /list\.dataset\.date = dateValue;/);
    assert.match(body, /row\.dataset\.active = /);
    assert.match(body, /row\.dataset\.start = /);
    assert.match(body, /row\.dataset\.end = /);
    assert.match(body, /dispatchEvent\(new Event\("schedule-lesson-time-changed"\)\)/);
});

test('课表抗遗忘卡片「发送通知」：按卡片的时间和学员平台会议号生成，与面板首次复制一致', async () => {
    const { buildScheduledReviewNotice } = await import('../anti-forgetting-daily-board-ui.mjs');
    const meetingConfig = { getAntiForgettingTencentMeetingTagByPlatform: (platform) => ({ baifendii: '#腾讯会议：684-1587-8369' })[platform] };
    assert.equal(
        buildScheduledReviewNotice({ name: '李启晨', platform: 'baifendii', clock: '15:20' }, meetingConfig),
        board.buildReviewNoticeMessage('15:20', '#腾讯会议：684-1587-8369')
    );
});

test('课后时间：取该学员今天最后一节有效正课的结束时间；请假/停排、无时间、他人课不算；跨零点按顺延比较', () => {
    const lessons = [
        { student: '胡贝妮', start: '10:00', end: '11:00', active: true },
        { student: '小明哥', start: '15:00', end: '16:00', active: true },
        { student: '小明', start: '19:00', end: '20:00', active: true },
        { student: '李启晨', start: '16:00', end: '17:00', active: false },
        { student: '王展晨', start: '', end: '', active: true },
        { student: '杨开迪', start: '23:30', end: '00:30', active: true },
        { student: '杨开迪', start: '21:00', end: '22:00', active: true }
    ];
    const find = (name) => board.findAfterLessonClock(lessons, name, normalizeName);
    assert.equal(find('胡贝妮'), '11:00');
    assert.equal(find('小明'), '20:00', '别名合并后取最后一节');
    assert.equal(find('李启晨'), '', '请假/停排不算');
    assert.equal(find('王展晨'), '', '没有时间不算');
    assert.equal(find('杨开迪'), '00:30', '跨零点的课结束更晚');
    assert.equal(find('朱毅烜'), '');
});

test('行操作：有正课当天不发送——有复习显示「课后复习 · 已排入」，无复习显示「有正课 · 无需发送」；已手动复制的以复制为准', () => {
    const resolve = (overrides) => board.resolveReviewRowAction({
        hasReview: true, preset: '', meetingConfigured: true, copiedClock: '', noReviewCopied: false, afterLessonClock: '16:00', ...overrides
    });
    assert.deepEqual(resolve(), { action: 'after-lesson', label: '课后复习 · 已排入 ✓', disabled: true, done: false });
    assert.deepEqual(resolve({ hasReview: false }), { action: 'lesson-day', label: '有正课 · 无需发送', disabled: true, done: false });
    assert.deepEqual(resolve({ copiedClock: '21:30', preset: '21:30' }), { action: 'copy-notice', label: '已复制 ✓ 21:30', disabled: false, done: true });
    assert.deepEqual(resolve({ afterLessonClock: '', preset: '21:30' }), { action: 'copy-notice', label: '复制会议通知', disabled: false, done: false });
});

test('课后复习列表：有复习+有正课+未手动复制的学员，按课后时间生成，带 auto 标记与时长、册数', () => {
    const rows = [
        { key: '胡贝妮|lixiaolaila', name: '胡贝妮', platform: 'lixiaolaila', hasReview: true, bookCount: 1 },
        { key: '杨开迪|baifendii', name: '杨开迪', platform: 'baifendii', hasReview: true, bookCount: 4 },
        { key: '何浩然|lixiaolaila', name: '何浩然', platform: 'lixiaolaila', hasReview: true, bookCount: 1 },
        { key: '李启晨|baifendii', name: '李启晨', platform: 'baifendii', hasReview: false, bookCount: 0 },
        { key: '朱毅烜|baifendii', name: '朱毅烜', platform: 'baifendii', hasReview: true, bookCount: 1 }
    ];
    const lessons = [
        { student: '胡贝妮', start: '10:00', end: '11:00', active: true },
        { student: '何浩然', start: '15:00', end: '16:00', active: true },
        { student: '李启晨', start: '16:00', end: '17:00', active: true },
        { student: '杨开迪', start: '21:30', end: '22:30', active: true }
    ];
    const reviews = board.buildAfterLessonReviews({ rows, lessons, copiedKeys: ['何浩然|lixiaolaila'], duration: 10, normalizeName });
    assert.deepEqual(reviews, [
        { key: '胡贝妮|lixiaolaila', name: '胡贝妮', platform: 'lixiaolaila', clock: '11:00', duration: 10, books: 1, auto: true },
        { key: '杨开迪|baifendii', name: '杨开迪', platform: 'baifendii', clock: '22:30', duration: 10, books: 4, auto: true }
    ]);
    const plan = board.planReviewCards(lessons, reviews);
    assert.deepEqual(plan.map((item) => [item.review.name, item.beforeIndex, item.conflict]), [['胡贝妮', 1, null], ['杨开迪', 4, null]],
        '下课即开始：排在这节课之后，相接不算重叠');
});

test('复制无复习：按日期保存在本浏览器，刷新后仍可读到；只保留近 7 天', () => {
    let store = board.markNoReviewCopied({ '2026-12-10': { 'x|baifendii': true } }, '2026-12-27', '李启晨|baifendii');
    assert.equal(store['2026-12-10'], undefined);
    assert.equal(board.isNoReviewCopied(store, '2026-12-27', '李启晨|baifendii'), true);
    assert.equal(board.isNoReviewCopied(store, '2026-12-28', '李启晨|baifendii'), false);
    assert.equal(board.isNoReviewCopied(null, '2026-12-27', '李启晨|baifendii'), false);
    assert.equal(board.NO_REVIEW_COPIED_STORAGE_KEY, 'anti-forgetting-no-review-copied-v1');
});

test('操作列配色：只有待复制是主色实心按钮；已复制/已排入/无需发送统一灰色可忽略；先填预设用提醒色', () => {
    const html = source('schedule.html');
    const ui = source('anti-forgetting-daily-board-ui.mjs');
    assert.match(html, /\.daily-review-copy\.todo \{[^}]*var\(--primary-btn-bg\)[^}]*\}/, '待复制按钮应使用主色');
    assert.match(html, /\.daily-review-copy\.done, \.daily-review-lesson-mark \{[^}]*background: transparent[^}]*\}/, '已完成与无需处理应共用灰色样式');
    assert.match(html, /\.daily-review-copy\.need-preset \{[^}]*var\(--quota-warning-bg\)[^}]*\}/, '先填预设应使用提醒色');
    assert.ok(!/action-btn\$\{state\.action === 'copy-notice' \? ' notice'/.test(ui), '两个复制按钮不再区分蓝/白');
    assert.match(ui, /'need-preset'/);
    assert.match(ui, /'todo'/);
});

test('复习时间列：只有「有复习+有正课」显示课后时间；有正课但无复习照常显示预设输入', () => {
    assert.deepEqual(board.resolveReviewTimeCell({ hasReview: true, afterLessonClock: '16:00', preset: '21:35' }), { mode: 'after-lesson', clock: '16:00', preset: '21:35' });
    assert.deepEqual(board.resolveReviewTimeCell({ hasReview: false, afterLessonClock: '11:00', preset: '' }), { mode: 'preset', preset: '' });
    assert.deepEqual(board.resolveReviewTimeCell({ hasReview: true, afterLessonClock: '', preset: '9:00' }), { mode: 'preset', preset: '' });
});

test('待处理计数：只数还没复制的「复制会议通知 / 复制无复习 / 先填预设」，已复制和有正课的不算', () => {
    const states = [
        { action: 'copy-notice', done: false, disabled: false },
        { action: 'copy-notice', done: false, disabled: true },
        { action: 'copy-no-review', done: false, disabled: false },
        { action: 'copy-notice', done: true, disabled: false },
        { action: 'copy-no-review', done: true, disabled: false },
        { action: 'after-lesson', done: false, disabled: true },
        { action: 'lesson-day', done: false, disabled: true },
        { action: 'meeting-missing', done: false, disabled: true }
    ];
    assert.equal(board.countPendingActions(states), 3);
    assert.equal(board.countPendingActions([]), 0);
});

test('看板折叠：当天手动选择优先；没选过（或是前一天的选择）则有待处理展开、没有就收起', () => {
    const resolve = (stored, pending) => board.resolveBoardCollapsed({ stored, date: '2026-12-27', pending });
    assert.equal(board.BOARD_COLLAPSED_STORAGE_KEY, 'anti-forgetting-board-collapsed-v1');
    assert.equal(resolve(null, 2), false);
    assert.equal(resolve(null, 0), true);
    assert.equal(resolve({ date: '2026-12-27', collapsed: true }, 2), true);
    assert.equal(resolve({ date: '2026-12-27', collapsed: false }, 0), false);
    assert.equal(resolve({ date: '2026-12-26', collapsed: true }, 2), false, '前一天的选择不沿用');
});

test('排课页：抗遗忘看板有折叠按钮和正文容器；同步密钥默认收起成一行', () => {
    const html = source('schedule.html');
    const panel = html.slice(html.indexOf('id="dailyReviewBoard"'), html.indexOf('</section>', html.indexOf('id="dailyReviewBoard"')));
    assert.match(panel, /id="dailyReviewToggle"[^>]*aria-expanded/);
    const body = panel.slice(panel.indexOf('id="dailyReviewBody"'));
    for (const id of ['dailyReviewPlatformStatus', 'dailyReviewRulesEditor', 'dailyReviewListEditor', 'dailyReviewTable']) {
        assert.ok(body.includes(`id="${id}"`), `#${id} 应在可折叠正文里`);
    }
    assert.match(html, /<details class="sync-bar" id="syncBar">\s*<summary[^>]*>🔑 跨设备同步<\/summary>/);
});

test('课后抗遗忘挂在正课卡片里：找到该学员结束最晚的有效正课序号；课表卡片样式去掉虚线框', () => {
    const lessons = [
        { student: '杨开迪', start: '19:00', end: '20:00', active: true },
        { student: '胡贝妮', start: '10:00', end: '11:00', active: true },
        { student: '杨开迪', start: '21:30', end: '22:30', active: true },
        { student: '杨开迪', start: '23:00', end: '23:30', active: false }
    ];
    assert.equal(board.findAfterLessonIndex(lessons, '杨开迪', normalizeName), 2);
    assert.equal(board.findAfterLessonIndex(lessons, '朱毅烜', normalizeName), -1);
    const ui = source('anti-forgetting-daily-board-ui.mjs');
    assert.match(ui, /daily-review-after-line/, '课后复习渲染为正课里的一行');
    assert.match(ui, /schedule-review-cards-rendered/, '渲染后通知排课页刷新已过状态');
    const html = source('schedule.html');
    assert.ok(!/\.class-item\.daily-review-schedule-card \{[^}]*dashed/.test(html), '抗遗忘卡片不再用虚线框');
});

test('看板分组：已复制 / 已排入 / 无需发送算已处理，排在待处理之后，组内保持原顺序', () => {
    const rows = ['a', 'b', 'c', 'd', 'e'].map((key) => ({ key }));
    const states = {
        a: { action: 'after-lesson', done: false },
        b: { action: 'copy-notice', done: false, disabled: true },
        c: { action: 'copy-no-review', done: true },
        d: { action: 'copy-notice', done: false },
        e: { action: 'lesson-day', done: false }
    };
    const { pending, settled } = board.splitBoardRows(rows, (row) => states[row.key]);
    assert.deepEqual(pending.map((row) => row.key), ['b', 'd']);
    assert.deepEqual(settled.map((row) => row.key), ['a', 'c', 'e']);
    assert.equal(board.isRowSettled({ action: 'meeting-missing', done: false }), false);
});

test('已处理行的短文案：已排入 ✓ / 无需发送 / 已复制 ✓ 时间', () => {
    assert.equal(board.compactActionLabel({ action: 'after-lesson', label: '课后复习 · 已排入 ✓' }), '已排入 ✓');
    assert.equal(board.compactActionLabel({ action: 'lesson-day', label: '有正课 · 无需发送' }), '无需发送');
    assert.equal(board.compactActionLabel({ action: 'copy-notice', done: true, label: '已复制 ✓ 21:30' }), '已复制 ✓ 21:30');
    assert.equal(board.compactActionLabel({ action: 'copy-no-review', done: true, label: '已复制 ✓' }), '已复制 ✓');
});

test('李校平台提示只在异常或平台有名单外学员时显示', () => {
    assert.equal(board.shouldShowPlatformStatus({ status: 'ok', platformOnlyCount: 0 }), false);
    assert.equal(board.shouldShowPlatformStatus({ status: 'loading', platformOnlyCount: 0 }), false);
    assert.equal(board.shouldShowPlatformStatus({ status: 'ok', platformOnlyCount: 2 }), true);
    assert.equal(board.shouldShowPlatformStatus({ status: 'not-logged-in', platformOnlyCount: 0 }), true);
    assert.equal(board.shouldShowPlatformStatus({ status: 'error', platformOnlyCount: 0 }), true);
});

test('看板压缩：标题一行小按钮、名单说明移进名单编辑器、已处理行灰色紧凑可展开', () => {
    const html = source('schedule.html');
    const head = html.slice(html.indexOf('class="daily-review-head'), html.indexOf('id="dailyReviewBody"'));
    assert.match(head, /id="dailyReviewRulesButton"[^>]*title="复习规则"[^>]*>规则</);
    assert.match(head, /id="dailyReviewEditListButton"[^>]*title="编辑名单"[^>]*>名单</);
    assert.match(head, /id="dailyReviewRefreshButton"[^>]*title="刷新"[^>]*>↻</);
    assert.ok(!html.includes('id="dailyReviewSourceText"'), '名单说明不再单独占一行');
    assert.match(html, /\.daily-review-table tr\.daily-review-settled td \{[^}]*background: var\(--chip\)/);
    const ui = source('anti-forgetting-daily-board-ui.mjs');
    assert.match(ui, /daily-review-settled-divider/, '已处理小节分隔行');
    assert.match(ui, /expandedKeys/, '灰色行可展开');
    assert.match(ui, /名单：排课学生管理全部学员/, '名单说明保留在编辑器里');
});

test('看板半屏不溢出：来源课表头缩短，窄屏单行来源课更窄', () => {
    const ui = source('anti-forgetting-daily-board-ui.mjs');
    assert.match(ui, /<th>来源课<\/th>/);
    const html = source('schedule.html');
    const narrow = html.slice(html.indexOf('@media (max-width: 900px)', html.indexOf('.daily-review-settled-label')));
    assert.match(narrow.slice(0, 800), /\.daily-review-sources-line \{ max-width: 140px; \}/);
});

test('页面布局：课时余额检查移到本周视图下方、课时核对结果上方；异常学生提醒留在页面顶部；控件 ID 不变', () => {
    const html = source('schedule.html');
    const container = html.slice(html.indexOf('<div class="container">'), html.indexOf('<script id="schedule-config"'));
    const quotaStart = container.indexOf('<h2 class="appointment-title">课时余额检查</h2>');
    const order = {
        abnormal: container.indexOf('id="topAbnormalQuotaBlock"'),
        board: container.indexOf('id="dailyReviewBoard"'),
        today: container.indexOf('id="todayList"'),
        week: container.indexOf('id="weekGrid"'),
        quota: quotaStart,
        result: container.indexOf('课时核对结果')
    };
    assert.ok(order.abnormal > 0 && order.abnormal < order.board, '异常学生提醒在抗遗忘上方');
    assert.ok(order.board < order.today && order.today < order.week && order.week < order.quota && order.quota < order.result,
        '顺序：抗遗忘 → 今天课表 → 本周 → 课时余额检查 → 课时核对结果');
    const quotaPanel = container.slice(quotaStart, container.indexOf('</section>', quotaStart));
    for (const id of ['salaryPeriodType', 'generateScheduleSalaryButton', 'viewTotalHoursButton', 'platformSelect', 'setupLxLoginButton', 'scheduleSalarySummary']) {
        assert.ok(quotaPanel.includes(`id="${id}"`), `课时余额检查面板应保留 #${id}`);
    }
    assert.ok(!quotaPanel.includes('topAbnormalQuotaBlock'), '异常学生提醒不随面板下移');
});

test('李校未登录提示：不再写「点上方」，改为「去登录」按钮，点击复用原设置登录信息按钮', () => {
    const ui = source('anti-forgetting-daily-board-ui.mjs');
    assert.ok(!ui.includes('点上方「设置登录信息」'));
    assert.match(ui, /data-action="lxll-login"/);
    assert.match(ui, /action === 'lxll-login'[\s\S]{0,120}getElementById\('setupLxLoginButton'\)\?\.click\(\)/);
});
