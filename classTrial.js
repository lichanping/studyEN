import {copyToClipboard, getRandomMotto, showAlert, showLongText, storeClassStatistics, validateBeforeClassFeedbackSubmit, filterLegacyStudents, resolveClassFeedbackDurationHours, formatLocalDateYmd, resolveTrialDurationMinutes} from './commonFunctions.js'
// Attach the function when the page loads
// window.addEventListener("load", copyToClipboard);
const setInitialDateTime = () => {
    const currentDate = new Date();
    currentDate.setHours(16, 0, 0, 0); // Set the time to 21:00 (9 PM)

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

const SCHEDULE_CONFIG_OVERRIDE_KEY = "schedule-config-override-v1";
const EXTRA_ENTRIES_STORAGE_KEY = "schedule-extra-entries-v1";
const CUSTOM_STUDENTS_STORAGE_KEY = "custom-students-v1";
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

function getPlatformDisplayName(platformId) {
    return window.APP_MEETING_CONFIG?.getPlatformDisplayName?.(platformId) || "李校来啦";
}

function getDefaultTrialDurationHours(platformId) {
    return normalizePlatformId(platformId) === "maisuiyingyu" ? "0.5" : "1";
}

function syncTrialDurationDefaultByPlatform() {
    const durationSelect = document.getElementById("classDuration");
    if (!durationSelect) return;
    durationSelect.value = getDefaultTrialDurationHours(getCurrentPlatformId());
}

function syncTrialDurationForSelectedStudent() {
    const userNameSelect = document.getElementById("userName");
    const durationSelect = document.getElementById("classDuration");
    if (!userNameSelect || !durationSelect) return;
    const userName = userNameSelect.value;
    if (!userName) return;
    const trialDurationMinutes = resolveTrialDurationMinutes(userName, getCurrentPlatformId());
    if (trialDurationMinutes) {
        durationSelect.value = (trialDurationMinutes / 60).toString();
    } else {
        syncTrialDurationDefaultByPlatform();
    }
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
        updateTrialUserOptions();
        syncTrialDurationForSelectedStudent();
    });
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
            const course = String(entry?.course || "").trim();
            if (course !== "体验") return;
            const name = String(entry?.student || "").trim();
            if (name) names.add(name);
        });
        return [...names];
    } catch (_) {
        return [];
    }
}

