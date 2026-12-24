import {
    copyToClipboard,
    getRandomMotto,
    showAlert,
    getRandomFeedback,
    showLongText,
    countEnglishWords,
    storeClassStatistics,
    storeNewLearnedWords,
    loginApp,
    displayToast,
    validateBeforeClassFeedbackSubmit,
    filterLegacyStudents,
    loadHiddenStudents,
    getStatsDateRangeSelection,
    formatLocalDateYmd,
    parseLocalDateYmd,
    resolveStudentDurationMinutes,
    resolveScheduledDurationMinutes
} from './commonFunctions.js'
import {
    initFeedbackStatInputs,
    normalizeFeedbackStatInputs
} from './feedback-stat-input.mjs';
import {
    BFD_EXTRA_REVIEW_FEE_STORAGE_KEY,
    selectBfdExtraReviewFeeRecords,
    syncBfdHistoryReviewResults
} from './bfd-extra-review-fee.mjs';
import { createYangKaidiWordReviewRepository } from './yang-kaidi-word-review-db.mjs';
import { buildSalaryStudentStats, formatSalaryStudentDisplayName } from './salary-student-summary.mjs';

export function calculateMonthElapsedPercent(date = new Date()) {
    const currentDate = date instanceof Date ? new Date(date.getTime()) : new Date(date);
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const day = currentDate.getDate();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    return Number(((day / daysInMonth) * 100).toFixed(1));
}

export function getMonthElapsedHeadlineText(date = new Date()) {
    return `本月已过 ${calculateMonthElapsedPercent(date).toFixed(1)}%`;
}

function renderMonthProgressBadge(date = new Date()) {
    const badge = document.getElementById('monthProgressBadge');
    if (!badge) {
        return;
    }
    badge.textContent = getMonthElapsedHeadlineText(date);
}

const setInitialDateTime = () => {
    const currentDate = new Date();
    currentDate.setHours(19, 40, 0, 0); // Set the time to 21:00 (9 PM)

    const year = currentDate.getFullYear();
    const month = String(currentDate.getMonth() + 1).padStart(2, '0'); // Months are zero-based
    const day = String(currentDate.getDate()).padStart(2, '0');
    const hours = String(currentDate.getHours()).padStart(2, '0');
    const minutes = String(currentDate.getMinutes()).padStart(2, '0');

    const formattedCurrentDate = `${year}-${month}-${day}T${hours}:${minutes}`;
    document.getElementById("classDateTime").value = formattedCurrentDate;
    document.getElementById("reviewTime").value = formattedCurrentDate;
};

const initReviewWordFirstBlurAutoSync = () => {
    initFeedbackStatInputs(document);
};

// Define user data
const teacherData = {
    "liTeacher": {
        users: {
            "徐智浩": {
                schedule: "徐智浩(每周五到周日)",
                course: "【推荐】2020版沪外教版必修三（单元顺序）",
                hours: [19, 30],
                courseWordCount: 92,
                duration: 1
            },
            "胡贝妮": {
                schedule: "胡贝妮 (七年级)",
                course: "【推荐】2024版沪教版英语单词课程",
                hours: [19, 45],
                courseWordCount: 327,
                duration: 1
            },
            "硕硕": {
                schedule: "周三、五半小时，周六1小时 硕硕(四年级)222",
                course: "牛津上海版小学英语单词课程",
                hours: [15, 0],
                courseWordCount: 92,
                duration: 0.5
            },
            "邸睿": {
                schedule: "周四一小时，周六周日上午半小时 邸睿 (6 年级)",
                course: "【推荐】沪教版单词课程",
                hours: [21, 0],
                courseWordCount: 92,
                duration: 0.5
            }
        }
    },
    "shiTeacher": {
        users: {
            "aaa": {
                schedule: "每周周六下午3点+周日 10点 硕硕 (四年级)",
                course: "aaa-全册",
                hours: [15, 0],
                courseWordCount: 260
            },
            "bbb": {
                schedule: "每周 王泓俨 (高二)",
                course: "bbb-考纲",
                hours: [20, 50],
                courseWordCount: 4955
            },
            // Add other users for 施教练 here...
        }
    },
    // Add more teachers as needed
};



const CUSTOM_STUDENTS_STORAGE_KEY = "custom-students-v1";
const SCHEDULE_CONFIG_OVERRIDE_KEY = "schedule-config-override-v1";
const CURRENT_PLATFORM_STORAGE_KEY = window.APP_MEETING_CONFIG?.CURRENT_PLATFORM_STORAGE_KEY || "current-platform-v1";
const DEFAULT_PLATFORM_ID = window.APP_MEETING_CONFIG?.defaultPlatformId || "lixiaolaila";

function normalizePlatformId(raw) {
    if (window.APP_MEETING_CONFIG?.normalizePlatformId) {
        return window.APP_MEETING_CONFIG.normalizePlatformId(raw);
    }
    const value = String(raw || "").trim().toLowerCase();
    return value || DEFAULT_PLATFORM_ID;
}

function getStoredPlatformId() {
    try {
        return normalizePlatformId(localStorage.getItem(CURRENT_PLATFORM_STORAGE_KEY));
    } catch (_) {
        return DEFAULT_PLATFORM_ID;
    }
}

function getCurrentPlatformId() {
    const currentSelectValue = document.getElementById("platformSelect")?.value;
    if (currentSelectValue) {
        return normalizePlatformId(currentSelectValue);
    }
    return getStoredPlatformId();
}

function parseStoredDateToLocalDate(dateStr) {
    return parseLocalDateYmd(dateStr) || new Date(NaN);
}

function compareStoredDate(leftDate, rightDate) {
    return parseStoredDateToLocalDate(leftDate) - parseStoredDateToLocalDate(rightDate);
}

function updateAiToolNoticeButton() {
    const button = document.getElementById('aiToolNoticeButton');
    if (button) button.hidden = getCurrentPlatformId() !== 'baifendii';
}

function syncClassDurationOptions() {
    const select = document.getElementById('classDuration');
    const option = select?.querySelector('option[value="2"]');
    if (!option) return;
    const enabled = getCurrentPlatformId() === 'baifendii';
    option.hidden = !enabled;
    option.disabled = !enabled;
    if (!enabled && select.value === '2') select.value = '1';
}

// 百分缔学员按「新课时间」当天的排课自动带出时长，保证与排课一致
async function applyScheduledDuration(userName) {
    if (getCurrentPlatformId() !== 'baifendii' || !userName) return;
    const dateValue = formatLocalDateYmd(document.getElementById('classDateTime').value);
    const minutes = await resolveScheduledDurationMinutes(userName, dateValue, '词汇课');
    if (!minutes || document.getElementById('userName').value !== userName) return;
    const select = document.getElementById('classDuration');
    const value = String(minutes / 60);
    if (!select.querySelector(`option[value="${value}"]`)) return;
    select.value = value;
    syncClassDurationOptions();
}

export function handleAiToolNoticeClick() {
    if (getCurrentPlatformId() !== 'baifendii') return;
    const studentName = document.getElementById('userName').value.trim();
    if (!studentName) {
        displayToast('请先选择学员');
        return;
    }
    const message = `${studentName}同学及家长好😊

上海交付中心自研的【AI单词拆分工具】免费向在读学员开放，配套词表同步课程进度：

✅ 音节、词根拆分与发音跟读，帮助记住读音和拼写；
✅ 词义、常见搭配及易混词讲解，帮助理解和运用；
✅ 即时自测、薄弱词标记与针对性复习，及时查漏补缺。

每份练习都需要任课老师课外借助AI提取词表、导入页面并生成链接，并非全自动完成。请${studentName}同学珍惜老师的用心准备，课后认真练习10～15分钟，巩固课堂所学。

使用中遇到工具问题，可请学管柚子老师帮忙反馈。感谢柚子老师的支持与协助，也感谢${studentName}同学及家长的配合！`;
    displayToast(copyToClipboard(message) ? 'AI单词工具介绍已复制' : '复制失败，请重试');
}

