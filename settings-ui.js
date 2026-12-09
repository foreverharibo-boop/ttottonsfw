// Shared presentation adapter, adapted from the unified settings UI.
const standaloneSettingsUi = (() => {
// Presentation only: move the original nodes so engine bindings and saved values survive.
const arranged = new WeakSet();
const groups = [
    ['개입과 감지', ['arm-mode', 'stealth-sensitivity', 'stealth-keywords']],
    ['전개 힌트 · CardInject', ['transition-guard', 'next-hints', 'card-link', 'card-link-box', 'dialogue-flow']],
    ['반복 방지', ['repeat-guard', 'dialogue-guard', 'dialogue-window', 'repeat-window', 'max-banned']],
    ['진행 속도 · 슬로우번', ['pace-mode', 'slow-burn-enabled', 'slow-burn-intensity', 'slow-burn-user-override']],
    ['응답 길이 · 묘사', ['style-length', 'style-balance']],
    ['전역 하드 리밋', ['global-ban-input']],
    ['마무리 · 상태 보정', ['exit-bridge', 'auto-refine', 'refine-profile', 'refine-vertex-auth']],
];

function arrangeSettings(panel, prefix) {
    const section = panel?.querySelector(`#${prefix}-panel-settings`);
    if (!section || arranged.has(section)) return;
    const make = (tag, text, className) => {
        const node = section.ownerDocument.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (className) node.className = className;
        return node;
    };
    for (const [title, suffixes] of groups) {
        const selected = new Set();
        for (const suffix of suffixes) {
            let node = section.querySelector(`#${prefix}-${suffix}`);
            while (node && node.parentElement !== section) node = node.parentElement;
            if (node) selected.add(node);
        }
        const ordered = [...section.children].filter(node => selected.has(node));
        if (!ordered.length) continue;
        const group = make('details', undefined, 'ttu-settings-group');
        const body = make('div', undefined, 'ttu-group-body');
        group.append(make('summary', title), body);
        ordered[0].before(group);
        body.append(...ordered);
    }
    const chatRow = section.querySelector(`#${prefix}-chat-enabled`)?.closest('label');
    if (chatRow) {
        section.prepend(chatRow);
        const preset = section.querySelector(`#${prefix}-feature-preset`)?.closest('label');
        if (preset) chatRow.after(preset);
    }

    let serial = 0;
    for (const field of section.querySelectorAll(`.${prefix}-field,.${prefix}-setting-row`)) {
        // Include initially empty named notes: the engine may fill them on a later render.
        const notes = [...field.querySelectorAll('small')].filter(node => node.id || node.textContent.trim());
        const options = [...field.querySelectorAll('option')].filter(node => node.hasAttribute('value') && node.textContent.includes(' — '));
        if (!notes.length && !options.length) continue;
        const wrap = make('div', undefined, 'ttu-help-wrap');
        const button = make('button', 'ⓘ', 'ttu-help-button');
        button.type = 'button';
        const caption = (field.querySelector('strong') || field.querySelector('span'))?.textContent.trim() || '설정';
        button.setAttribute('aria-label', `${caption} 설명`);
        button.setAttribute('aria-expanded', 'false');
        const copy = make('div', undefined, 'ttu-help-copy');
        copy.id = `ttu-${prefix}-help-${++serial}`;
        copy.hidden = true;
        button.setAttribute('aria-controls', copy.id);
        copy.append(...notes);
        for (const option of options) {
            const original = option.textContent;
            copy.append(make('p', original));
            option.title = original;
            option.textContent = original.split(' — ')[0];
        }
        // A sibling button must not toggle the setting's checkbox when opening help.
        field.before(wrap);
        wrap.append(field, button, copy);
        button.addEventListener('click', () => {
            copy.hidden = !copy.hidden;
            button.setAttribute('aria-expanded', String(!copy.hidden));
        });
    }
    for (const container of section.querySelectorAll(`.${prefix}-custom-injection,.${prefix}-card-link-box`)) {
        const notes = [...container.children].filter(node => ['SMALL', 'P'].includes(node.tagName)
            && !node.hasAttribute('data-source-status') && !node.id && node.textContent.trim());
        if (!notes.length) continue;
        const details = make('details', undefined, 'ttu-explanation');
        details.append(make('summary', '설명'), ...notes);
        container.append(details);
    }
    section.classList.add('ttu-compact-settings');
    arranged.add(section);
}

// The same DOM adapter is used in the preview and can run after arrangeSettings in ui.js.
// It never reads/writes extension settings or creates replacement form controls.
const mounted = new WeakMap();
const names = {
    '추가 프롬프트 · 킨크': ['prompt', '추가 프롬프트', '추가 프롬프트 · 킨크'],
    '장면 정보 수집': ['collection', '기록할 정보', '기록할 정보 선택'],
    '개입과 감지': ['detection', '개입·감지', '개입과 감지'],
    '전개 힌트 · CardInject': ['hints', '전개 힌트', '전개 힌트 · CardInject'],
    '반복 방지': ['repeat', '반복 방지', '반복 방지'],
    '진행 속도 · 슬로우번': ['pace', '슬로우번', '진행 속도 · 슬로우번'],
    '응답 길이 · 묘사': ['style', '응답 스타일', '응답 길이 · 묘사'],
    '전역 하드 리밋': ['limits', '전역 금지', '전역 하드 리밋'],
    '마무리 · 상태 보정': ['repair', '상태 보정', '마무리 · 상태 보정'],
    '문제 해결': ['diagnostics', '문제 해결', '문제 해결'],
};

function mountSettingsTabs(root, prefix) {
    const section = root?.querySelector(`#${prefix}-panel-settings`);
    if (!section) return null;
    if (mounted.has(section)) return mounted.get(section);
    const groups = [...section.children].filter(node => node.tagName === 'DETAILS');
    if (!groups.length) return null;
    const make = (tag, text, className) => {
        const node = section.ownerDocument.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (className) node.className = className;
        return node;
    };
    const shell = make('div', undefined, 'ttu-settings-browser');
    const rail = make('div', undefined, 'ttu-settings-rail');
    const nav = make('div', undefined, 'ttu-settings-tablist');
    nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-label', '설정 메뉴');
    nav.setAttribute('aria-orientation', 'horizontal');
    rail.append(nav); shell.append(rail);
    groups[0].before(shell);
    let selected = null;
    const entries = [];
    for (const [index, group] of groups.entries()) {
        const summary = group.querySelector('summary');
        const title = summary?.textContent.trim() || '설정';
        const [key, label, fullTitle] = group.id === `${prefix}-source-rules`
            ? ['sources', '수집 제외', '수집 제외·제한']
            : names[title] || [`group-${index}`, title, title];
        const tab = make('button', label, 'ttu-settings-tab');
        tab.type = 'button'; tab.id = `ttu-${prefix}-settings-tab-${key}`;
        tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', 'false');
        tab.tabIndex = -1;
        const panel = make('section', undefined, 'ttu-settings-page');
        panel.id = `ttu-${prefix}-settings-page-${key}`;
        panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', tab.id);
        panel.tabIndex = 0; panel.hidden = true;
        tab.setAttribute('aria-controls', panel.id);
        const header = make('div', undefined, 'ttu-settings-page-heading');
        header.append(make('h2', fullTitle));
        if (key === 'collection') header.append(make('small', '장소·시간·인물 중 기록할 정보를 골라요.'));
        if (key === 'sources') header.append(make('small', '태그로 감싼 내용의 수집을 제외하거나 제한해요.'));
        panel.append(header, group); shell.append(panel); nav.append(tab);
        if (summary) summary.hidden = true;
        group.classList.add('ttu-tabbed-group');
        const entry = { key, tab, panel, group }; entries.push(entry);
        tab.addEventListener('click', () => select(key, true));
        tab.addEventListener('keydown', event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const offset = event.key === 'ArrowRight' ? 1 : -1;
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1
                : (entries.indexOf(entry) + offset + entries.length) % entries.length;
            select(entries[next].key, true); entries[next].tab.focus();
        });
    }
    function select(key, reveal = false) {
        const current = entries.find(entry => entry.key === key);
        if (!current) return false;
        selected = key;
        for (const entry of entries) {
            const active = entry === current;
            entry.panel.hidden = !active;
            entry.tab.tabIndex = active ? 0 : -1;
            entry.tab.setAttribute('aria-selected', String(active));
            // Preserve existing details-toggle handlers, including lazy diagnostics.
            // Inactive diagnostics must stay closed so engine refreshes do no hidden work.
            if (entry.group.open !== active) entry.group.open = active;
        }
        if (reveal && current.tab.getClientRects?.().length) {
            current.tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
        return true;
    }
    section.classList.add('ttu-settings-with-tabs');
    select(entries[0].key);
    const controller = { select, get selected() { return selected; } };
    mounted.set(section, controller);
    return controller;
}

    const roots = new WeakMap();
    function mount(root, prefix, onDiagnostics = () => {}) {
        if (!root) return null;
        if (roots.has(root)) return roots.get(root);
        const settings = root.querySelector(`#${prefix}-panel-settings`);
        const diagnostic = root.querySelector(`#${prefix}-panel-diagnostics`);
        if (!settings || !diagnostic) return null;
        const problems = root.ownerDocument.createElement('details');
        problems.id = `${prefix}-settings-problems`;
        problems.className = 'ttu-problems';
        const summary = root.ownerDocument.createElement('summary');
        summary.textContent = '문제 해결';
        problems.append(summary, diagnostic);
        settings.append(problems);
        diagnostic.removeAttribute('role');
        diagnostic.removeAttribute('aria-labelledby');
        diagnostic.hidden = false;
        diagnostic.style.removeProperty('display');
        const oldTab = root.querySelector(`#${prefix}-tab-diagnostics`);
        if (oldTab) oldTab.hidden = true;
        problems.addEventListener('toggle', () => {
            if (problems.open) onDiagnostics();
        });
        arrangeSettings(root, prefix);
        const controller = mountSettingsTabs(root, prefix);
        roots.set(root, controller);
        return controller;
    }
    function diagnosticsVisible(root, prefix) {
        return Boolean(root?.querySelector(`#${prefix}-settings-problems`)?.open);
    }
    function selectDiagnostics(root) {
        return roots.get(root)?.select('diagnostics') ?? false;
    }
    return { mount, diagnosticsVisible, selectDiagnostics };
})();
