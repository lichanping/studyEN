export function mergeZhixiaoyiEntries(current, config) {
    if (!Array.isArray(config?.entries)) throw new Error('请选择排课学生管理导出的 JSON 文件');
    const incoming = config.entries.filter(entry => entry?.platform === 'zhixiaoyi');
    if (!incoming.length) throw new Error('文件中没有芝小忆条目');
    const byId = new Map(current.map(entry => [entry.id, entry]));
    const seen = new Set();
    for (const entry of incoming) {
        const {id, student, course, durationMinutes, days, period, time, disabled} = entry;
        if (typeof id !== 'string' || !/^[\w-]+$/.test(id)
            || typeof student !== 'string' || !student.trim() || /[<>"&]/.test(student)
            || !['单词', '阅读', '体验'].includes(course) || ![30, 60].includes(durationMinutes)
            || !Array.isArray(days) || !days.length || !days.every(day => /^周[一二三四五六日]$/.test(day))
            || !['上午', '中午', '下午', '晚上'].includes(period) || typeof time !== 'string'
            || (time && !/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(time)) || typeof disabled !== 'boolean') {
            throw new Error('芝小忆条目格式无效；未导入任何条目');
        }
        if (seen.has(id) || (byId.has(id) && byId.get(id).platform !== 'zhixiaoyi')) {
            throw new Error('排课条目标识冲突；未导入任何条目');
        }
        seen.add(id);
        byId.set(id, {id, student, course, durationMinutes, days, period, time, disabled,
            platform: 'zhixiaoyi', _legacyKey: byId.get(id)?._legacyKey || ''});
    }
    return [...byId.values()];
}
