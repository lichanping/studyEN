(function (global) {
    const CURRENT_PLATFORM_STORAGE_KEY = "current-platform-v1";
    const DEFAULT_PLATFORM_ID = "lixiaolaila";
    const PLATFORM_CONFIGS = Object.freeze({
        lixiaolaila: Object.freeze({
            id: "lixiaolaila",
            displayName: "李校来啦",
            meetingId: "957-2306-5683",
            antiForgettingMeetingId: "332-6955-7102"
        }),
        baifendii: Object.freeze({
            id: "baifendii",
            displayName: "百分缔",
            meetingId: "684-1587-8369",
            antiForgettingMeetingId: "684-1587-8369"
        }),
        maisuiyingyu: Object.freeze({
            id: "maisuiyingyu",
            displayName: "麦穗英语",
            meetingId: "569-8084-0547",
            antiForgettingMeetingId: "569-8084-0547"
        }),
        zhixiaoyi: Object.freeze({
            id: "zhixiaoyi",
            displayName: "芝小忆",
            meetingId: "665-4141-3515",
            antiForgettingMeetingId: "665-4141-3515",
            salaryRates: Object.freeze({
                "词汇课": Object.freeze({ hourlyRate: 50, estimated: false }),
                "阅读完型语法课": Object.freeze({ hourlyRate: 55, estimated: true }),
                "体验课": Object.freeze({ hourlyRate: 40, estimated: true })
            })
        })
    });

    const PLATFORM_MEETING_IDS = Object.freeze(Object.fromEntries(
        Object.values(PLATFORM_CONFIGS).map((platform) => [platform.id, platform.meetingId])
    ));

    function getAllPlatforms() {
        return Object.values(PLATFORM_CONFIGS).map((platform) => ({ ...platform }));
    }

    function getPlatformDisplayName(platformId) {
        const normalized = normalizePlatformId(platformId);
        return PLATFORM_CONFIGS[normalized]?.displayName || PLATFORM_CONFIGS[DEFAULT_PLATFORM_ID].displayName;
    }

    function populatePlatformSelect(select, options = {}) {
        if (!select) return;
        const includeAllOption = options.includeAllOption === true;
        const allOptionLabel = options.allOptionLabel || "全部";
        const selectedValue = String(options.selectedValue || select.value || "").trim().toLowerCase();

        select.innerHTML = "";

        if (includeAllOption) {
            const allOption = global.document?.createElement("option");
            if (allOption) {
                allOption.value = "all";
                allOption.textContent = allOptionLabel;
                select.appendChild(allOption);
            }
        }

        getAllPlatforms().forEach((platform) => {
            const option = global.document?.createElement("option");
            if (!option) return;
            option.value = platform.id;
            option.textContent = platform.displayName;
            select.appendChild(option);
        });

        if (includeAllOption && selectedValue === "all") {
            select.value = "all";
            return;
        }

        select.value = normalizePlatformId(selectedValue || DEFAULT_PLATFORM_ID);
    }

    function normalizePlatformId(raw) {
        const value = String(raw || "").trim().toLowerCase();
        if (value && PLATFORM_CONFIGS[value]) {
            return value;
        }
        return DEFAULT_PLATFORM_ID;
    }

    function getStoredPlatformId() {
        try {
            const value = global.localStorage?.getItem(CURRENT_PLATFORM_STORAGE_KEY);
            return normalizePlatformId(value);
        } catch (_) {
            return DEFAULT_PLATFORM_ID;
        }
    }

    function getCurrentPlatformId() {
        const currentSelectValue = global.document?.getElementById("platformSelect")?.value;
        if (currentSelectValue) {
            return normalizePlatformId(currentSelectValue);
        }
        return getStoredPlatformId();
    }

    function getMeetingIdByPlatform(platformId) {
        const normalized = normalizePlatformId(platformId);
        return PLATFORM_MEETING_IDS[normalized];
    }

    function getAntiForgettingMeetingIdByPlatform(platformId) {
        const normalized = normalizePlatformId(platformId);
        const platformConfig = PLATFORM_CONFIGS[normalized] || PLATFORM_CONFIGS[DEFAULT_PLATFORM_ID];
        return platformConfig.antiForgettingMeetingId || platformConfig.meetingId;
    }

    function getTencentMeetingTagByPlatform(platformId) {
        const id = getMeetingIdByPlatform(platformId);
        return id ? `#腾讯会议：${id}` : `${getPlatformDisplayName(platformId)}会议号未配置`;
    }

    function getAntiForgettingTencentMeetingTagByPlatform(platformId) {
        const id = getAntiForgettingMeetingIdByPlatform(platformId);
        return id ? `#腾讯会议：${id}` : `${getPlatformDisplayName(platformId)}会议号未配置`;
    }

    function getCurrentTencentMeetingTag() {
        return getTencentMeetingTagByPlatform(getCurrentPlatformId());
    }

    function getCurrentAntiForgettingTencentMeetingTag() {
        return getAntiForgettingTencentMeetingTagByPlatform(getCurrentPlatformId());
    }

    function isSmartTrainingCabinRegularClassPlatform(platformId) {
        return String(platformId || "").trim().toLowerCase() === "lixiaolaila";
    }

    global.APP_MEETING_CONFIG = Object.freeze({
        CURRENT_PLATFORM_STORAGE_KEY,
        defaultPlatformId: DEFAULT_PLATFORM_ID,
        platforms: Object.freeze(getAllPlatforms()),
        getAllPlatforms,
        getPlatformDisplayName,
        getSalaryRate(platformId, type) {
            return PLATFORM_CONFIGS[platformId]?.salaryRates?.[type];
        },
        studentDataKey(key, platformId = getCurrentPlatformId()) {
            return platformId === "zhixiaoyi" ? `${key}:zhixiaoyi` : key;
        },
        showEmptyStudentOption(select) {
            if (select.options.length || getCurrentPlatformId() !== "zhixiaoyi") return;
            const option = global.document.createElement("option");
            option.value = "";
            option.disabled = option.selected = true;
            option.textContent = "暂无芝小忆学员，请先到排课学生管理添加";
            select.appendChild(option);
        },
        populatePlatformSelect,
        platformMeetingIds: Object.freeze({ ...PLATFORM_MEETING_IDS }),
        normalizePlatformId,
        getCurrentPlatformId,
        getMeetingIdByPlatform,
        getAntiForgettingMeetingIdByPlatform,
        getTencentMeetingTagByPlatform,
        getAntiForgettingTencentMeetingTagByPlatform,
        getCurrentTencentMeetingTag,
        getCurrentAntiForgettingTencentMeetingTag,
        isSmartTrainingCabinRegularClassPlatform,
        get meetingId() {
            return getMeetingIdByPlatform(getCurrentPlatformId());
        },
        get antiForgettingMeetingId() {
            return getAntiForgettingMeetingIdByPlatform(getCurrentPlatformId());
        },
        get tencentMeetingTag() {
            return getCurrentTencentMeetingTag();
        },
        get antiForgettingTencentMeetingTag() {
            return getCurrentAntiForgettingTencentMeetingTag();
        }
    });
})(window);
