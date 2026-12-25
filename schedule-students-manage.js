import { filterLegacyStudents, loadHiddenStudents, upsertHiddenStudent, removeHiddenStudent } from './commonFunctions.js';
import { mergeZhixiaoyiEntries } from './zhixiaoyi-schedule-import.mjs';

const SCHEDULE_CONFIG_URL = "./schedule.html";
const SCHEDULE_CONFIG_OVERRIDE_KEY = "schedule-config-override-v1";
const CUSTOM_STUDENTS_STORAGE_KEY = "custom-students-v1";
const DEFAULT_PLATFORM_ID = "lixiaolaila";
const WEEK_DAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

const keywordInput = document.getElementById("keywordInput");
const metaText = document.getElementById("metaText");
const studentSummary = document.getElementById("studentSummary");
const entriesTableBody = document.getElementById("entriesTableBody");
const hiddenStudentInput = document.getElementById("hiddenStudentInput");
const addHiddenStudentButton = document.getElementById("addHiddenStudentButton");
const hiddenStudentsTableBody = document.getElementById("hiddenStudentsTableBody");

const entryForm = document.getElementById("entryForm");
const entryIdInput = document.getElementById("entryId");
const formTitle = document.getElementById("formTitle");
const platformFilter = document.getElementById("platformFilter");
const platformSelect = document.getElementById("platformSelect");
const studentInput = document.getElementById("studentInput");
const courseSelect = document.getElementById("courseSelect");
const durationSelect = document.getElementById("durationSelect");
const periodSelect = document.getElementById("periodSelect");
const timeInput = document.getElementById("timeInput");

let entriesState = [];
let baseEntriesCount = 0;

function normalizePlatformId(raw) {
    if (window.APP_MEETING_CONFIG?.normalizePlatformId) {
        return window.APP_MEETING_CONFIG.normalizePlatformId(raw);
    }
    const value = String(raw || "").trim().toLowerCase();
    return value || DEFAULT_PLATFORM_ID;
}

if (window.APP_MEETING_CONFIG?.populatePlatformSelect) {
    window.APP_MEETING_CONFIG.populatePlatformSelect(platformFilter, { includeAllOption: true, selectedValue: platformFilter?.value || "all" });
    window.APP_MEETING_CONFIG.populatePlatformSelect(platformSelect, { selectedValue: DEFAULT_PLATFORM_ID });
}

function getPlatformDisplayName(platformId) {
    return window.APP_MEETING_CONFIG?.getPlatformDisplayName?.(platformId) || "李校来啦";
}

// 仅百分缔单词课支持同日 2 节合并为 2 小时（120 分钟），其他仍为 30/60 分钟
function allowsTwoHours(platformId, course) {
    return normalizePlatformId(platformId) === "baifendii" && String(course || "").trim() === "单词";
}

function normalizeDurationMinutes(value, platformId, course) {
    const minutes = Number(value);
    if (minutes === 30) return 30;
    if (minutes === 120 && allowsTwoHours(platformId, course)) return 120;
    return 60;
}

function formatDurationHours(minutes) {
    return `${Number(minutes) / 60}小时`;
}

function buildDurationOptionsHtml(platformId, course) {
    const values = allowsTwoHours(platformId, course) ? [30, 60, 120] : [30, 60];
    return values.map((value) => `<option value="${value}">${value / 60}小时</option>`).join("");
}

function syncDurationOptions() {
    const keep = durationSelect.value;
    durationSelect.innerHTML = buildDurationOptionsHtml(platformSelect.value, courseSelect.value);
    durationSelect.value = durationSelect.querySelector(`option[value="${keep}"]`) ? keep : "60";
}

function generateId() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

function buildCompositeKey(entryLike) {
    return [
        entryLike.student,
        entryLike.course,
        entryLike.durationMinutes,
        entryLike.period || "",
        entryLike.time || "",
        (entryLike.days || []).join("|")
    ].join("__");
}

function getCheckedDays() {
    return Array.from(document.querySelectorAll(".dayCheck:checked")).map((checkbox) => checkbox.value);
}

function setCheckedDays(days) {
    const daySet = new Set(Array.isArray(days) ? days : []);
    document.querySelectorAll(".dayCheck").forEach((checkbox) => {
        checkbox.checked = daySet.has(checkbox.value);
    });
}

function normalizeEntry(entry) {
    const days = Array.isArray(entry.days)
        ? entry.days.filter((day) => WEEK_DAYS.includes(day))
        : [];
    const platform = normalizePlatformId(entry.platform || DEFAULT_PLATFORM_ID);
    const course = String(entry.course || "单词").trim() || "单词";
    const normalized = {
        id: String(entry.id || generateId()),
        student: String(entry.student || "").trim(),
        platform,
        course,
        durationMinutes: normalizeDurationMinutes(entry.durationMinutes, platform, course),
        days,
        period: String(entry.period || "晚上").trim() || "晚上",
        time: String(entry.time || "").trim(),
        disabled: Boolean(entry.disabled),
        _legacyKey: String(entry._legacyKey || "")
    };

    if (!normalized._legacyKey) {
        normalized._legacyKey = buildCompositeKey(normalized);
    }
    return normalized;
}

