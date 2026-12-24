import { buildWordAudioBatchRequestPayload, parseVocabularyLine, splitWordAudioBatches, WORD_AUDIO_BATCH_SIZE } from './word-audio-format.mjs';
import { syncBfdExtraReviewFeeRecord } from './bfd-extra-review-fee.mjs';
import { createYangKaidiWordReviewRepository } from './yang-kaidi-word-review-db.mjs';

// JavaScript code for the button click functions
export function navigateToTiyanClass() {
    window.location.href = "class-trial.html";
}

export function navigateToFormalClass() {
    // Check if the current page is learn-words.html
    if (window.location.pathname.includes("learn-words.html")) {
        const pin = prompt("Enter PIN code to proceed:");
        // Check if the entered PIN matches the expected value
        if (pin === "111") {
            // Navigate to the formal class page
            window.location.href = "index.html";
        } else {
            // Display an error message if the PIN is incorrect
            alert("Incorrect PIN. Please try again.");
        }
    } else {
        // Navigate to the formal class page directly without asking for PIN
        window.location.href = "index.html";
    }
}

export function navigateToLearnWords() {
    window.location.href = "learn-words.html";
}

export function navigateToReadClass() {
    window.location.href = "class-read.html";
}

export const LEGACY_STUDENT_NAMES = Object.freeze(["李敏维", "季筱雯", "施博睿", "于熠凡", "陈怡睿", "徐崇楷", "闫奕洁", "喻书涵", "悦慧", "Joe"]);
export const HIDDEN_STUDENTS_STORAGE_KEY = "hidden-students-v1";

function normalizeStudentName(value) {
    const trimmed = String(value || "").trim();
    return globalThis.StudentNameAlias?.normalizeStudentName?.(trimmed) || trimmed;
}

const LEGACY_STUDENT_NAME_SET = new Set(LEGACY_STUDENT_NAMES.map((name) => normalizeStudentName(name)));
const LOGIN_VALIDITY_MS = 30 * 24 * 60 * 60 * 1000;

export function loadHiddenStudents() {
    try {
        const raw = localStorage.getItem(HIDDEN_STUDENTS_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(parsed)) return [];
        return parsed.map((item) => {
            if (typeof item === "string") {
                return {
                    name: normalizeStudentName(item),
                    platform: "all",
                    updatedAt: ""
                };
            }
            return {
                name: normalizeStudentName(item?.name),
                platform: "all",
                updatedAt: String(item?.updatedAt || "")
            };
        }).filter((item) => item.name);
    } catch (_) {
        return [];
    }
}

function saveHiddenStudents(list) {
    localStorage.setItem(HIDDEN_STUDENTS_STORAGE_KEY, JSON.stringify(list));
}

export function upsertHiddenStudent(name) {
    const normalizedName = normalizeStudentName(name);
    if (!normalizedName) return;
    const nextList = loadHiddenStudents()
        .filter((item) => normalizeStudentName(item?.name) !== normalizedName);
    nextList.unshift({
        name: normalizedName,
        platform: "all",
        updatedAt: new Date().toISOString()
    });
    saveHiddenStudents(nextList);
}

export function removeHiddenStudent(name) {
    const normalizedName = normalizeStudentName(name);
    if (!normalizedName) return;
    saveHiddenStudents(
        loadHiddenStudents().filter((item) => normalizeStudentName(item?.name) !== normalizedName)
    );
}

export function filterLegacyStudents(list) {
    if (!Array.isArray(list)) return [];
    const HIDDEN_STUDENT_NAME_SET = new Set(
        loadHiddenStudents().map((item) => normalizeStudentName(item?.name)).filter(Boolean)
    );
    return list.filter((name) => {
        const normalizedName = normalizeStudentName(name);
        return normalizedName && !LEGACY_STUDENT_NAME_SET.has(normalizedName) && !HIDDEN_STUDENT_NAME_SET.has(normalizedName);
    });
}

export function formatLocalDateYmd(dateLike) {
    const date = dateLike instanceof Date ? new Date(dateLike.getTime()) : new Date(dateLike);
    if (!Number.isFinite(date.getTime())) return "";
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function parseLocalDateYmd(dateLike) {
    const normalized = String(dateLike || '').trim();
    const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
        const [, year, month, day] = match;
        return new Date(Number(year), Number(month) - 1, Number(day));
    }

    const date = new Date(normalized);
    if (!Number.isFinite(date.getTime())) return null;
    return date;
}

export function getStatsDateRangeSelection(now = new Date()) {
    const currentDate = now instanceof Date ? new Date(now.getTime()) : new Date(now);
    if (!Number.isFinite(currentDate.getTime())) {
        return {
            mode: 'day',
            dayRange: 1,
            yearMonth: '',
            startDate: new Date(NaN),
            endDate: new Date(NaN)
        };
    }

    currentDate.setHours(0, 0, 0, 0);
    const statsModeMonth = document.getElementById('statsModeMonth');
    const statsMonthInput = document.getElementById('statsMonthInput');
    const dayRangeInput = document.getElementById('daysRangeInput');
    const dayRange = Math.max(parseInt(dayRangeInput?.value, 10) || 1, 1);
    const yearMonth = String(statsMonthInput?.value || '').trim();
    const isMonthMode = Boolean(statsModeMonth?.checked && /^\d{4}-\d{2}$/.test(yearMonth));

    if (isMonthMode) {
        const [year, month] = yearMonth.split('-').map(Number);
        const startDate = new Date(year, month - 1, 1);
        startDate.setHours(0, 0, 0, 0);
        const endDate = new Date(year, month, 0);
        endDate.setHours(23, 59, 59, 999);
        return {
            mode: 'month',
            dayRange,
            yearMonth,
            startDate,
            endDate
        };
    }

    const startDate = new Date(currentDate);
    startDate.setDate(currentDate.getDate() - (dayRange - 1));
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(currentDate);
    endDate.setHours(23, 59, 59, 999);
    return {
        mode: 'day',
        dayRange,
        yearMonth: '',
        startDate,
        endDate
    };
}

export function checkLoginStatus() {
    const storedLoginDate = localStorage.getItem('loginDate');
    const storedLoginTime = Number(storedLoginDate) || Date.parse(storedLoginDate || '');
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';

    if (isLoggedIn && Number.isFinite(storedLoginTime) && Date.now() - storedLoginTime <= LOGIN_VALIDITY_MS) {
        // If logged in and the login is still valid, allow the user to stay on the page
        // No action needed, user is allowed to stay on the page
    } else {
        // If not logged in or the login has expired, redirect to login.html
        window.location.href = '/login.html';
    }
}

function promptForMaskedPassword(message) {
    return new Promise((resolve) => {
        const dialog = document.createElement('dialog');
        const form = document.createElement('form');
        const label = document.createElement('label');
        const input = document.createElement('input');
        const actions = document.createElement('div');
        const cancelButton = document.createElement('button');
        const submitButton = document.createElement('button');
        const viewport = window.visualViewport;
        let settled = false;

        dialog.style.cssText = 'position:fixed;margin:0;box-sizing:border-box;width:360px;border:1px solid #8b929b;border-radius:8px;padding:20px;overflow:auto;color:CanvasText;background:Canvas;';
        form.style.cssText = 'display:grid;gap:16px;min-width:0;';
        actions.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';
        label.textContent = message;
        label.style.overflowWrap = 'anywhere';
        label.htmlFor = 'lxMaskedPassword';
        input.id = 'lxMaskedPassword';
        input.type = 'password';
        input.autocomplete = 'current-password';
        input.required = true;
        input.setAttribute('aria-label', message);
        input.style.cssText = 'box-sizing:border-box;width:100%;padding:10px;border:1px solid #8b929b;border-radius:4px;font:inherit;';
        cancelButton.type = 'button';
        cancelButton.textContent = '取消';
        submitButton.type = 'submit';
        submitButton.textContent = '确认';

        const positionDialog = () => {
            const width = viewport?.width || window.innerWidth;
            const height = viewport?.height || window.innerHeight;
            dialog.style.maxWidth = `${Math.max(0, width - 32)}px`;
            dialog.style.maxHeight = `${Math.max(0, height - 32)}px`;
            const bounds = dialog.getBoundingClientRect();
            dialog.style.left = `${(viewport?.offsetLeft || 0) + (width - bounds.width) / 2}px`;
            dialog.style.top = `${(viewport?.offsetTop || 0) + (height - bounds.height) / 2}px`;
        };

        const finish = (value) => {
            if (settled) return;
            settled = true;
            viewport?.removeEventListener('resize', positionDialog);
            viewport?.removeEventListener('scroll', positionDialog);
            window.removeEventListener('resize', positionDialog);
            dialog.close();
            dialog.remove();
            resolve(value);
        };

        cancelButton.addEventListener('click', () => finish(null));
        form.addEventListener('submit', (event) => {
            event.preventDefault();
            const password = input.value.trim();
            if (password) finish(password);
        });
        dialog.addEventListener('cancel', (event) => {
            event.preventDefault();
            finish(null);
        });

        actions.append(cancelButton, submitButton);
        form.append(label, input, actions);
        dialog.append(form);
        document.body.append(dialog);
        dialog.showModal();
        input.focus();
        positionDialog();
        viewport?.addEventListener('resize', positionDialog);
        viewport?.addEventListener('scroll', positionDialog);
        window.addEventListener('resize', positionDialog);
    });
}


export function validateLogin() {
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;

    // Hardcoded credentials
    const validUsername = "jx";
    const validPassword = "jx";

    const storedLoginDate = localStorage.getItem('loginDate');
    const storedLoginTime = Number(storedLoginDate) || Date.parse(storedLoginDate || '');
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';

    if (isLoggedIn && Number.isFinite(storedLoginTime) && Date.now() - storedLoginTime <= LOGIN_VALIDITY_MS) {
        // If already logged in and still valid, skip login process
        window.location.href = 'index.html';
        return;
    }

    // Validate credentials
    if (username === validUsername && password === validPassword) {
        // Store login state and date if credentials are correct
        localStorage.setItem('isLoggedIn', 'true');
        localStorage.setItem('loginDate', String(Date.now()));
        window.location.href = 'index.html';
    } else {
        document.getElementById('error-message').style.display = 'block';
    }
}


export function handleReviewLateReminderClick() {
    const userName = document.getElementById("userName").value;
    const warningMessage = `尊敬的家长，您好！

今天咱们没有特定的抗遗忘学习安排，正好利用这段时间把之前学过的内容拿出来复习复习，加深印象～ 🌟`;
    copyToClipboard(warningMessage);
    showLongText(`${warningMessage}`);
}

export function handleGroupGreetingClick() {
    const userName = document.getElementById("userName").value;
    const teacherNameElement = document.getElementById("teacherName");
    const teacherName = teacherNameElement.options[teacherNameElement.selectedIndex].text;
    const currentPlatformId = window.APP_MEETING_CONFIG?.getCurrentPlatformId?.() || "lixiaolaila";
    const greetingMessage = currentPlatformId === "zhixiaoyi"
        ? `${userName}同学家长您好！我是芝小忆的${teacherName}，负责孩子的英语学习与复习，课后会在群内发送学习反馈。`
        : currentPlatformId === "baifendii"
        ? `${userName}同学家长您好!<br><br>我是${teacherName}:将担任孩子的英语学习教练，负责孩子在百分缔英语学习、复习过程的引导、陪伴、监督与指导，我会及时在群内发送学员学习报告，请您关注！<br><br>温馨提示：<br>1.请提前给孩子准备一个网络信号好、安静的环境，以确保良好的学习体验。<br>2.课中孩子大量跟读，提前准备一杯温开水<br><br>这是我的个人介绍，期望接下来一起帮助孩子英语学习进步!`
        : `亲爱的家长朋友，您们好！我是${teacherName}，很⾼兴您们加⼊英语快速提升集训营🎉🎉🎉，开启一段快乐、高效的"英语提升之旅"!"<br><br>        在此过程中，我会全程陪伴孩⼦进行学新和复习，也会根据学生状态调整上课节奏🐧🕙，从短暂记忆到永久记忆，从被动接收到主动参与，逐渐提高学生的英语能力。💪💪<br><br>        让我们一起努力，⻅证孩子的学习提升和蜕变吧！😉😉😉`;

    copyToClipboard(greetingMessage);
    showLongText(`${greetingMessage}`);
}

// 通过本地存储的 lx_phone 与 lx_pw 执行登录，获取并缓存 token 与 userId
export async function loginApp() {
    let phone = localStorage.getItem('lx_phone');
    let password = localStorage.getItem('lx_pw');

    if (!phone || !password) {
        const inputPhone = prompt('首次使用请填写手机号（用于登录排课/课时接口）:', phone || '');
        const normalizedPhone = String(inputPhone || '').trim();
        if (!normalizedPhone) {
            alert('未填写手机号，已取消登录。');
            return null;
        }

        const inputPassword = await promptForMaskedPassword('请填写登录密码（仅保存在本机 localStorage）:');
        const normalizedPassword = String(inputPassword || '').trim();
        if (!normalizedPassword) {
            alert('未填写密码，已取消登录。');
            return null;
        }

        localStorage.setItem('lx_phone', normalizedPhone);
        localStorage.setItem('lx_pw', normalizedPassword);
        phone = normalizedPhone;
        password = normalizedPassword;
    }

    try {
        const resp = await fetch('https://api.lxll.com/request/CustomerLoginByPhoneAndPassword', {
            method: 'POST',
            headers: {
                'accept': '*/*',
                'content-type': 'application/json',
                'x-ua': 'ct=1&version=5.0.6'
                // 浏览器环境下无需也无法设置 curl 中的部分受保护头(sec-fetch-*, user-agent 等)
            },
            body: JSON.stringify({
                phone,
                password,
                loginAs: ['TEACHER'],
                inviteUserId: ''
            })
        });

        if (!resp.ok) throw new Error('登录失败: ' + resp.status);
        const data = await resp.json();

        if (!data?.success) throw new Error('登录失败: 接口返回 success=false');
        const token = data?.data?.token;
        if (!token) throw new Error('登录失败: 未获取到 token');

        localStorage.setItem('x-token-c', token);
        const userId = data?.data?.userId;
        if (userId) {
            localStorage.setItem('x-user-id', String(userId));
        }

        alert('登录成功');
        return data;
    } catch (e) {
        console.error('登录错误:', e);
        // 手机端不方便手动改 localStorage；失败后清空凭据，下一次可重新输入。
        localStorage.removeItem('lx_phone');
        localStorage.removeItem('lx_pw');
        alert('登录失败，请检查账号与密码');
        throw e;
    }
}

