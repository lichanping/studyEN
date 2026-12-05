import {
    copyToClipboard,
    getRandomMotto,
    showAlert,
    getRandomFeedback,
    showLongText,
    storeClassStatistics,
    storeNewLearnedWords,
    validateBeforeClassFeedbackSubmit,
    filterLegacyStudents,
    formatLocalDateYmd,
    parseLocalDateYmd,
    resolveStudentDurationMinutes
} from './commonFunctions.js'

const setInitialDateTime = () => {
    const currentDate = new Date();
    currentDate.setHours(19, 50, 0, 0); // Set the time to 21:00 (9 PM)

    const year = currentDate.getFullYear();
    const month = String(currentDate.getMonth() + 1).padStart(2, '0'); // Months are zero-based
    const day = String(currentDate.getDate()).padStart(2, '0');
    const hours = String(currentDate.getHours()).padStart(2, '0');
    const minutes = String(currentDate.getMinutes()).padStart(2, '0');

    const formattedCurrentDate = `${year}-${month}-${day}T${hours}:${minutes}`;
    document.getElementById("classDateTime").value = formattedCurrentDate;
    document.getElementById("reviewTime").value = formattedCurrentDate;
};

// Attach the function to the "load" event of the window
window.addEventListener("load", setInitialDateTime);
window.addEventListener('load', initPlatformSelector);
window.addEventListener('load', updateUserNameOptions2);
window.addEventListener("load", updateLabel2);

