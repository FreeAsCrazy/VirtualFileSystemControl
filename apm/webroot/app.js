const MODULE_ID = 'VirtualFileSystemControl';
const MODULE_DIR = `/data/adb/modules/${MODULE_ID}`;
const DATA_DIR = `${MODULE_DIR}/data`;
const RULES_JSON = `${DATA_DIR}/rules.json`;
const KPM_PROC = '/proc/VirtualFileSystem';
const MODULE_REPO = 'https://github.com/FreeAsCrazy/VirtualFileSystemControl';
const KPM_REPO = 'https://github.com/FreeAsCrazy/VirtualFileSystem';
const PAGE_SIZE = 10;

const state = {
    kpmOk: false,
    activeCount: 0,
    activeKeys: new Set(),
    liveCount: 0,
    rulesJson: { rules: [] },
    allRules: [],
    filteredRules: [],
    visibleCount: PAGE_SIZE,
    query: '',
    expandedKey: null,
    formRule: null
};

let sheetHistoryPushed = false;
let suppressPopstate = false;
let closingByHistory = false;
let searchTimer = null;
let toastTimer = null;

const MODE_TEXT = { merge: '合并', replace: '替换', hide: '隐藏' };
const MODE_COLOR = { merge: 'nc-badge-primary', replace: 'nc-badge-tertiary', hide: 'nc-badge-secondary' };
const ICONS = {
    load: '<svg class="nc-btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z"/></svg>',
    unload: '<svg class="nc-btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>',
    edit: '<svg class="nc-btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>',
    delete: '<svg class="nc-btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>'
};

const THEME_MAP = [
    ['--primary', '--primary'],
    ['--on-primary', '--onPrimary'],
    ['--primary-container', '--primaryContainer'],
    ['--on-primary-container', '--onPrimaryContainer'],
    ['--secondary', '--secondary'],
    ['--on-secondary', '--onSecondary'],
    ['--secondary-container', '--secondaryContainer'],
    ['--on-secondary-container', '--onSecondaryContainer'],
    ['--tertiary', '--tertiary'],
    ['--on-tertiary', '--onTertiary'],
    ['--tertiary-container', '--tertiaryContainer'],
    ['--on-tertiary-container', '--onTertiaryContainer'],
    ['--error', '--error'],
    ['--on-error', '--onError'],
    ['--error-container', '--errorContainer'],
    ['--on-error-container', '--onErrorContainer'],
    ['--background', '--background'],
    ['--on-background', '--onBackground'],
    ['--surface', '--surface'],
    ['--on-surface', '--onSurface'],
    ['--surface-variant', '--surfaceVariant'],
    ['--on-surface-variant', '--onSurfaceVariant'],
    ['--outline', '--outline'],
    ['--outline-variant', '--outlineVariant'],
    ['--inverse-surface', '--inverseSurface'],
    ['--inverse-on-surface', '--inverseOnSurface'],
    ['--inverse-primary', '--inversePrimary'],
    ['--surface-dim', '--surfaceDim'],
    ['--surface-bright', '--surfaceBright'],
    ['--surface-container-lowest', '--surfaceContainerLowest'],
    ['--surface-container-low', '--surfaceContainerLow'],
    ['--surface-container', '--surfaceContainer'],
    ['--surface-container-high', '--surfaceContainerHigh'],
    ['--surface-container-highest', '--surfaceContainerHighest'],
    ['--scrim', '--scrim']
];

function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function hasApatchTheme() {
    return !!cssVar('--onPrimary');
}

function updateMetaThemeColor() {
    const surface = getComputedStyle(document.body).getPropertyValue('--surface').trim();
    if (surface) document.getElementById('theme-color').content = surface;
}

function applyThemeMode() {
    document.body.classList.toggle('dark', themeMedia.matches);

    if (hasApatchTheme()) {
        const rootStyle = getComputedStyle(document.documentElement);
        for (const [beerName, apatchName] of THEME_MAP) {
            const value = rootStyle.getPropertyValue(apatchName).trim();
            if (value) document.body.style.setProperty(beerName, value);
        }
    } else {
        for (const [beerName] of THEME_MAP) {
            document.body.style.removeProperty(beerName);
        }
    }
    updateMetaThemeColor();
}

async function refreshApatchColors() {
    try {
        const response = await fetch('/internal/colors.css', { cache: 'no-store' });
        if (response.ok) {
            let style = document.getElementById('apatch-colors-live');
            if (!style) {
                style = document.createElement('style');
                style.id = 'apatch-colors-live';
                document.head.appendChild(style);
            }
            style.textContent = await response.text();
        }
    } catch {}
    applyThemeMode();
}