// 手机端快捷入口：手动设置登录凭据并立即尝试登录
export async function configureLxCredentials() {
    if (getCurrentSchedulePlatformId() === 'zhixiaoyi') {
        displayToast('芝小忆登录暂不支持');
        return false;
    }
    const currentPhone = localStorage.getItem('lx_phone') || '';
    const inputPhone = prompt('请输入手机号（将保存到本机）:', currentPhone);
    const normalizedPhone = String(inputPhone || '').trim();
    if (!normalizedPhone) {
        alert('未填写手机号，已取消。');
        return false;
    }

    const inputPassword = await promptForMaskedPassword('请输入登录密码（将保存到本机）:');
    const normalizedPassword = String(inputPassword || '').trim();
    if (!normalizedPassword) {
        alert('未填写密码，已取消。');
        return false;
    }

    localStorage.setItem('lx_phone', normalizedPhone);
    localStorage.setItem('lx_pw', normalizedPassword);
    localStorage.removeItem('x-token-c');

    try {
        await loginApp();
        return true;
    } catch (_) {
        return false;
    }
}

export async function loginMaisuiApp() {
    let phone = localStorage.getItem('maisui_phone');
    let password = localStorage.getItem('maisui_pw');

    if (!phone || !password) {
        const inputPhone = prompt('请输入麦穗英语手机号（用于登录麦穗接口）:', phone || '');
        const normalizedPhone = String(inputPhone || '').trim();
        if (!normalizedPhone) {
            alert('未填写手机号，已取消登录。');
            return null;
        }

        const inputPassword = await promptForMaskedPassword('请输入麦穗英语登录密码（仅保存在本机 localStorage）:');
        const normalizedPassword = String(inputPassword || '').trim();
        if (!normalizedPassword) {
            alert('未填写密码，已取消登录。');
            return null;
        }

        localStorage.setItem('maisui_phone', normalizedPhone);
        localStorage.setItem('maisui_pw', normalizedPassword);
        phone = normalizedPhone;
        password = normalizedPassword;
    }

    try {
        const params = new URLSearchParams({
            code: '',
            mobile: phone,
            password,
            placeholderInput: '',
            _: Math.random().toString(36).slice(2)
        });
        const resp = await fetch('https://ms.aiyingsi.com/api/teacher/auth?' + params.toString(), {
            method: 'GET',
            headers: { 'accept': '*/*' }
        });

        if (!resp.ok) throw new Error('麦穗登录失败: ' + resp.status);
        const data = await resp.json();
        if (Number(data?.error || 0) !== 0) throw new Error(data?.message || '麦穗登录失败');
        const token = data?.data?.accessToken;
        if (!token) throw new Error('麦穗登录失败: 未获取到 token');

        localStorage.setItem('maisui-access-token', token);
        localStorage.setItem('maisui-token-type', String(data?.data?.tokenType || 'bearer'));
        localStorage.setItem('maisui-token-expires-in', String(data?.data?.expiresIn || ''));
        localStorage.setItem('maisui-token-updated-at', String(Date.now()));
        alert('麦穗登录成功');
        return data;
    } catch (e) {
        console.error('麦穗登录错误:', e);
        localStorage.removeItem('maisui_phone');
        localStorage.removeItem('maisui_pw');
        localStorage.removeItem('maisui-access-token');
        alert('麦穗登录失败，请检查账号与密码');
        throw e;
    }
}

export async function configureMaisuiCredentials() {
    const currentPhone = localStorage.getItem('maisui_phone') || '';
    const inputPhone = prompt('请输入麦穗英语手机号（将保存到本机）:', currentPhone);
    const normalizedPhone = String(inputPhone || '').trim();
    if (!normalizedPhone) {
        alert('未填写手机号，已取消。');
        return false;
    }

    const inputPassword = await promptForMaskedPassword('请输入麦穗英语登录密码（将保存到本机）:');
    const normalizedPassword = String(inputPassword || '').trim();
    if (!normalizedPassword) {
        alert('未填写密码，已取消。');
        return false;
    }

    localStorage.setItem('maisui_phone', normalizedPhone);
    localStorage.setItem('maisui_pw', normalizedPassword);
    localStorage.removeItem('maisui-access-token');

    try {
        await loginMaisuiApp();
        return true;
    } catch (_) {
        return false;
    }
}

export async function viewTotalHoursClick() {
    let token = localStorage.getItem('x-token-c');
    if (!token) {
        await loginApp().catch(() => {
        });
        token = localStorage.getItem('x-token-c');
        if (!token) {
            alert('未找到 token，登录失败或未配置。');
            return;
        }
    }

    fetch('https://api.lxll.com/request/CustomerTeacherListClient', {
        method: 'POST',
        headers: {
            'accept': 'application/json, text/plain, */*',
            'content-type': 'application/json',
            'origin': 'https://h5.lxll.com',
            'referer': 'https://h5.lxll.com/',
            'x-token-c': token,
            'x-ua': 'ct=1&version=5.0.6',
            'x-user-id': localStorage.getItem('x-user-id') || '144620'
        },
        body: JSON.stringify({
            pageNumber: 1,
            pageSize: 100,
            whereCriteria: {studentName: ''}
        })
    })
        .then(r => {
            if (!r.ok) throw new Error('网络错误 ' + r.status);
            return r.json();
        })
        .then(data => {
            console.log('教师列表数据:', data);
            displayToast('教师列表获取成功');

            const list = Array.isArray(data?.data?.data) ? data.data.data : [];
            const anomaliesDetails = [];

            // 修改点：合并固定白名单和动态获取的白名单，并去重
            const getWhiteListFromSelect = () => {
                // 固定白名单
                const fixedWhiteList = ['陈怡睿', '胡贝妮', '俞新硕', '吴瑜鑫'];

                const selectElement = document.getElementById('userName');
                let dynamicWhiteList = [];

                if (selectElement) {
                    const options = selectElement.options;
                    for (let i = 0; i < options.length; i++) {
                        const value = options[i].value;
                        if (value && value.trim()) {
                            dynamicWhiteList.push(value.trim());
                        }
                    }
                    console.log('从select获取的白名单:', dynamicWhiteList);
                } else {
                    console.warn('未找到id为userName的select元素，仅使用固定白名单');
                }

                // 合并固定白名单和动态白名单，并去重
                const mergedWhiteList = [...new Set([...fixedWhiteList, ...dynamicWhiteList])];
                console.log('合并后的白名单:', mergedWhiteList);
                return new Set(mergedWhiteList);
            };

            const whiteList = getWhiteListFromSelect();

            const isZero = (v) => {
                const s = String(v ?? '').trim();
                const n = parseFloat(s);
                return s === '0' || (Number.isFinite(n) && n === 0);
            };

            for (const item of list) {
                const userName = (item?.userName || '').trim();
                if (!whiteList.has(userName)) continue;

                const q30 = item?.quota30;
                const q60 = item?.quota60;
                const qAcc = item?.quotaAccompany;

                const zeroFields = [];
                if (isZero(q30)) zeroFields.push('quota30');
                if (isZero(q60)) zeroFields.push('quota60');
                if (isZero(qAcc)) zeroFields.push('quotaAccompany');

                // 判定异常条件：30+60 都为 0 或陪伴课为 0
                if ((isZero(q30) && isZero(q60)) || isZero(qAcc)) {
                    anomaliesDetails.push({
                        userName,
                        quota30: q30,
                        quota60: q60,
                        quotaAccompany: qAcc,
                        zeroFields
                    });
                }
            }

            console.table(anomaliesDetails);

            const summary = {
                total: data?.data?.total ?? list.length,
                anomaliesCount: anomaliesDetails.length,
                anomalies: anomaliesDetails
            };

            showLongText(JSON.stringify(summary, null, 2));

            if (anomaliesDetails.length > 0) {
                const detailLines = anomaliesDetails.map(d =>
                    `请帮忙为${d.userName}充值：当前"30分钟剩余"为 ${d.quota30 ?? '-'}、"60分钟剩余"为 ${d.quota60 ?? '-'}，"陪练服务时长剩余"为${d.quotaAccompany ?? '-'}`
                );
                const alertMsg = `发现异常学生(${anomaliesDetails.length})：\n${detailLines.join('\n')}`;
                copyToClipboard(alertMsg);
                alert(alertMsg);
            }
        })
        .catch(async (err) => {
            console.error('获取教师列表失败:', err);

            // 检查是否是 token 失效导致的错误
            if (err.message && err.message.includes('401')) {
                console.warn('检测到 token 失效，尝试重新登录...');
                try {
                    await loginApp(); // 重新获取 login token
                    const token = localStorage.getItem('x-token-c');
                    if (token) {
                        console.log('重新登录成功，重新尝试获取教师列表...');
                        return viewTotalHoursClick(); // 重新执行剩余时长检测
                    } else {
                        console.error('重新登录失败，未获取到 token');
                    }
                } catch (loginError) {
                    console.error('重新登录时发生错误:', loginError);
                }
            }
        });
}


export function handleOpeningSpeechClick() {
    const userName = document.getElementById("userName").value;
    const teacherNameElement = document.getElementById("teacherName");
    const teacherName = teacherNameElement.options[teacherNameElement.selectedIndex].text;
    const currentPlatformId = window.APP_MEETING_CONFIG?.getCurrentPlatformId?.() || "lixiaolaila";
    const platformDisplayName = window.APP_MEETING_CONFIG?.getPlatformDisplayName?.(currentPlatformId) || "李校来啦";

    const openingSpeechMessage = `${userName}同学，你那边能听到我说话吗?从现在开始需要你保持摄像头的开启，这样能我更好地关注到你的状态，跟你多互动。(已经打开可以不说)<br><br>
下面我来做一个自我介绍，我是【${platformDisplayName}】${teacherName}，以后我就是你的词汇/阅读完型/语法的专属陪练，我会陪着你一起训练和复习，那么接下来我们就开启英语学习之旅吧!`;

    copyToClipboard(openingSpeechMessage);
    showAlert(`${openingSpeechMessage}`);
}


// Define an array of 10 sentences
const sentences = [
    "亲爱的${userName}和${userName}妈妈，自体验课开始至今，${userName}的英语快速提升之旅已画下完美句号。感谢你们的陪伴和支持，让这段学习时光充满了温暖和意义。",
    "${userName}和${userName}妈妈你们好，自体验课之日起，加上连续3天的复习，这边${userName}的英语快速提升的体验课之旅已经到这里结束了，很开心能陪伴${userName}走过这一段学习时光。",
    "亲爱的${userName}和家长，感谢你们选择了我们的体验课。在这短短的时间里，${userName}展现出了惊人的学习潜力和积极态度，我们的学习旅程已经圆满结束。",
    "${userName}和${userName}妈妈，感谢你们选择了我们的英语快速提升课程。在这短暂的时间里，${userName}展现了出色的学习能力和积极的学习态度，我们为她的成长感到骄傲。",
    "亲爱的${userName}和家长，自从体验课开始以来，我们一直见证着${userName}的成长和进步。感谢你们的信任和支持，让我们一起度过了这段难忘的学习时光。",
    "${userName}和${userName}妈妈，感谢你们选择了我们的英语快速提升课程。在这段时间里，${userName}展现了出色的学习能力和优秀的学习态度，我们期待在正式课上再次见到你们！",
    "亲爱的${userName}和家长，感谢你们的支持和信任，让我们共同度过了这段美好的学习时光。${userName}已经做得非常棒了，我们期待在正式课上继续与她共同进步。",
    "${userName}和${userName}妈妈，感谢你们选择了我们的英语快速提升课程。${userName}在这段时间里展现了出色的学习能力和积极的学习态度，我们的学习之旅已圆满结束。",
    "亲爱的${userName}和家长，感谢你们的支持和信任，让我们共同度过了这段美好的学习时光。${userName}已经做得非常出色了，我们期待在正式课上继续与她共同进步。",
    "${userName}和${userName}妈妈你们好，自体验课之日起，加上连续3天的复习，这边${userName}的英语快速提升的体验课之旅已经到这里结束了，很开心能陪伴${userName}走过这一段学习时光。期待与你踏上英语学习之旅。"
];

// Function to randomly select one sentence from the array
function getRandomSentence() {
    const userName = document.getElementById("userName").value;
    const newWord = parseInt(document.getElementById("newWord").value);
    var opt = sentences[Math.floor(Math.random() * sentences.length)];
    opt = opt + `<br>👍${userName}现在已经很棒了，已经完全把上课所学习的${newWord}个单词给吸收了。<br><br>👍十分感谢家长和${userName}的高度配合，我们正式课见哦！`
    return opt;
}

export function byeClick() {
    const userName = document.getElementById("userName").value;
    const newWord = parseInt(document.getElementById("newWord").value);
    // Get a random sentence
    const randomSentence = getRandomSentence();
    // Replace placeholders with actual values
    let message = randomSentence.replace(/\${userName}/g, userName).replace(/\${newWord}/g, newWord);
    // Add line breaks
    message = message.replace(/\n/g, '<br>');
    // Copy the message to clipboard
    copyToClipboard(message);
    // Show alert with the generated message
    showLongText(`${message}`);
}

export function handleManagementGroupTemplateClick() {
    const userName = document.getElementById("userName").value;
    const reviewTime = document.getElementById("reviewTime").value; // Get the review time from the input field

    var selectedDateTime = new Date(reviewTime);
    var hour = selectedDateTime.getHours();
    var minute = selectedDateTime.getMinutes().toString().padStart(2, '0');

    // Get the current time
    const currentTime = new Date();
    const timeDifference = Math.floor((selectedDateTime - currentTime) / 1000 / 60); // Difference in minutes, rounded down

    let outputMessage;
    if (timeDifference > 0 && timeDifference <= 30) {
        outputMessage = `【抗遗忘提醒-${hour}:${minute}】<br><br>⏰我们的抗遗忘复习课还有 **${timeDifference}** 分钟开始了，请做好准备，及时进入会议室哦🔥`;
    } else {
        outputMessage = `【抗遗忘温馨提醒-${hour}:${minute}】<br><br>👍 ${(window.APP_MEETING_CONFIG?.getCurrentAntiForgettingTencentMeetingTag?.() || window.APP_MEETING_CONFIG.antiForgettingTencentMeetingTag || window.APP_MEETING_CONFIG?.getCurrentTencentMeetingTag?.() || window.APP_MEETING_CONFIG.tencentMeetingTag)}<br><br>⏰ 请准时参加会议，如有特殊情况无法参加，请提前告知！<br><br>🔔 若未按约定时间参加复习，请自主复习并打卡至学习群📱<br><br>🔒 仅在当天有收到提醒通知才需入会。<br><br>📢 请在抗遗忘时及时反馈是否需要取消下次安排的正课，以便妥善安排教学计划，老师为你骄傲🌹`;
    }

    copyToClipboard(outputMessage);
    // Display the output message
    showLongText(outputMessage);
}

/**
 * 自定义确认弹窗：复习词数为空时，让用户选择"返回填写"或"允许为空"。
 * 返回 Promise<boolean>，true = 允许为空继续生成反馈，false = 返回填写。
 */