const teacherData = {
    "liTeacher": {
        users: {
            "胡贝妮": {
                schedule: "每周1 胡贝妮 (七年级)",
                course: "【5.0】中考阅读真题",
                hours: [10, 0],
                duration: 1
            },
            "硕硕": {
                schedule: "每周7 硕硕 (四年级)",
                course: "【5.0】【中级】小学阅读50篇",
                hours: [11, 0],
                duration: 1
            },
            "徐智浩": {
                schedule: "徐智浩 (高一)",
                course: "【5.0】【高级】高中分级阅读_阅读理解_40篇",
                hours: [20, 0],
                duration: 1
            },
            "邸睿": {
                schedule: "邸睿(6年级)",
                course: "【5.0】【中级】初中阅读50篇",
                hours: [19, 0],
                duration: 1
            },
            "吴瑜鑫": {
                schedule: "每周2、4 19:30 吴瑜鑫 (六年级)",
                course: "【5.0】【高级】小学阅读20篇",
                hours: [19, 35],
                duration: 1
            },
        }
    },
    "shiTeacher": {
        users: {
            "硕硕2": {
                schedule: "每周周六下午3点+周日 10点 硕硕 (四年级)",
                course: "全册",
                hours: [15, 0],
            },
            "王泓俨2": {
                schedule: "每周 王泓俨 (高二)",
                course: "上海高考英语考纲词汇（乱序版）",
                hours: [20, 50],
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
    select.addEventListener("change", () => {
        const next = normalizePlatformId(select.value);
        localStorage.setItem(CURRENT_PLATFORM_STORAGE_KEY, next);
        updateUserNameOptions2();
    });
}

function loadCustomStudents() {
    try {
        const raw = localStorage.getItem(CUSTOM_STUDENTS_STORAGE_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
    } catch (_) {
        return [];
    }
}

function loadScheduleOverrideStudents() {
    try {
        const platformId = getCurrentPlatformId();
        const raw = localStorage.getItem(SCHEDULE_CONFIG_OVERRIDE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        const entries = Array.isArray(parsed?.entries) ? parsed.entries : [];
        const names = new Set();
        entries.forEach((entry) => {
            const entryPlatform = normalizePlatformId(entry?.platform || DEFAULT_PLATFORM_ID);
            if (entryPlatform !== platformId) return;
            const name = String(entry?.student || "").trim();
            if (name) names.add(name);
        });
        return [...names];
    } catch (_) {
        return [];
    }
}

export function updateUserNameOptions2() {
    const userNameSelect = document.getElementById("userName");
    const selectedTeacher = document.getElementById("teacherName").value;
    const platformId = getCurrentPlatformId();
    const previousValue = userNameSelect.value;
    userNameSelect.innerHTML = "";
    const teacherUserNames = platformId === DEFAULT_PLATFORM_ID
        ? filterLegacyStudents(Object.keys(teacherData[selectedTeacher].users))
        : [];

    const customStudentNames = loadCustomStudents().map((item) => {
        if (typeof item === "string") {
            return platformId === DEFAULT_PLATFORM_ID ? item : "";
        }
        if (!item || typeof item !== "object") return "";
        const itemPlatform = normalizePlatformId(item.platform || DEFAULT_PLATFORM_ID);
        return itemPlatform === platformId ? String(item.name || "") : "";
    }).filter(Boolean);

    const mergedNames = [];
    const seen = new Set();
    [teacherUserNames, filterLegacyStudents(loadScheduleOverrideStudents()), filterLegacyStudents(customStudentNames)].forEach((list) => {
        list.forEach((name) => {
            const trimmed = String(name || "").trim();
            if (!trimmed || seen.has(trimmed)) return;
            seen.add(trimmed);
            mergedNames.push(trimmed);
        });
    });

    mergedNames.forEach(userName => {
        const option = document.createElement("option");
        option.value = userName;
        option.textContent = userName;
        userNameSelect.appendChild(option);
    });
    if (previousValue && mergedNames.includes(previousValue)) {
        userNameSelect.value = previousValue;
        updateLabel2();
        return;
    }
    // Update the label for the first user in the list (if any)
    if (mergedNames.length > 0) {
        document.getElementById("userName").value = mergedNames[0];
        updateLabel2();  // Update the label with the first user's details
    } else {
        window.APP_MEETING_CONFIG.showEmptyStudentOption(userNameSelect);
        updateLabel2();  // No users, just update labels
    }
}

export function updateLabel2() {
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
    } else {
        courseLabel.textContent = '';
    }

    const year = currentDate.getFullYear();
    const month = String(currentDate.getMonth() + 1).padStart(2, '0'); // Months are zero-based
    const day = String(currentDate.getDate()).padStart(2, '0');
    const hours = String(currentDate.getHours()).padStart(2, '0');
    const minutes = String(currentDate.getMinutes()).padStart(2, '0');

    const formattedCurrentDate = `${year}-${month}-${day}T${hours}:${minutes}`;
    document.getElementById("classDateTime").value = formattedCurrentDate;
    document.getElementById("reviewTime").value = formattedCurrentDate;

    // 获取 localStorage 中 ${userName}_末次复习 的值
    const lastReviewDate = localStorage.getItem(window.APP_MEETING_CONFIG.studentDataKey(`${userName}_末次复习`));
    const reviewDateLabel = document.getElementById('reviewDateLabel');
    reviewDateLabel.style.color = '';
    reviewDateLabel.className = '';
    if (lastReviewDate) {
        const today = new Date();
        const tomorrow = new Date(today);
        tomorrow.setDate(today.getDate() + 1);
        const parsedLastReviewDate = parseLocalDateYmd(lastReviewDate);
        const isExpired = parsedLastReviewDate instanceof Date && !Number.isNaN(parsedLastReviewDate.getTime()) && parsedLastReviewDate <= tomorrow;
        reviewDateLabel.textContent = `末次复习: ${lastReviewDate}`;
        reviewDateLabel.style.color = isExpired ? 'red' : 'green';
    } else {
        reviewDateLabel.textContent = '';
    }
}


export function handleScheduleNotificationClick() {
    const userName = document.getElementById("userName").value;
    const courseLabel = document.getElementById("courseLabel").textContent.trim();
    const usesSmartTrainingCabin = window.APP_MEETING_CONFIG?.isSmartTrainingCabinRegularClassPlatform(getCurrentPlatformId());

    // Get the date and time from the input field
    const classDateTime = document.getElementById("classDateTime").value;
    const formattedDateTime = formatDateTimeWeekly(classDateTime);
    const thisDateTime = formatDateTime(classDateTime);

    var selectedDateTime = new Date(classDateTime);
    const currentTime = new Date();
    const timeDifference = Math.floor((selectedDateTime - currentTime) / 1000 / 60); // Difference in minutes, rounded down

    let notificationMessage;
    if (timeDifference > 0 && timeDifference <= 30) {
        notificationMessage = usesSmartTrainingCabin
            ? `【${thisDateTime}】<br><br>⏰我们的在线课程还有 **${timeDifference}** 分钟开始了，请做好准备，及时进入【智练舱】上课🔥<br><br>⚠️ 阅读正课固定使用智练舱，不使用腾讯会议，请勿进入腾讯会议室。`
            : `【${thisDateTime}】<br><br>⏰我们的在线课程还有 **${timeDifference}** 分钟开始了，请做好准备，及时进入会议室哦🔥<br><br>👍${(window.APP_MEETING_CONFIG?.getCurrentTencentMeetingTag?.() || window.APP_MEETING_CONFIG.tencentMeetingTag)}`;
    } else if (usesSmartTrainingCabin) {
        notificationMessage = `【${thisDateTime}】<br><br>亲爱的 ⭐ ${userName} 用户您好！我们的英语《${courseLabel}》学习时间安排在${formattedDateTime}。<br><br>🚪 上课入口：请准时进入【智练舱】上课，并确保摄像头🎥开启。<br>⚠️ 阅读正课固定使用智练舱，不使用腾讯会议，请勿进入腾讯会议室。感谢您的配合！<br>💬 请看到消息后回复上课安排：可以正常上课请回复“确认”；无法参加请回复“请假/调课”。`;
    } else {
        notificationMessage = `【${thisDateTime}】<br><br>亲爱的 ⭐ ${userName} 用户您好! 我们的英语《${courseLabel}》学习时间安排在${formattedDateTime}。<br><br>⏰请学员及家长准时进入会议室上课，并确保摄像头🎥开启。感谢您的配合！<br><br>👍${(window.APP_MEETING_CONFIG?.getCurrentTencentMeetingTag?.() || window.APP_MEETING_CONFIG.tencentMeetingTag)}`;
    }

    copyToClipboard(notificationMessage);
    showLongText(`${notificationMessage}`);
}

export function handleLateMeetingReminderClick() {
    const userName = document.getElementById("userName").value;
    // Create the reminder message
    const usesSmartTrainingCabin = window.APP_MEETING_CONFIG?.isSmartTrainingCabinRegularClassPlatform(getCurrentPlatformId());
    const reminderMessage = usesSmartTrainingCabin
        ? `我们的在线课程已经开始了，请 ⭐ ${userName} 同学立即进入【智练舱】上课。阅读正课固定使用智练舱，不使用腾讯会议，请勿进入腾讯会议室。请务必确保摄像头🎥开启，感谢您的配合！🔥`
        : `我们的在线课程已经开始了，请 ⭐  ${userName} 同学抓紧时间及时进入会议室，并且务必确保摄像头🎥🎥开启。感谢您的配合！🔥`;
    copyToClipboard(reminderMessage);
    showLongText(`${reminderMessage}`);
}

export async function handleReadClassFeedbackClick() {
    // 排课校验（阅读课）
    const canSubmit = await validateBeforeClassFeedbackSubmit("阅读课");
    if (!canSubmit) {
        return;
    }

    const userName = document.getElementById("userName").value;
    const courseLabel = document.getElementById("courseLabel").textContent.trim();
    const reviewWordCount = document.getElementById("reviewWord").value;
    const newWord = parseInt(document.getElementById("newWord").value);
    const mistakeWords = parseInt(document.getElementById("mistakeWords").value);

    const test = document.getElementById("test").value;
    const mistake = parseInt(document.getElementById("mistake").value)
    const correctRate = ((test - mistake) / test * 100).toFixed(0);

    const feedbacks = [
        "今天表现很棒！上课投入，文章理解透彻，翻译流畅。词汇短语积累有进步，但还可更好。发音要多练，多读提高流畅度，加油！",
        "今天表现超棒！上课专注，理解文章到位，翻译自然。词汇积累有提升，还需多练。注意发音，多读文章，加油！",
        "今天表现优秀！上课认真，文章理解深入，翻译流畅。词汇积累有进步，仍需努力。多练发音，提高流畅度，保持！",
        "今天表现亮眼！上课积极，理解透彻，翻译自然。词汇积累有提升，还需练习。发音多注意，加油！",
        "今天表现出色！上课用心，理解深入，翻译自然。词汇有增加，继续努力。发音多练习，保持下去！",
        "今天表现不错！上课专注，理解透彻，翻译流畅。词汇积累有提升空间。多练发音，加油！",
        "今天表现优秀！上课认真，理解到位，翻译自然。词汇积累有提升，还需加强。多练发音，加油！",
        "今天表现出色！上课投入，理解深入，翻译流畅。词汇积累有提升，仍需努力。多练发音，保持！",
        "今天表现优秀！上课积极，理解深入，翻译自然。词汇增加了，还需努力。注意发音，加油！",
        "今天表现不错！上课认真，理解到位，翻译自然。词汇积累有提升，仍需加强。多练发音，努力！"
    ];
    let feedback = feedbacks[Math.floor(Math.random() * feedbacks.length)]

    // 在生成反馈前，存储课程数据
    const classDateTime = document.getElementById("classDateTime").value;
    if (classDateTime) {
        const classDate = formatLocalDateYmd(classDateTime);
        const classDuration = parseFloat(document.getElementById("classDuration").value);

        storeClassStatistics(
            userName,
            classDate,
            newWord,
            reviewWordCount,
            classDuration,
            "阅读完型语法课", // 指定课程类型
            mistakeWords
        );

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
        // ✅ Store the new learned words
        const newLearnedWordsText = document.getElementById("newLearnedWords").value.trim();
        storeNewLearnedWords(userName, newLearnedWordsText);
    }

    // Generate feedback message
    const feedbackMessage = `【${userName}学习反馈】<br><br>①完成阅读练习1篇<br><br>②${reviewWordCount > 0 ? `复习${reviewWordCount} 词，` : ''}新学${newWord} 词，遗忘${mistakeWords} 词，习题${test}个，错误习题${mistake}个，正确率${correctRate}%💯<br><br>③${userName}⭐${feedback} <br><br><br><br>💟今日寄语💟<br><br>${getRandomMotto()}`
    copyToClipboard(feedbackMessage);
    showLongText(`${feedbackMessage}`);
}


export function handleUnderstandSituationClick() {
    const userName = document.getElementById("userName").value;
    // const studentLevel = document.querySelector('input[name="studentLevel"]:checked').value;
    const studentLevel = document.getElementById("studentLevel").value;

    let message = "";

    if (studentLevel === "middleHigh") {
        // If student is in 初高中
        message = `${userName}，我想了解一下，你现在几年级了呢?你现在的语言成绩在哪一个阶段呢?那我说三个段,如果对了你只用点头就行，好吗?<br><br>150 总分:90分以下，90-120，120以上<br><br>[问]:XX(和XX妈妈)你错的阅读、完型等等这些题目，你觉得错的原因是什么?<br><br>
[总结]:嗯，好的。其实归根结底是我们单词量不够的原因。如果有这样的一种方法，它能让你一分钟记住一个单词，全程有教练来陪伴学习和陪伴复习，并且全部记住消化不遗忘。你愿不愿意尝试一下?<br><br>
那我们体验课正式开始吧！`;
    } else if (studentLevel === "primary") {
        // If student is 小学生
        message = `${userName}，我想了解一下，你现在几年级了呢?你考试的时候错题的原因是什么呢?<br><br>
嗯，好的。<br><br>
其实归根结底是我们单词量不够的原因。<br><br>
接下来，我们就一起来尝试一下高效快速地提高我们的单词量，${userName}，${userName}妈妈，那我们体验课正式开始吧!`;
    }

    copyToClipboard(message);
    showAlert(message);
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