function initPlatformSelector() {
    const select = document.getElementById("platformSelect");
    if (!select) return;
    // Seed the initial platform from localStorage, then treat the live select value as the runtime source of truth.
    const storedPlatformId = getStoredPlatformId();
    if (window.APP_MEETING_CONFIG?.populatePlatformSelect) {
        window.APP_MEETING_CONFIG.populatePlatformSelect(select, { selectedValue: storedPlatformId });
    }
    select.value = storedPlatformId;
    localStorage.setItem(CURRENT_PLATFORM_STORAGE_KEY, normalizePlatformId(select.value));
    updateAiToolNoticeButton();
    syncClassDurationOptions();
    select.addEventListener("change", () => {
        const next = normalizePlatformId(select.value);
        localStorage.setItem(CURRENT_PLATFORM_STORAGE_KEY, next);
        updateAiToolNoticeButton();
        syncClassDurationOptions();
        updateUserNameOptions();
    });
}

function loadCustomStudents() {
    try {
        const raw = localStorage.getItem(CUSTOM_STUDENTS_STORAGE_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
}

function loadScheduleOverrideEntries() {
    try {
        const raw = localStorage.getItem(SCHEDULE_CONFIG_OVERRIDE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        return Array.isArray(parsed?.entries) ? parsed.entries : [];
    } catch (_) {
        return [];
    }
}

function loadScheduleOverrideStudents() {
    const platformId = getCurrentPlatformId();
    const names = new Set();
    loadScheduleOverrideEntries().forEach((entry) => {
        const entryPlatform = normalizePlatformId(entry?.platform || DEFAULT_PLATFORM_ID);
        if (entryPlatform !== platformId) return;
        const name = String(entry?.student || "").trim();
        if (name) names.add(name);
    });
    return [...names];
}

function getMergedStudentNames(selectedTeacher) {
    const platformId = getCurrentPlatformId();
    const teacherUsers = platformId === DEFAULT_PLATFORM_ID
        ? filterLegacyStudents(Object.keys(teacherData[selectedTeacher]?.users || {}))
        : [];
    const scheduleStudents = filterLegacyStudents(loadScheduleOverrideStudents());
    const customStudents = filterLegacyStudents(loadCustomStudents().map((item) => {
        if (typeof item === "string") {
            return platformId === DEFAULT_PLATFORM_ID ? item : "";
        }
        if (!item || typeof item !== "object") return "";
        const itemPlatform = normalizePlatformId(item.platform || DEFAULT_PLATFORM_ID);
        return itemPlatform === platformId ? String(item.name || "") : "";
    }).filter(Boolean));
    const merged = [];
    const seen = new Set();

    [teacherUsers, scheduleStudents, customStudents].forEach((list) => {
        list.forEach((name) => {
            const trimmed = String(name || "").trim();
            if (!trimmed || seen.has(trimmed)) return;
            seen.add(trimmed);
            merged.push(trimmed);
        });
    });

    return merged;
}

export function updateUserNameOptions() {
    const userNameSelect = document.getElementById("userName");
    const selectedTeacher = document.getElementById("teacherName").value;
    const previousValue = userNameSelect.value;
    userNameSelect.innerHTML = "";
    const userNames = getMergedStudentNames(selectedTeacher);

    userNames.forEach(userName => {
        const option = document.createElement("option");
        option.value = userName;
        option.textContent = userName;
        userNameSelect.appendChild(option);
    });

    if (previousValue && userNames.includes(previousValue)) {
        userNameSelect.value = previousValue;
        updateLabel();
        return;
    }

    // Update the label for the first user in the list (if any)
    if (userNames.length > 0) {
        document.getElementById("userName").value = userNames[0];
        updateLabel();  // Update the label with the first user's details
    } else {
        window.APP_MEETING_CONFIG.showEmptyStudentOption(userNameSelect);
        updateLabel();  // No users, just update labels
    }
}

export function updateLabel() {
    var userName = document.getElementById("userName").value;
    const teacherName = document.getElementById("teacherName").value;

    var labels = document.getElementsByClassName("scheduleLabel");
    var courseLabel = document.getElementById("courseLabel");
    var courseWordCountLabel = document.getElementById('courseWordCountLabel');

    const scheduleLabels = document.getElementsByClassName("scheduleLabels")[0];
    // Clear existing labels
    scheduleLabels.innerHTML = "";

    const userDataForSelectedUser = getCurrentPlatformId() !== "zhixiaoyi" && teacherData[teacherName].users[userName];
    const currentDate = new Date();

    if (userDataForSelectedUser) {
        const userInfo = userDataForSelectedUser;
        const label = document.createElement("label");
        label.textContent = userInfo.schedule;
        label.className = "scheduleLabel";
        label.style.color = "red";
        scheduleLabels.appendChild(label);
        scheduleLabels.appendChild(document.createElement("br"));
        courseLabel.textContent = userDataForSelectedUser.course;
        courseWordCountLabel.textContent = userDataForSelectedUser.courseWordCount;
        currentDate.setHours(...userDataForSelectedUser.hours, 0, 0);
        let duration = userInfo.duration.toString()
        const scheduleDurationMinutes = resolveStudentDurationMinutes(
            userName,
            userInfo.course?.includes("阅读") ? "阅读" : "单词"
        );
        if (scheduleDurationMinutes) {
            duration = (scheduleDurationMinutes / 60).toString();
        }
        const durationSelect = document.getElementById("classDuration");
        durationSelect.value = duration
        syncClassDurationOptions();
    } else {
        courseLabel.textContent = '';
        courseWordCountLabel.textContent = '';
    }

    const year = currentDate.getFullYear();
    const month = String(currentDate.getMonth() + 1).padStart(2, '0'); // Months are zero-based
    const day = String(currentDate.getDate()).padStart(2, '0');
    const hours = String(currentDate.getHours()).padStart(2, '0');
    const minutes = String(currentDate.getMinutes()).padStart(2, '0');

    const formattedCurrentDate = `${year}-${month}-${day}T${hours}:${minutes}`;
    document.getElementById("classDateTime").value = formattedCurrentDate;
    document.getElementById("reviewTime").value = formattedCurrentDate;
    if (!userDataForSelectedUser) applyScheduledDuration(userName);

    // 获取 localStorage 中 ${userName}_末次复习 的值
    const lastReviewDate = localStorage.getItem(window.APP_MEETING_CONFIG.studentDataKey(`${userName}_末次复习`));
    const reviewDateLabel = document.getElementById('reviewDateLabel');
    reviewDateLabel.style.color = '';
    reviewDateLabel.className = '';
    if (lastReviewDate) {
        const today = new Date();
        const tomorrow = new Date(today);
        tomorrow.setDate(today.getDate() + 1);
        const parsedLastReviewDate = parseStoredDateToLocalDate(lastReviewDate);
        const isExpired = !Number.isNaN(parsedLastReviewDate.getTime()) && parsedLastReviewDate <= tomorrow;
        reviewDateLabel.textContent = `末次复习: ${lastReviewDate}`;
        reviewDateLabel.style.color = isExpired ? 'red' : 'green';
    } else {
        reviewDateLabel.textContent = '';
    }
    showTodayReviewDates(userName)
    // 获取 localStorage 中 ${userName}_总课时的值，放入id="totalHours"的标签中，支持 float
    let totalHours = localStorage.getItem(window.APP_MEETING_CONFIG.studentDataKey(`${userName}_总课时`)) || '0';
    totalHours = parseFloat(totalHours).toFixed(1);
    let totalHoursLabel = document.getElementById('totalHours');
    totalHoursLabel.value = totalHours;
}

initPlatformSelector();
setInitialDateTime();
updateUserNameOptions();
document.getElementById("classDateTime")?.addEventListener("change", () => applyScheduledDuration(document.getElementById("userName").value));
initReviewWordFirstBlurAutoSync();
renderMonthProgressBadge();

function showTodayReviewDates(userName) {
    try {
        const statsKey = window.APP_MEETING_CONFIG.studentDataKey(`${userName}_classStatistics`);
        const classStats = JSON.parse(localStorage.getItem(statsKey)) || {};

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const reviewOffsets = [1, 2, 3, 5, 7, 9, 12, 14, 17, 21];
        const matchedStudyDates = [];

        Object.keys(classStats).forEach(dateStr => {
            const studyDate = parseStoredDateToLocalDate(dateStr);
            if (Number.isNaN(studyDate.getTime())) return;
            studyDate.setHours(0, 0, 0, 0);

            reviewOffsets.forEach(offset => {
                const reviewDate = new Date(studyDate);
                reviewDate.setDate(reviewDate.getDate() + offset);

                if (reviewDate.getTime() === today.getTime()) {
                    matchedStudyDates.push(studyDate);
                }
            });
        });

        // Sort the matched dates ascending (first month, then day)
        matchedStudyDates.sort((a, b) => a - b);

        // Format for display: "4-5", "4-12" etc.
        const formattedDates = matchedStudyDates.map(date => `${date.getMonth() + 1}-${date.getDate()}`);

        const labelElement = document.getElementById('todayReviewDates');
        labelElement.style.color = '';
        labelElement.className = '';
        if (labelElement) {
            if (formattedDates.length > 0) {
                labelElement.textContent = `需复习的训练日期：${formattedDates.join('，')}`;
                labelElement.style.color = 'green';
            } else {
                labelElement.textContent = '今天没有需要复习的训练内容。';
                labelElement.style.color = 'red';
            }
        }
    } catch (error) {
        console.error('生成今天复习训练日期列表出错:', error);
    }
}

// JavaScript code for the button click functions
export function handleScheduleNotificationClick() {
    const userName = document.getElementById("userName").value;
    const course = document.getElementById('courseLabel').textContent;
    const usesSmartTrainingCabin = window.APP_MEETING_CONFIG?.isSmartTrainingCabinRegularClassPlatform(getCurrentPlatformId());

    // Get the date and time from the input field
    const classDateTime = document.getElementById("classDateTime").value;
    const formattedDateTime = formatDateTimeWeekly(classDateTime);
    const thisDateTime = formatDateTime(classDateTime);

    // Compare classDateTime with current time
    const classTime = new Date(classDateTime);
    const currentTime = new Date();
    const timeDifference = Math.floor((classTime - currentTime) / 1000 / 60); // Difference in minutes, rounded down
    let notificationMessage;
    if (timeDifference > 0 && timeDifference <= 30) {
        // Calculate the countdown time
        notificationMessage = usesSmartTrainingCabin
            ? `【${thisDateTime}】<br><br>⏳我们的在线课程还有【${timeDifference}】分钟开始了，请做好准备，及时进入【智练舱】上课。<br><br>⚠️ 单词正课固定使用智练舱，不使用腾讯会议，请勿进入腾讯会议室。`
            : `【${thisDateTime}】<br><br>⏳我们的在线课程还有【${timeDifference}】分钟开始了，请做好准备，及时进入会议室哦`;
    } else if (usesSmartTrainingCabin) {
        notificationMessage =
            `【${thisDateTime}】
亲爱的 ✨ ${userName} 用户您好！
🔤 课程名称：《单词记忆训练课》
🔔 重要提醒：
如需取消或调整上课时间，请至少提前4小时告知学员服务中心负责人，否则系统将无法更改，仍会消耗课时。
🚪 上课入口：请进入【智练舱】上课。
⚠️ 单词正课固定使用智练舱，不使用腾讯会议，请勿进入腾讯会议室。
🗣️ 上课小贴士：
请准备好摄像头。
💬 请看到消息后回复上课安排：可以正常上课请回复“确认”；无法参加请回复“请假/调课”。`;
    } else {
        notificationMessage =
            `【${thisDateTime}】
亲爱的 ✨ ${userName} 用户您好！
🔤 课程名称：《单词记忆训练课》
🔔 重要提醒：
如需取消或调整上课时间，请至少提前4小时告知学员服务中心负责人，否则系统将无法更改，仍会消耗课时。
🗣️ 上课小贴士：
请准时进入会议室，准备好摄像头和一杯水🍵，呵护嗓子。
💬 请您看到消息后回复确认👌。

📞 ${(window.APP_MEETING_CONFIG?.getCurrentTencentMeetingTag?.() || window.APP_MEETING_CONFIG.tencentMeetingTag)}`;
    }
    copyToClipboard(notificationMessage);
    showLongText(`${notificationMessage}`);
}

export function handleStopNotificationClick() {
    const userName = document.getElementById("userName").value;
    const notificationMessage =
        `感谢${userName}妈妈一直以来的支持与配合，也感谢${userName}的积极投入与努力。
在这段共同学习与成长的旅程中，你们的理解与宽容让每一步都充满力量。
很荣幸能陪伴${userName}一同进步，愿你在未来的道路上，继续绽放光芒，收获无尽的美好与成功，一路繁花相送，前景无限光明。`;

    copyToClipboard(notificationMessage);
    showLongText(notificationMessage);
}

export function handleLateMeetingReminderClick() {
    const userName = document.getElementById("userName").value;
    // Create the reminder message
    const usesSmartTrainingCabin = window.APP_MEETING_CONFIG?.isSmartTrainingCabinRegularClassPlatform(getCurrentPlatformId());
    const reminderMessage = usesSmartTrainingCabin
        ? `我们的在线课程已经开始了，请 ✨ ${userName} 同学立即进入【智练舱】上课。单词正课固定使用智练舱，不使用腾讯会议，请勿进入腾讯会议室。请务必确保摄像头📷开启，感谢您的配合！🔥`
        : `我们的在线课程已经开始了，请 ✨  ${userName} 同学抓紧时间及时进入会议室，并且务必确保摄像头📷 📷 开启。感谢您的配合！🔥`;
    copyToClipboard(reminderMessage);
    showLongText(`${reminderMessage}`);
}


export async function handleClassFeedbackClick() {
    const normalizedStats = normalizeFeedbackStatInputs(document);
    if (!normalizedStats.valid) {
        return;
    }

    const canSubmit = await validateBeforeClassFeedbackSubmit("词汇课");
    if (!canSubmit) {
        return;
    }


    // 获取用户输入数据
    const userName = document.getElementById("userName").value;
    const newLearnedWordsText = document.getElementById('newLearnedWords').value.trim();
    const newWordCountFromText = countEnglishWords(newLearnedWordsText);
    const newWordInput = document.getElementById("newWord");
    const newWordInputText = newWordInput.value.replace(/\s/g, ''); // 移除所有空格
    let newWord = newWordInputText ? newWordInputText.split('+').reduce((sum, num) => {
        const parsedNum = parseInt(num, 10);
        return sum + (isNaN(parsedNum) ? 0 : parsedNum);
    }, 0) : 0;
    const currentPlatformId = getCurrentPlatformId();
    const shouldConfirmNewWordReplacement = currentPlatformId === DEFAULT_PLATFORM_ID && newWordCountFromText !== newWord;

    if (shouldConfirmNewWordReplacement) {
        const confirmReplace = confirm(`新学单词实际数量为 ${newWordCountFromText}，与手动输入的 ${newWord} 不同。是否要自动替换？`);
        if (confirmReplace) {
            newWordInput.value = newWordCountFromText;
            newWord = newWordCountFromText; // 重新赋值给 newWord 变量
        }
    }

    const reviewWordInputText = document.getElementById("reviewWord").value.replace(/\s/g, ''); // 移除所有空格
    const reviewWordCount = reviewWordInputText ? reviewWordInputText.split('+').reduce((sum, num) => {
        const parsedNum = parseInt(num, 10);
        return sum + (isNaN(parsedNum) ? 0 : parsedNum);
    }, 0) : 0;
    const reviewforgetWord = document.getElementById("reviewforgetWord").value;
    const reviewCorrectRate = ((reviewWordCount - reviewforgetWord) / reviewWordCount * 100).toFixed(0);
    const forgetWord = parseInt(document.getElementById("forgetWord").value) || 0;
    const correctRate = ((newWord - forgetWord) / newWord * 100).toFixed(0);

    const inputText = document.getElementById('preTestWord').value.replace(/\s/g, ''); // 移除所有空格
    let preTestWord = inputText ? inputText.split('+').reduce((sum, num) => {
        const parsedNum = parseInt(num, 10);
        return sum + (isNaN(parsedNum) ? 0 : parsedNum);
    }, 0) : 0;

    // 生成反馈报告
    let feedbackMessage = `【${userName}今日学习反馈】<br><br>`;

    // Initialize the index counter
    let index = 1;

    // Only include review word feedback if reviewWordCount is more than 0
    if (reviewWordCount > 0) {
        feedbackMessage += `${index++}.九宫格复习${reviewWordCount}词，遗忘${reviewforgetWord}词，正确率${reviewCorrectRate}%；<br><br>`;
    }

    // Always include the pre-test and new word feedback
    feedbackMessage += `${index++}.`
    if (preTestWord > newWord) {
        feedbackMessage += `学前检测${preTestWord}词，`
    }
    feedbackMessage += `新学${newWord}词，遗忘${forgetWord}词，正确率${correctRate}%<br><br>`;


    // Include the motivational message
    feedbackMessage += `${index++}.🎉陪伴 ${userName} 学习非常开心~ ${userName} ${getRandomFeedback()} 认真且努力的${userName}一定能抵达梦想的彼岸。🚀🚀🚀<br><br>`;

    // Always include the reminder for the 21-day review
    feedbackMessage += `${index++}.严格按照 21 天抗遗忘复习表来复习哟!<br><br><br><br>`;

    // Always include the motto
    feedbackMessage += `💟今日寄语💟<br><br>${getRandomMotto()}`;

    // 获取课程日期
    const classDateTime = document.getElementById("classDateTime").value;
    if (classDateTime) {
        const classDate = formatLocalDateYmd(classDateTime);
        const classDuration = parseFloat(document.getElementById("classDuration").value);
        storeClassStatistics(userName, classDate, newWord, reviewWordCount, classDuration, "词汇课", forgetWord);

        // ✅ 存储 newLearnedWords 到 IndexedDB
        storeNewLearnedWords(userName, newLearnedWordsText);

        // 计算第21天的复习日期
        const reviewDate = new Date(classDateTime);
        reviewDate.setDate(reviewDate.getDate() + 21);
        // 将复习日期格式化为 YYYY-MM-DD 格式
        const formattedReviewDate = formatLocalDateYmd(reviewDate);
        // 获取 localStorage 中现有的末次复习日期
        const reviewKey = window.APP_MEETING_CONFIG.studentDataKey(`${userName}_末次复习`);
        const existingReviewDate = localStorage.getItem(reviewKey);

        // 仅当 formattedReviewDate 大于现有日期时，才更新 localStorage
        if (!existingReviewDate || formattedReviewDate > existingReviewDate) {
            localStorage.setItem(reviewKey, formattedReviewDate);
        }
        // 显示复习日期
        document.getElementById('reviewDateLabel').textContent = `末次复习: ${localStorage.getItem(reviewKey)}`;
    } else {
        alert("请选择有效的课程日期。");
        return;
    }

    // 复制到剪贴板并弹窗显示
    copyToClipboard(feedbackMessage);
    showLongText(feedbackMessage, {duration: 2600, showCloseButton: true});
}

const DB_NAME = 'FeedbackDB';
const DB_VERSION = 2
const STORE_NAME_FORGET = 'feedbackData';
const STORE_NAME_LEARNED = 'newLearnedWords';

async function initDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(window.APP_MEETING_CONFIG.studentDataKey(DB_NAME), DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;

            if (!db.objectStoreNames.contains(STORE_NAME_LEARNED)) {
                db.createObjectStore(STORE_NAME_LEARNED, {keyPath: 'userName'});
            }

            if (!db.objectStoreNames.contains(STORE_NAME_FORGET)) {
                db.createObjectStore(STORE_NAME_FORGET, {keyPath: 'userName'});
            }
        };

        request.onsuccess = (event) => resolve(event.target.result);
        request.onerror = (event) => reject(event.target.error);
    });
}