function loadScheduleExtraTrialStudents() {
    try {
        const platformId = getCurrentPlatformId();
        const raw = localStorage.getItem(EXTRA_ENTRIES_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        const names = new Set();
        Object.values(parsed && typeof parsed === "object" ? parsed : {}).forEach((entries) => {
            if (!Array.isArray(entries)) return;
            entries.forEach((entry) => {
                const entryPlatform = normalizePlatformId(entry?.platform || DEFAULT_PLATFORM_ID);
                if (entryPlatform !== platformId) return;
                const course = String(entry?.course || "体验").trim();
                if (course !== "体验") return;
                const name = String(entry?.student || "").trim();
                if (name) names.add(name);
            });
        });
        return [...names];
    } catch (_) {
        return [];
    }
}

function loadCustomStudents(platformId) {
    try {
        const raw = localStorage.getItem(CUSTOM_STUDENTS_STORAGE_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(arr)) return [];
        // 按平台过滤：字符串类型 legacy 条目无平台信息，默认归 DEFAULT_PLATFORM_ID
        const normalizedPlatform = normalizePlatformId(platformId || DEFAULT_PLATFORM_ID);
        return arr.filter((item) => {
            if (typeof item === "string") {
                return normalizedPlatform === DEFAULT_PLATFORM_ID;
            }
            if (!item || typeof item !== "object") return false;
            const itemPlatform = normalizePlatformId(item.platform || DEFAULT_PLATFORM_ID);
            return itemPlatform === normalizedPlatform;
        });
    } catch (_) {
        return [];
    }
}

// 缓存原始 hardcoded 学生选项，避免平台切换后 select 被重建导致丢失
let cachedOriginalOptions = null;

function updateTrialUserOptions() {
    const userNameSelect = document.getElementById("userName");
    if (!userNameSelect) return;
    const platformId = getCurrentPlatformId();

    const previousValue = userNameSelect.value;

    // 首次调用时从 DOM 缓存原始选项，后续复用缓存
    if (!cachedOriginalOptions) {
        cachedOriginalOptions = Array.from(userNameSelect.options).map((opt) => ({
            value: String(opt.value || "").trim(),
            text: String(opt.textContent || "").trim()
        })).filter((item) => item.value);
    }

    const filteredCustomStudents = loadCustomStudents(platformId).map((item) => {
        if (typeof item === "string") {
            return item;
        }
        if (!item || typeof item !== "object") return "";
        return String(item.name || "");
    }).filter(Boolean);

    const filteredOriginalOptions = platformId === DEFAULT_PLATFORM_ID
        ? cachedOriginalOptions
        : [];

    // MVP: 新增/最近维护的学生优先展示在最顶部（custom-students-v1 在管理页会 move-to-front）
    const priorityStudents = [];
    const seenPriority = new Set();
    [
        ...filterLegacyStudents(filteredCustomStudents),
        ...filterLegacyStudents(loadScheduleOverrideStudents()),
        ...filterLegacyStudents(loadScheduleExtraTrialStudents())
    ].forEach((name) => {
        const trimmed = String(name || "").trim();
        if (!trimmed || seenPriority.has(trimmed)) return;
        seenPriority.add(trimmed);
        priorityStudents.push(trimmed);
    });

    const originalTextByValue = new Map(filteredOriginalOptions.map((item) => [item.value, item.text || item.value]));
    userNameSelect.innerHTML = "";

    const appended = new Set();
    priorityStudents.forEach((name) => {
        if (appended.has(name)) return;
        const option = document.createElement("option");
        option.value = name;
        option.textContent = originalTextByValue.get(name) || name;
        userNameSelect.appendChild(option);
        appended.add(name);
    });

    filteredOriginalOptions.forEach((item) => {
        if (!item.value || appended.has(item.value)) return;
        const option = document.createElement("option");
        option.value = item.value;
        option.textContent = item.text || item.value;
        userNameSelect.appendChild(option);
        appended.add(item.value);
    });

    if (previousValue && appended.has(previousValue)) {
        userNameSelect.value = previousValue;
    }
    window.APP_MEETING_CONFIG.showEmptyStudentOption(userNameSelect);
}

// Attach the function to the "load" event of the window
window.addEventListener("load", initPlatformSelector);
window.addEventListener("load", updateTrialUserOptions);
window.addEventListener("load", syncTrialDurationForSelectedStudent);
window.addEventListener("load", () => {
    const userNameSelect = document.getElementById("userName");
    if (userNameSelect) {
        userNameSelect.addEventListener("change", syncTrialDurationForSelectedStudent);
    }
});

// JavaScript code for the button click functions
export function handleScheduleNotificationClick() {
    const userName = document.getElementById("userName").value;

    // Get the date and time from the input field
    const classDateTime = document.getElementById("classDateTime").value;

    // Create the notification message with the dynamic date and time
    const usesSmartTrainingCabin = window.APP_MEETING_CONFIG?.isSmartTrainingCabinRegularClassPlatform(getCurrentPlatformId());
    const notificationMessage = usesSmartTrainingCabin
        ? `【体验课-${formatDateTime(classDateTime)}】<br><br>亲爱的 ${userName} 用户您好！<br><br>我们为您安排的语言体验课程即将到来，请提前做好时间安排。<br><br>🚪 上课入口：请进入【智练舱】上课。<br>⚠️ 体验课固定使用智练舱，不使用腾讯会议，请勿进入腾讯会议室。<br><br>🔔 温馨提醒：<br><br>- 请提前确认可以正常进入【智练舱】。<br>- 电脑🖥️、笔记本💻、平板📱都可使用。<br>- 请提前检查摄像头和音频设备，确保它们正常工作。台式电脑用户请务必佩戴耳机和音响。<br><br>我们期待与您一起开启这段精彩的语言学习体验之旅！<br>💬 请看到消息后回复上课安排：可以正常上课请回复“确认”；无法参加请回复“请假/调课”。`
        : `【体验课-${formatDateTime(classDateTime)}】<br><br>亲爱的 ${userName} 用户您好!<br><br>我们为您安排的语言体验课程即将到来，请提前做好时间安排。以下是您的会议室链接：<br><br>${(window.APP_MEETING_CONFIG?.getCurrentTencentMeetingTag?.() || window.APP_MEETING_CONFIG.tencentMeetingTag)}<br><br>🔔 温馨提醒：<br><br>- 请提前下载并安装【腾讯会议】应用，方便顺利进入课堂。 <br><br>- 电脑🖥️、笔记本💻、平板📱都可使用。<br><br>- 请提前检查 摄像头 和 音频设备，确保它们正常工作。台式电脑用户请务必佩戴耳机和音响。<br><br>我们期待与您一起开启这段精彩的语言学习体验之旅！`;

    copyToClipboard(notificationMessage);
    showLongText(`${notificationMessage}`);
    // Add your function logic here
}

export function handlePreMeetingReminderClick() {
    const userName = document.getElementById("userName").value;

    // Get the date and time from the input field
    const classDateTime = document.getElementById("classDateTime").value;

    // Create the reminder message
    const usesSmartTrainingCabin = window.APP_MEETING_CONFIG?.isSmartTrainingCabinRegularClassPlatform(getCurrentPlatformId());
    const reminderMessage = usesSmartTrainingCabin
        ? `亲爱的 ${userName} 用户和家长，我们的体验服务时间为：${formatDateTime(classDateTime)}。请 ${userName} 同学准时进入【智练舱】上课。🎉🎉🎉<br><br>
⚠️ 体验课固定使用智练舱，不使用腾讯会议，请勿进入腾讯会议室。<br><br>
同时我们需要做好以下陪练前准备：<br>
- 给孩子准备平板或者电脑，适当的屏幕和距离有利于保护孩子的眼睛和提升专注力；<br>
- 请提前确认可以正常进入【智练舱】，并检查好摄像头和音频；笔记本电脑和平板无需佩戴耳机，台式电脑须佩戴耳机和音响；<br>
- 体验服务家长要全程陪伴，但切勿打扰孩子，保持环境安静。`
        : `亲爱的 ${userName} 用户和家长，我们的体验服务时间为: ${formatDateTime(classDateTime)}。请 ${userName} 同学准时进入会议室哦。🎉🎉🎉<br><br>
同时我们需要做好以下陪练前准备:
- 给孩子准备平板或者电脑，适当的屏幕和距离有利于保护孩子的眼睛和提升专注力;
- 请提前提前下载好腾讯会议APP，检查好摄像头，检测好音频。笔记本电脑和平板无需佩戴耳机，台式电脑须佩戴耳机和音响;
- 体验服务家长要全程陪伴，但切勿打扰孩子，保持环境安静；
- 因为全程阅读单词，会口渴，给孩子准备一杯温水🚰🚰️哦~感谢配合~<br>
上课地址如下：
${(window.APP_MEETING_CONFIG?.getCurrentTencentMeetingTag?.() || window.APP_MEETING_CONFIG.tencentMeetingTag)}`;

    copyToClipboard(reminderMessage);
    showLongText(`${reminderMessage}`);
}

export function handleOnTimeReminderClick() {
    const userName = document.getElementById("userName").value;
    const usesSmartTrainingCabin = window.APP_MEETING_CONFIG?.isSmartTrainingCabinRegularClassPlatform(getCurrentPlatformId());
    const onTimeReminderMessage = usesSmartTrainingCabin
        ? `亲爱的 ${userName} 用户和家长，我们的体验服务马上开始了，请立即进入【智练舱】上课。体验课固定使用智练舱，不使用腾讯会议，请勿进入腾讯会议室哦～⏰🚀`
        : `亲爱的${userName}用户和家长，我们的体验服务马上开始了，请做好准备，及时进入会议室哦~⏰🚀`;

    copyToClipboard(onTimeReminderMessage);
    showLongText(`${onTimeReminderMessage}`);
    // Add your function logic here
}

// JavaScript code for the button click functions
export function handleVocabularyResultClick() {
    const userName = document.getElementById("userName").value;
    const vocabularyCount = document.getElementById("vocabularyCount").value;
    const resultMessage = `${userName}的词汇量检测结果：${vocabularyCount} 🎉🎉🎉`;
    copyToClipboard(resultMessage);
    showLongText(`${resultMessage}`);
}

export function selfReviewClick() {
    const feedbackMessage = `*课后复习方式：<br><br>1️⃣.教练带动进行【体验课】3次抗遗忘复习（解决“两会” ：看到英文会读，看到英文知道中文意思）<br><br>2️⃣.家长和学生需将【每日单词表】打印出来，家长打印中文版，让学生书写英文；打印英文版，学生填写中文，家长及学员对应中英文版进行批改，并以拍照的方式发送到群里进行打卡（解决另外“两会” ：会拼会写），建议每天写一遍。<br><br>3️⃣.对于当日抗遗忘复习单词中遗忘的部分，也要加入“生词本”进行重点复习。`;
    copyToClipboard(feedbackMessage);
    showLongText(`${feedbackMessage}`);
}

// JavaScript code for the button click functions
export async function handleClassFeedbackClick() {
    // 排课校验（体验课）
    const canSubmit = await validateBeforeClassFeedbackSubmit("体验课");
    if (!canSubmit) {
        return;
    }

    const userName = document.getElementById("userName").value;
    const teacherName = document.getElementById("teacherName").value;
    const newWord = parseInt(document.getElementById("newWord").value) || 30;
    const forgetWord = parseInt(document.getElementById("forgetWord").value) || 0;
    const studyTime = parseInt(document.getElementById("studyTime").value) || 30;
    const inputText = document.getElementById('preTestWord').value.replace(/\s/g, ''); // 移除所有空格

    // 添加classDateTime获取
    const classDateTime = document.getElementById("classDateTime").value;

    // Default value is 0 if input is empty
    let preTestWord = inputText ? inputText.split('+').reduce((sum, num) => {
        // Parse the integer and add to sum, default to 0 if NaN
        const parsedNum = parseInt(num, 10);
        return sum + (isNaN(parsedNum) ? 0 : parsedNum);
    }, 0) : 0;
    // Calculate correct rate
    const correctRate = ((newWord - forgetWord) / newWord * 100).toFixed(0);
    const vocabularyCount = document.getElementById("vocabularyCount").value || "XXXX"; // Default to "XXXX" if no value entered

    // Generate feedback message
    const feedbackMessage = `【${userName} 体验课总结】<br>
1. 首测词汇量${vocabularyCount}。
2. 新学${newWord} 词，遗忘${forgetWord} 词，正确率 ${correctRate}%（学前检测${preTestWord} 词）。
3. ${userName}在${studyTime} 分钟内记住了${newWord - forgetWord} 词 (从开始识记到学后检测)，上课很积极，状态非常好，配合度很高，注意力集中，做到了${correctRate}% 正确，总体来说效果非常好！<br><br><br><br>📚知识小船📚
${getRandomMotto()}`;

    copyToClipboard(feedbackMessage);
    showLongText(`${feedbackMessage}`);

    if (classDateTime) {
        const classDate = formatLocalDateYmd(classDateTime);
        const classDurationHours = await resolveClassFeedbackDurationHours("体验课");
        storeClassStatistics(userName, classDate, newWord, 0, classDurationHours, "体验课", forgetWord);
    } else {
        alert("请选择有效的课程时间");
    }
}


export function handleUnderstandSituationClick() {
    const userName = document.getElementById("userName").value;
    // const studentLevel = document.querySelector('input[name="studentLevel"]:checked').value;
    const studentLevel = document.getElementById("studentLevel").value;

    let message = "";
    if (studentLevel === "middleHigh") {
        // If student is in 初高中
        message = `${userName}，我想了解一下，你现在几年级了呢?你现在的语言成绩在哪一个阶段呢?那我说三个段,如果对了你只用点头就行，好吗?<br>150 总分:90分以下，90-120，120以上<br>[问]:XX(和XX妈妈)丢分最主要是在哪些题型：阅读，基础句子填空<br>[问]:你错的阅读、完型等等这些题目，你觉得错的原因是什么?<br>
[总结]:嗯，好的。其实归根结底是我们单词量不够的原因。如果有这样的一种方法，它能让你一分钟记住一个单词，全程有教练来陪伴学习和陪伴复习，并且全部记住消化不遗忘。你愿不愿意尝试一下?<br>
那我们体验课正式开始吧！`;
    } else if (studentLevel === "primary") {
        // If student is 小学生
        message = `${userName}，我想了解一下，你现在几年级了呢?你考试的时候错题的原因是什么呢?嗯，好的。<br>其实归根结底是我们单词量不够的原因。<br>接下来，我们就一起来尝试一下高效快速地提高我们的单词量，${userName}，${userName}妈妈，那我们体验课正式开始吧!`;
    }

    copyToClipboard(message);
    showAlert(`${message}`);
}

export function handleAntiForgettingSpeechClick() {
    const userName = document.getElementById("userName").value;
    const platformDisplayName = getPlatformDisplayName(getCurrentPlatformId());
    const studyTime = document.getElementById("studyTime").value || 40;
    const newWord = parseInt(document.getElementById("newWord").value) || 30;
    const forgetWord = parseInt(document.getElementById("forgetWord").value) || 0;
    let message = `好的，那我们今天的体验之旅就到此结束啦。<br>${userName}今天的表现非常棒哦！<br>在${studyTime}分钟内就记住了${newWord - forgetWord}个单词，专注且高效，为你点赞！<br>希望你喜欢${platformDisplayName}这个平台，也<span style="color:red; font-weight:bold;">对我今天的陪伴服务感到满意</span>，相信你在持续使用这个产品的过程中，还能得到更大的提升！<br>加油！<br>接下来我们会有连续三天的抗遗忘复习，我也会陪伴你完成，${userName}什么时间方便来进行抗遗忘呢。<br>期待下次的见面哦，拜拜！<br>`;
    copyToClipboard(message);
    showAlert(`${message}`);
}

// Function to display the message before the vocabulary test
export function startVocabularyTest() {
    showAlert("在开始体验之前，我们先做一个系统的词汇量检测吧!<br>这样我可以更好地了解你的真实情况，才能更好地帮助你。<br>点击【开始】后，每个单词有10秒的思考时间，系统说英文，你说英文+中文，你认识就直接告诉我它的意思，不知道就说不知道。<br>好，我们现在开始吧!<br>（系统声音不分享或太低，教练清晰代读）");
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