const assert = require('assert');
const fs = require('fs');
const path = require('path');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const commonContent = read('commonFunctions.js');
const classFormalContent = read('classFormal.js');
const classReadContent = read('classRead.js');
const classTrialContent = read('classTrial.js');

// 1. 三页共用按「新课时间」当天排课带出时长的公共函数
assert(
    /export\s+async\s+function\s+applyScheduledDurationToForm/.test(commonContent)
        && /export\s+async\s+function\s+resolveScheduledDurationMinutes/.test(commonContent),
    'commonFunctions.js 应导出按当天排课带出时长的公共函数'
);

// 2. 不再保留不看日期的旧带出逻辑
assert(
    !commonContent.includes('resolveStudentDurationMinutes') && !commonContent.includes('resolveTrialDurationMinutes'),
    'commonFunctions.js 不应再保留不看日期的旧时长带出函数'
);

// 3. 正式课、阅读课、体验课都使用公共逻辑（所有平台、所有学员一致）
assert(classFormalContent.includes("applyScheduledDurationToForm('词汇课', '1')"), 'classFormal.js 应按当天排课带出词汇课时长');
assert(classReadContent.includes('applyScheduledDurationToForm("阅读课", "1")'), 'classRead.js 应按当天排课带出阅读课时长');
assert(classTrialContent.includes('applyScheduledDurationToForm("体验课"'), 'classTrial.js 应按当天排课带出体验课时长');

// 4. 内置学员不再单独用 userInfo.duration 覆盖下拉
const updateLabelBody = classFormalContent.match(/export function updateLabel\(\) \{[\s\S]*?\n\}/)[0];
const updateLabel2Body = classReadContent.match(/export function updateLabel2\(\) \{[\s\S]*?\n\}/)[0];
assert(!updateLabelBody.includes('durationSelect.value = duration'), 'classFormal.js updateLabel() 不应再用内置时长覆盖');
assert(!updateLabel2Body.includes('durationSelect.value = duration'), 'classRead.js updateLabel2() 不应再用内置时长覆盖');

console.log('test-duration-priority-override passed');
