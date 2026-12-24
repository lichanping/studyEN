const assert = require('assert');
const fs = require('fs');
const path = require('path');

const commonFunctionsPath = path.join(__dirname, '..', 'commonFunctions.js');
const classTrialPath = path.join(__dirname, '..', 'classTrial.js');

const commonContent = fs.readFileSync(commonFunctionsPath, 'utf8');
const classTrialContent = fs.readFileSync(classTrialPath, 'utf8');

// 1. 体验课时长按「新课时间」当天排课带出（每周课 + 临时课同等对待），不再使用不看日期的旧逻辑
assert(
    !commonContent.includes('resolveTrialDurationMinutes') && !classTrialContent.includes('resolveTrialDurationMinutes'),
    '体验课不应再使用不看日期的 resolveTrialDurationMinutes'
);

assert(
    classTrialContent.includes('applyScheduledDurationToForm("体验课", getDefaultTrialDurationHours(getCurrentPlatformId()))'),
    'classTrial.js 应按当天排课带出体验课时长，带不出时用平台默认'
);

// 2. 选学员、页面加载、改新课时间时都应重新带出
assert(
    classTrialContent.includes('userNameSelect.addEventListener("change", syncTrialDurationForSelectedStudent)')
        && classTrialContent.includes('window.addEventListener("load", syncTrialDurationForSelectedStudent)')
        && classTrialContent.includes('getElementById("classDateTime")?.addEventListener("change", syncTrialDurationForSelectedStudent)'),
    'classTrial.js 应在选学员、加载、改新课时间时更新 duration'
);

// 7. loadScheduleOverrideStudents 应只返回 course="体验" 的学生
// （避免非体验课条目被错误加载到体验课学生列表）
const overrideStudentsMatch = classTrialContent.match(/function\s+loadScheduleOverrideStudents[\s\S]*?return \[\.\.\.names\];/);
assert(
    overrideStudentsMatch && overrideStudentsMatch[0].includes('"体验"') || overrideStudentsMatch[0].includes("'体验'"),
    'loadScheduleOverrideStudents 应过滤 course="体验" 的条目'
);

// 8. loadCustomStudents 应接受 platformId 参数并按平台过滤
// （避免非 lxll 平台的 custom students 被错误加载到 lxll 列表）
assert(
    /function\s+loadCustomStudents\s*\(\s*platformId\s*\)/.test(classTrialContent),
    'loadCustomStudents 应接受 platformId 参数'
);

assert(
    classTrialContent.includes('loadCustomStudents(platformId)'),
    'updateTrialUserOptions 应传入 platformId 给 loadCustomStudents'
);

console.log('test-trial-duration-from-schedule passed');