const themeMedia = window.matchMedia('(prefers-color-scheme: dark)');
themeMedia.addEventListener('change', () => {
    if (hasApatchTheme()) refreshApatchColors();
    else applyThemeMode();
});
window.addEventListener('pageshow', applyThemeMode);
applyThemeMode();

const toastEl = document.getElementById('toast');
const toastText = document.getElementById('toast-text');

function toast(text) {
    toastText.textContent = String(text);
    toastEl.classList.add('active');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('active'), 2200);
}

const sheetEl = document.getElementById('rule-sheet');
const searchInput = document.getElementById('rule-search');
const searchClearButton = document.getElementById('btn-clear-search');
const searchField = searchInput.closest('.nc-search-field');
const titleEl = document.querySelector('.nc-title');
const kpmStatusEl = document.getElementById('kpm-status');
const modeSelect = document.getElementById('f-mode');
const modeTabs = document.getElementById('mode-tabs');

titleEl.addEventListener('click', event => {
    event.preventDefault();
    openExternal(MODULE_REPO);
});

kpmStatusEl.addEventListener('click', event => {
    event.preventDefault();
    openExternal(KPM_REPO);
});

function updateSearchClear() {
    const hasValue = !!searchInput.value;
    searchClearButton.hidden = !hasValue;
    searchField.classList.toggle('has-value', hasValue);
}

function clearSearch() {
    clearTimeout(searchTimer);
    searchInput.value = '';
    state.query = '';
    updateSearchClear();
    resetList();
}

function openSheet() {
    if (sheetEl.open) return;
    sheetEl.showModal();
}

function closeSheet() {
    if (!sheetEl.open) return;
    sheetEl.close();
}

searchClearButton.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    clearSearch();
    searchInput.focus();
});

updateSearchClear();

function confirmDialog(message, title = '确认') {
    const dialog = document.getElementById('confirm-dialog');
    const okButton = document.getElementById('confirm-ok');
    const cancelButton = document.getElementById('confirm-cancel');
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').textContent = message;

    return new Promise(resolve => {
        let settled = false;

        const cleanup = () => {
            okButton.removeEventListener('click', onOk);
            cancelButton.removeEventListener('click', onCancel);
            dialog.removeEventListener('cancel', onCancel);
            dialog.removeEventListener('click', onBackdrop);
        };
        const finish = value => {
            if (settled) return;
            settled = true;
            cleanup();
            dialog.close();
            resolve(value);
        };
        const onOk = () => finish(true);
        const onCancel = event => {
            event.preventDefault();
            finish(false);
        };
        const onBackdrop = event => {
            if (event.target === dialog) finish(false);
        };

        okButton.addEventListener('click', onOk);
        cancelButton.addEventListener('click', onCancel);
        dialog.addEventListener('cancel', onCancel);
        dialog.addEventListener('click', onBackdrop);
        dialog.showModal();
    });
}