export async function generateReport() {
    const userName = document.getElementById("userName").value;
    const teacherNameElement = document.getElementById("teacherName");
    const coachName = teacherNameElement.options[teacherNameElement.selectedIndex].text;

    // 合并包含所选userName的数据
    let allClassStats = {};
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (getCurrentPlatformId() === "zhixiaoyi"
            ? key === window.APP_MEETING_CONFIG.studentDataKey(`${userName}_classStatistics`)
            : key.includes(userName) && !key.endsWith(":zhixiaoyi")) {
            const storedValue = localStorage.getItem(key);
            if (storedValue) {
                try {
                    const stats = JSON.parse(storedValue);
                    Object.assign(allClassStats, stats);
                } catch (error) {
                    console.error(`解析 ${key} 时出错:`, error);
                }
            }
        }
    }

    if (Object.keys(allClassStats).length === 0) {
        alert("没有找到数据可供下载！");
        return;
    }

    const { startDate, endDate } = getStatsDateRangeSelection();

    let validEntries = 0;
    let sortedEntries = [];
    let totalNewWords = 0;
    let totalReviewWords = 0;
    let totalUsedHours = 0; // 新增：统计已用课时


    Object.entries(allClassStats).forEach(([key, stats]) => {
        const isVocabClass = !key.includes('_') || (stats.type === "词汇课" || stats.type === "阅读完型语法课" || stats.type === "体验课");
        if (!isVocabClass) return;

        const hasValidNewWord = Number.isFinite(Number(stats?.newWord));
        const hasValidReviewWordCount = Number.isFinite(Number(stats?.reviewWordCount));
        if (!hasValidNewWord || !hasValidReviewWordCount) return;

        const newWord = Number(stats.newWord);
        const reviewWordCount = Number(stats.reviewWordCount);

        const date = stats.date || key;
        const recordDate = parseStoredDateToLocalDate(date);
        recordDate.setHours(0, 0, 0, 0);

        if (recordDate >= startDate && recordDate <= endDate) {
            // 累加已用课时（处理可能的未定义情况）
            totalUsedHours += parseFloat(stats.duration) || 0;

            const weekDay = recordDate.toLocaleString('zh-CN', {weekday: 'short'});
            const formattedDate = `${String(recordDate.getMonth() + 1).padStart(2, '0')}-${String(recordDate.getDate()).padStart(2, '0')}`;

            let courseType = stats.type || "词汇课";
            if (courseType === "词汇课") {
                let duration = stats.duration;
                if (typeof duration === 'undefined') {
                    duration = (newWord < 20) ? 0.5 : 1;
                }
                courseType = duration === 0.5 ? "半词课" : "词汇课";
            } else if (courseType === "阅读完型语法课") {
                courseType = "阅语课";
            } else if (courseType === "体验课") {
                courseType = "体验课";
            }

            sortedEntries.push({
                date: recordDate,
                formatted: `${formattedDate} (${weekDay}) | ${courseType} | ${newWord} | ${reviewWordCount}`,
                year: recordDate.getFullYear(),
                newWord,
                reviewWordCount,
                courseType
            });


            totalNewWords += newWord;
            totalReviewWords += reviewWordCount;
            validEntries++;
        }
    });

    if (validEntries === 0) {
        alert("没有找到数据可供下载！");
        return;
    }

    sortedEntries.sort((a, b) => a.date - b.date);

    // 获取总课时（从input获取）
    const totalHoursInput = localStorage.getItem(window.APP_MEETING_CONFIG.studentDataKey(`${userName}_总课时`)) || '0';
    const totalHours = parseFloat(totalHoursInput) || 0;
    // 计算剩余课时
    const remainingHours = (totalHours - totalUsedHours).toFixed(1);

    // 构建报告文本内容
    let reportContent = `【正课学习数据统计】\n`;
    reportContent += `学员: ${userName}\n`;
    reportContent += `教练: ${coachName}\n\n`;

    reportContent += `📌 本期学习总览\n`;
    reportContent += `新学单词：${totalNewWords} 词\n`;
    reportContent += `九宫格复习：${totalReviewWords} 词\n\n`;

    reportContent += `📅 正课学习详情\n`;
    reportContent += `日期     | 课程类型 | 新词  | 九宫格\n`;
    reportContent += `--------------------------------\n`;

    let currentYear = null;
    sortedEntries.forEach(entry => {
        if (entry.year !== currentYear) {
            currentYear = entry.year;
            reportContent += `**${currentYear}年**\n`;
        }
        reportContent += `${entry.formatted}\n`;
    });

    // 结尾说明
    reportContent += `\n📢 以上数据仅统计${userName}在正课中的学习情况，不包含课后的抗遗忘复习。\n`;
    reportContent += `💪 ${userName}，继续稳步积累，保持进步！\n\n`;

    // 新增：课时统计部分
    reportContent += `⏰ 课时统计\n`;
    reportContent += `已用课时：${totalUsedHours.toFixed(1)} 小时\n`;
    const includeHoursInfo = document.getElementById("includeHoursInfo")?.checked;
    if (includeHoursInfo) {
        reportContent += `总课时：${totalHours.toFixed(1)} 小时\n`;
        reportContent += `剩余课时：${remainingHours} 小时`;
    }

    // 复制到剪贴板
    copyToClipboard(reportContent);

    // 下载报告
    const blob = new Blob([reportContent], {type: 'text/plain'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${userName}_学习报告.txt`;
    link.click();
}

function formatDateTime(dateTimeString) {
    const options = {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        hour12: false
    };
    const formattedDateTime = new Date(dateTimeString).toLocaleString('zh-CN', options);
    return formattedDateTime;
}

function formatDateTimeWeekly(dateTimeString) {
    const options = {
        weekday: 'long',
        hour: 'numeric',
        minute: 'numeric',
        hour12: false
    };
    const formattedDateTime = new Date(dateTimeString).toLocaleString('zh-CN', options);
    return `${formattedDateTime}`;
}

function escapeCsvCell(value) {
    const rawText = String(value ?? "");
    const text = typeof value === 'string' && /^[=+\-@]/.test(rawText) ? `'${rawText}` : rawText;
    if (/[",\n]/.test(text)) {
        return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
}

function getTrialSalaryHourlyRate(platformId) {
    const trialRateByPlatform = {
        maisuiyingyu: 20,
        baifendii: 30,
        lixiaolaila: 40
    };
    return trialRateByPlatform[normalizePlatformId(platformId)] || trialRateByPlatform[DEFAULT_PLATFORM_ID];
}

function getVocabSalaryHourlyRate(platformId) {
    const vocabRateByPlatform = {
        baifendii: 48,
        lixiaolaila: 50
    };
    return vocabRateByPlatform[normalizePlatformId(platformId)] || vocabRateByPlatform[DEFAULT_PLATFORM_ID];
}

function getSalaryHourlyRate(type, platformId) {
    if (platformId === "zhixiaoyi") {
        const rate = window.APP_MEETING_CONFIG.getSalaryRate(platformId, type);
        if (!rate) throw new Error(`芝小忆未配置课型单价：${type}`);
        return rate.hourlyRate;
    }
    if (type === "词汇课") return getVocabSalaryHourlyRate(platformId);
    if (type === "阅读完型语法课") return 55;
    if (type === "体验课") return getTrialSalaryHourlyRate(platformId);
    return 50;
}

export async function generateSalaryReport() {
    const teacherName = document.getElementById("teacherName").value;
    const teacherDisplayName = document.getElementById("teacherName").options[document.getElementById("teacherName").selectedIndex].text;
    const range = getStatsDateRangeSelection();
    const statsPeriodLabel = range.mode === 'month'
        ? range.yearMonth
        : `${formatLocalDateYmd(range.startDate)} 至 ${formatLocalDateYmd(range.endDate)}`;
    const filePeriodLabel = range.mode === 'month'
        ? range.yearMonth
        : `${formatLocalDateYmd(range.startDate)}_${formatLocalDateYmd(range.endDate)}`;

    const currentPlatformId = getCurrentPlatformId();
    const startDateYmd = formatLocalDateYmd(range.startDate);
    const endDateYmd = formatLocalDateYmd(range.endDate);
    if (currentPlatformId === 'baifendii') {
        try {
            const historyResults = await createYangKaidiWordReviewRepository().getAllResults();
            const historySync = syncBfdHistoryReviewResults(localStorage, '杨开迪', historyResults);
            if (!historySync.ok) displayToast(historySync.error || '模式 2 工资数据同步失败');
        } catch (error) {
            displayToast(`模式 2 工资数据读取失败：${error.message}`);
        }
    }
    const extraReviewSelection = currentPlatformId === 'baifendii'
        ? selectBfdExtraReviewFeeRecords(
            localStorage.getItem(BFD_EXTRA_REVIEW_FEE_STORAGE_KEY),
            startDateYmd,
            endDateYmd
        )
        : { ok: true, records: [], warnings: [] };
    const extraReviewFeeRecords = extraReviewSelection.ok ? extraReviewSelection.records : [];
    const storedStudentNames = [];
    const statsSuffix = window.APP_MEETING_CONFIG.studentDataKey('_classStatistics', currentPlatformId);
    for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index) || '';
        if (key.endsWith(statsSuffix)) {
            storedStudentNames.push(key.slice(0, -statsSuffix.length).trim());
        }
    }
    const normalizeSalaryStudentName = (value) => {
        const trimmed = String(value || '').trim();
        return globalThis.StudentNameAlias?.normalizeStudentName?.(trimmed) || trimmed;
    };
    const hiddenSalaryStudentNames = new Set(
        loadHiddenStudents().map((item) => normalizeSalaryStudentName(item.name))
    );
    const formatSalaryStudentName = (value) => formatSalaryStudentDisplayName(
        normalizeSalaryStudentName(value),
        hiddenSalaryStudentNames
    );
    const allStudents = Array.from(new Set([
        ...getMergedStudentNames(teacherName),
        ...storedStudentNames,
        ...extraReviewFeeRecords.map((record) => record.studentName)
    ].filter(Boolean)));

    if (!extraReviewSelection.ok) {
        displayToast(extraReviewSelection.warnings[0] || 'BFD 额外复习计费账本读取失败');
    } else if (extraReviewSelection.warnings.length > 0) {
        displayToast(`已跳过 ${extraReviewSelection.warnings.length} 条无效 BFD 复习计费记录`);
    }

    let totalHoursVocab = 0;     // 词汇课总课时
    let totalHoursReading = 0;   // 阅读课总课时
    let totalHoursTrial = 0;     // 体验课总课时
    let totalSalaryAll = 0;
    let reportContent = `【${teacherDisplayName} 综合课工资明细】\n`;
    reportContent += `统计范围: ${statsPeriodLabel}\n\n`;

    let allRecords = [];  // 用于存储所有记录

    allStudents.forEach(userName => {
        const canonicalStudentName = normalizeSalaryStudentName(userName);

        const statsKey = window.APP_MEETING_CONFIG.studentDataKey(`${userName}_classStatistics`, currentPlatformId);
        const classStats = JSON.parse(localStorage.getItem(statsKey)) || {};

        Object.entries(classStats).forEach(([key, stats]) => {
            // 获取日期
            let date = key;
            if (key.includes('_')) {
                date = stats.date;
            }

            const recordDate = parseStoredDateToLocalDate(date);
            recordDate.setHours(0, 0, 0, 0);

            if (recordDate >= range.startDate && recordDate <= range.endDate) {
                let duration = stats.duration;
                if (typeof duration === 'undefined') {
                    duration = (stats.newWord < 20) ? 0.5 : 1;
                }
                duration = Number(duration);
                if (!Number.isFinite(duration) || duration <= 0) return;

                const type = stats.type || "词汇课";
                const recordPlatform = normalizePlatformId(stats.platform || DEFAULT_PLATFORM_ID);
                if (recordPlatform !== currentPlatformId) return;

                // 将记录添加到数组中
                allRecords.push({
                    userName: canonicalStudentName,
                    date,
                    type,
                    duration,
                    platform: recordPlatform,
                    hourlyRate: getSalaryHourlyRate(type, recordPlatform)
                });
            }
        });
    });

    // 按日期排序所有记录
    allRecords.sort((a, b) => compareStoredDate(a.date, b.date));

    // 生成报表内容
    reportContent += "学生姓名 | 日期       | 课程类型 | 课时 | 课时费\n";
    reportContent += "--------------------------------------------------------\n";

    // 输出排序后的记录并统计每个学生的数据
    allRecords.forEach(record => {
        const lessonFee = record.duration * record.hourlyRate;
        reportContent += `${formatSalaryStudentName(record.userName).padEnd(6)} | ${record.date} | ${record.type.padEnd(12)} | ${record.duration.toString().padEnd(4)} | ${lessonFee}元${estimateLabel(record.type)}\n`;

        // 累加总课时和学生工资
        switch (record.type) {
            case "词汇课":
                totalHoursVocab += record.duration;
                break;
            case "阅读完型语法课":
                totalHoursReading += record.duration;
                break;
            case "体验课":
                totalHoursTrial += record.duration;
                break;
        }
    });

    const studentStats = buildSalaryStudentStats({
        classRecords: allRecords,
        extraReviewRecords: extraReviewFeeRecords,
        platformId: currentPlatformId,
        normalizeStudentName: normalizeSalaryStudentName
    });

    if (allRecords.length === 0 && extraReviewFeeRecords.length === 0) {
        alert('所选统计范围内没有找到工资数据。');
        return;
    }

    if (extraReviewFeeRecords.length > 0) {
        reportContent += "\nBFD 额外抗遗忘复习明细:\n";
        reportContent += "学生姓名 | 复习时间         | 复习词数 | 计费档位 | 费用\n";
        reportContent += "--------------------------------------------------------------\n";
        extraReviewFeeRecords.forEach((record) => {
            reportContent += `${formatSalaryStudentName(record.studentName).padEnd(6)} | ${record.reviewTime.replace('T', ' ')} | ${record.totalWords} | ${record.pricingTier} | ${record.feeAmount}元\n`;
        });
    }

    // 添加学生总计
    reportContent += "\n学生总计:\n";

    // Sort studentStats by total fee in descending order
    const sortedStudentStats = Object.entries(studentStats).sort((a, b) => b[1].fee - a[1].fee);

    sortedStudentStats.forEach(([student, stat]) => {
        reportContent += `${formatSalaryStudentName(student).padEnd(6)}: ${stat.hours.toFixed(2)}小时, 正课${stat.classFee}元, 额外复习${stat.extraReviewCount}次/${stat.extraReviewFee}元, 合计${stat.fee}元\n`;
    });

    // 添加总计数据
    reportContent += "\n========== 总计 ==========\n";

    // 计算各类课程工资
    const salaryVocab = allRecords
        .filter((record) => record.type === "词汇课")
        .reduce((sum, record) => sum + record.duration * record.hourlyRate, 0);
    const readingRate = getSalaryHourlyRate("阅读完型语法课", currentPlatformId);
    const salaryReading = totalHoursReading * readingRate;
    function estimateLabel(type) {
        return window.APP_MEETING_CONFIG.getSalaryRate(currentPlatformId, type)?.estimated ? "（暂估）" : "";
    }
    const totalLabel = allRecords.some(record => estimateLabel(record.type)) ? "工资总计（暂估）" : "工资总计";
    const salaryTrial = allRecords
        .filter((record) => record.type === "体验课")
        .reduce((sum, record) => sum + record.duration * record.hourlyRate, 0);
    const totalExtraReviewFee = extraReviewFeeRecords.reduce((sum, record) => sum + record.feeAmount, 0);
    totalSalaryAll = salaryVocab + salaryReading + salaryTrial + totalExtraReviewFee;

    if (totalHoursVocab > 0) {
        reportContent += `词汇课总课时: ${totalHoursVocab} 小时\n`;
        reportContent += `词汇课工资（按平台单价）: ${salaryVocab} 元\n`;
    }
    if (totalHoursReading > 0) {
        reportContent += `阅读课总课时: ${totalHoursReading} 小时\n`;
        reportContent += `阅读课工资（${readingRate}元/时）: ${salaryReading} 元${estimateLabel("阅读完型语法课")}\n`;
    }
    if (totalHoursTrial > 0) {
        reportContent += `体验课总课时: ${totalHoursTrial} 小时\n`;
        reportContent += `体验课工资（按平台单价）: ${salaryTrial} 元${estimateLabel("体验课")}\n`;
    }
    if (extraReviewFeeRecords.length > 0) {
        reportContent += `BFD 额外抗遗忘复习: ${extraReviewFeeRecords.length} 次\n`;
        reportContent += `BFD 额外抗遗忘复习费用: ${totalExtraReviewFee} 元\n`;
    }
    reportContent += `\n${totalLabel}: ${totalSalaryAll} 元\n`;

    const csvRows = [];
    csvRows.push(["学生姓名", "日期", "课程类型", "课时", "单价", "课时费(元)"]);
    allRecords.forEach((record) => {
        const lessonFee = record.duration * record.hourlyRate;
        csvRows.push([formatSalaryStudentName(record.userName), record.date, record.type + estimateLabel(record.type), record.duration, record.hourlyRate, lessonFee]);
    });

    if (extraReviewFeeRecords.length > 0) {
        csvRows.push([]);
        csvRows.push(["BFD 额外抗遗忘复习明细"]);
        csvRows.push(["学生姓名", "复习时间", "复习词数", "计费档位", "次数", "费用(元)"]);
        extraReviewFeeRecords.forEach((record) => {
            csvRows.push([formatSalaryStudentName(record.studentName), record.reviewTime.replace('T', ' '), record.totalWords, record.pricingTier, 1, record.feeAmount]);
        });
    }

    csvRows.push([]);
    csvRows.push(["学生总计", "正课总课时", "正课工资(元)", "额外复习次数", "额外复习费用(元)", "工资合计(元)"]);
    sortedStudentStats.forEach(([student, stat]) => {
        csvRows.push([
            formatSalaryStudentName(student),
            Number(stat.hours.toFixed(2)),
            Number(stat.classFee.toFixed(2)),
            stat.extraReviewCount,
            Number(stat.extraReviewFee.toFixed(2)),
            Number(stat.fee.toFixed(2))
        ]);
    });

    csvRows.push([]);
    csvRows.push(["课程类型", "总课时", "时薪(元)", "工资(元)"]);
    if (totalHoursVocab > 0) csvRows.push(["词汇课", totalHoursVocab, "按平台单价", salaryVocab]);
    if (totalHoursReading > 0) csvRows.push(["阅读完型语法课" + estimateLabel("阅读完型语法课"), totalHoursReading, readingRate, salaryReading]);
    if (totalHoursTrial > 0) csvRows.push(["体验课" + estimateLabel("体验课"), totalHoursTrial, "按平台单价", salaryTrial]);
    if (extraReviewFeeRecords.length > 0) csvRows.push(["BFD 额外抗遗忘复习", extraReviewFeeRecords.length, "按词数档位", totalExtraReviewFee]);
    csvRows.push([totalLabel, "", "", Number(totalSalaryAll.toFixed(2))]);

    const csvContent = "\uFEFF" + csvRows.map((row) => row.map(escapeCsvCell).join(",")).join("\n");
    const blob = new Blob([csvContent], {type: 'text/csv;charset=utf-8'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${teacherDisplayName}_${filePeriodLabel}_课时工资.csv`;
    link.click();
    if (currentPlatformId === "zhixiaoyi") {
        const detail = document.createElement("pre");
        detail.textContent = reportContent;
        showAlert(detail.outerHTML);
    }
}

// 定义 generateWordReport 函数
export async function generateWordReport() {
    try {
        // ===== 增强docx库加载逻辑（添加5秒超时）===== [2,3](@ref)
        if (!window.docx) {
            await new Promise((resolve, reject) => {
                const timeoutId = setTimeout(() =>
                    reject(new Error('docx库加载超时')), 5000
                );
                window.addEventListener('docxLoaded', () => {
                    clearTimeout(timeoutId);
                    resolve();
                });
            });
        }

        const {
            Document,
            Packer,
            Paragraph,
            TextRun,
            AlignmentType
        } = window.docx;

        // ===== 数据获取增强 ===== [6,8](@ref)
        const db = await initDB();
        const tx = db.transaction(STORE_NAME_LEARNED, 'readonly');
        const store = tx.objectStore(STORE_NAME_LEARNED);
        const userName = document.getElementById("userName")?.value || '未命名用户';
        const teacherSelect = document.getElementById("teacherName");
        const teacherName = teacherSelect?.options[teacherSelect.selectedIndex]?.text || '未指定教练';

        const indexDBData = await new Promise((resolve, reject) => {
            const request = store.get(userName);
            request.onsuccess = () => resolve(request.result || {});
            request.onerror = () => reject(request.error);
        });

        // ===== 关键空值保护 ===== [6,8](@ref)
        const learnedWordsMap = indexDBData?.newLearnedWords || {};
        const range = getStatsDateRangeSelection();
        const { startDate, endDate } = range;

        // ===== 数据过滤增强 ===== [6,8](@ref)
        const filteredNewWordsEntries = Object.entries(learnedWordsMap)
            .filter(([dateStr, words]) => {
                const date = parseStoredDateToLocalDate(dateStr);
                date.setHours(0, 0, 0, 0);
                return date >= startDate &&
                    date <= endDate &&
                    typeof words === 'string' &&
                    words.trim().length > 0; // 严格过滤空字符串
            })
            .sort(([a], [b]) => new Date(b) - new Date(a));

        if (filteredNewWordsEntries.length === 0) {
            const periodLabel = range.mode === 'month' ? `${range.yearMonth}` : `最近${range.dayRange}天`;
            alert(`在${periodLabel}内未找到学习记录`);
            return;
        }

        // ===== 文档生成空值保护 ===== [6](@ref)
        const combinedDoc = new Document({
            sections: [{
                children: [
                    // 学习资料部分
                    new Paragraph({
                        text: '正课资料（中英文）',
                        heading: 'Heading1',
                        alignment: AlignmentType.CENTER,
                    }),
                    new Paragraph({text: `用户：${userName}`, alignment: AlignmentType.LEFT}),
                    new Paragraph({text: `教练：${teacherName}`, alignment: AlignmentType.LEFT}),
                    new Paragraph({text: ''}),
                    ...generateTableSections(filteredNewWordsEntries, true, true),
                    new Paragraph({
                        children: [
                            new TextRun({
                                text: '请家长和学生需将文档打印出来，完成词义记忆和拼写练习，并对应中英文版进行批改。',
                                bold: true,
                                size: 28,
                                color: 'C47F3E',
                            })
                        ],
                        spacing: {before: 300},
                        alignment: AlignmentType.LEFT,
                    }),
                    // 英文默写部分前空白行（使用数组展开简化代码）
                    ...[...Array(4)].map(() => new Paragraph({text: ''})),

                    // 英文默写部分
                    new Paragraph({
                        text: '词义记忆（英文）',
                        heading: 'Heading1',
                        alignment: AlignmentType.CENTER,
                    }),
                    new Paragraph({text: `用户：${userName}`, alignment: AlignmentType.LEFT}),
                    new Paragraph({text: `教练：${teacherName}`, alignment: AlignmentType.LEFT}),
                    new Paragraph({text: ''}),
                    ...generateTableSections(filteredNewWordsEntries, true, false),

                    // 中文默写部分
                    new Paragraph({
                        text: '拼写练习（中文）',
                        heading: 'Heading1',
                        alignment: AlignmentType.CENTER,
                    }),
                    new Paragraph({text: `用户：${userName}`, alignment: AlignmentType.LEFT}),
                    new Paragraph({text: `教练：${teacherName}`, alignment: AlignmentType.LEFT}),
                    new Paragraph({text: ''}),
                    ...generateTableSections(filteredNewWordsEntries, false, true),
                    new Paragraph({text: ''}),
                    new Paragraph({text: ''}),
                    // 添加空值保护[6](@ref)
                    ...(filteredNewWordsEntries.length === 1 && createReviewScheduleTable(filteredNewWordsEntries[0][0], userName)
                        ? [createReviewScheduleTable(filteredNewWordsEntries[0][0], userName)]
                        : [])
                ]
            }]
        });

        // ===== 文件导出 =====
        const combinedBlob = await Packer.toBlob(combinedDoc);
        const combinedLink = document.createElement("a");
        combinedLink.href = URL.createObjectURL(combinedBlob);
        const formattedDate = new Date().toISOString().slice(0, 10);
        combinedLink.download = `学习资料_${userName}_${formattedDate}.docx`;
        combinedLink.click();

    } catch (error) {
        console.error('生成报告失败:', error);
        alert(`报告生成失败: ${error.message}`);
    }
}

// 工具函数：生成词汇表格段落
function generateTableSections(entries, showEnglish, showChinese) {
    const {
        Paragraph,
        Table,
        TableRow,
        TableCell,
        TextRun,
        WidthType,
        BorderStyle,
        AlignmentType
    } = window.docx;

    // 替代正则方式的更智能分词逻辑
    function parseWordPair(pair) {
        pair = pair.trim();
        const chineseCharIndex = pair.search(/[\u4e00-\u9fa5]/);
        if (chineseCharIndex === -1) {
            return [pair.trim(), '缺失中文'];
        }

        let leftPart = pair.slice(0, chineseCharIndex).trim();
        let rightPart = pair.slice(chineseCharIndex).trim();

        // 判断括号数量是否匹配
        const openParens = (leftPart.match(/\(/g) || []).length;
        const closeParens = (leftPart.match(/\)/g) || []).length;

        // 如果左括号多于右括号，把最后一个左括号移入 rightPart
        if (openParens > closeParens) {
            const lastOpenIndex = leftPart.lastIndexOf('(');
            if (lastOpenIndex !== -1) {
                // 拆出括号和剩余英文部分
                const removedParen = leftPart.slice(lastOpenIndex);
                leftPart = leftPart.slice(0, lastOpenIndex).trim();
                rightPart = removedParen + rightPart;
            }
        }

        return [leftPart.trim(), rightPart.trim()];
    }


    return entries.flatMap(([dateStr, words]) => {
        const wordPairs = words.trim().split('\n').map(pair => {
            const [english, chinese] = parseWordPair(pair);
            if (english && chinese) {
                return [english, chinese];
            }
            return []; // skip badly formatted lines
        });

        const tableRows = wordPairs.map((pair, index) => {
            if (pair.length >= 2) {
                return new TableRow({
                    children: [
                        new TableCell({
                            children: [new Paragraph(String(index + 1))]
                        }),
                        new TableCell({
                            children: [new Paragraph(showEnglish ? pair[0] : '')]
                        }),
                        new TableCell({
                            children: [new Paragraph(showChinese ? pair[1] : '')]
                        })
                    ]
                });
            } else {
                return new TableRow({
                    children: [
                        new TableCell({children: [new Paragraph(String(index + 1))]}),
                        new TableCell({children: [new Paragraph('格式错误')]}),
                        new TableCell({children: [new Paragraph('格式错误')]})
                    ]
                });
            }
        });

        return [
            new Paragraph({
                text: `词汇日期：${dateStr}`,
                heading: 'Heading2',
                alignment: AlignmentType.LEFT,
            }),
            new Table({
                width: {size: 100, type: WidthType.PERCENTAGE},
                columnWidths: [500, 800, 800],
                rows: [
                    new TableRow({
                        children: [
                            new TableCell({
                                width: {size: 3, type: WidthType.PERCENTAGE},
                                shading: {
                                    fill: "ADD8E6",
                                    transparency: 0,
                                },
                                children: [new Paragraph({
                                    children: [new TextRun({text: '序', bold: true})]
                                })]
                            }),
                            new TableCell({
                                width: {size: 48.5, type: WidthType.PERCENTAGE},
                                margins: {
                                    left: 200,
                                },
                                shading: {
                                    fill: "ADD8E6",
                                    transparency: 0,
                                },
                                children: [new Paragraph({
                                    children: [new TextRun({text: '英语', bold: true})]
                                })]
                            }),
                            new TableCell({
                                width: {size: 48.5, type: WidthType.PERCENTAGE},
                                margins: {
                                    left: 200,
                                },
                                shading: {
                                    fill: "ADD8E6",
                                    transparency: 0,
                                },
                                children: [new Paragraph({
                                    children: [new TextRun({text: '中文', bold: true})]
                                })]
                            })
                        ]
                    }),
                    ...tableRows
                ],
                borders: {
                    top: {style: BorderStyle.SINGLE, size: 1},
                    bottom: {style: BorderStyle.SINGLE, size: 1},
                    left: {style: BorderStyle.SINGLE, size: 1},
                    right: {style: BorderStyle.SINGLE, size: 1},
                    insideHorizontal: {style: BorderStyle.SINGLE, size: 1},
                    insideVertical: {style: BorderStyle.SINGLE, size: 1}
                }
            }),
            new Paragraph({text: ""}) // 空行
        ];
    });
}

function createReviewScheduleTable(dateStr, userName) {
    const {
        Document,
        Packer,
        Paragraph,
        Table,
        TableRow,
        TableCell,
        TextRun,
        WidthType,
        BorderStyle,
        AlignmentType,
        VerticalAlign
    } = window.docx;

    // 检查是否是当日数据
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const entryDate = new Date(dateStr);
    entryDate.setHours(0, 0, 0, 0);
    if (entryDate.getTime() !== today.getTime()) return null;

    // 生成复习日期数组
    const intervals = [1, 2, 3, 6, 9, 12, 15, 17, 19, 21];
    const reviewDates = intervals.map(offset => {
        const d = new Date(today);
        d.setDate(d.getDate() + offset);
        return new Intl.DateTimeFormat('zh-CN', {month: '2-digit', day: '2-digit'}).format(d);
    });

    // 创建带样式的段落（复用函数）
    const createCenteredParagraph = (text) => {
        return new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({text, font: '微软雅黑', size: 22})]
        });
    };

    return new Table({
        width: {size: 100, type: WidthType.PERCENTAGE},
        columnWidths: [2000, 800, 800, 800, 800, 800, 800, 800, 800, 800, 800],
        rows: [
            // 第几天行
            new TableRow({
                children: [
                    new TableCell({
                        verticalAlign: VerticalAlign.CENTER,
                        children: [createCenteredParagraph('第几天')]
                    }),
                    ...intervals.map(num => new TableCell({
                        verticalAlign: VerticalAlign.CENTER,
                        children: [createCenteredParagraph(num.toString())]
                    }))
                ]
            }),
            // 复习日期行
            new TableRow({
                children: [
                    new TableCell({
                        verticalAlign: VerticalAlign.CENTER,
                        children: [createCenteredParagraph('复习日期')]
                    }),
                    ...reviewDates.map(date => new TableCell({
                        verticalAlign: VerticalAlign.CENTER,
                        children: [createCenteredParagraph(date)]
                    }))
                ]
            }),
            // 遗忘词数行
            new TableRow({
                children: [
                    new TableCell({
                        verticalAlign: VerticalAlign.CENTER,
                        children: [createCenteredParagraph('遗忘词数')]
                    }),
                    ...Array(10).fill().map(() => new TableCell({
                        verticalAlign: VerticalAlign.CENTER,
                        children: [createCenteredParagraph('')]
                    }))
                ]
            })
        ],
        borders: {
            top: {style: BorderStyle.SINGLE, size: 1, color: "000000"},      // 黑色实线
            bottom: {style: BorderStyle.SINGLE, size: 1, color: "000000"},
            left: {style: BorderStyle.SINGLE, size: 1, color: "000000"},
            right: {style: BorderStyle.SINGLE, size: 1, color: "000000"},
            insideHorizontal: {style: BorderStyle.SINGLE, size: 1, color: "666666"}, // 灰色内边框
            insideVertical: {style: BorderStyle.SINGLE, size: 1, color: "666666"}
        }
    });
}

export async function generateForgetWordsReport() {
    if (!window.docx) {
        await new Promise(resolve => {
            window.addEventListener('docxLoaded', resolve);
        });
    }

    const {
        Document,
        Packer,
        Paragraph,
        TextRun,
        AlignmentType,
    } = window.docx;

    const db = await initDB();
    const tx = db.transaction(STORE_NAME_FORGET, 'readonly');
    const store = tx.objectStore(STORE_NAME_FORGET);
    const userName = document.getElementById("userName").value;
    const teacherName = document.getElementById("teacherName").options[document.getElementById("teacherName").selectedIndex].text;
    const request = store.get(userName);

    const indexDBData = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });

    const forgetWordsMap = indexDBData?.forgetWords || {};
    const range = getStatsDateRangeSelection();
    const { startDate, endDate } = range;

    const filteredForgetEntries = Object.entries(forgetWordsMap)
        .filter(([dateStr, words]) => {
            if (!words || !words.trim()) return false;
            const date = parseStoredDateToLocalDate(dateStr);
            date.setHours(0, 0, 0, 0);
            return date >= startDate && date <= endDate;
        })
        .sort(([a], [b]) => new Date(b) - new Date(a));

    if (filteredForgetEntries.length === 0) {
        const periodLabel = range.mode === 'month' ? range.yearMonth : `最近${range.dayRange}天`;
        alert(`在${periodLabel}内未找到遗忘词记录。`);
        return;
    }

    const doc = new Document({
        sections: [{
            children: [
                new Paragraph({
                    text: '复习课遗忘词（中英文）',
                    heading: 'Heading1',
                    alignment: AlignmentType.CENTER,
                }),
                new Paragraph({text: `用户：${userName}`, alignment: AlignmentType.LEFT}),
                new Paragraph({text: `教练：${teacherName}`, alignment: AlignmentType.LEFT}),
                new Paragraph({text: ''}),
                ...generateTableSections(filteredForgetEntries, true, true),
                new Paragraph({
                    children: [
                        new TextRun({
                            text: '请家长和学生需将文档打印出来，复习遗忘词汇，并对应中英文版进行默写练习。',
                            bold: true,
                            size: 28,
                            color: 'C47F3E',
                        })
                    ],
                    spacing: {before: 300},
                    alignment: AlignmentType.LEFT,
                }),
                new Paragraph({text: ''}),
                new Paragraph({text: ''}),
                new Paragraph({text: ''}),
                new Paragraph({text: ''}),

                new Paragraph({
                    text: '词义记忆（英文）',
                    heading: 'Heading1',
                    alignment: AlignmentType.CENTER,
                }),
                new Paragraph({text: `用户：${userName}`, alignment: AlignmentType.LEFT}),
                new Paragraph({text: `教练：${teacherName}`, alignment: AlignmentType.LEFT}),
                new Paragraph({text: ''}),
                ...generateTableSections(filteredForgetEntries, true, false),

                new Paragraph({
                    text: '拼写练习（中文）',
                    heading: 'Heading1',
                    alignment: AlignmentType.CENTER,
                }),
                new Paragraph({text: `用户：${userName}`, alignment: AlignmentType.LEFT}),
                new Paragraph({text: `教练：${teacherName}`, alignment: AlignmentType.LEFT}),
                new Paragraph({text: ''}),
                ...generateTableSections(filteredForgetEntries, false, true),
            ]
        }]
    });

    const blob = await Packer.toBlob(doc);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    const formattedDate = new Intl.DateTimeFormat('zh-CN', {
        year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(new Date()).replace(/\//g, '-');
    link.download = `复习课遗忘词汇_${userName}_${formattedDate}.docx`;
    link.click();
}

export function resetTotalButton() {
    const userName = document.getElementById("userName").value;
    //获取totalHours控件的值
    const totalHoursElement = parseFloat(document.getElementById("totalHours").value) || 0;
    const hoursKey = window.APP_MEETING_CONFIG.studentDataKey(`${userName}_总课时`);
    let totalHours = localStorage.getItem(hoursKey) || '0';
    if (parseFloat(totalHours) > 0) {
        if (!confirm(`当前总课时为 ${totalHours} 小时，确定要重置为 ${totalHoursElement} 小时吗？`)) {
            alert("操作已取消，未修改总课时。");
            return;
        }
    }
    localStorage.setItem(hoursKey, totalHoursElement.toString());
    alert(`总课时已重置为 ${totalHoursElement} 小时`);
}

// 保持 docx 加载逻辑不变
const docxScript = document.createElement('script');
docxScript.src = "https://unpkg.com/docx@7.7.0/build/index.js";
docxScript.onload = () => {
    window.docx = docx;
    console.log("✅ docx available?", window.docx);
    // 触发一个自定义事件，表示 docx 库已经加载完成
    const docxLoadedEvent = new Event('docxLoaded');
    window.dispatchEvent(docxLoadedEvent);
};
docxScript.onerror = () => {
    console.error('❌ Failed to load docx library. Check network or CDN.');
};
document.head.appendChild(docxScript);