function loadOverrideConfig() {
    try {
        const raw = localStorage.getItem(SCHEDULE_CONFIG_OVERRIDE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed && Array.isArray(parsed.entries)) {
            return parsed;
        }
    } catch (error) {
        console.warn("读取本地排课覆盖失败:", error);
    }
    return null;
}

async function loadBaseConfig() {
    const response = await fetch(SCHEDULE_CONFIG_URL, { cache: "no-store" });
    if (!response.ok) {
        throw new Error("加载 schedule.html 失败: " + response.status);
    }
    const htmlText = await response.text();
    const doc = new DOMParser().parseFromString(htmlText, "text/html");
    const configText = doc.getElementById("schedule-config")?.textContent || "";
    const config = configText ? JSON.parse(configText) : {};
    return Array.isArray(config.entries) ? config.entries : [];
}

function saveOverride(entries) {
    localStorage.setItem(SCHEDULE_CONFIG_OVERRIDE_KEY, JSON.stringify({ entries }));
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

function ensureStudentRetained(name, platformId) {
    const trimmed = String(name || "").trim();
    if (!trimmed) return;
    const normalizedPlatform = normalizePlatformId(platformId || DEFAULT_PLATFORM_ID);
    const list = loadCustomStudents().map((item) => {
        if (typeof item === "string") {
            return { name: item, platform: DEFAULT_PLATFORM_ID };
        }
        return {
            name: String(item?.name || "").trim(),
            platform: normalizePlatformId(item?.platform || DEFAULT_PLATFORM_ID)
        };
    }).filter((item) => item.name && !(item.name === trimmed && item.platform === normalizedPlatform));
    // 新增/编辑过的学生置顶，便于体验课页优先选择
    list.unshift({ name: trimmed, platform: normalizedPlatform });
    localStorage.setItem(CUSTOM_STUDENTS_STORAGE_KEY, JSON.stringify(list));
}

function removeRetainedStudentIfUnused(name, platformId, excludedEntryId = "") {
    const trimmed = String(name || "").trim();
    if (!trimmed) return;
    const normalizedPlatform = normalizePlatformId(platformId || DEFAULT_PLATFORM_ID);
    const isStillUsed = entriesState.some((entry) => {
        if (excludedEntryId && entry.id === excludedEntryId) return false;
        return entry.student === trimmed && normalizePlatformId(entry.platform) === normalizedPlatform;
    });
    if (isStillUsed) return;

    const nextList = loadCustomStudents().map((item) => {
        if (typeof item === "string") {
            return { name: item, platform: DEFAULT_PLATFORM_ID };
        }
        return {
            name: String(item?.name || "").trim(),
            platform: normalizePlatformId(item?.platform || DEFAULT_PLATFORM_ID)
        };
    }).filter((item) => {
        if (!item.name) return false;
        return !(item.name === trimmed && item.platform === normalizedPlatform);
    });

    localStorage.setItem(CUSTOM_STUDENTS_STORAGE_KEY, JSON.stringify(nextList));
}

function clearForm() {
    entryIdInput.value = "";
    entryForm.reset();
    platformSelect.value = DEFAULT_PLATFORM_ID;
    courseSelect.value = "单词";
    syncDurationOptions();
    durationSelect.value = "30";
    periodSelect.value = "晚上";
    setCheckedDays([]);
    formTitle.textContent = "新增排课条目";
}

function stripForStorage(entry) {
    const normalized = normalizeEntry(entry);
    return {
        id: normalized.id,
        student: normalized.student,
        platform: normalized.platform,
        course: normalized.course,
        durationMinutes: normalized.durationMinutes,
        days: normalized.days,
        period: normalized.period,
        time: normalized.time,
        disabled: normalized.disabled,
        _legacyKey: normalized._legacyKey
    };
}

function filterLegacyEntries(entries) {
    const allowedStudents = new Set(filterLegacyStudents(entries.map((entry) => entry.student)));
    return entries.filter((entry) => allowedStudents.has(entry.student));
}

function persistEntries() {
    const sanitized = filterLegacyEntries(entriesState).map(stripForStorage);
    saveOverride(sanitized);
}

function renderMeta() {
    const override = loadOverrideConfig();
    const uniqueStudents = new Set(entriesState.map((item) => item.student).filter(Boolean));
    metaText.textContent = `当前条目: ${entriesState.length}（基线条目: ${baseEntriesCount}）`;
    studentSummary.textContent = `当前学生数: ${uniqueStudents.size}，数据来源: ${override ? "本地覆盖" : "内置配置"}`;
}

function renderHiddenStudents() {
    const hiddenStudents = loadHiddenStudents();
    if (!hiddenStudents.length) {
        hiddenStudentsTableBody.innerHTML = '<tr><td colspan="3">暂无隐藏学生</td></tr>';
        return;
    }
    hiddenStudentsTableBody.innerHTML = hiddenStudents.map((item) => `
        <tr>
            <td>${item.name}</td>
            <td>${item.updatedAt ? item.updatedAt.replace('T', ' ').slice(0, 16) : '-'}</td>
            <td><button data-action="remove-hidden-student" data-name="${item.name}">取消隐藏</button></td>
        </tr>
    `).join("");
}

function renderTable() {
    const keyword = keywordInput.value.trim();
    const platformKeyword = platformFilter?.value || "all";
    document.getElementById("zhixiaoyiImportLabel").hidden = platformKeyword !== "zhixiaoyi";
    let list = filterLegacyEntries(entriesState);
    if (keyword) {
        list = list.filter((item) => item.student.includes(keyword));
    }
    if (platformKeyword !== "all") {
        list = list.filter((item) => normalizePlatformId(item.platform) === normalizePlatformId(platformKeyword));
    }

    if (!list.length) {
        entriesTableBody.innerHTML = "<tr><td colspan=\"8\">暂无条目</td></tr>";
        return;
    }

    entriesTableBody.innerHTML = list.map((item) => {
        const daysText = item.days.length ? item.days.join("、") : "未设置";
        const timeText = item.time ? `${item.period} ${item.time}` : item.period;
        const platformText = getPlatformDisplayName(item.platform);
        const statusText = item.disabled ? "已停排" : "正常";
        const toggleText = item.disabled ? "启用" : "停排";
        return `<tr class="${item.disabled ? "entry-disabled" : ""}">
            <td>${item.student}</td>
            <td>${platformText}</td>
            <td>${item.course}</td>
            <td>${formatDurationHours(item.durationMinutes)}</td>
            <td>${daysText}</td>
            <td>${timeText}</td>
            <td><span class="entry-status ${item.disabled ? "disabled" : "active"}">${statusText}</span></td>
            <td>
                <button data-action="toggle-disabled" data-id="${item.id}">${toggleText}</button>
                <button data-action="edit" data-id="${item.id}">编辑</button>
                <button data-action="delete" data-id="${item.id}">删条目</button>
                <button data-action="delete-student" data-name="${item.student}" data-platform="${item.platform}">删该生本平台条目(保留学生名)</button>
            </td>
        </tr>`;
    }).join("");
}

function renderAll() {
    renderMeta();
    renderTable();
    renderHiddenStudents();
}

function fillForm(item) {
    entryIdInput.value = item.id;
    studentInput.value = item.student;
    platformSelect.value = normalizePlatformId(item.platform || DEFAULT_PLATFORM_ID);
    courseSelect.value = item.course;
    syncDurationOptions();
    durationSelect.value = String(item.durationMinutes);
    periodSelect.value = item.period;
    timeInput.value = item.time;
    setCheckedDays(item.days);
    formTitle.textContent = `编辑条目: ${item.student}`;
}

function handleTableAction(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const action = button.dataset.action;
    if (action === "toggle-disabled") {
        const id = button.dataset.id;
        const target = entriesState.find((item) => item.id === id);
        if (!target) return;
        target.disabled = !target.disabled;
        persistEntries();
        renderAll();
        return;
    }

    if (action === "edit") {
        const id = button.dataset.id;
        const target = entriesState.find((item) => item.id === id);
        if (!target) return;
        fillForm(target);
        return;
    }

    if (action === "delete") {
        const id = button.dataset.id;
        entriesState = entriesState.filter((item) => item.id !== id);
        persistEntries();
        if (entryIdInput.value === id) clearForm();
        renderAll();
        return;
    }

    if (action === "delete-student") {
        const name = button.dataset.name || "";
        const platform = normalizePlatformId(button.dataset.platform || DEFAULT_PLATFORM_ID);
        if (!name) return;
        if (!window.confirm(`确认删除 ${name} 在当前平台的全部排课条目？`)) return;
        entriesState = entriesState.filter((item) => !(item.student === name && normalizePlatformId(item.platform) === platform));
        persistEntries();
        clearForm();
        renderAll();
    }
}

function handleHiddenStudentTableAction(event) {
    const button = event.target.closest('button[data-action="remove-hidden-student"]');
    if (!button) return;
    removeHiddenStudent(button.dataset.name || "");
    renderAll();
}

function handleHiddenStudentSubmit() {
    if (!hiddenStudentInput.value.trim()) {
        alert("学生姓名不能为空");
        return;
    }
    upsertHiddenStudent(hiddenStudentInput.value);
    hiddenStudentInput.value = "";
    renderHiddenStudents();
    renderTable();
}

function handleSubmit(event) {
    event.preventDefault();

    const student = studentInput.value.trim();
    const days = getCheckedDays();
    if (!student) {
        alert("学生姓名不能为空");
        return;
    }
    if (!days.length) {
        alert("请至少选择一个星期");
        return;
    }

    const payload = normalizeEntry({
        id: entryIdInput.value || generateId(),
        student,
        platform: platformSelect.value,
        course: courseSelect.value,
        durationMinutes: Number(durationSelect.value),
        days,
        period: periodSelect.value,
        time: timeInput.value.trim()
    });

    const idx = entriesState.findIndex((item) => item.id === payload.id);
    if (idx >= 0) {
        const previousStudent = String(entriesState[idx]?.student || "").trim();
        const previousPlatform = normalizePlatformId(entriesState[idx]?.platform || DEFAULT_PLATFORM_ID);
        ensureStudentRetained(payload.student, payload.platform);
        payload._legacyKey = entriesState[idx]._legacyKey || payload._legacyKey;
        entriesState[idx] = payload;
        if (previousStudent !== payload.student || previousPlatform !== payload.platform) {
            removeRetainedStudentIfUnused(previousStudent, previousPlatform, payload.id);
        }
    } else {
        ensureStudentRetained(payload.student, payload.platform);
        payload._legacyKey = "";
        // 新增条目放到最前，便于近期维护
        entriesState.unshift(payload);
    }

    persistEntries();
    clearForm();
    renderAll();
}

function exportOverride() {
    const override = loadOverrideConfig();
    if (!override) {
        alert("当前没有可备份的排课名单（正在使用内置配置）");
        return;
    }
    const blob = new Blob([JSON.stringify(override, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `schedule-config-override-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
}

async function init() {
    try {
        const baseEntries = (await loadBaseConfig()).map(normalizeEntry);
        const filteredBaseEntries = filterLegacyEntries(baseEntries);
        baseEntriesCount = filteredBaseEntries.length;
        const override = loadOverrideConfig();
        entriesState = filterLegacyEntries((override?.entries || filteredBaseEntries).map(normalizeEntry));
        renderAll();
    } catch (error) {
        console.error(error);
        alert("加载排课配置失败，请检查 schedule.html 是否可访问");
    }
}

function bindNav() {
    document.getElementById("goSchedule").addEventListener("click", () => {
        window.location.href = "schedule.html";
    });
    document.getElementById("goFormal").addEventListener("click", () => {
        window.location.href = "index.html";
    });
    document.getElementById("goTrial").addEventListener("click", () => {
        window.location.href = "class-trial.html";
    });
    document.getElementById("goRead").addEventListener("click", () => {
        window.location.href = "class-read.html";
    });
}

function bindEvents() {
    keywordInput.addEventListener("input", renderTable);
    platformFilter?.addEventListener("change", renderTable);
    platformSelect.addEventListener("change", syncDurationOptions);
    courseSelect.addEventListener("change", syncDurationOptions);
    entryForm.addEventListener("submit", handleSubmit);
    entriesTableBody.addEventListener("click", handleTableAction);
    hiddenStudentsTableBody?.addEventListener("click", (event) => {
        const button = event.target.closest('button[data-action="remove-hidden-student"]');
        if (!button) {
            handleHiddenStudentTableAction(event);
            return;
        }
        removeHiddenStudent(button.dataset.name || "");
        renderAll();
    });
    document.getElementById("clearFormButton").addEventListener("click", clearForm);
    addHiddenStudentButton?.addEventListener("click", handleHiddenStudentSubmit);
    hiddenStudentInput?.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        handleHiddenStudentSubmit();
    });
    document.getElementById("exportOverrideButton").addEventListener("click", exportOverride);
    document.getElementById("zhixiaoyiImport").addEventListener("change", async event => {
        const input = event.target;
        const file = input.files[0];
        if (!file) return;
        try {
            const entries = mergeZhixiaoyiEntries(entriesState, JSON.parse(await file.text()));
            saveOverride(entries.map(stripForStorage));
            entriesState = entries;
            renderAll();
            window.alert("芝小忆条目已导入，其他平台未更改");
        } catch (error) {
            window.alert(`导入失败：${error.message}`);
        } finally {
            input.value = "";
        }
    });
    document.getElementById("resetToBuiltinButton").addEventListener("click", async () => {
        if (!window.confirm("确认恢复内置配置？这会清除本地覆盖配置。")) return;
        localStorage.removeItem(SCHEDULE_CONFIG_OVERRIDE_KEY);
        clearForm();
        await init();
    });
}

bindNav();
bindEvents();
clearForm();
init();