function showAllowEmptyConfirm(message) {
    return new Promise(function (resolve) {
        const overlay = document.createElement('div');
        Object.assign(overlay.style, {
            position: 'fixed', inset: '0', zIndex: '10000',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(0,0,0,0.4)'
        });

        const dialog = document.createElement('div');
        Object.assign(dialog.style, {
            background: 'var(--panel-bg, #fff)', borderRadius: '12px',
            padding: '24px 22px', maxWidth: '360px', width: '88%',
            boxShadow: '0 8px 30px rgba(0,0,0,0.18)', textAlign: 'center'
        });

        const msg = document.createElement('p');
        msg.textContent = message;
        Object.assign(msg.style, {
            margin: '0 0 22px', fontSize: '15px',
            color: 'var(--text-color, #333)', lineHeight: '1.6'
        });

        const btnRow = document.createElement('div');
        Object.assign(btnRow.style, { display: 'flex', gap: '12px', justifyContent: 'center' });

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.textContent = '返回填写';
        Object.assign(cancelBtn.style, {
            padding: '8px 18px', borderRadius: '8px',
            border: '1px solid var(--panel-border, #ccc)',
            background: 'var(--panel-bg, #f5f5f5)',
            color: 'var(--text-color, #333)', fontSize: '14px', cursor: 'pointer'
        });

        const allowBtn = document.createElement('button');
        allowBtn.type = 'button';
        allowBtn.textContent = '允许为空';
        Object.assign(allowBtn.style, {
            padding: '8px 18px', borderRadius: '8px',
            border: '1.5px solid #e2a94d',
            background: 'linear-gradient(135deg, #f0c674, #e2a94d)',
            color: '#4a3310', fontSize: '14px', fontWeight: '600', cursor: 'pointer'
        });

        function close(result) { overlay.remove(); resolve(result); }
        cancelBtn.addEventListener('click', function () { close(false); });
        allowBtn.addEventListener('click', function () { close(true); });
        overlay.addEventListener('click', function (e) { if (e.target === overlay) close(false); });

        btnRow.appendChild(cancelBtn);
        btnRow.appendChild(allowBtn);
        dialog.appendChild(msg);
        dialog.appendChild(btnRow);
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);
        allowBtn.focus();
    });
}

function getBeijingDateYmd(now = new Date()) {
    const parts = new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(now).reduce((result, part) => {
        result[part.type] = part.value;
        return result;
    }, {});
    return `${parts.year}-${parts.month}-${parts.day}`;
}

function getReviewDateYmd() {
    const reviewTime = String(document.getElementById('reviewTime')?.value || '').trim();
    return reviewTime.split('T')[0] || '';
}

export function buildAntiForgettingFeedbackTitle(reviewDate, now = new Date()) {
    const normalizedReviewDate = String(reviewDate || '').trim();
    if (!normalizedReviewDate || normalizedReviewDate === getBeijingDateYmd(now)) {
        return '【今日抗遗忘复习反馈】';
    }

    const [year, month, day] = normalizedReviewDate.split('-');
    return `【${year}/${Number(month)}/${Number(day)} · 抗遗忘复习反馈】`;
}

function confirmAntiForgettingReviewDateMatchesToday(now = new Date()) {
    const reviewDate = getReviewDateYmd();
    if (!reviewDate) return true;

    const beijingToday = getBeijingDateYmd(now);
    if (reviewDate === beijingToday) return true;

    return window.confirm(`当前复习日期是 ${reviewDate}，但现在北京时间是 ${beijingToday}。\n点击【确定】继续按 ${reviewDate} 提交，点击【取消】返回修改为当天日期。`);
}

export function calculateAntiForgettingReviewWords() {
    const reviewInputs = Array.from(document.querySelectorAll('.antiForgettingReviewWord'));
    const keyLanguagePoints = (document.getElementById('keyLanguagePoints')?.value || '').trim();
    const practiceArea = (document.getElementById('practiceArea')?.value || '').trim();
    let manualReviewWordCount = 0;
    let hasManualValue = false;

    reviewInputs.forEach((input) => {
        const rawValue = String(input?.value || '').trim();
        if (!rawValue) return;
        hasManualValue = true;
        if (!/^\d+$/.test(rawValue)) {
            throw new TypeError('复习词数必须填写非负整数');
        }
        manualReviewWordCount += Number(rawValue);
    });

    const autoReviewWordCount = countNonEmptyLines(keyLanguagePoints) + countNonEmptyLines(practiceArea);
    return {
        totalWords: manualReviewWordCount + autoReviewWordCount,
        hasFilled: hasManualValue || autoReviewWordCount > 0,
        keyLanguagePoints,
        practiceArea
    };
}

function syncCurrentBfdExtraReviewFee(userName, totalWords) {
    const platform = globalThis.APP_MEETING_CONFIG?.getCurrentPlatformId?.()
        || document.getElementById('platformSelect')?.value
        || '';
    if (platform !== 'baifendii') return;

    const charged = Boolean(document.getElementById('bfdExtraReviewFeeCheckbox')?.checked);
    const result = syncBfdExtraReviewFeeRecord(localStorage, {
        platform,
        studentName: userName,
        reviewTime: document.getElementById('reviewTime')?.value,
        totalWords,
        charged
    }, normalizeStudentName);

    if (!result.ok) {
        displayToast(result.error || 'BFD 额外复习计费记录保存失败');
        return;
    }
    if (charged) {
        displayToast(`已记录 BFD 额外复习：当日合计 ${result.record.totalWords} 词，${result.record.feeAmount} 元`);
    } else {
        displayToast('本次复习不额外计费');
    }
}

export async function handleAntiForgettingFeedbackClick() {
    if (!confirmAntiForgettingReviewDateMatchesToday()) return;

    const userName = document.getElementById("userName").value;
    let reviewWordResult;
    try {
        reviewWordResult = calculateAntiForgettingReviewWords();
    } catch (error) {
        displayToast(error.message);
        return;
    }
    const antiForgettingReviewWord = reviewWordResult.totalWords;
    const keyLanguagePoints = reviewWordResult.keyLanguagePoints;
    const practiceArea = reviewWordResult.practiceArea;

    if (document.getElementById('bfdExtraReviewFeeCheckbox')?.checked && antiForgettingReviewWord <= 0) {
        displayToast('额外计费时复习词数必须是正整数');
        return;
    }

    let skipStats = false;
    if (!antiForgettingReviewWord) {
        const allowEmpty = await showAllowEmptyConfirm('复习词数为空，是否跳过复习统计数据直接生成反馈？');
        if (!allowEmpty) return;
        skipStats = true;
    }

    let forgetWords = document.getElementById('forgetWords').value.trim();

    // Store forgetWords in IndexedDB with the key studentName_遗忘词
    storeForgetWords(userName, forgetWords);

    let pronounceWords = document.getElementById('pronounceWords').value.trim();
    const randomFeedback = getRandomFeedback();

    // Count the number of English words
    const numberOfEnglishWords = countEnglishWords(forgetWords);
    const numberOfWrongWords = countEnglishWords(pronounceWords);

    let correctWordsCount, correctRate;
    if (!skipStats) {
        correctWordsCount = parseInt(antiForgettingReviewWord) - numberOfEnglishWords;
        correctRate = (correctWordsCount / antiForgettingReviewWord * 100).toFixed(0);
    }

    // Get the input element to display the result
    const inputAntiForgettingForgetWord = document.getElementById("antiForgettingForgetWord");

    // Set the calculated value to the input box
    inputAntiForgettingForgetWord.value = numberOfEnglishWords;
    const antiForgettingForgetWord = document.getElementById('antiForgettingForgetWord').value;

    // Remove empty lines from forgetWords and pronounceWords
    if (forgetWords.trim().length == 0) {
        forgetWords = " 无!";
    } else {
        forgetWords = '<br>' + forgetWords.split('\n')
            .filter(word => word.trim() !== '') // Remove empty lines
            .map(word => `- ${word.trim()}`)
            .join('<br>') + '<br>';
    }

    if (pronounceWords.trim().length == 0) {
        pronounceWords = " 无!";
    } else {
        pronounceWords = '<br>' + pronounceWords.split('\n')
            .filter(word2 => word2.trim() !== '') // Remove empty lines
            .map(word2 => `- ${word2.trim()}`)
            .join('<br>') + '<br>';
    }

    // ── Build message with auto-numbering ──
    const NUM = ['1️⃣','2️⃣','3️⃣','4️⃣','5️⃣','6️⃣','7️⃣'];
    let n = 0;

    let message = `${buildAntiForgettingFeedbackTitle(getReviewDateYmd())}<br>\n`;
    if (!skipStats) {
        message += `${NUM[n++]}复习${antiForgettingReviewWord} 词，遗忘${antiForgettingForgetWord} 词，发音不标准${numberOfWrongWords} 词，正确率${correctRate}% 💯<br>\n`;
    }
    message += `${NUM[n++]}遗忘词:${forgetWords}<br>\n`;
    message += `${NUM[n++]}发音不标准的词:${pronounceWords}<br>\n`;
    message += `${NUM[n++]}${randomFeedback}`;

    if (keyLanguagePoints.length !== 0) {
        message += '<br><br>' + NUM[n++] + '重点语言点：<br>' + keyLanguagePoints.split('\n').filter(point => point.trim() !== '').map((point, index) => {
            return (index + 1) + '. ' + point.trim();
        }).join('<br>') + '<br>';
    }

    if (practiceArea.length !== 0) {
        message += '<br><br>' + NUM[n++] + '语言闯关：<br>' + practiceArea.split('\n').filter(point => point.trim() !== '').map((point, index) => {
            return (index + 1) + '. ' + point.trim();
        }).join('<br>') + '<br>';
    }

    // Add line breaks
    message = message.replace(/\n/g, '<br>');

    // Append random motto
    if (forgetWords !== " 无!" || pronounceWords !== " 无!") {
        message += `<br><br><br>🎯重要提醒🎯<br><br>🥰课后一定要记得练习那些你遗忘或者发音不标准的单词哦💪`;
    } else {
        message += `<br><br><br>📚知识小船📚<br><br>${getRandomMotto()}`;
    }

    // Copy the message to clipboard
    copyToClipboard(message);
    // Show alert with the generated message
    showLongText(`${message}`);

    // Store current date and correct rate in IndexedDB (skip when stats are empty)
    if (!skipStats) {
        storeFeedbackInFile(userName, correctRate, antiForgettingReviewWord, correctWordsCount);
    }
    syncCurrentBfdExtraReviewFee(userName, antiForgettingReviewWord);
}

// 初始化 IndexedDB
const DB_NAME = 'FeedbackDB';
const STORE_NAME = 'feedbackData';
const STORE_NAME_LEARNED = 'newLearnedWords';
const DB_VERSION = 2;

async function initDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(window.APP_MEETING_CONFIG.studentDataKey(DB_NAME), DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;

            // Create feedbackData if not exists
            if (!db.objectStoreNames.contains('feedbackData')) {
                db.createObjectStore('feedbackData', {keyPath: 'userName'});
            }

            // Also create newLearnedWords if not exists
            if (!db.objectStoreNames.contains(STORE_NAME_LEARNED)) {
                db.createObjectStore(STORE_NAME_LEARNED, {keyPath: 'userName'});
            }
        };

        request.onsuccess = (event) => resolve(event.target.result);
        request.onerror = (event) => reject(event.target.error);
    });
}

export async function storeNewLearnedWords(studentName, newLearnedWordsText) {
    const classDateInput = document.getElementById("classDateTime").value;

    if (!classDateInput) {
        console.error('Class date not selected.');
        return;
    }

    try {
        const currentDate = classDateInput.split('T')[0];
        const db = await initDB();
        const tx = db.transaction(STORE_NAME_LEARNED, 'readwrite');
        const store = tx.objectStore(STORE_NAME_LEARNED);

        const request = store.get(studentName);
        const existingData = await new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        // Normalize input into one-line English+Chinese
        const normalizedLines = normalizeOneLineEntries(newLearnedWordsText);
        const finalTextToStore = normalizedLines.join('\n');

        const newWordsEntry = {
            [currentDate]: finalTextToStore
        };

        const updatedData = {
            userName: studentName,
            newLearnedWords: {
                ...(existingData?.newLearnedWords || {}),
                ...newWordsEntry  // newWordsEntry 应该是你要新增的单词
            },
            feedbackEntries: existingData?.feedbackEntries || [],
            forgetWords: existingData?.forgetWords || {}
        };

        store.put(updatedData);
        await new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });

        console.log('✅ New learned words stored successfully:\n', finalTextToStore);
    } catch (error) {
        console.error('❌ Error storing new learned words:', error);
    }
}

function normalizeOneLineEntries(text) {
    const lines = text.trim().split('\n').map(line => line.trim()).filter(Boolean);
    const result = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        const hasChinese = /[\u4e00-\u9fa5]/.test(line);
        const hasEnglish = /[a-zA-Z]/.test(line);

        // One-line case: contains both English and Chinese
        if (hasChinese && hasEnglish) {
            result.push(line);
        }
        // Two-line case: English first, then Chinese
        else if (hasEnglish && i + 1 < lines.length && /[\u4e00-\u9fa5]/.test(lines[i + 1])) {
            result.push(lines[i] + lines[i + 1]);
            i++; // Skip the next line (Chinese explanation)
        }
        // If only English or only Chinese, keep as-is (optional)
        else {
            result.push(line);
        }
    }

    return result;
}

// 修改 storeForgetWords 函数以使用 IndexedDB
async function storeForgetWords(studentName, forgetWords) {
    const reviewTime = document.getElementById('reviewTime').value;

    if (!reviewTime) {
        console.error('Review time not selected.');
        return;
    }

    try {
        const currentDate = reviewTime.split('T')[0];
        const db = await initDB();
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);

        const request = store.get(studentName);
        const existingData = await new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });

        const newForgetWords = {
            [currentDate]: forgetWords
        };

        const updatedData = {
            userName: studentName,
            forgetWords: {
                ...(existingData ? existingData.forgetWords : {}),
                ...newForgetWords
            },
            feedbackEntries: existingData ? existingData.feedbackEntries : []
        };

        store.put(updatedData);
        await new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
        console.log('Forget words stored successfully.');
    } catch (error) {
        console.error('Error storing forget words:', error);
    }
}

