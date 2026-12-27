const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { resolveLessonDisplay, pickHighlightLesson, compareYmd, formatLocalYmd } = require("../schedule-lesson-display.js");

const html = fs.readFileSync(path.join(__dirname, "../schedule.html"), "utf8");
const at = (clock) => { const [h, m] = clock.split(":").map(Number); return h * 60 + m; };

function testLessonDisplay() {
    const base = { dateRelation: 0, active: true, scheduleStateText: "不检查", startClock: "21:30", endClock: "22:30" };
    assert.deepStrictEqual(resolveLessonDisplay({ ...base, scheduleStateText: "已完成", nowMinutes: at("10:00") }), { mode: "completed", label: "✓ 已完成" });
    assert.deepStrictEqual(resolveLessonDisplay({ ...base, nowMinutes: at("22:30") }), { mode: "passed", label: "已过 22:30" });
    assert.deepStrictEqual(resolveLessonDisplay({ ...base, nowMinutes: at("22:29") }), { mode: "upcoming", label: "" });
    assert.deepStrictEqual(resolveLessonDisplay({ ...base, scheduleStateText: "已排课", nowMinutes: at("23:00") }).mode, "passed", "李校未同步为已完成时按时间推算");
    assert.strictEqual(resolveLessonDisplay({ ...base, startClock: "23:30", endClock: "00:30", nowMinutes: at("23:50") }).mode, "upcoming", "跨零点的课未结束");
    assert.strictEqual(resolveLessonDisplay({ ...base, active: false, nowMinutes: at("23:00") }).mode, "upcoming", "请假/停排不参与");
    assert.strictEqual(resolveLessonDisplay({ ...base, dateRelation: 1, nowMinutes: at("23:00") }).mode, "upcoming", "未来日期不收起");
    assert.strictEqual(resolveLessonDisplay({ ...base, dateRelation: -1, nowMinutes: at("01:00") }).mode, "passed", "过去日期全部已过");
    assert.strictEqual(resolveLessonDisplay({ ...base, endClock: "", nowMinutes: at("23:00") }).mode, "upcoming", "没有时间不推算");
}

function testHighlight() {
    const lessons = [
        { active: true, mode: "completed", startClock: "10:00" },
        { active: false, mode: "upcoming", startClock: "15:00" },
        { active: true, mode: "upcoming", startClock: "21:30" },
        { active: true, mode: "upcoming", startClock: "22:40" }
    ];
    assert.deepStrictEqual(pickHighlightLesson(lessons, at("20:00")), { index: 2, label: "下一节" });
    assert.deepStrictEqual(pickHighlightLesson(lessons, at("21:45")), { index: 2, label: "上课中" });
    assert.strictEqual(pickHighlightLesson([{ active: true, mode: "passed", startClock: "09:00" }], at("20:00")), null);
    assert.strictEqual(compareYmd("2026-12-27", "2026-12-27"), 0);
    assert.strictEqual(compareYmd("2026-12-26", "2026-12-27"), -1);
    assert.strictEqual(compareYmd("2026-12-28", "2026-12-27"), 1);
    assert.strictEqual(formatLocalYmd(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
}

function testScheduleHtmlUsesCompactLessons() {
    assert.match(html, /<script src="\.\/schedule-lesson-display\.js\?v=[\w-]+"><\/script>/);
    assert.ok(!html.includes('cancelled ? "已请假" : "正常"'), "正常状态不再显示标签");
    assert.match(html, /lesson-platform platform-/, "平台改为彩色文字");
    assert.match(html, /lesson-summary/, "课卡有收起后的单行摘要");
    assert.match(html, /function refreshLessonDisplay\(/);
    const refreshBody = html.slice(html.indexOf("function refreshLessonDisplay("), html.indexOf("window.addEventListener(\"schedule-review-cards-rendered\""));
    assert.ok(!refreshBody.includes("getTodayYmd"), "getTodayYmd 在另一个 script 块里，不能在这里调用");
    assert.match(refreshBody, /display\.formatLocalYmd\(now\)/);
    assert.match(html, /setInterval\(\(\) => refreshLessonDisplay\([^)]*\), 60 \* 1000\)/, "每分钟刷新已过/下一节");
    assert.match(html, /\.class-item\.lesson-done:not\(\.expanded\) > \.class-main/, "收起时隐藏完整行和按钮");
    assert.match(html, /\.class-item\.lesson-next > \.class-main \{[^}]*flex-wrap: wrap/, "下一节标签不应把结束时间挤出卡片");
}

testLessonDisplay();
testHighlight();
testScheduleHtmlUsesCompactLessons();
console.log("test-schedule-lesson-display passed");

function testPastReviewCardMatchesDoneLesson() {
    assert.ok(!/\.daily-review-schedule-card\.lesson-past \{[^}]*opacity/.test(html), "已过的抗遗忘不再用半透明");
    assert.match(html, /\.class-item\.daily-review-schedule-card\.lesson-past \{[^}]*background: var\(--chip\)/, "已过的抗遗忘与已过正课同样灰底");
    assert.match(html, /\.daily-review-schedule-card\.lesson-past:not\(\.expanded\) \.daily-review-card-actions \{ display: none; \}/, "收起时隐藏发送通知/移除");
    assert.match(html, /card\.querySelector\("\.daily-review-past-label"\)/, "刷新时写入「已过 HH:mm」");
    const ui = fs.readFileSync(path.join(__dirname, "../anti-forgetting-daily-board-ui.mjs"), "utf8");
    assert.match(ui, /class="daily-review-past-label"/);
    assert.match(ui, /lesson-past[\s\S]{0,200}classList\.toggle\('expanded'\)/, "点击已过的抗遗忘可展开按钮");
}

testPastReviewCardMatchesDoneLesson();
console.log("test-schedule-lesson-display past-card passed");

function testWeekViewHidesNormalStatus() {
    const weekStart = html.indexOf("function renderWeek(");
    const weekBody = html.slice(weekStart, html.indexOf("\n    function ", weekStart + 30));
    assert.ok(!weekBody.includes("'正常'"), "本周视图不再显示「正常」");
    assert.match(weekBody, /rowStatus \? '<br><span class="mini-status">' \+ rowStatus \+ '<\/span>' : ''/, "只在请假/停排时显示状态行");
}

testWeekViewHidesNormalStatus();
console.log("test-schedule-lesson-display week passed");

function testCompactCards() {
    assert.match(html, /\.class-main > \.time:has\(\+ \.inline-time-input\) \{ display: none; \}/, "正课卡片不重复显示时间");
    assert.match(html, /\.daily-review-schedule-card \.class-main \{ flex: 1 1 0; min-width: 0;/, "抗遗忘细条按钮与内容同一行");
    const ui = fs.readFileSync(path.join(__dirname, "../anti-forgetting-daily-board-ui.mjs"), "utf8");
    assert.match(ui, /title="与 \$\{escapeHtml\(conflict\.student\)\} \$\{conflict\.start\}–\$\{conflict\.end\} 重叠">⚠️ 与\$\{escapeHtml\(conflict\.student\)\}重叠</, "重叠提示缩短，详情放悬停");
}

testCompactCards();
console.log("test-schedule-lesson-display compact passed");