function exec(cmd) {
    return new Promise(resolve => {
        const key = `_vfs_cb_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        window[key] = (errno, stdout, stderr) => {
            delete window[key];
            resolve({ errno, stdout: stdout || '', stderr: stderr || '' });
        };
        ksu.exec(cmd, '{}', key);
    });
}

const shellQuote = value => "'" + String(value).replace(/'/g, "'\\''") + "'";

function openExternal(url) {
    exec(`am start -a android.intent.action.VIEW -d ${shellQuote(url)} >/dev/null 2>&1`);
}

const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[c]));

function nullError(output) {
    return /(^|\n)(错误：|error:)/.test(output || '');
}

async function nullRun(command) {
    const script = `if ! printf '%s' ${shellQuote(command + '\n')} > ${shellQuote(KPM_PROC)} 2>/dev/null; then echo "KPM 不可用" >&2; exit 1; fi; cat ${shellQuote(KPM_PROC)} 2>/dev/null`;
    const result = await exec(script);
    if (result.errno !== 0) throw new Error(result.stderr.trim() || '写入 KPM 失败');
    return result.stdout;
}

async function getKpmStatus() {
    const script = `if [ -e ${shellQuote(KPM_PROC)} ]; then printf 'status\\n' > ${shellQuote(KPM_PROC)} 2>/dev/null; cat ${shellQuote(KPM_PROC)} 2>/dev/null; fi`;
    const result = await exec(script);
    const lines = (result.stdout || '').split('\n');
    const version = (lines[0] || '').trim();
    const ruleLines = lines.slice(1).filter(line => line.trim());
    const rules = ruleLines.map(parseRuleLine).filter(Boolean);
    return { version, activeCount: rules.length, rules };
}

function parseRuleLine(raw) {
    let line = raw.trim();
    if (!line) return null;

    let uid = null;
    let uidExcept = null;
    const uidMatch = line.match(/ \[UID：(\d+)(?:-(\d+))?(?: 排除 (\d+)(?:-(\d+))?)?\]$/);
    if (uidMatch) {
        uid = uidMatch[2] ? `${uidMatch[1]}-${uidMatch[2]}` : uidMatch[1];
        if (uidMatch[3]) uidExcept = uidMatch[4] ? `${uidMatch[3]}-${uidMatch[4]}` : uidMatch[3];
        line = line.slice(0, uidMatch.index);
    }

    let mode = 'merge';
    let originalPath;
    let newPath = null;

    if (line.endsWith(' (隐藏)')) {
        mode = 'hide';
        originalPath = line.slice(0, -' (隐藏)'.length);
    } else {
        if (line.endsWith(' (替换)')) {
            mode = 'replace';
            line = line.slice(0, -' (替换)'.length);
        }
        const arrow = line.indexOf(' -> ');
        if (arrow < 0) return null;
        originalPath = line.slice(0, arrow);
        newPath = line.slice(arrow + 4);
    }

    if (!originalPath || !originalPath.startsWith('/')) return null;
    return {
        mode,
        original_path: originalPath,
        new_path: newPath,
        uid,
        uid_except: uidExcept
    };
}

async function listRules() {
    const output = await nullRun('list');
    return output.split('\n').map(parseRuleLine).filter(Boolean);
}

async function readRulesJson() {
    const result = await exec(`cat ${shellQuote(RULES_JSON)} 2>/dev/null`);
    if (result.errno !== 0) return { rules: [] };
    try {
        const data = JSON.parse(result.stdout);
        const rules = Array.isArray(data.rules)
            ? data.rules.filter(item => item.action === 'add').map(item => ({
                ...item,
                enabled: item.enabled !== false,
                source: item.source || inferSource(item)
            }))
            : [];
        return { rules };
    } catch {
        toast('rules.json 解析失败');
        return { rules: [] };
    }
}

function serializeRules(rules) {
    if (!rules.length) return '{\n  "rules": []\n}\n';
    return '{\n  "rules": [\n' + rules.map(rule => '    ' + JSON.stringify(rule)).join(',\n') + '\n  ]\n}\n';
}

function base64EncodeUtf8(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
}

async function saveRulesJson(rules) {
    const encoded = base64EncodeUtf8(serializeRules(rules));
    const tmp = `${RULES_JSON}.tmp`;
    const script = `mkdir -p ${shellQuote(DATA_DIR)} && printf '%s' ${shellQuote(encoded)} | base64 -d > ${shellQuote(tmp)} && mv -f ${shellQuote(tmp)} ${shellQuote(RULES_JSON)}`;
    const result = await exec(script);
    if (result.errno !== 0) throw new Error(result.stderr.trim() || '保存 rules.json 失败');
}

function normalizeUid(value) {
    const text = String(value == null ? '' : value).trim();
    return text === '' ? null : text;
}

function normalizeUidForCompare(value) {
    const text = normalizeUid(value);
    if (!text) return '';
    return text === 'all' || text === '0-4294967295' ? '*' : text;
}

function ruleKey(rule) {
    return `${rule.original_path}\u0000${normalizeUidForCompare(rule.uid)}\u0000${normalizeUidForCompare(rule.uid_except)}`;
}

const APM_PREFIX = '/data/adb/modules/';
const isApmPath = newPath => String(newPath || '').startsWith(APM_PREFIX);

function inferSource(rule) {
    return rule.mode === 'merge' && isApmPath(rule.new_path) ? 'apm' : 'custom';
}

function apmInfoForPath(newPath) {
    const path = String(newPath || '');
    if (!isApmPath(path)) return null;
    const rest = path.slice(APM_PREFIX.length).split('/');
    const moduleId = rest.shift();
    const target = rest[0];
    if (!moduleId || !target || moduleId === '.' || moduleId === '..' || target === '.' || target === '..') return null;
    return {
        moduleRoot: `${APM_PREFIX}${moduleId}`,
        systemRoot: `/${target}`
    };
}

async function markApmDirs(rules) {
    const checks = [];
    rules.forEach((rule, index) => {
        const info = apmInfoForPath(rule.new_path);
        if (!info) return;
        checks.push(
            `[ -d ${shellQuote(info.moduleRoot)} ] && [ -d ${shellQuote(info.systemRoot)} ] && printf '%s\\n' '${index}'`
        );
    });

    const existing = new Set();
    if (checks.length) {
        const result = await exec(checks.join('; '));
        for (const line of (result.stdout || '').split('\n')) {
            const index = line.trim();
            if (index) existing.add(index);
        }
    }

    rules.forEach((rule, index) => {
        rule.apm_exists = existing.has(String(index));
    });
}

function findAddEntry(rule) {
    const key = ruleKey(rule);
    return state.rulesJson.rules.find(item => item.action === 'add' && ruleKey(item) === key);
}

const withoutAddEntry = (rules, key) =>
    rules.filter(item => item.action !== 'add' || ruleKey(item) !== key);

function toAddEntry(rule, source = 'custom', enabled = true) {
    return {
        action: 'add',
        enabled,
        source,
        mode: rule.mode,
        original_path: rule.original_path,
        new_path: rule.mode === 'hide' ? null : rule.new_path,
        uid: normalizeUid(rule.uid),
        uid_except: normalizeUid(rule.uid_except)
    };
}

function defaultSortValue(active, mode, newPath) {
    const isApm = mode === 'merge' && isApmPath(newPath);
    const rank = isApm ? 0 : ({ merge: 1, hide: 2, replace: 3 }[mode] ?? 9);
    return (active ? 0 : 10) + rank;
}

async function addRuleEntry(rule) {
    const rules = withoutAddEntry(state.rulesJson.rules, ruleKey(rule));
    rules.push(toAddEntry(rule));
    state.rulesJson.rules = rules;
    await saveRulesJson(rules);
}

async function removeRuleEntry(rule) {
    const rules = withoutAddEntry(state.rulesJson.rules, ruleKey(rule));
    if (rules.length === state.rulesJson.rules.length) return;
    state.rulesJson.rules = rules;
    await saveRulesJson(rules);
}

async function syncRulesJson(presentKeys, liveRules) {
    const entries = state.rulesJson.rules;
    const entryMap = new Map(entries.map(entry => [ruleKey(entry), entry]));
    let changed = false;

    for (const rule of liveRules) {
        const key = ruleKey(rule);
        if (!entryMap.has(key)) {
            const entry = toAddEntry(rule, inferSource(rule), presentKeys.has(key));
            entries.push(entry);
            entryMap.set(key, entry);
            changed = true;
        }
    }

    for (const entry of entries) {
        const enabled = presentKeys.has(ruleKey(entry));
        if (entry.enabled !== enabled) {
            entry.enabled = enabled;
            changed = true;
        }
    }

    state.rulesJson.rules = entries;
    if (changed) await saveRulesJson(entries);
}

function mergeRules(activeKeys, liveRules) {
    const entries = state.rulesJson.rules;
    const entryMap = new Map(entries.map(entry => [ruleKey(entry), entry]));
    const liveKeys = new Set();
    const rows = [];

    for (const rule of liveRules) {
        const key = ruleKey(rule);
        liveKeys.add(key);
        const entry = entryMap.get(key);
        const active = activeKeys.has(key);
        rows.push({
            ...rule,
            source: entry ? entry.source : inferSource(rule),
            enabled: entry ? entry.enabled : active,
            active,
            loaded: true,
            default_sort: defaultSortValue(active, rule.mode, rule.new_path)
        });
    }

    for (const entry of entries) {
        if (liveKeys.has(ruleKey(entry))) continue;
        rows.push({
            ...entry,
            active: false,
            loaded: false,
            default_sort: defaultSortValue(false, entry.mode, entry.new_path)
        });
    }

    return rows;
}

function addCommand(rule) {
    const flags = { merge: '--merge', replace: '--replace', hide: '--hide' };
    let command = `add ${flags[rule.mode]}`;
    if (rule.uid) command += ` --uid ${rule.uid}`;
    if (rule.uid_except) command += ` --uid-except ${rule.uid_except}`;
    command += ` ${shellQuote(rule.original_path)}`;
    if (rule.mode !== 'hide') command += ` ${shellQuote(rule.new_path)}`;
    return command;
}

function deleteCommand(rule) {
    let command = rule.uid ? `del --uid ${rule.uid}` : 'del --uid 0';
    if (rule.uid_except) command += ` --uid-except ${rule.uid_except}`;
    return `${command} ${shellQuote(rule.original_path)}`;
}

async function nullAdd(rule) {
    try {
        await nullRun(deleteCommand(rule));
    } catch {}
    const output = await nullRun(addCommand(rule));
    if (nullError(output)) throw new Error(output.trim());
}

async function nullDelete(rule) {
    const output = await nullRun(deleteCommand(rule));
    if (nullError(output) && !output.includes('错误：没有这条规则')) throw new Error(output.trim());
}

function parseRange(value) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(value || '');
    if (!match) return null;
    let start = Number(match[1]);
    let end = match[2] ? Number(match[2]) : start;
    if (start > end) [start, end] = [end, start];
    return [start, end];
}

function validatePath(value, label) {
    const path = String(value || '').trim();
    if (!path.startsWith('/')) throw new Error(`${label} 必须是绝对路径`);
    if (path.length < 2 || path.length >= 1024) throw new Error(`${label} 长度不合法`);
    if (path.endsWith('/')) throw new Error(`${label} 不能以 / 结尾`);
    if (path.includes('//')) throw new Error(`${label} 不能包含连续斜杠`);
    if (/["\\\n\r\t]/.test(path)) throw new Error(`${label} 不能包含双引号、反斜杠或控制字符`);
    if (path.split('/').some(segment => segment === '.' || segment === '..')) throw new Error(`${label} 不能包含 . 或 ..`);
    if (path === '/proc/self' || path.startsWith('/proc/self/')) throw new Error(`${label} 不能指向 /proc/self`);
    return path;
}

function validateRule(fields) {
    const mode = fields.mode;
    if (!['merge', 'replace', 'hide'].includes(mode)) throw new Error('模式不合法');

    const originalPath = validatePath(fields.original_path, '原路径');
    const newPath = mode === 'hide' ? null : validatePath(fields.new_path, '新路径');

    let uid = normalizeUid(fields.uid);
    let uidExcept = normalizeUid(fields.uid_except);

    if (uid === '0') throw new Error('生效uid 0 会被 VFS 当作全部 UID，请留空表示全部');
    if (uidExcept === 'all') throw new Error('排除uid 不支持 all');
    if (uidExcept === '0') throw new Error('排除uid 不能是 0');
    if (uidExcept && !uid) uid = 'all';

    if (uid && uid !== 'all') {
        const range = parseRange(uid);
        if (!range || range[1] > 4294967295) throw new Error('生效uid 格式不合法');
        uid = range[0] === range[1] ? String(range[0]) : `${range[0]}-${range[1]}`;
    }

    if (uidExcept) {
        const except = parseRange(uidExcept);
        if (!except || except[1] > 4294967295) throw new Error('排除uid 格式不合法');
        if (uid !== 'all') {
            const scope = parseRange(uid);
            if (except[0] < scope[0] || except[1] > scope[1]) throw new Error('排除uid 必须位于生效uid 范围内');
        }
        uidExcept = except[0] === except[1] ? String(except[0]) : `${except[0]}-${except[1]}`;
    }

    return {
        mode,
        original_path: originalPath,
        new_path: newPath,
        uid: uid || null,
        uid_except: uidExcept || null
    };
}

function isApmRule(rule) {
    return rule.mode === 'merge' && !!rule.apm_exists;
}

function ruleBadges(rule) {
    let html = `<span class="nc-badge ${MODE_COLOR[rule.mode]}">${MODE_TEXT[rule.mode]}</span>`;
    if (isApmRule(rule)) {
        html += ` <span class="nc-badge nc-badge-apm">APM</span>`;
    }
    return html;
}

function ruleCard(rule, index) {
    const actual = rule.new_path ? escapeHtml(rule.new_path) : '隐藏';
    const originalClass = rule.mode === 'merge' && isApmPath(rule.original_path)
        ? 'nc-path nc-path-apm'
        : 'nc-path';
    const toggleText = rule.enabled ? '卸载' : '加载';
    const toggleClass = rule.enabled ? 'nc-btn-unload' : 'nc-btn-load';
    const expanded = state.expandedKey === ruleKey(rule);
    const apm = isApmRule(rule);

    return `<article class="nc-rule-card ${rule.active ? 'nc-rule-active' : ''} ${expanded ? 'nc-rule-expanded' : ''}" data-index="${index}" aria-expanded="${expanded}">
        <div class="nc-rule-head">
            <div class="nc-badges">${ruleBadges(rule)}</div>
        </div>
        <div class="nc-rule-line">
            <span class="nc-rule-label">原路径</span>
            <span class="${originalClass}">${escapeHtml(rule.original_path)}</span>
        </div>
        <div class="nc-rule-line">
            <span class="nc-rule-label">新路径</span>
            <span class="nc-path">${actual}</span>
        </div>
        <div class="nc-rule-line nc-rule-meta-line">
            <span class="nc-rule-label">生效uid</span>
            <span>${rule.uid ? escapeHtml(rule.uid) : '全部'}</span>
        </div>
        <div class="nc-rule-line nc-rule-meta-line">
            <span class="nc-rule-label">排除uid</span>
            <span>${rule.uid_except ? escapeHtml(rule.uid_except) : '-'}</span>
        </div>
        <div class="nc-rule-actions ${apm ? 'nc-rule-actions-single' : ''}">
            <button type="button" class="${toggleClass}" data-action="toggle" data-index="${index}">${rule.enabled ? ICONS.unload : ICONS.load}<span>${toggleText}</span></button>
            ${apm ? '' : `<button type="button" class="nc-btn-edit" data-action="edit" data-index="${index}">${ICONS.edit}<span>编辑</span></button>
            <button type="button" class="nc-btn-delete" data-action="delete" data-index="${index}">${ICONS.delete}<span>删除</span></button>`}
        </div>
    </article>`;
}

function applyFilterSort() {
    const query = state.query.trim().toLowerCase();
    let rules = state.allRules.filter(rule => {
        if (!query) return true;
        const text = [
            rule.original_path,
            rule.new_path,
            rule.uid,
            rule.uid_except,
            rule.mode,
            MODE_TEXT[rule.mode],
            isApmRule(rule) ? 'APM apm' : ''
        ].filter(Boolean).join(' ').toLowerCase();
        return text.includes(query);
    });

    rules.sort((a, b) => a.default_sort - b.default_sort);
    state.filteredRules = rules;
}

function renderRuleList() {
    const list = document.getElementById('rules-list');
    const empty = document.getElementById('rules-empty');
    const loader = document.getElementById('rules-loader');
    const end = document.getElementById('rules-end');

    if (state.filteredRules.length === 0) {
        list.innerHTML = '';
        empty.style.display = 'block';
        loader.style.display = 'none';
        end.style.display = 'none';
        return;
    }

    empty.style.display = 'none';
    const visible = state.filteredRules.slice(0, state.visibleCount);
    list.innerHTML = visible.map((rule, index) => ruleCard(rule, index)).join('');

    const hasMore = state.visibleCount < state.filteredRules.length;
    loader.style.display = hasMore ? 'flex' : 'none';
    end.style.display = hasMore ? 'none' : 'block';
}

function resetList() {
    state.visibleCount = PAGE_SIZE;
    state.expandedKey = null;
    applyFilterSort();
    renderRuleList();
    const scroller = document.getElementById('main-scroll');
    if (scroller) scroller.scrollTop = 0;
}

function loadMore() {
    if (state.visibleCount >= state.filteredRules.length) return;
    state.visibleCount += PAGE_SIZE;
    renderRuleList();
}

function updateCounts() {
    document.getElementById('active-count').textContent = state.activeCount;
    document.getElementById('rule-count').textContent = state.liveCount;
}

function recount() {
    state.activeCount = state.allRules.filter(rule => rule.active).length;
    state.liveCount = state.allRules.length;
    updateCounts();
}

async function refreshStatus() {
    let kpm = '';
    try {
        const status = await getKpmStatus();
        kpm = status.version;
        state.activeCount = status.activeCount;
        state.activeKeys = new Set(status.rules.map(ruleKey));
    } catch {
        state.activeCount = 0;
        state.activeKeys = new Set();
    }
    state.kpmOk = !!kpm;
    document.getElementById('kpm-status').textContent = kpm || 'KPM 未加载';
    document.getElementById('btn-add').classList.toggle('nc-fab-disabled', !state.kpmOk);
    updateCounts();
}

async function refreshRules() {
    const liveRules = state.kpmOk ? await listRules() : [];
    await syncRulesJson(new Set(liveRules.map(ruleKey)), liveRules);
    const rows = mergeRules(state.activeKeys, liveRules);
    await markApmDirs(rows);
    state.allRules = rows;
    state.liveCount = rows.length;
    updateCounts();
    resetList();
}

async function refreshAll() {
    state.rulesJson = await readRulesJson();
    await refreshStatus();
    await refreshRules();
}

function toggleNewPathRow() {
    document.getElementById('f-new-row').style.display = modeSelect.value === 'hide' ? 'none' : '';
}

function setMode(mode) {
    modeSelect.value = mode;
    modeTabs.querySelectorAll('[data-mode]').forEach(tab => {
        const active = tab.dataset.mode === mode;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', active);
    });
    toggleNewPathRow();
}

function openForm(rule) {
    if (!state.kpmOk) {
        toast('KPM 未加载，无法修改规则');
        return;
    }
    state.formRule = rule || null;
    document.getElementById('popup-title').textContent = rule ? '编辑规则' : '新增规则';
    setMode(rule ? rule.mode : 'merge');
    document.getElementById('f-original').value = rule ? rule.original_path : '';
    document.getElementById('f-new').value = rule && rule.new_path ? rule.new_path : '';
    document.getElementById('f-uid').value = rule && rule.uid ? rule.uid : '';
    document.getElementById('f-except').value = rule && rule.uid_except ? rule.uid_except : '';
    if (!sheetHistoryPushed) {
        history.pushState({ ncPopup: true }, '');
        sheetHistoryPushed = true;
    }
    openSheet();
}

async function saveForm() {
    const rule = validateRule({
        mode: modeSelect.value,
        original_path: document.getElementById('f-original').value,
        new_path: document.getElementById('f-new').value,
        uid: document.getElementById('f-uid').value,
        uid_except: document.getElementById('f-except').value
    });
    const oldRule = state.formRule;

    if (oldRule) {
        const oldKey = ruleKey(oldRule);
        await nullDelete(oldRule);
        await nullAdd(rule);
        const rules = withoutAddEntry(state.rulesJson.rules, oldKey);
        rules.push(toAddEntry(rule));
        state.rulesJson.rules = rules;
        await saveRulesJson(rules);

        const row = {
            ...rule,
            source: 'custom',
            enabled: true,
            active: true,
            loaded: true,
            default_sort: oldRule.default_sort
        };
        await markApmDirs([row]);

        const allIndex = state.allRules.findIndex(item => ruleKey(item) === oldKey);
        if (allIndex >= 0) state.allRules[allIndex] = row;
        else state.allRules.unshift(row);

        const filteredIndex = state.filteredRules.findIndex(item => ruleKey(item) === oldKey);
        if (filteredIndex >= 0) state.filteredRules[filteredIndex] = row;
        else state.filteredRules.unshift(row);

        state.activeKeys.delete(oldKey);
        state.activeKeys.add(ruleKey(row));
        if (state.expandedKey === oldKey) state.expandedKey = ruleKey(row);
    } else {
        await nullAdd(rule);
        await addRuleEntry(rule);
        const row = {
            ...rule,
            source: 'custom',
            enabled: true,
            active: true,
            loaded: true,
            default_sort: defaultSortValue(true, rule.mode, rule.new_path)
        };
        await markApmDirs([row]);
        state.allRules.unshift(row);
        state.filteredRules.unshift(row);
        state.activeKeys.add(ruleKey(row));
    }

    closeSheet();
    recount();
    renderRuleList();
    toast('已保存');
}

async function deleteRule(rule) {
    const confirmed = await confirmDialog(
        '删除后规则立即失效，重启后不会恢复。',
        '删除规则'
    );
    if (!confirmed) return;

    try {
        await nullDelete(rule);
        await removeRuleEntry(rule);
        const key = ruleKey(rule);
        state.allRules = state.allRules.filter(item => ruleKey(item) !== key);
        state.filteredRules = state.filteredRules.filter(item => ruleKey(item) !== key);
        state.activeKeys.delete(key);
        if (state.expandedKey === key) state.expandedKey = null;
        recount();
        renderRuleList();
        toast('已删除');
    } catch (e) {
        toast(e.message);
    }
}

async function toggleRule(rule) {
    const loading = !rule.enabled;
    const key = ruleKey(rule);
    try {
        const exists = await exec(`[ -e ${shellQuote(KPM_PROC)} ]`);
        if (exists.errno !== 0) {
            toast('KPM 不可用');
            return;
        }

        const entry = findAddEntry(rule);
        if (loading) {
            if (!entry) throw new Error('rules.json 中没有这条规则');
            await nullAdd(entry);
        } else {
            await nullDelete(rule);
        }

        const rules = await listRules();
        const present = rules.some(item => ruleKey(item) === key);
        if (present !== loading) throw new Error(loading ? 'KPM 未确认加载' : 'KPM 未确认卸载');

        const status = await getKpmStatus();
        const active = status.rules.some(item => ruleKey(item) === key);
        if (!loading && active) throw new Error('KPM 未确认卸载');

        if (entry) {
            entry.enabled = present;
            await saveRulesJson(state.rulesJson.rules);
        }

        rule.active = active;
        rule.loaded = present;
        rule.enabled = present;
        if (active) state.activeKeys.add(key);
        else state.activeKeys.delete(key);
        recount();
        renderRuleList();
        toast(loading ? '已加载' : '已卸载');
    } catch (e) {
        toast(e.message);
    }
}

document.getElementById('rules-list').addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (button) {
        const rule = state.filteredRules[Number(button.dataset.index)];
        if (!rule) return;
        const action = button.dataset.action;
        if ((action === 'edit' || action === 'delete') && isApmRule(rule)) return;
        if (action === 'toggle') toggleRule(rule);
        if (action === 'edit') openForm(rule);
        if (action === 'delete') deleteRule(rule);
        return;
    }

    const card = event.target.closest('.nc-rule-card');
    if (!card) return;
    const rule = state.filteredRules[Number(card.dataset.index)];
    if (!rule) return;
    const key = ruleKey(rule);
    const opening = state.expandedKey !== key;
    state.expandedKey = opening ? key : null;
    document.querySelectorAll('.nc-rule-card').forEach(item => {
        item.classList.remove('nc-rule-expanded');
        item.setAttribute('aria-expanded', 'false');
    });
    if (opening) {
        card.classList.add('nc-rule-expanded');
        card.setAttribute('aria-expanded', 'true');
    }
});

document.getElementById('btn-add').addEventListener('click', event => {
    event.preventDefault();
    openForm(null);
});

document.getElementById('btn-save-rule').addEventListener('click', () => {
    saveForm().catch(e => toast(e.message));
});

document.getElementById('rule-form').addEventListener('submit', event => {
    event.preventDefault();
    document.getElementById('btn-save-rule').click();
});

modeTabs.addEventListener('click', event => {
    const tab = event.target.closest('[data-mode]');
    if (!tab) return;
    event.preventDefault();
    setMode(tab.dataset.mode);
});

searchInput.addEventListener('input', event => {
    const value = event.target.value;
    updateSearchClear();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        state.query = value;
        resetList();
    }, 120);
});

const mainContent = document.getElementById('main-scroll');
const ptrIndicator = document.getElementById('ptr-indicator');
const ptrLabel = document.getElementById('ptr-label');
let ptrStartY = 0;
let ptrPulling = false;
let ptrTriggered = false;
let ptrRefreshing = false;

function resetPtr() {
    ptrIndicator.style.height = '0px';
    ptrLabel.textContent = '下拉刷新';
}

mainContent.addEventListener('scroll', event => {
    const el = event.target;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) loadMore();
}, { passive: true });

mainContent.addEventListener('touchstart', event => {
    if (ptrRefreshing || event.touches.length !== 1 || mainContent.scrollTop > 0) return;
    ptrStartY = event.touches[0].clientY;
    ptrPulling = true;
    ptrTriggered = false;
}, { passive: true });

mainContent.addEventListener('touchmove', event => {
    if (!ptrPulling || event.touches.length !== 1) return;
    const distance = event.touches[0].clientY - ptrStartY;
    if (distance <= 0 || mainContent.scrollTop > 0) {
        resetPtr();
        ptrTriggered = false;
        return;
    }
    if (event.cancelable) event.preventDefault();
    const height = Math.min(64, distance * 0.5);
    ptrIndicator.style.height = `${height}px`;
    ptrLabel.textContent = height >= 48 ? '松开刷新' : '下拉刷新';
    ptrTriggered = height >= 48;
}, { passive: false });

const finishPull = async () => {
    if (!ptrPulling) return;
    ptrPulling = false;
    if (!ptrTriggered || ptrRefreshing) {
        resetPtr();
        return;
    }
    ptrTriggered = false;
    ptrRefreshing = true;
    ptrIndicator.style.height = '52px';
    ptrLabel.textContent = '刷新中';
    try {
        await refreshAll();
    } catch (e) {
        toast(e.message);
    } finally {
        ptrRefreshing = false;
        resetPtr();
    }
};

mainContent.addEventListener('touchend', finishPull, { passive: true });
mainContent.addEventListener('touchcancel', () => {
    ptrPulling = false;
    ptrTriggered = false;
    resetPtr();
}, { passive: true });

document.getElementById('btn-cancel-rule').addEventListener('click', closeSheet);
sheetEl.addEventListener('click', event => {
    if (event.target === sheetEl) closeSheet();
});
sheetEl.addEventListener('close', () => {
    if (sheetHistoryPushed && !closingByHistory) {
        suppressPopstate = true;
        history.back();
    }
    sheetHistoryPushed = false;
});

window.addEventListener('popstate', () => {
    if (suppressPopstate) {
        suppressPopstate = false;
        return;
    }
    if (sheetEl.open) {
        closingByHistory = true;
        closeSheet();
        sheetHistoryPushed = false;
        setTimeout(() => { closingByHistory = false; }, 0);
        return;
    }
    if (searchInput.value) clearSearch();
});

refreshAll().catch(e => toast(e.message));