// 修改 storeFeedbackInFile 函数以使用 IndexedDB
async function storeFeedbackInFile(userName, correctRate, totalWordsReviewed, correctWordsCount) {
    const reviewTime = document.getElementById('reviewTime').value;

    if (!reviewTime) {
        console.error('Review time not selected.');
        return;
    }

    try {
        const currentDate = reviewTime.split('T')[0];
        const weekDay = getDayOfWeek(currentDate);
        const newContent = `${currentDate}(${weekDay}): ${correctRate}% | ${totalWordsReviewed}|${correctWordsCount}`;

        const db = await initDB();
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);

        const request = store.get(userName);
        const existingData = await new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });

        let feedbackEntries = existingData ? existingData.feedbackEntries : [];
        feedbackEntries = feedbackEntries.filter(entry => entry.trim());

        let updated = false;
        const updatedEntries = feedbackEntries.map(entry => {
            if (entry.startsWith(currentDate)) {
                updated = true;
                return newContent;
            }
            return entry;
        });

        if (!updated) {
            updatedEntries.push(newContent);
        }

        const updatedData = {
            userName,
            forgetWords: existingData ? existingData.forgetWords : {},
            feedbackEntries: updatedEntries
        };

        store.put(updatedData);
        await new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
        console.log('Feedback stored successfully.');
    } catch (error) {
        console.error('An error occurred while storing feedback:', error);
    }
}

function getDayOfWeek(dateStr) {
    const dateObj = new Date(dateStr);
    const daysOfWeek = ["日", "一", "二", "三", "四", "五", "六"];
    return daysOfWeek[dateObj.getDay()];
}

export function mergeYangKaidiHistoryResults(userData, historyResults) {
    const dailyStats = new Map();
    const unmatchedEntries = [];
    const forgetWords = { ...(userData?.forgetWords || {}) };

    for (const entry of userData?.feedbackEntries || []) {
        const dateMatch = String(entry).match(/^(\d{4}-\d{2}-\d{2})(?:\(([^)]+)\))?/);
        const parts = String(entry).split('|');
        const reviewed = Number.parseInt(parts[1], 10);
        const correct = Number.parseInt(parts[2], 10);
        if (!dateMatch || !Number.isFinite(reviewed) || !Number.isFinite(correct)) {
            unmatchedEntries.push(entry);
            continue;
        }
        dailyStats.set(dateMatch[1], {
            weekday: dateMatch[2] || getDayOfWeek(dateMatch[1]),
            reviewed,
            correct
        });
    }

    for (const result of historyResults || []) {
        const date = result.reviewDateBeijing;
        const reviewed = Number(result.testedCount) || 0;
        const correct = Number.isFinite(Number(result.correctCount))
            ? Number(result.correctCount)
            : reviewed - (Number(result.forgottenCount) || 0);
        if (!date || reviewed <= 0) continue;
        const current = dailyStats.get(date) || { weekday: getDayOfWeek(date), reviewed: 0, correct: 0 };
        dailyStats.set(date, {
            ...current,
            reviewed: current.reviewed + reviewed,
            correct: current.correct + correct
        });

        const forgottenLines = (result.forgottenWords || [])
            .map((word) => `${word.english}\t${word.meaning || ''}`.trimEnd());
        if (forgottenLines.length) {
            forgetWords[date] = [forgetWords[date], ...forgottenLines].filter(Boolean).join('\n');
        }
    }

    const feedbackEntries = [...dailyStats.entries()].map(([date, stats]) => {
        const rate = Number((stats.correct / stats.reviewed * 100).toFixed(2));
        return `${date}(${stats.weekday}): ${rate}% | ${stats.reviewed}|${stats.correct}`;
    });
    return {
        ...(userData || {}),
        feedbackEntries: [...feedbackEntries, ...unmatchedEntries],
        forgetWords
    };
}


export async function downloadFeedbackFile() {
    const userName = document.getElementById("userName").value;

    try {
        const db = await initDB();
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);

        const request = store.get(userName);
        const userData = await new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });

        const historyResults = normalizeStudentName(userName) === '杨开迪'
            ? await createYangKaidiWordReviewRepository().getAllResults()
            : [];
        if (!userData && historyResults.length === 0) {
            alert("没有找到数据可供下载！");
            return;
        }

        const mergedUserData = mergeYangKaidiHistoryResults(userData, historyResults);
        const formattedContent = await formatFeedbackContent(mergedUserData);

        // Copy the formatted content to the clipboard
        copyToClipboard(formattedContent);
        console.log("内容已复制到剪贴板！");

        // Create a Blob with the formatted feedback data
        const blob = new Blob([formattedContent], {type: 'text/plain'});

        // Create an anchor element for downloading the file
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `${userName}_抗遗忘正确率统计详情.txt`; // Use the username as the filename

        // Trigger a click event to download the file
        link.click();
    } catch (error) {
        console.error('下载反馈文件时出错:', error);
    }
}


async function formatFeedbackContent(userData) {
    const userName = document.getElementById("userName").value || "未知用户";
    const teacherNameElement = document.getElementById("teacherName");
    const coachName = teacherNameElement.options[teacherNameElement.selectedIndex].text;
    const currentDate = new Date().toLocaleDateString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        weekday: "short"
    });

    const { startDate, endDate } = getStatsDateRangeSelection();

    // Process forget words
    let forgetWordsContent = '';
    let forgetWordsData = '';
    const forgetWords = userData.forgetWords;
    for (const [datePart, words] of Object.entries(forgetWords)) {
        const wordDate = new Date(datePart.trim());
        if (wordDate >= startDate && wordDate <= endDate) {
            if (words) {
                forgetWordsData += words + '\n';
            }
        }
    }

    if (forgetWordsData) {
        const forgetWordsArray = forgetWordsData.split('\n')
            .map(word => word.trim())
            .filter(word => word.length > 0);

        const wordCounts = forgetWordsArray.reduce((acc, word) => {
            acc[word] = (acc[word] || 0) + 1;
            return acc;
        }, {});

        const sortedWordCounts = Object.entries(wordCounts)
            .sort(([, a], [, b]) => b - a)
            .map(([word, count], index) => {
                return count === 1
                    ? `${index + 1}. ${word}`
                    : `${index + 1}. ${word} (遗忘 ${count} 次)`;
            })
            .join('\n');

        forgetWordsContent = `\n\n💡 抗遗忘复习的课后重点建议\n-------------------------------\n${sortedWordCounts}\n\n📢 以上数据仅统计${userName}在抗遗忘复习中的情况，请记得复习遗忘词，继续加油，巩固知识，进步会更加迅速！`;
    } else {
        forgetWordsContent = `\n\n遗忘词\n-------------------------------\n无数据`;
    }

    // Process feedback entries (correct rate content)
    const feedbackEntries = userData.feedbackEntries.filter(entry => entry.trim());
    let totalCorrectWords = 0;
    let validEntries = 0;
    let totalWordsReviewed = 0;

    const formattedEntries = feedbackEntries.map(entry => {
        let datePart = '未知日期';
        let ratePart = '无数据';
        let wordsReviewed = 0;

        if (entry.includes(':')) {
            const parts = entry.split(':').map(part => part.trim());
            datePart = parts[0] || '未知日期';
            ratePart = parts[1] || '无数据';
        } else {
            datePart = entry.trim();
        }

        let correctRate = NaN;
        if (ratePart && ratePart.includes('%')) {
            correctRate = parseFloat(ratePart.replace('%', '')) || NaN;
        }

        const wordsPart = entry.split('|')[1]?.trim();
        if (wordsPart) {
            wordsReviewed = parseInt(wordsPart) || 0;
        }

        let correctWords = 0;
        if (!isNaN(correctRate) && wordsReviewed > 0) {
            // 优先从记录中解析correctWords（如有），否则用correctRate计算
            const correctWordsFromEntry = entry.split('|')[2]?.trim();
            if (correctWordsFromEntry && !isNaN(parseInt(correctWordsFromEntry))) {
                correctWords = parseInt(correctWordsFromEntry);
            } else {
                correctWords = Math.round(wordsReviewed * correctRate / 100);
            }
        }

        if (!isNaN(correctRate)) {
            const entryDate = new Date(datePart);
            if (entryDate >= startDate && entryDate <= endDate) {
                totalCorrectWords += correctWords;
                validEntries++;
                totalWordsReviewed += wordsReviewed;
                if (wordsReviewed >= 100) {
                    // 三位数或以上
                    return {
                        date: datePart,
                        formatted: `${datePart.padEnd(12)}|${correctWords}/${wordsReviewed}(${String(correctRate).padEnd(2)}%)`
                    };
                }
                return {
                    date: datePart,
                    formatted: `${datePart.padEnd(12)} | ${correctWords}/${wordsReviewed}(${String(correctRate).padEnd(2)}%)`
                };
            }
        }
        return null;
    }).filter(entry => entry);

    formattedEntries.sort((a, b) => new Date(a.date) - new Date(b.date));

    const sortedFormattedEntries = formattedEntries.map(entry => entry.formatted);
    const averageRate = totalWordsReviewed > 0 ? Math.round((totalCorrectWords / totalWordsReviewed) * 100) : '无数据';

    const header = `📝 抗遗忘复习详情\n日期（星期）          | 正确率\n-------------------------------`;
    const footer = validEntries > 0
        ? `\n📌 本期学习总览\n平均正确率: ${averageRate} %\n总复习词汇: ${totalWordsReviewed} 词`
        : '';

    const metaInfo = `【抗遗忘数据统计】
学员: ${userName}
教练: ${coachName}
统计时间: ${currentDate}\n${footer}
`;

    return `${metaInfo}\n${header}\n${sortedFormattedEntries.join('\n')}${forgetWordsContent}`;
}


export function getRandomFeedback() {
    const attentionLevels = [
        '很认真', '非常专注', '表现很好', '注意力集中',
        '态度认真', '专心致志', '非常投入', '学习态度端正',
        '聚精会神', '全神贯注', '投入程度很高', '尽心尽力',
        '专注度满分', '全身心投入', '严谨认真', '一丝不苟'
    ];

    const classEfficiency = [
        '十分高效', '效果显著', '学习效率很高', '效果优秀',
        '表现卓越', '取得显著进步', '学得非常好', '表现优异',
        '事半功倍', '迅速掌握', '成绩斐然',
        '高效学习', '进步神速'
    ];

    const randomAttention = attentionLevels[Math.floor(Math.random() * attentionLevels.length)];
    const randomEfficiency = classEfficiency[Math.floor(Math.random() * classEfficiency.length)];

    return `同学${randomAttention}，整节课注意力都很在线，我们的课堂也${randomEfficiency}！要继续保持哦!`;
}

export function copyToClipboard(text) {
    const filteredText = String(text).replace(/<br><br>/g, '\n\n').replace(/<br>/g, '\n');
    const textarea = document.createElement('textarea');
    textarea.value = filteredText;
    document.body.appendChild(textarea);
    textarea.select();
    try {
        return document.execCommand('copy') === true;
    } catch (_) {
        return false;
    } finally {
        document.body.removeChild(textarea);
    }
}

export function handleAppointmentSchedulingClick({classType} = {}) {
    const userName = document.getElementById("userName").value;
    const classDuration = String(parseFloat(document.getElementById("classDuration").value));
    const classDateTime = document.getElementById("classDateTime").value;
    const dateObj = new Date(classDateTime);
    const month = dateObj.getMonth() + 1;
    const day = dateObj.getDate();
    const weekDay = "日一二三四五六".charAt(dateObj.getDay());
    const formattedDate = `${month}月${day}日（周${weekDay}）`;
    const appointmentMessage = `【排课申请】\n学员：【${userName}】\n时间：${formattedDate}\n课程与时长：${classType || '课程'}（${classDuration}小时），谢谢～`;
    copyToClipboard(appointmentMessage);
    showLongText(`${appointmentMessage}`);
}

export function showAlert(message) {
    Swal.fire({
        html: `<div style="height: 500px; overflow-y: auto; text-align: left;">${message}</div>`, // Adjust the height as needed
        confirmButtonText: 'OK',
        allowOutsideClick: false,
        heightAuto: false,  // Prevent auto height adjustment
    });
}

export function showLongText(longText, options = {}) {
    showFeedbackToast(longText, {
        duration: 1800,
        showCloseButton: true,
        useHtml: true,
        ...options
    });
}

function showFeedbackToast(content, options = {}) {
    const {
        duration = 1800,
        showCloseButton = true,
        useHtml = true
    } = options;

    const activeToast = document.getElementById('feedback-toast');
    if (activeToast) {
        activeToast.remove();
    }

    const textElement = document.createElement('div');
    textElement.id = 'feedback-toast';
    if (useHtml) {
        textElement.innerHTML = content;
    } else {
        textElement.textContent = content;
    }
    textElement.classList.add('long-text');
    textElement.style.position = 'fixed';
    if (showCloseButton) {
        textElement.style.paddingRight = '42px';
    }

    let timeoutId = null;
    let removed = false;
    const removeToast = () => {
        if (removed) return;
        removed = true;
        textElement.style.opacity = '0';
        setTimeout(() => {
            textElement.remove();
        }, 180);
    };

    if (showCloseButton) {
        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.textContent = 'x';
        closeButton.setAttribute('aria-label', '关闭提示');
        closeButton.style.position = 'absolute';
        closeButton.style.top = '8px';
        closeButton.style.right = '8px';
        closeButton.style.margin = '0';
        closeButton.style.padding = '0';
        closeButton.style.width = '24px';
        closeButton.style.height = '24px';
        closeButton.style.border = '1px solid #b8b3a9';
        closeButton.style.borderRadius = '12px';
        closeButton.style.background = '#f5f3ef';
        closeButton.style.color = '#3d3d3d';
        closeButton.style.fontSize = '14px';
        closeButton.style.lineHeight = '22px';
        closeButton.style.cursor = 'pointer';
        closeButton.style.boxShadow = 'none';
        closeButton.style.transform = 'none';
        closeButton.addEventListener('click', () => {
            if (timeoutId) clearTimeout(timeoutId);
            removeToast();
        });
        textElement.appendChild(closeButton);
    }

    document.body.appendChild(textElement);
    timeoutId = setTimeout(removeToast, duration);
}

