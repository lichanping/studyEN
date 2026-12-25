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
    assert.deepEqual(summary, { total: 6, reviewStudents: 4, books: 5, noReviewStudents: 2 });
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

test('排课页：新增今日抗遗忘面板，提醒时间和抗遗忘通知移入面板，原课时面板控件保留', () => {
    const html = source('schedule.html');
    const panelStart = html.indexOf('id="dailyReviewBoard"');
    assert.ok(panelStart > 0, '应有 #dailyReviewBoard 面板');
    const panelEnd = html.indexOf('</section>', panelStart);
    const panel = html.slice(panelStart, panelEnd);
    for (const id of ['antiForgettingStartTime', 'antiForgettingNotifyButton', 'dailyReviewRulesButton',
        'dailyReviewEditListButton', 'dailyReviewRefreshButton', 'dailyReviewTable']) {
        assert.ok(panel.includes(`id="${id}"`), `面板内应包含 #${id}`);
    }
    const quotaStart = html.indexOf('课时余额检查');
    const quotaPanel = html.slice(quotaStart, html.indexOf('</section>', quotaStart));
    assert.ok(!quotaPanel.includes('antiForgettingNotifyButton'), '抗遗忘通知不应再留在课时余额检查面板');
    for (const id of ['salaryPeriodType', 'generateScheduleSalaryButton', 'viewTotalHoursButton', 'platformSelect', 'setupLxLoginButton']) {
        assert.ok(quotaPanel.includes(`id="${id}"`), `课时余额检查面板应保留 #${id}`);
    }
    assert.ok(panelStart > html.indexOf('课时余额检查'), '今日抗遗忘面板应位于课时余额检查下方');
    assert.match(html, /import \{[^}]*mountDailyReviewBoard[^}]*\} from '\.\/anti-forgetting-daily-board-ui\.mjs\?v=[\w-]+'/);
    assert.match(html, /buildReviewNoticeMessage\(clock,/, '原抗遗忘通知应复用同一份文案');
});
