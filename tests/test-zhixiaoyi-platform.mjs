import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';

const source = (filename) => fs.readFileSync(new URL(`../${filename}`, import.meta.url), 'utf8');
const window = {document: {getElementById: () => ({value: 'zhixiaoyi'})}};
vm.runInNewContext(source('meeting-config.js'), {window});
const config = window.APP_MEETING_CONFIG;

test('正式课页选择芝小忆时，设置登录信息不读取李校凭据', async () => {
    const fn = source('commonFunctions.js').match(/export (async function configureLxCredentials[\s\S]*?\n})/)[1];
    const notices = [];
    const configure = new Function('getCurrentSchedulePlatformId', 'displayToast', 'localStorage',
        `${fn};return configureLxCredentials`)(() => 'zhixiaoyi', text => notices.push(text), {
        getItem() { assert.fail('不能读取李校登录资料'); }
    });
    assert.equal(await configure(), false);
    assert.match(notices.join(''), /芝小忆/);
});

test('芝小忆费率区分确定与暂估，其他平台不使用这组价格', () => {
    const types = ['词汇课', '阅读完型语法课', '体验课'];
    assert.ok(config.platforms.find(p => p.id === 'zhixiaoyi')?.salaryRates);
    const rates = config.platforms.find(p => p.id === 'zhixiaoyi').salaryRates;
    assert.deepEqual(types.map(t => [rates[t].hourlyRate, rates[t].estimated]),
        [[50, false], [55, true], [40, true]]);
    assert.notEqual(config.platforms.find(p => p.id === 'lixiaolaila').salaryRates, rates);
});

test('同名同日正课互不覆盖，原平台沿用原存储键', () => {
    const records = new Map();
    const localStorage = {getItem: k => records.get(k) ?? null, setItem: (k,v) => records.set(k,v)};
    const store = source('commonFunctions.js').match(/export (function storeClassStatistics[\s\S]*?\n})/)[1];
    let platform = 'baifendii';
    const write = new Function('localStorage', 'getCurrentSchedulePlatformId', 'window', `${store};return storeClassStatistics`)(localStorage, () => platform, window);
    write('示例', '2026-12-01', 20, 0, 1, '词汇课', 0);
    platform = 'zhixiaoyi';
    write('示例', '2026-12-01', 10, 0, 0.5, '词汇课', 0);
    assert.equal(records.size, 2);
    assert.equal(JSON.parse(records.get('示例_classStatistics'))['2026-12-01'].platform, 'baifendii');
});

test('恢复导出配置只合并芝小忆条目，相同 id 不得改写其他平台', async () => {
    const {mergeZhixiaoyiEntries} = await import('../zhixiaoyi-schedule-import.mjs');
    const existing = [{id: 'old', platform: 'baifendii'}];
    const entry = {id: 'new', platform: 'zhixiaoyi', student: '示例', course: '单词',
        durationMinutes: 60, days: ['周一'], period: '晚上', time: '19:00', disabled: false};
    const merged = mergeZhixiaoyiEntries(existing, {entries: [...existing, entry]});
    assert.deepEqual(merged.map(e => [e.platform,e.student]), [['baifendii',undefined],['zhixiaoyi','示例']]);
    assert.equal(mergeZhixiaoyiEntries(merged, {entries: [entry]}).length, 2);
    assert.throws(() => mergeZhixiaoyiEntries(existing, {entries: [{...entry, id:'old'}]}), /冲突/);
});

test('工资本地明细、数值合计和暂估标记在换平台时同步切换', async () => {
    const formal = source('classFormal.js');
    const report = formal.slice(formal.indexOf('function escapeCsvCell'), formal.indexOf('// 定义 generateWordReport'));
    const {buildSalaryStudentStats, formatSalaryStudentDisplayName} = await import('../salary-student-summary.mjs');
    const records = (platform, dates) => Object.fromEntries(['词汇课','阅读完型语法课','体验课'].map((type, i) =>
        [`2026-12-0${dates+i}`, {type, platform, duration: i === 2 ? 0.5 : 1}]));
    const data = {
        '示例_classStatistics:zhixiaoyi': JSON.stringify(records('zhixiaoyi', 1)),
        '示例_classStatistics': JSON.stringify({...records('baifendii', 1), ...records('lixiaolaila', 4)})
    };
    for (const [platform, total] of [['zhixiaoyi',125], ['baifendii',118], ['lixiaolaila',125], ['maisuiyingyu',115]]) {
        if (platform === 'maisuiyingyu') data['示例_classStatistics'] = JSON.stringify(records(platform,1));
        let csvBlob, alertText = '';
        const scope = {
            window, DEFAULT_PLATFORM_ID:config.defaultPlatformId, getCurrentPlatformId: () => platform, normalizePlatformId: id => id,
            getStatsDateRangeSelection: () => ({mode:'month',yearMonth:'2026-12',startDate:new Date(2026,11,1),endDate:new Date(2026,11,31)}),
            formatLocalDateYmd: d => d.getDate() === 1 ? '2026-12-01' : '2026-12-31',
            parseStoredDateToLocalDate: s => new Date(s+'T00:00:00'), compareStoredDate:(a,b)=>a.localeCompare(b),
            getMergedStudentNames:()=>[], loadHiddenStudents:()=>[], buildSalaryStudentStats,formatSalaryStudentDisplayName,
            createYangKaidiWordReviewRepository:()=>({getAllResults:async()=>[]}), syncBfdHistoryReviewResults:()=>({ok:true}),
            BFD_EXTRA_REVIEW_FEE_STORAGE_KEY:'bfd', selectBfdExtraReviewFeeRecords:()=>({ok:true,records:[],warnings:[]}),
            localStorage:{length:2,key:i=>Object.keys(data)[i],getItem:k=>data[k]??null},
            document:{getElementById:()=>({value:'teacher',selectedIndex:0,options:[{text:'示例老师'}]}),
                createElement:()=>({click(){}, get outerHTML(){return this.textContent;}})}, Blob, URL:{createObjectURL:blob=>{csvBlob=blob;return 'blob:test';}}, showAlert:text=>{alertText=text;}
        };
        await vm.runInNewContext(report.replace('export async function','async function')+'\ngenerateSalaryReport()',scope);
        const csv = await csvBlob.text();
        const estimated = platform === 'zhixiaoyi' ? '（暂估）' : '';
        assert.ok(csv.endsWith(`工资总计${estimated},,,${total}`), platform);
        assert.ok(csv.includes(`体验课${estimated},0.5,`), platform);
        const trialFee = {zhixiaoyi: 20, baifendii: 15, lixiaolaila: 20, maisuiyingyu: 10}[platform];
        assert.ok(csv.includes(`\n体验课${estimated},0.5,按平台单价,${trialFee}`), `${platform} CSV 体验课汇总行`);
        assert.equal(csv.includes('词汇课（暂估）'),false);
        if (platform === 'zhixiaoyi') {
            assert.ok(alertText.includes('体验课工资（按平台单价）: 20 元（暂估）'), '页面体验课汇总应标暂估');
        }
    }
});