export function getRandomMotto() {
    // Replace the following array with your own collection of mottos
    const mottos = [
        "Don't fear forgetting. Each instance of forgetting is a doorway to new memories.<br><br>别害怕遗忘，每一次遗忘都是记忆的契机！",
        "One clap: You're great! Two claps: You're awesome! Three claps: You're the best!<br><br>一个赞：你很棒！两个赞：你真棒！三个赞：你最棒！",
        "Wonderful, keep it up! Every success is built upon a foundation of consistent effort!<br><br>很棒，坚持！每个成功后面都有着厚积薄发的过程！",
        "Received the record of your efforts! Applause to the best version of you, making progress bit by bit. Great job!<br><br>收到宝贝的打卡啦，掌声送给最棒的你，正在一点一点的进步，很棒哦！",
        "Every effort and persistence from you will not be in vain!<br><br>宝贝的每一次努力和坚持都不会被辜负！",
        "You're amazing! Such effort and determination make me truly proud of you!<br><br>你真行！这么努力，这么执着，真为你感到骄傲！",
        "Your performance is outstanding; you are the best!<br><br>你的表现很出色，你就是最棒的！",
        "You're progressing so fast, I'm genuinely happy for you!<br><br>你进步的真快，太为你感到开心啦！",
        "I love seeing your hard-working spirit and look forward to seeing you take another step forward tomorrow!<br><br>我喜欢你努力的样子，期待明天的你更进一步！",
        "Your recent training has been so dedicated, I'm cheering for you!<br><br>最近训练很认真，我疯狂为你点赞！",
        "Here's a little flower for you, as a reward for all your hard work!<br><br>送你一朵小花花，奖励努力的你！",
        "Through continuous efforts, I believe you will become more and more amazing!<br><br>通过一次次努力相信你一定会越来越棒的！",
        "I hope every effort you make becomes a stroke of luck. Keep it up!<br><br>希望你的每一次努力，都是幸运的伏笔，加油！",
        "With hard work, you've perfectly completed your training goal once again!<br><br>经过努力，你又一次完美地完成了训练目标！",
        "You are always so confident; I'm so proud of you!<br><br>你永远那么自信，真为你自豪！",
        "You always bring me surprises. You're truly amazing!<br><br>你总是可以给我带来惊喜，真的太棒啦！",
        "Keep trying hard; success will definitely be yours!<br><br>你尽管努力，成功一定属于你！",
        "Believe that you are the brightest star!<br><br>相信你就是最亮的那颗星星！",
        "When you're serious, you shine!<br><br>认真起来的你闪闪发光！",
        "Dedication will lead to rewards. I look forward to seeing an even better you!<br><br>用心一定会有收获，期待看到更棒的你！",
        "Kudos to you for completing your daily tasks so diligently! You're truly the best!<br><br>表扬每天都认真完成打卡的你，收获满满，你就是最棒的！",
        "Life is a journey, and if you fall in love with the journey, you will be in love forever.<br><br>生活是一场旅程，如果你爱上了这场旅程，你将永远热爱。",
        "Uncertainty is the only certainty there is, and knowing how to live with insecurity is the only security.<br><br>不确定性是唯一确定的，知道如何与不安全感共处是唯一的安全感。",
        "In a time of drastic change it is the learners who inherit the future. The learned usually find themselves equipped to live in a world that no longer exists.<br><br>在剧烈变化的时代，是学习者继承未来。有学识的人通常发现自己准备好生活在一个不再存在的世界里。",
        "Change is the law of life. And those who look only to the past or present are certain to miss the future.<br><br>变化是生活的法则。那些只看过去或现在的人肯定会错过未来。",
        "The future belongs to those who believe in the beauty of their dreams.<br><br>未来属于那些相信他们梦想之美的人。",
        "No pains,no gains.<br><br>不劳则无获。",
        "Rome was not built in a day.<br><br>罗马不是一天建成的。/伟业非一日之功。",
        "Practice makes perfect.<br><br>熟能生巧。",
        "It's never too old to learn.<br><br>活到老，学到老。",
        "A good beginning is half done.<br><br>好的开始是成功的一半。",
        "Easier said than done.<br><br>说起来容易做起来难。",
        "Actions speak louder than words.<br><br>行胜于言。",
        "A journey of a thousand miles begins with a single step.<br><br>千里之行，始于足下。",
        "All roads lead to Rome.<br><br>条条大路通罗马。",
        "No man can do two things at once.<br><br>一心不可二用。",
        "Where there is a will,there is a way.<br><br>有志者，事竟成。",
        "God helps those who help themselves.<br><br>自助者天助之。",
        "Time and tide wait for no man.<br><br>时不我待。",
        "A friend in need is a friend indeed.<br><br>患难见真情。",
        "An apple a day keeps the doctor away.<br><br>一天一苹果，医生远离我。",
        "Laughter is the best medicine.<br><br>笑是最好的药。",
        "An hour in the morning is worth two in the evening.<br><br>一日之计在于晨。",
        "Every coin has two sides.<br><br>凡事皆有两面性。",
        "When in Rome,do as the Romans do.<br><br>入乡随俗。",
        "Every day is a new opportunity to learn and grow. Keep pushing forward!<br><br>每一天都是学习和成长的新机会。继续前进！",
        "May your kindness and positivity shine bright today and always!<br><br>愿你的善良和积极态度今天和永远闪耀光芒！",
        "Wishing you the courage to pursue your dreams and the strength to overcome any obstacles in your path.<br><br>祝你勇气去追逐梦想，力量去克服路上的任何障碍。",
        "Believe in yourself and your abilities. You have the power to achieve amazing things!<br><br>相信自己和自己的能力。你有能力实现不可思议的事情！",
        "Sending you warm wishes for a day filled with joy, laughter, and endless possibilities.<br><br>送上温暖的祝福，愿你的一天充满快乐、笑声和无限可能。",
        "Never underestimate the impact of a small act of kindness. Spread love wherever you go!<br><br>永远不要低估一次小小善举的影响力。无论何时何地，传播爱心！",
        "Embrace each moment with gratitude and appreciation. Life is a precious gift.<br><br>怀着感恩和欣赏之心拥抱每一刻。生命是一份珍贵的礼物。",
        "Challenges are opportunities in disguise. Keep a positive attitude and tackle them head-on!<br><br>挑战是伪装的机遇。保持积极态度，直面挑战！",
        "May your day be filled with moments that make your heart smile and your soul sing.<br><br>愿你的一天充满让心灵微笑、灵魂欢歌的时刻。",
        "Remember to take care of yourself today. Your well-being is important, too!<br><br>记得今天要好好照顾自己。你的健康也很重要！",
        "祝好运、健康、欢乐伴你度过一个快乐每一年。<br><br>Good luck, good health, good cheer. l wish you a happy every Year.",
        "知识改变命运<br><br>Knowledge changes destiny",
        "坚持就是胜利<br><br>Persistence is victory",
        "学无止境<br><br>Learning knows no bounds",
        "心有多大，舞台就有多大<br><br>As big as your heart is, so is the stage",
        "吹灭读书灯，一身都是月<br><br>Blow out the lamp of study, and a whole body is lit by the moon",
        "路漫漫其修远兮，吾将上下而求索<br><br>The road ahead is long and winding; I will seek my way up and down",
        "千里之行，始于足下<br><br>A journey of a thousand miles begins with a single step",
        "世间美好，皆源于心<br><br>The beauty of the world all comes from the heart",
        "宝剑锋从磨砺出，梅花香自苦寒来<br><br>The sword is sharpened from grinding, and the fragrance of the plum blossom comes from the bitter cold",
        "天行健，君子以自强不息<br><br>The sky is healthy; gentlemen should always strive for self-improvement",
        "有志者事竟成，破釜沉舟，百二秦关终属楚<br><br>Where there is a will, there is a way; burning boats and breaking cauldrons, after a hundred battles, Qin Pass belongs to Chu",
        "不经一番寒彻骨，怎得梅花扑鼻香<br><br>Without going through the cold to the bone, how can one enjoy the fragrance of plum blossoms",
        "若要人悦，莫若草木之茂<br><br>If you want people to be pleased, it's best to be as lush as grass and trees",
        "心有多大，舞台就有多大；梦有多远，路就有多远<br><br>As big as your heart is, so is the stage; as far as your dreams go, so goes the road",
        "世上无难事，只要肯攀登<br><br>There is nothing difficult in the world as long as you are willing to climb",
        "百折不挠，金石可镂<br><br>Perseverance can carve through metal and stone",
        "天行健，君子以自强不息<br><br>The sky is healthy; gentlemen should always strive for self-improvement",
        "莫问前程有多远，道路漫漫谁执鞭<br><br>Do not ask how far the future is; on the long road, who holds the reins",
        "勿以善小而不为，勿以恶小而为之<br><br>Do not fail to do good because it seems trivial; do not do evil because it seems trivial",
        "少壮不努力，老大徒伤悲<br><br>A young man who does not work hard will suffer in his old age",
        "踏遍青山人未老，风景这边独好<br><br>Travel through the mountains while young; the scenery here is unique",
        "夙愿必胜，坚持不懈<br><br>Morning wishes will surely win with persistence",
        "学海无涯，勇攀高峰<br><br>The sea of learning has no horizon; bravely climb the peaks",
        "行路漫漫，勇者无畏<br><br>The road ahead is long and winding; the brave have no fear",
        "勤奋如雨，润物无声<br><br>Diligence falls like rain, silently nurturing",
        "热爱生活，生活也会热爱你<br><br>Love life, and life will love you back",
        "每一次努力都是一次收获<br><br>Every effort is a harvest",
        "坚信自己，勇往直前<br><br>Believe in yourself and move forward bravely",
        "自律之路，一步一个脚印<br><br>The road of self-discipline, one step at a time",
        "岁月静好，唯有努力不懈<br><br>The years are peaceful, only with unremitting efforts",
        "阳光总在风雨后<br><br>The sun always shines after the storm",
        "前路漫漫，勿忘初心<br><br>The road ahead is long and winding; never forget your original intention",
        "在人生的旅程中，勇敢前行，迎接挑战，创造奇迹。<br><br>Embrace the journey of life, move forward bravely, face challenges, and create miracles.",
        "相信自己的内在力量，你拥有无限的潜能。<br><br>Believe in your inner strength, you have unlimited potential.",
        "勇敢地追求你的梦想，即使道路曲折，也要坚持不懈。<br><br>Pursue your dreams bravely, even if the road is winding, persevere.",
        "在困难面前不退缩，因为你的坚韧会迎接挑战。<br><br>Do not shrink back in the face of difficulties, because your resilience will meet the challenge.",
        "学会欣赏生活中的美好，感恩每一个来之不易的时刻。<br><br>Learn to appreciate the beauty in life, be grateful for every precious moment.",
        "用爱心和善意装饰你的日常生活，创造美好的回忆。<br><br>Adorn your daily life with love and kindness, create beautiful memories.",
        "坚持不懈，直至成功。在每一步都迈得更近。<br><br>Persist until success. Take one step closer with each step.",
        "勇敢地跨出舒适区，探索未知的领域，拥抱成长的机会。<br><br>Bravely step out of your comfort zone, explore the unknown, embrace growth opportunities.",
        "用心灵的眼睛看世界，你会发现无限的可能性。<br><br>See the world with the eyes of your heart, you will discover infinite possibilities.",
        "每一次失败都是一次学习的机会，让它们成为你成功的台阶。<br><br>Every failure is an opportunity to learn, let them become the steps to your success.",
        "热情与决心将引领你走向成功的道路，不断前行，永不放弃。<br><br>Passion and determination will lead you to the path of success, keep moving forward, never give up.",
        "用积极的态度面对生活中的挑战，你会发现自己拥有无限的力量。<br><br>Face the challenges in life with a positive attitude, you will find yourself with infinite strength.",
        "每一次努力都是一次成长，每一次挑战都是一次进步。<br><br>Every effort is a growth, every challenge is a progress.",
        "勇敢地迎接未来的挑战，因为你拥有充足的能力去应对一切。<br><br>Bravely embrace the challenges of the future, because you have the ability to deal with everything.",
        "坚持追求自己的梦想，即使前方是未知的道路，也要勇敢前行。<br><br>Persist in pursuing your dreams, even if the road ahead is unknown, keep moving forward bravely."
    ];

    const randomIndex = Math.floor(Math.random() * mottos.length);
    return mottos[randomIndex];
}


export function countEnglishWords(text) {
    const wordsArray = extractEnglishWords(text);
    return wordsArray.length;
}

function countNonEmptyLines(text) {
    return String(text || '')
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean)
        .length;
}

function extractEnglishWords(text) {
    const lines = text.trim().split('\n').map(line => line.trim()).filter(Boolean);
    const englishWords = [];

    // 1) 纯中文行：补充了全角分号 ；
    const CHINESE_ONLY = /^[\u4e00-\u9fa5\s，。！？；、“”‘’（）【】《》·…—]+$/;

    // 2) 全英文行：补充了感叹号 !
    const FULL_EN = /^[\w\s.,;:()'’"\-…\?!]+$/;

    // 3) 英文起头 + 后接中文：同样补充了感叹号 !，并保留对全角括号与全角分号的判断
    const MIXED = /^([\w\s.,;:()'’"\-…\?!]+)(?:[\u4e00-\u9fa5\uFF08\uFF09]|；)/;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        if (CHINESE_ONLY.test(line)) {
            continue;
        }

        if (FULL_EN.test(line)) {
            englishWords.push(line);
            if (i + 1 < lines.length && /[\u4e00-\u9fa5]/.test(lines[i + 1])) {
                i++; // 跳过下一行中文释义
            }
            continue;
        }

        const mixedMatch = line.match(MIXED);
        if (mixedMatch) {
            englishWords.push(mixedMatch[1].trim());
        }
    }

    return englishWords;
}

/**
 * 解析遗忘词文本框内容，提取英文+中文对。
 * 支持格式：
 *   - "apple 苹果"          (同一行，英文+中文)
 *   - "apple\n苹果"         (英文一行，中文下一行)
 *   - "apple苹果"           (英文紧跟中文，无空格)
 */
export function parseForgetWordsForAudio(text) {
    const lines = text.trim().split('\n').map(line => line.trim()).filter(Boolean);
    const wordPairs = [];

    const CHINESE_ONLY = /^[\u4e00-\u9fa5\s，。！？；、""''（）【】《》·…—]+$/;
    const FULL_EN = /^[\w\s.,;:()'"\-\u2011…\?!\/]+$/;
    const MIXED = /^([\w\s.,;:()'"\-\u2011…\?!\/]+)([\u4e00-\u9fa5\uFF08\uFF09；【〈].*)$/;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        if (CHINESE_ONLY.test(line)) {
            continue;
        }

        if (FULL_EN.test(line)) {
            const english = line.trim();
            let chinese = '';
            // 下一行必须是纯中文才当作释义，混合行不吞
            if (i + 1 < lines.length && CHINESE_ONLY.test(lines[i + 1])) {
                chinese = lines[i + 1].trim();
                i++;
            }
            wordPairs.push({ english, chinese });
            continue;
        }

        const mixedMatch = line.match(MIXED);
        if (mixedMatch) {
            const parsedLine = parseVocabularyLine(line);
            wordPairs.push({
                english: parsedLine.english,
                chinese: parsedLine.meaning
            });
        }
    }

    return wordPairs;
}

// 生成 0.3s 静音 MP3 blob 用于词间间隔 (13 frames × 144 bytes)
function createSilenceBlob() {
    const header = [0xFF, 0xF3, 0x64, 0xC4];
    const frame = new Uint8Array(144);
    frame.set(header);
    const frames = 13; // 13 × 24ms ≈ 0.3s
    const buf = new Uint8Array(144 * frames);
    for (let i = 0; i < frames; i++) buf.set(frame, i * 144);
    return new Blob([buf], { type: 'audio/mpeg' });
}

// 单词 TTS 请求（带重试）
function isWordAudioSpellingEnabled() {
    return document.getElementById('wordAudioSpellingEnabled')?.checked === true;
}

function getWordAudioSpellingSpeedPreset() {
    return document.getElementById('wordAudioSpellingSpeedPreset')?.value || 'medium';
}

function isWordAudioEarTrainingEnabled() {
    return document.getElementById('wordAudioEarTrainingEnabled')?.checked === true;
}

async function fetchWordAudioBatch(wordPairs, spellingEnabled, spellingSpeedPreset, earTrainingEnabled) {
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const resp = await fetch('/.netlify/functions/generate-forget-words-audio', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(buildWordAudioBatchRequestPayload(wordPairs, spellingEnabled, spellingSpeedPreset, earTrainingEnabled))
            });
            if (!resp.ok) throw new Error('server error');
            return await resp.blob();
        } catch (err) {
            if (attempt === 2) throw err;
            await new Promise(r => setTimeout(r, 500));
        }
    }
}

