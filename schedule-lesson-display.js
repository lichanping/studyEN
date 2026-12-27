(function (globalScope) {
    "use strict";

    function clockToMinutes(clock) {
        var match = String(clock || "").match(/^(\d{1,2}):(\d{2})$/);
        if (!match) return NaN;
        return Number(match[1]) * 60 + Number(match[2]);
    }

    function formatLocalYmd(date) {
        return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
    }

    function compareYmd(left, right) {
        if (left === right) return 0;
        return String(left) < String(right) ? -1 : 1;
    }

    // dateRelation: lesson date compared with real today (-1 past, 0 today, 1 future).
    function resolveLessonDisplay(input) {
        var upcoming = { mode: "upcoming", label: "" };
        if (!input || !input.active || input.dateRelation > 0) return upcoming;
        if (input.scheduleStateText === "已完成") return { mode: "completed", label: "✓ 已完成" };
        var start = clockToMinutes(input.startClock);
        var end = clockToMinutes(input.endClock);
        if (!Number.isFinite(start) || !Number.isFinite(end)) return upcoming;
        if (input.dateRelation < 0) return { mode: "passed", label: "已过 " + input.endClock };
        var endMinutes = end <= start ? end + 1440 : end;
        return input.nowMinutes >= endMinutes ? { mode: "passed", label: "已过 " + input.endClock } : upcoming;
    }

    function pickHighlightLesson(lessons, nowMinutes) {
        var list = Array.isArray(lessons) ? lessons : [];
        for (var index = 0; index < list.length; index += 1) {
            var lesson = list[index];
            if (lesson.active && lesson.mode === "upcoming") {
                var start = clockToMinutes(lesson.startClock);
                return { index: index, label: Number.isFinite(start) && nowMinutes >= start ? "上课中" : "下一节" };
            }
        }
        return null;
    }

    var api = {
        clockToMinutes: clockToMinutes,
        compareYmd: compareYmd,
        formatLocalYmd: formatLocalYmd,
        resolveLessonDisplay: resolveLessonDisplay,
        pickHighlightLesson: pickHighlightLesson
    };

    globalScope.ScheduleLessonDisplay = api;

    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    }
})(typeof window !== "undefined" ? window : globalThis);