export function buildWordAudioFileName(userName, fileLabel, today, earTrainingEnabled, spellingEnabled) {
    const modeLabel = earTrainingEnabled ? '磨耳朵' : spellingEnabled ? '拼写' : '';
    return [userName, fileLabel, modeLabel, today].filter(Boolean).join('_') + '.mp3';
}

// 通用：从 textarea 解析词汇并生成 MP3 下载
async function generateWordsMP3({ textareaId, btnId, statusId, fileLabel, emptyMsg, earTrainingEnabled = false }) {
    const text = document.getElementById(textareaId).value.trim();
    if (!text) {
        displayToast(emptyMsg);
        return;
    }

    const wordPairs = applyTtsPrefixToWordPairs(parseForgetWordsForAudio(text));
    if (wordPairs.length === 0) {
        displayToast('未识别到英文单词');
        return;
    }

    const batches = splitWordAudioBatches(wordPairs, WORD_AUDIO_BATCH_SIZE);

    const btn = document.getElementById(btnId);
    const statusEl = document.getElementById(statusId);
    const spellingEnabled = isWordAudioSpellingEnabled();
    const spellingSpeedPreset = getWordAudioSpellingSpeedPreset();
    const originalText = btn.textContent;
    btn.disabled = true;
    if (statusEl) statusEl.textContent = '';

    const startTime = Date.now();
    try {
        if (batches.length > 1) {
            displayToast(`单词较多，已自动分 ${batches.length} 批生成`);
        }

        const batchBlobs = [];
        let processedWordCount = 0;
        for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
            const batchWordPairs = batches[batchIndex];
            processedWordCount += batchWordPairs.length;
            btn.textContent = batches.length === 1
                ? `生成中…(${wordPairs.length}词)`
                : `生成中…(${batchIndex + 1}/${batches.length}批 ${processedWordCount}/${wordPairs.length}词)`;
            if (statusEl && batches.length > 1) {
                statusEl.textContent = `自动分批生成中：第 ${batchIndex + 1}/${batches.length} 批`;
            }
            batchBlobs.push(await fetchWordAudioBatch(batchWordPairs, spellingEnabled, spellingSpeedPreset, earTrainingEnabled));
        }

        const combined = new Blob(batchBlobs, { type: 'audio/mpeg' });
        const userName = document.getElementById('userName').value || '学生';
        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
        const fileName = buildWordAudioFileName(userName, fileLabel, today, earTrainingEnabled, spellingEnabled);

        const link = document.createElement('a');
        link.href = URL.createObjectURL(combined);
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(link.href);

        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        if (statusEl) {
            statusEl.textContent = batches.length === 1
                ? `✅ ${wordPairs.length}词，耗时${elapsed}s`
                : `✅ ${wordPairs.length}词，已自动分${batches.length}批，耗时${elapsed}s`;
        }
    } catch (err) {
        console.error(`生成${fileLabel}MP3失败:`, err);
        if (statusEl) statusEl.textContent = '❌ 网络错误，请重试';
    } finally {
        btn.textContent = originalText;
        btn.disabled = false;
    }
}

export function generateForgetWordsMP3() {
    return generateWordsMP3({
        textareaId: 'forgetWords',
        btnId: 'generateForgetWordsMP3Button',
        statusId: 'generateForgetWordsMP3Status',
        fileLabel: '遗忘词',
        emptyMsg: '遗忘词为空，无法生成MP3',
        earTrainingEnabled: isWordAudioEarTrainingEnabled()
    });
}

export function generatePronounceWordsMP3() {
    return generateWordsMP3({
        textareaId: 'pronounceWords',
        btnId: 'generatePronounceWordsMP3Button',
        statusId: 'generatePronounceWordsMP3Status',
        fileLabel: '发音纠正',
        emptyMsg: '发音不标准的词为空，无法生成MP3',
        earTrainingEnabled: isWordAudioEarTrainingEnabled()
    });
}

function normalizeReadingArticleText(text) {
    return text
        .replace(/\r\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
}

const CJK_RE = /[\u4e00-\u9fff]/;
const SEGMENT_RE = /([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef，。！？；、""''（）【】《》·…—]+|[^\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]+)/g;

function splitArticleSegments(text) {
    const lines = text.split('\n').filter(l => l.trim());
    const segments = [];
    for (const line of lines) {
        let match;
        SEGMENT_RE.lastIndex = 0;
        while ((match = SEGMENT_RE.exec(line)) !== null) {
            const part = match[1].trim();
            if (!part) continue;
            const lang = CJK_RE.test(part) ? 'zh' : 'en';
            const last = segments[segments.length - 1];
            if (last && last.lang === lang) {
                last.text += '\n' + part;
            } else {
                segments.push({ lang, text: part });
            }
        }
    }
    return segments;
}

async function fetchReadingArticleAudio(article, rate) {
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const resp = await fetch('/.netlify/functions/generate-reading-article-audio', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ article, rate })
            });
            if (!resp.ok) throw new Error('server error');
            return await resp.blob();
        } catch (err) {
            if (attempt === 2) throw err;
            await new Promise(r => setTimeout(r, 600));
        }
    }
}

export async function generateReadingArticleMP3() {
    const input = document.getElementById('readingArticleText');
    const btn = document.getElementById('generateReadingArticleMP3Button');
    const statusEl = document.getElementById('generateReadingArticleMP3Status');
    const article = normalizeReadingArticleText(input.value || '');

    if (!article) {
        displayToast('阅读文章为空，无法生成MP3');
        return;
    }
    if (article.length > 4000) {
        displayToast('文章过长（最多4000字符），请分段生成');
        return;
    }

    const segments = splitArticleSegments(article);
    if (segments.length === 0) {
        displayToast('未识别到有效文本');
        return;
    }

    const originalText = btn.textContent;
    btn.disabled = true;

    const rate = document.getElementById('articleSpeed')?.value || '+10%';
    const startTime = Date.now();
    try {
        const audioBlobs = [];
        for (let i = 0; i < segments.length; i++) {
            const pct = Math.round(((i) / segments.length) * 100);
            if (statusEl) statusEl.textContent = `生成中...${pct}%（${i + 1}/${segments.length}段）`;
            const blob = await fetchReadingArticleAudio(segments[i].text, rate);
            audioBlobs.push(blob);
        }
        if (statusEl) statusEl.textContent = '生成中...100%';

        const combined = new Blob(audioBlobs, { type: 'audio/mpeg' });
        const userName = document.getElementById('userName').value || '学生';
        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const fileName = `${userName}_阅读文章_${today}.mp3`;

        const link = document.createElement('a');
        link.href = URL.createObjectURL(combined);
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(link.href);

        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        if (statusEl) statusEl.textContent = `✅ 已生成（${segments.length}段），耗时${elapsed}s`;
    } catch (err) {
        console.error('生成阅读文章MP3失败:', err);
        if (statusEl) statusEl.textContent = '❌ 生成失败，请稍后重试';
    } finally {
        btn.textContent = originalText;
        btn.disabled = false;
    }
}

export function displayToast(message) {
    showFeedbackToast(message, {
        duration: 1500,
        showCloseButton: false,
        useHtml: false
    });
}

function getBeijingDateParts(date = new Date()) {
    const currentDate = date instanceof Date ? new Date(date.getTime()) : new Date(date);
    if (!Number.isFinite(currentDate.getTime())) {
        return null;
    }

    const formatter = new Intl.DateTimeFormat('zh-CN-u-hc-h23', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    });
    const parts = Object.fromEntries(
        formatter.formatToParts(currentDate)
            .filter((part) => part.type !== 'literal')
            .map((part) => [part.type, part.value])
    );

    return {
        year: Number(parts.year),
        month: Number(parts.month),
        day: Number(parts.day),
        hour: Number(parts.hour),
        minute: Number(parts.minute)
    };
}

function createBeijingDate(parts) {
    return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour - 8, parts.minute || 0, 0, 0));
}

export function resolveSelfReviewDeadline(now = new Date()) {
    const currentParts = getBeijingDateParts(now);
    if (!currentParts) {
        return { dayLabel: '今晚', hour: 22, minute: 20 };
    }

    const currentBeijingTime = createBeijingDate(currentParts);
    const fixedDeadline = createBeijingDate({ ...currentParts, hour: 22, minute: 20 });
    const minimumOffsetDeadline = new Date(currentBeijingTime.getTime() + 2 * 60 * 60 * 1000);
    let resolvedDeadline = fixedDeadline;

    if (fixedDeadline.getTime() - currentBeijingTime.getTime() < 2 * 60 * 60 * 1000) {
        resolvedDeadline = minimumOffsetDeadline;
    }

    let deadlineParts = getBeijingDateParts(resolvedDeadline);
    const currentDateKey = `${currentParts.year}-${String(currentParts.month).padStart(2, '0')}-${String(currentParts.day).padStart(2, '0')}`;
    const deadlineDateKey = `${deadlineParts.year}-${String(deadlineParts.month).padStart(2, '0')}-${String(deadlineParts.day).padStart(2, '0')}`;

    if (deadlineDateKey !== currentDateKey && deadlineParts.hour < 10) {
        resolvedDeadline = createBeijingDate({ ...deadlineParts, hour: 10, minute: 0 });
        deadlineParts = getBeijingDateParts(resolvedDeadline);
    }

    return {
        dayLabel: deadlineDateKey === currentDateKey ? '今晚' : '明天',
        hour: deadlineParts.hour,
        minute: deadlineParts.minute
    };
}

export function formatSelfReviewDeadlineLabel(now = new Date()) {
    const { dayLabel, hour, minute } = resolveSelfReviewDeadline(now);
    return `${dayLabel}${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}前`;
}

export function selfReviewClick() {
    const userName = String(document.getElementById('userName')?.value || '').trim();
    const isBfdYangKaidi = getCurrentSchedulePlatformId() === 'baifendii' && userName === '杨开迪';
    const feedbackMessage = isBfdYangKaidi
        ? `开迪妈妈您好，今日作业如下：<br><br>1. 抄写：每个单词三遍，边写边读。<br>2. 默写：英翻中、中翻英各默写一遍，再对照订正。<br>3. 朗读：全部单词朗读两遍。<br>4. 遗忘或写错的词记入生词本，次日复习自测。<br><br>请于${formatSelfReviewDeadlineLabel()}在群内交齐抄写、默写照片及朗读语音。<br>特殊情况提前说明；未交作业按正课日期登记，月末反馈。`
        : `📚 今日作业布置（必做）<br>1. 笔头作业：打印【每日单词表】，看中文版写英文，看英文版写中文；对照批改后拍照发群打卡。建议每天练1遍，落实会拼会写。<br>2. 口头作业：新学单词大声朗读2遍，录音或视频发群打卡。<br><br>⏰ 截止：${formatSelfReviewDeadlineLabel()}<br>📌 复习规则：坚持21天抗遗忘复习，做到看到英文会读、知道中文；当天遗忘的单词及时加入生词本巩固。<br>☀️ 继续加油，坚持会更有收获。`
    copyToClipboard(feedbackMessage);
    showLongText(`${feedbackMessage}`);
}

export function generateTrialReport() {
    const userName = document.getElementById("userName").value;
    const statsKey = window.APP_MEETING_CONFIG.studentDataKey(`${userName}_classStatistics`);
    const classStats = JSON.parse(localStorage.getItem(statsKey)) || {};

    // 过滤出体验课记录
    const trialEntries = Object.entries(classStats)
        .filter(([key, stats]) => stats.type === "体验课")
        .map(([key, stats]) => {
            const [year, month, day] = key.split('-');
            const date = new Date(year, month - 1, day);
            return {
                date,
                newWord: stats.newWord,
                duration: stats.duration
            };
        });

    if (trialEntries.length === 0) {
        alert("没有找到体验课数据！");
        return;
    }

    // 修改报告标题和表头
    let reportContent = `【体验课学习数据统计】\n学员: ${userName}\n\n`;
    reportContent += "📅 体验课学习详情\n日期              | 新词  | 课时\n--------------------------------\n";

    trialEntries.sort((a, b) => a.date - b.date).forEach(entry => {
        const formattedDate = `${String(entry.date.getMonth() + 1).padStart(2, '0')}-${String(entry.date.getDate()).padStart(2, '0')} (${entry.date.toLocaleString('zh-CN', {weekday: 'short'})})`;
        reportContent += `${formattedDate} | ${entry.newWord.toString().padEnd(4)} | ${entry.duration}小时\n`;
    });

    // 生成下载文件
    const blob = new Blob([reportContent], {type: 'text/plain'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${userName}_体验课报告.txt`;
    link.click();
}

export function storeClassStatistics(userName, date, newWord, reviewWordCount, duration, type, forgetNewWords) {
    try {
        const platform = getCurrentSchedulePlatformId();
        const statsKey = window.APP_MEETING_CONFIG.studentDataKey(`${userName}_classStatistics`, platform);
        let classStats = JSON.parse(localStorage.getItem(statsKey)) || {};

        // 使用纯日期作为key
        classStats[date] = {
            newWord: newWord,
            reviewWordCount: reviewWordCount,
            duration: duration,
            platform,
            type: type,
            forgetNewWords: Number(forgetNewWords) || 0
        };

        localStorage.setItem(statsKey, JSON.stringify(classStats));
    } catch (error) {
        console.error('存储课程统计信息出错:', error);
    }
}

export function addRightClickPasteEvent(element) {
    if (!element) return;

    element.addEventListener('contextmenu', async (event) => {
        event.preventDefault(); // 阻止默认的右键菜单

        try {
            // 读取剪贴板中的文本内容
            const clipboardText = await navigator.clipboard.readText();

            // 获取当前元素的选中位置
            const start = element.selectionStart;
            const end = element.selectionEnd;

            // 获取当前元素的原有内容
            const currentValue = element.value;

            // 将剪贴板内容插入到选中位置
            const newValue = currentValue.slice(0, start) + clipboardText + currentValue.slice(end);

            // 更新元素的值
            element.value = newValue;

            // 设置新的光标位置
            element.selectionStart = element.selectionEnd = start + clipboardText.length;
        } catch (error) {
            console.error('读取剪贴板内容时出错:', error);
        }
    });
}

export async function handleNewVersionFeedbackClick() {
    if (!confirmAntiForgettingReviewDateMatchesToday()) return;

    const userName = document.getElementById("userName").value;

    let reviewWordResult;
    try {
        reviewWordResult = calculateAntiForgettingReviewWords();
    } catch (error) {
        displayToast(error.message);
        return;
    }
    const antiForgettingReviewWord = reviewWordResult.totalWords;
    const hasFilled = reviewWordResult.hasFilled;

    if (document.getElementById('bfdExtraReviewFeeCheckbox')?.checked && antiForgettingReviewWord <= 0) {
        displayToast('额外计费时复习词数必须是正整数');
        return;
    }

    let skipStats = false;
    if (!hasFilled) {
        const allowEmpty = await showAllowEmptyConfirm('复习词数为空，是否跳过复习统计数据直接生成反馈？');
        if (!allowEmpty) return;
        skipStats = true;
    }

    const forgetCountInput = document.getElementById('antiForgettingForgetWord');
    const parsedForgetCount = parseInt((forgetCountInput?.value || '').trim(), 10);
    const forgetCount = Number.isFinite(parsedForgetCount) && parsedForgetCount >= 0 ? parsedForgetCount : 0;
    const correctWordsCount = Math.max(antiForgettingReviewWord - forgetCount, 0);
    const correctRate = antiForgettingReviewWord > 0
        ? (correctWordsCount / antiForgettingReviewWord * 100).toFixed(0)
        : '0';

    // Build message
    const motto = getRandomMotto();
    let message;
    if (skipStats) {
        message = `1. 同学表现很好，整节课注意力都很在线，我们的课堂也进步神速！要继续保持哦！\n📚知识小船📚\n${motto}`;
    } else {
        message = `1. 复习 ${antiForgettingReviewWord} 词，遗忘 ${forgetCount} 词\n2. 同学表现很好，整节课注意力都很在线，我们的课堂也进步神速！要继续保持哦！\n📚知识小船📚\n${motto}`;
    }

    // Copy the message to clipboard
    copyToClipboard(message);
    // Show alert with the generated message
    showLongText(`${message}`);

    if (!skipStats) {
        storeFeedbackInFile(userName, correctRate, antiForgettingReviewWord, correctWordsCount);
    }
    syncCurrentBfdExtraReviewFee(userName, antiForgettingReviewWord);
}

// =========================
// 排课校验相关函数
// =========================
const SCHEDULE_CONFIG_URL = "./schedule.html";
const WEEK_DAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const CANCELLATION_STORAGE_KEY = "schedule-cancellations-v1";
const LESSON_OVERRIDE_STORAGE_KEY = "schedule-lesson-overrides-v1";
const EXTRA_ENTRIES_STORAGE_KEY = "schedule-extra-entries-v1";
const SCHEDULE_CONFIG_OVERRIDE_KEY = "schedule-config-override-v1";
let cachedScheduleEntries = null;

function getCurrentSchedulePlatformId() {
    if (window.APP_MEETING_CONFIG?.getCurrentPlatformId) {
        return window.APP_MEETING_CONFIG.getCurrentPlatformId();
    }
    try {
        return localStorage.getItem("current-platform-v1") || "lixiaolaila";
    } catch (_) {
        return "lixiaolaila";
    }
}

function normalizeSchedulePlatformId(value) {
    if (window.APP_MEETING_CONFIG?.normalizePlatformId) {
        return window.APP_MEETING_CONFIG.normalizePlatformId(value);
    }
    return String(value || "lixiaolaila").trim().toLowerCase() || "lixiaolaila";
}

function entryBelongsToCurrentPlatform(entry, currentPlatformId) {
    return normalizeSchedulePlatformId(entry?.platform || "lixiaolaila") === normalizeSchedulePlatformId(currentPlatformId);
}

function getDateValueFromDateTime(dateTimeValue) {
    if (!dateTimeValue) return "";
    return String(dateTimeValue).split("T")[0] || "";
}

function getDayFromDateValue(dateValue) {
    if (!dateValue) return "";
    const date = new Date(dateValue + "T00:00:00");
    const day = date.getDay();
    return WEEK_DAYS[(day + 6) % 7];
}

function parseStorageObject(key) {
    try {
        const raw = localStorage.getItem(key);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch (error) {
        console.warn("读取排课校验缓存失败:", key, error);
        return {};
    }
}

function getEntryId(entry) {
    if (entry._legacyKey) return String(entry._legacyKey);
    if (entry.id) return String(entry.id);
    return [
        entry.student,
        entry.course,
        entry.durationMinutes,
        entry.period || "",
        entry.time || "",
        (entry.days || []).join("|")
    ].join("__");
}

function resolveEntryByOverride(entry, dateValue, lessonOverrideState) {
    const key = dateValue + "::" + getEntryId(entry);
    const override = lessonOverrideState[key] || {};
    const overrideCourse = String(override.course || "").trim();
    const overrideDuration = Number(override.durationMinutes);

    return {
        ...entry,
        course: overrideCourse || String(entry.course || "").trim(),
        durationMinutes: (overrideDuration === 30 || overrideDuration === 60 || overrideDuration === 120)
            ? overrideDuration
            : (Number(entry.durationMinutes) || 60)
    };
}

function isCancelledEntry(entry, dateValue, cancellationState) {
    const key = dateValue + "::" + getEntryId(entry);
    return Boolean(cancellationState[key]);
}

function wasCancelledEntry(entry, dateValue, cancellationState) {
    const key = dateValue + "::" + getEntryId(entry);
    return Boolean(cancellationState[key]);
}

function toUniqueList(values) {
    return [...new Set(values.filter(Boolean))];
}

function formatEntrySummary(entry) {
    return `${entry.student} / ${entry.course || "课程"} / ${entry.durationMinutes || 60}分钟`;
}

function normalizeSubmittedCourseType(courseType) {
    if (courseType === "词汇课") return "单词";
    if (courseType === "阅读课") return "阅读";
    if (courseType === "体验课") return "体验";
    return String(courseType || "").trim();
}

export function resolveSubmittedDurationMinutes(classDurationValue, courseEntries, fallbackMinutes = 60) {
    const explicitHours = Number(classDurationValue);
    if (Number.isFinite(explicitHours) && explicitHours > 0) {
        return Math.round(explicitHours * 60);
    }

    const uniqueCourseDurations = toUniqueList((Array.isArray(courseEntries) ? courseEntries : [])
        .map((entry) => Number(entry.durationMinutes))
        .filter((durationMinutes) => Number.isFinite(durationMinutes) && durationMinutes > 0));
    if (uniqueCourseDurations.length === 1) {
        return uniqueCourseDurations[0];
    }

    return Number(fallbackMinutes) || 60;
}

/**
 * 从排课配置中查找学生的课时时长（分钟）。
 * 优先级：localStorage override (schedule-config-override-v1) > 返回 null（由调用方 fallback）
 *
 * @param {string} studentName - 学生姓名
 * @param {string} courseKeyword - 课程关键词，如 "单词"、"阅读"
 * @returns {number|null} durationMinutes，未找到返回 null
 */
export function resolveStudentDurationMinutes(studentName, courseKeyword = "") {
    try {
        const raw = localStorage.getItem(SCHEDULE_CONFIG_OVERRIDE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        const entries = Array.isArray(parsed?.entries) ? parsed.entries : [];
        const normalizedCourse = normalizeSubmittedCourseType(courseKeyword);

        for (const entry of entries) {
            if (String(entry.student || "").trim() !== studentName) continue;
            const entryCourse = normalizeSubmittedCourseType(entry.course || "");
            if (normalizedCourse && entryCourse !== normalizedCourse) continue;
            const minutes = Number(entry.durationMinutes);
            if (Number.isFinite(minutes) && minutes > 0) return minutes;
        }
    } catch (error) {
        console.warn("resolveStudentDurationMinutes: 读取排课覆盖配置失败:", error);
    }
    return null;
}

/**
 * 从排课临时加课和覆盖配置中查找体验课的课时时长。
 * 优先级：schedule-extra-entries-v1 > schedule-config-override-v1 > null
 *
 * @param {string} studentName - 学生姓名
 * @param {string} platformId - 平台 ID
 * @returns {number|null} durationMinutes，未找到返回 null
 */
export function resolveTrialDurationMinutes(studentName, platformId) {
    const normalizedPlatform = normalizeSubmittedCourseType(platformId || "").toLowerCase() || "lixiaolaila";

    // 1. 从 schedule-extra-entries-v1（临时加课）查找
    try {
        const extraRaw = localStorage.getItem(EXTRA_ENTRIES_STORAGE_KEY);
        const extraParsed = extraRaw ? JSON.parse(extraRaw) : {};
        if (extraParsed && typeof extraParsed === "object") {
            for (const [, entries] of Object.entries(extraParsed)) {
                if (!Array.isArray(entries)) continue;
                for (const entry of entries) {
                    const entryPlatform = String(entry?.platform || "lixiaolaila").trim().toLowerCase();
                    const entryCourse = String(entry?.course || "").trim();
                    if (entryPlatform !== normalizedPlatform) continue;
                    if (entryCourse !== "体验") continue;
                    if (String(entry?.student || "").trim() !== studentName) continue;
                    const minutes = Number(entry.durationMinutes);
                    if (Number.isFinite(minutes) && minutes > 0) return minutes;
                }
            }
        }
    } catch (error) {
        console.warn("resolveTrialDurationMinutes: 读取临时加课配置失败:", error);
    }

    // 2. 从 schedule-config-override-v1 查找
    try {
        const overrideRaw = localStorage.getItem(SCHEDULE_CONFIG_OVERRIDE_KEY);
        const overrideParsed = overrideRaw ? JSON.parse(overrideRaw) : null;
        const entries = Array.isArray(overrideParsed?.entries) ? overrideParsed.entries : [];
        for (const entry of entries) {
            const entryPlatform = String(entry?.platform || "lixiaolaila").trim().toLowerCase();
            const entryCourse = String(entry?.course || "").trim();
            if (entryPlatform !== normalizedPlatform) continue;
            if (entryCourse !== "体验") continue;
            if (String(entry?.student || "").trim() !== studentName) continue;
            const minutes = Number(entry.durationMinutes);
            if (Number.isFinite(minutes) && minutes > 0) return minutes;
        }
    } catch (error) {
        console.warn("resolveTrialDurationMinutes: 读取排课覆盖配置失败:", error);
    }

    return null;
}

export async function resolveClassFeedbackDurationHours(courseType = "词汇课") {
    const classDateTimeEl = document.getElementById("classDateTime");
    const classDateTime = classDateTimeEl ? classDateTimeEl.value : "";
    const userNameEl = document.getElementById("userName");
    const userName = userNameEl ? userNameEl.value : "";
    const classDurationEl = document.getElementById("classDuration");
    const classDurationValue = classDurationEl ? classDurationEl.value : "";

    if (!classDateTime || !userName) {
        return resolveSubmittedDurationMinutes(classDurationValue, [], 60) / 60;
    }

    try {
        const submittedCourse = normalizeSubmittedCourseType(courseType);
        const currentPlatformId = getCurrentSchedulePlatformId();
        const dateValue = getDateValueFromDateTime(classDateTime);
        const weekDay = getDayFromDateValue(dateValue);
        const allEntries = await loadScheduleEntries();
        const lessonOverrideState = parseStorageObject(LESSON_OVERRIDE_STORAGE_KEY);
        const cancellationState = parseStorageObject(CANCELLATION_STORAGE_KEY);
        const extraResolved = loadExtraEntriesForDate(dateValue)
            .map((entry) => resolveEntryByOverride(entry, dateValue, lessonOverrideState));
        const dayEntries = allEntries
            .filter((entry) => Array.isArray(entry.days) && entry.days.includes(weekDay))
            .map((entry) => resolveEntryByOverride(entry, dateValue, lessonOverrideState))
            .concat(extraResolved)
            .filter((entry) => entryBelongsToCurrentPlatform(entry, currentPlatformId))
            .filter((entry) => !isCancelledEntry(entry, dateValue, cancellationState));
        const courseEntries = dayEntries.filter((entry) => entry.student === userName && entry.course === submittedCourse);
        return resolveSubmittedDurationMinutes(classDurationValue, courseEntries, 60) / 60;
    } catch (error) {
        console.warn("解析课堂反馈课时时长失败，将使用默认课时:", error);
        return resolveSubmittedDurationMinutes(classDurationValue, [], 60) / 60;
    }
}

function loadExtraEntriesForDate(dateValue) {
    const state = parseStorageObject(EXTRA_ENTRIES_STORAGE_KEY);
    return Array.isArray(state[dateValue]) ? state[dateValue] : [];
}

/**
 * 当课堂反馈校验发现差异且用户确认提交时，自动往 schedule-extra-entries-v1
 * 补录一条临时排课，确保 schedule 工资账本与 index 反馈记录保持一致。
 *
 * 替换规则（与 index 按 student+date 覆盖的语义对齐）：
 * - 移除同学员当天所有 _autoFromFeedback 的旧条目（不论课程/时长）
 * - 手动添加的临时排课（无 _autoFromFeedback）不受影响
 * - 如果已存在完全一致的条目则跳过（幂等）
 */
function autoAddExtraEntryIfNeeded(dateValue, studentName, course, durationMinutes) {
    try {
        const state = parseStorageObject(EXTRA_ENTRIES_STORAGE_KEY);
        const dateEntries = Array.isArray(state[dateValue]) ? state[dateValue] : [];

        // 幂等检查：已存在完全一致（学员+课程+时长）的条目则跳过
        const exactMatch = dateEntries.some(function (e) {
            return e.student === studentName
                && e.course === course
                && Number(e.durationMinutes) === Number(durationMinutes);
        });
        if (exactMatch) return;

        // 移除同学员的所有旧自动补录条目（index 按 student+date 覆盖，不区分课程）
        // 仅清除 _autoFromFeedback 标记的条目，不影响手动"临时加课"
        const filtered = dateEntries.filter(function (e) {
            return !(e._autoFromFeedback && e.student === studentName);
        });

        // 使用与 schedule.html addExtraEntry 完全一致的数据结构 + 来源标记
        const extraId = "extra__" + studentName + "__" + course + "__" + dateValue + "__" + Math.random().toString(36).slice(2, 8);
        filtered.push({
            id: extraId,
            student: studentName,
            platform: getCurrentSchedulePlatformId(),
            course: course,
            durationMinutes: Number(durationMinutes),
            period: "晚上",
            time: "",
            days: [],
            _isExtra: true,
            _autoFromFeedback: true
        });

        state[dateValue] = filtered;
        localStorage.setItem(EXTRA_ENTRIES_STORAGE_KEY, JSON.stringify(state));
        console.log("[autoAddExtraEntry] 已自动补录临时排课:", dateValue, studentName, course, durationMinutes + "分钟");
    } catch (error) {
        console.warn("[autoAddExtraEntry] 自动补录临时排课失败:", error);
    }
}

/**
 * 当校验通过（学员当天有正常排课匹配）时，清理该学员残留的 _autoFromFeedback
 * 条目。场景：用户先提交了异常课程（产生自动补录），后又改回正确课程。
 */
function cleanupAutoExtraEntries(dateValue, studentName) {
    try {
        const state = parseStorageObject(EXTRA_ENTRIES_STORAGE_KEY);
        const dateEntries = Array.isArray(state[dateValue]) ? state[dateValue] : [];
        const filtered = dateEntries.filter(function (e) {
            return !(e._autoFromFeedback && e.student === studentName);
        });
        if (filtered.length === dateEntries.length) return; // 无变更
        if (filtered.length === 0) {
            delete state[dateValue];
        } else {
            state[dateValue] = filtered;
        }
        localStorage.setItem(EXTRA_ENTRIES_STORAGE_KEY, JSON.stringify(state));
        console.log("[cleanupAutoExtra] 已清理", studentName, "在", dateValue, "的旧自动补录条目");
    } catch (error) {
        // 静默失败，不影响反馈提交
    }
}

async function loadScheduleEntries() {
    if (Array.isArray(cachedScheduleEntries)) return cachedScheduleEntries;

    const ensureLegacyEntryKeys = function(entries) {
        if (!Array.isArray(entries)) return [];
        return entries.map(function(entry) {
            if (entry && entry._legacyKey) return entry;
            const composite = [
                entry.student,
                entry.course,
                entry.durationMinutes,
                entry.period || "",
                entry.time || "",
                (entry.days || []).join("|")
            ].join("__");
            return {
                ...entry,
                _legacyKey: composite
            };
        });
    };

    try {
        const overrideRaw = localStorage.getItem(SCHEDULE_CONFIG_OVERRIDE_KEY);
        const overrideConfig = overrideRaw ? JSON.parse(overrideRaw) : null;
        if (overrideConfig && Array.isArray(overrideConfig.entries)) {
            cachedScheduleEntries = ensureLegacyEntryKeys(overrideConfig.entries);
            return cachedScheduleEntries;
        }
    } catch (error) {
        console.warn("读取本地排课覆盖配置失败，将回退到 schedule.html 内置配置:", error);
    }

    const response = await fetch(SCHEDULE_CONFIG_URL, { cache: "no-store" });
    if (!response.ok) {
        throw new Error(`加载排课页面失败: ${response.status}`);
    }

    const htmlText = await response.text();
    const doc = new DOMParser().parseFromString(htmlText, "text/html");
    const configText = doc.getElementById("schedule-config")?.textContent || "";
    const config = configText ? JSON.parse(configText) : {};
    cachedScheduleEntries = Array.isArray(config.entries) ? config.entries : [];
    return cachedScheduleEntries;
}

// 按日期读取当前平台该学员同课型的有效排课时长（与反馈校验同口径）；时长不唯一或无排课时返回 null
export async function resolveScheduledDurationMinutes(studentName, dateValue, courseType = "词汇课") {
    try {
        const submittedCourse = normalizeSubmittedCourseType(courseType);
        const weekDay = getDayFromDateValue(dateValue);
        const currentPlatformId = getCurrentSchedulePlatformId();
        const cancellationState = parseStorageObject(CANCELLATION_STORAGE_KEY);
        const lessonOverrideState = parseStorageObject(LESSON_OVERRIDE_STORAGE_KEY);
        const entries = (await loadScheduleEntries())
            .filter((entry) => Array.isArray(entry.days) && entry.days.includes(weekDay))
            .concat(loadExtraEntriesForDate(dateValue))
            .map((entry) => resolveEntryByOverride(entry, dateValue, lessonOverrideState))
            .filter((entry) => entryBelongsToCurrentPlatform(entry, currentPlatformId)
                && !isCancelledEntry(entry, dateValue, cancellationState)
                && entry.student === studentName
                && entry.course === submittedCourse);
        const durations = toUniqueList(entries.map((entry) => Number(entry.durationMinutes)));
        return durations.length === 1 ? durations[0] : null;
    } catch (error) {
        console.warn("读取排课时长失败:", error);
        return null;
    }
}

// 百分缔反馈时长须与当天排课一致；不一致时返回拦截提示，其他平台沿用原有确认流程
function buildDurationMismatchError(platformId, courseEntries, submittedDurationMinutes) {
    if (normalizeSchedulePlatformId(platformId) !== "baifendii") return "";
    const scheduled = toUniqueList(courseEntries.map((entry) => Number(entry.durationMinutes)));
    if (scheduled.length === 0 || scheduled.includes(submittedDurationMinutes)) return "";
    const toHours = (minutes) => `${minutes / 60}小时`;
    return [
        "❌ 时长与排课不一致，无法提交",
        `提交 ${toHours(submittedDurationMinutes)}，排课 ${scheduled.map(toHours).join("、")}`,
        "",
        "请先在排课页把当天时长改成一致，或修改本页时长后再提交。"
    ].join("\n");
}

/**
 * 课堂反馈前的排课校验函数
 * @param {string} courseType - 课程类型，如 "词汇课"、"阅读课"、"体验课"
 * @returns {Promise<boolean>} - 返回是否可以继续提交
 */
export async function validateBeforeClassFeedbackSubmit(courseType = "词汇课") {
    const classDateTimeEl = document.getElementById("classDateTime");
    const classDateTime = classDateTimeEl ? classDateTimeEl.value : "";
    if (!classDateTime) return true;

    const userNameEl = document.getElementById("userName");
    const userName = userNameEl ? userNameEl.value : "";
    const submittedCourse = normalizeSubmittedCourseType(courseType);
    
    const classDurationEl = document.getElementById("classDuration");
    const classDurationValue = classDurationEl ? classDurationEl.value : "";
    
    const dateValue = getDateValueFromDateTime(classDateTime);
    const weekDay = getDayFromDateValue(dateValue);

    try {
        const allEntries = await loadScheduleEntries();
        const currentPlatformId = getCurrentSchedulePlatformId();
        const cancellationState = parseStorageObject(CANCELLATION_STORAGE_KEY);
        const lessonOverrideState = parseStorageObject(LESSON_OVERRIDE_STORAGE_KEY);

        // Merge: regular entries for this weekday + temporary extra entries for this date
        const extraEntries = loadExtraEntriesForDate(dateValue);
        const extraResolved = extraEntries.map((entry) => resolveEntryByOverride(entry, dateValue, lessonOverrideState));

        const dayEntriesAll = allEntries
            .filter((entry) => Array.isArray(entry.days) && entry.days.includes(weekDay))
            .map((entry) => resolveEntryByOverride(entry, dateValue, lessonOverrideState))
            .concat(extraResolved);
        const platformDayEntriesAll = dayEntriesAll.filter((entry) => entryBelongsToCurrentPlatform(entry, currentPlatformId));

        const studentEntriesAll = platformDayEntriesAll.filter((entry) => entry.student === userName);
        const courseEntriesAll = studentEntriesAll.filter((entry) => entry.course === submittedCourse);
        const submittedDurationMinutes = resolveSubmittedDurationMinutes(classDurationValue, courseEntriesAll, 60);
        const matchedEntriesAll = courseEntriesAll.filter((entry) => Number(entry.durationMinutes) === submittedDurationMinutes);

        // 检查是否标记了请假
        if (matchedEntriesAll.some(entry => wasCancelledEntry(entry, dateValue, cancellationState))) {
            const cancelledInfo = `当前提交的课程 (${userName} / ${submittedCourse} / ${submittedDurationMinutes}分钟) 在 ${dateValue} 已被标记为请假。`;
            const warningMessage = [
                `⚠️ 课程已标记请假`,
                cancelledInfo,
                "",
                "请假课程无需提交反馈。",
                "如果需要补交该日期的反馈，请先在排课日历中取消请假标记。",
                "",
                "点击【确定】返回。"
            ].join("\n");
            alert(warningMessage);
            return false;
        }

        const dayEntries = platformDayEntriesAll.filter((entry) => !isCancelledEntry(entry, dateValue, cancellationState));

        const studentEntries = dayEntries.filter((entry) => entry.student === userName);
        const courseEntries = studentEntries.filter((entry) => entry.course === submittedCourse);
        const matchedEntries = courseEntries.filter((entry) => Number(entry.durationMinutes) === submittedDurationMinutes);

        const durationError = buildDurationMismatchError(currentPlatformId, courseEntries, submittedDurationMinutes);
        if (durationError) {
            alert(durationError);
            return false;
        }

        if (matchedEntries.length > 0) {
            // 校验通过，清理该学员残留的自动补录条目（先异常提交后改回正确课程的场景）
            cleanupAutoExtraEntries(dateValue, userName);
            return true;
        }

        const mismatchDetails = [];
        if (studentEntries.length === 0) {
            mismatchDetails.push(`- 学员不匹配：当天排课学员为 ${toUniqueList(dayEntries.map((entry) => entry.student)).join("、") || "无"}`);
        }
        if (studentEntries.length > 0 && courseEntries.length === 0) {
            mismatchDetails.push(`- 课程类型不匹配：${userName} 当天排课课程为 ${toUniqueList(studentEntries.map((entry) => entry.course)).join("、") || "无"}`);
        }
        if (courseEntries.length > 0 && matchedEntries.length === 0) {
            mismatchDetails.push(`- 时长不匹配：${userName} ${submittedCourse} 课排课时长为 ${toUniqueList(courseEntries.map((entry) => `${entry.durationMinutes}分钟`)).join("、") || "无"}`);
        }

        const selectedInfo = `当前提交: ${userName} / ${submittedCourse} / ${submittedDurationMinutes}分钟`;
        const scheduleInfo = dayEntries.length > 0
            ? dayEntries.map((entry) => formatEntrySummary(entry)).join("\n")
            : "当天无有效排课（可能已取消）";

        const warningMessage = [
            `⚠️ 排课校验发现差异（${dateValue} ${weekDay}）`,
            selectedInfo,
            "",
            "差异详情:",
            mismatchDetails.length ? mismatchDetails.join("\n") : "- 当前提交与排课未形成完整匹配",
            "",
            "当天排课明细:",
            scheduleInfo,
            "",
            "点击【确定】继续提交（将自动补录临时排课以保持工资一致），点击【取消】返回修改。"
        ].join("\n");

        const confirmed = window.confirm(warningMessage);
        if (confirmed) {
            autoAddExtraEntryIfNeeded(dateValue, userName, submittedCourse, submittedDurationMinutes);
        }
        return confirmed;
    } catch (error) {
        console.warn("课堂反馈前排课校验失败:", error);
        return window.confirm("⚠️ 未能完成排课校验（读取 schedule 配置失败）。\n点击【确定】继续提交，点击【取消】返回修改。");
    }
}

const TTS_PREFIX_CONFIG_KEY = 'tts-prefix-config-v1';
const DEFAULT_TTS_PREFIX_CONFIG = {
    prefix: '- ',
    words: []
};

function normalizeTtsWord(value) {
    return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function parseTtsPrefixWordsText(text) {
    const tokens = String(text || '').split(/[\n,，]/);
    const unique = new Set();
    tokens.forEach((token) => {
        const normalized = normalizeTtsWord(token);
        if (normalized) unique.add(normalized);
    });
    return Array.from(unique);
}

function loadTtsPrefixConfig() {
    try {
        const raw = localStorage.getItem(TTS_PREFIX_CONFIG_KEY);
        if (!raw) return { ...DEFAULT_TTS_PREFIX_CONFIG };
        const parsed = JSON.parse(raw);
        const prefix = String(parsed?.prefix ?? DEFAULT_TTS_PREFIX_CONFIG.prefix);
        const words = Array.isArray(parsed?.words)
            ? parsed.words.map(normalizeTtsWord).filter(Boolean)
            : [];
        return { prefix, words: Array.from(new Set(words)) };
    } catch (_) {
        return { ...DEFAULT_TTS_PREFIX_CONFIG };
    }
}

function saveTtsPrefixConfig(prefix, wordsText) {
    const nextConfig = {
        prefix: String(prefix ?? DEFAULT_TTS_PREFIX_CONFIG.prefix),
        words: parseTtsPrefixWordsText(wordsText)
    };
    localStorage.setItem(TTS_PREFIX_CONFIG_KEY, JSON.stringify(nextConfig));
    return nextConfig;
}

function applyTtsPrefixToWordPairs(wordPairs) {
    const config = loadTtsPrefixConfig();
    if (!config.prefix || !Array.isArray(config.words) || config.words.length === 0) {
        return wordPairs;
    }

    const targetWords = new Set(config.words.map(normalizeTtsWord).filter(Boolean));
    if (targetWords.size === 0) return wordPairs;

    return wordPairs.map((pair) => {
        const english = String(pair?.english || '').trim();
        if (!english) return pair;
        const normalizedWord = normalizeTtsWord(english);
        if (!targetWords.has(normalizedWord)) return pair;
        if (english.startsWith(config.prefix)) return pair;
        return { ...pair, english: `${config.prefix}${english}`, spellingWord: english };
    });
}

export function initTtsPrefixMaintenanceUI() {
    const toggleBtn = document.getElementById('ttsPrefixManageToggle');
    const panel = document.getElementById('ttsPrefixManagePanel');
    const prefixInput = document.getElementById('ttsPrefixInput');
    const wordsInput = document.getElementById('ttsPrefixWords');
    const saveBtn = document.getElementById('ttsPrefixSaveButton');
    const statusEl = document.getElementById('ttsPrefixManageStatus');

    if (!toggleBtn || !panel || !prefixInput || !wordsInput || !saveBtn || !statusEl) {
        return;
    }

    const renderFromConfig = () => {
        const config = loadTtsPrefixConfig();
        prefixInput.value = config.prefix;
        wordsInput.value = config.words.join('\n');
    };

    let isOpen = false;
    const setOpen = (open) => {
        isOpen = open;
        panel.style.display = open ? 'block' : 'none';
        toggleBtn.textContent = open ? '关闭前缀维护' : '前缀词维护';
        if (open) renderFromConfig();
    };

    toggleBtn.addEventListener('click', () => {
        setOpen(!isOpen);
    });

    saveBtn.addEventListener('click', () => {
        try {
            const config = saveTtsPrefixConfig(prefixInput.value, wordsInput.value);
            statusEl.textContent = `已保存：${config.words.length} 个单词`;
            statusEl.style.color = '#0f766e';
        } catch (err) {
            console.error('保存前缀词配置失败:', err);
            statusEl.textContent = '保存失败，请重试';
            statusEl.style.color = '#dc2626';
        }
    });

    setOpen(false);
}
