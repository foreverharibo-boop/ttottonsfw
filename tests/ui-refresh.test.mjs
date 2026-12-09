import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');
const nsfw = source.includes("const MODULE_NAME = 'ttotto-nsfw'");
const prefix = nsfw ? 'tns' : 'tsf';
function runtime() {
    const nodes = new Map();
    const makeNode = () => ({ value: '', textContent: '', hidden: false, checked: false,
        dataset: {}, children: [], style: { setProperty() {}, removeProperty() {} },
        append(...items) { this.children.push(...items); }, replaceChildren() { this.children = []; },
        listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; },
        querySelector() { return null; }, classList: { toggle() {} } });
    const node = id => {
        if (!nodes.has(id)) nodes.set(id, makeNode());
        return nodes.get(id);
    };
    const settings = { enabled: true, adultConfirmed: true, armMode: 'manual', diagnosticsEnabled: false };
    const context = { extensionSettings: { [nsfw ? 'ttotto-nsfw' : 'ttotto-sfw']: settings },
        characterId: 0, characters: [{ avatar: 'a.png', name: 'A' }],
        chatMetadata: {}, chat: [], saveSettingsDebounced() {}, saveMetadataDebounced() {} };
    context.extensionSettings.cardinject = { perChar: { 'a.png': { categories: [
        { key: 'traits', name: 'Traits', content: 'A patient character.', enabled: false },
    ] } } };
    const calls = { scene: 0, stage: 0, report: 0, preview: 0 };
    const env = { calls, SillyTavern: { getContext: () => context }, URL, structuredClone, AbortController,
        document: { getElementById: node, createElement: makeNode, querySelectorAll: () => [] }, window: {},
        console: { ...console, error: (...args) => assert.fail(args.join(' ')) },
        setTimeout() { return 1; }, clearTimeout() {} };
    vm.createContext(env);
    const script = source.slice(0, source.indexOf('const bootContext = getContext();'))
        .replaceAll('export function ', 'function ').replace('import.meta.url', "'file:///extension/index.js'");
    vm.runInContext(script + `
        getSettings(); getChatMeta(); uiReady = true;
        syncDiagnosticFetch = () => {};
        renderStatePanel = () => { calls.scene++; };
        renderSlowBurnPanel = () => { calls.stage++; };
        diagnosticReport = () => { calls.report++; return 'report'; };
        buildInjection = () => { calls.preview++; return 'preview'; };
        refreshPromptSize = () => {};
        globalThis.api = { updateUi, updateSlowBurnUi, renderDiagnostics, diagnosticRecord,
            bindUi, getChatMeta, scheduleAutoRefine, setTab,
            show(open, tab = 'state') { popupOpen = open; activeUiTab = tab; } };
    `, env);
    node(`${prefix}-card-link-box`).hidden = true;
    for (const suffix of ['', '-reply', '-next']) node(`${prefix}-card-link${suffix}`).type = 'checkbox';
    return { api: env.api, calls, settings, node, env, context };
}

test('closed settings do no scene rendering, diagnostics or preview work', () => {
    const r = runtime(); r.api.show(false, 'diagnostics'); r.settings.diagnosticsEnabled = true;
    r.api.updateUi(); r.api.updateSlowBurnUi(); r.api.renderDiagnostics();
    assert.deepEqual(r.calls, { scene: 0, stage: 0, report: 0, preview: 0 });
});

test('diagnostic payloads stay lazy while off and recording does not render a hidden tab', () => {
    const r = runtime(); let computed = 0;
    r.api.diagnosticRecord('test', () => { computed++; return { message: 1 }; });
    assert.equal(computed, 0);
    r.api.scheduleAutoRefine();
    r.api.show(true, 'diagnostics'); r.api.renderDiagnostics();
    assert.equal(r.calls.report, 0);
    r.settings.diagnosticsEnabled = true; r.api.show(true, 'state');
    r.api.diagnosticRecord('test', () => { computed++; return { message: 1 }; });
    assert.equal(computed, 1); assert.equal(r.calls.report, 0);
    r.api.show(true, 'diagnostics'); r.api.renderDiagnostics();
    assert.equal(r.calls.report, 1);
});

test('bound previous/next buttons change pacing without rebuilding state lists', () => {
    const r = runtime(); r.api.bindUi(); r.api.show(true);
    r.api.getChatMeta().slowBurnStageOverride = 3;
    r.node(`${prefix}-prompt-preview`).hidden = true;
    r.node(`${prefix}-slow-burn-next`).listeners.click();
    assert.equal(r.api.getChatMeta().slowBurnStageOverride, 4);
    r.node(`${prefix}-slow-burn-prev`).listeners.click();
    assert.equal(r.api.getChatMeta().slowBurnStageOverride, 3);
    assert.equal(r.calls.stage, 2); assert.equal(r.calls.scene, 0);
    assert.equal(r.calls.preview, 0); assert.equal(r.calls.report, 0);
    r.node(`${prefix}-prompt-preview`).hidden = false;
    r.api.updateSlowBurnUi();
    assert.equal(r.calls.preview, 1);
});


test('CardInject checkbox immediately opens and closes its settings without rendering the state tab', () => {
    const r = runtime(); r.api.bindUi(); r.api.show(true, 'settings');
    r.api.updateUi();
    assert.equal(r.node(`${prefix}-card-link-box`).hidden, true);
    const toggle = r.node(`${prefix}-card-link`);
    toggle.checked = true; toggle.listeners.change();
    assert.equal(r.settings.cardLinkEnabled, true);
    assert.equal(r.node(`${prefix}-card-link-box`).hidden, false);
    assert.equal(r.node(`${prefix}-card-link-list`).children.length, 1);
    assert.equal(r.node(`${prefix}-card-link-reply`).checked, true);
    assert.equal(r.node(`${prefix}-card-link-next`).checked, true);
    const category = r.node(`${prefix}-card-link-list`).children[0].children[1];
    category.checked = true; category.listeners.change();
    assert.equal(r.settings.cardLinkSelected['a.png'][0], 'traits');
    assert.match(r.node(`${prefix}-card-link-note`).textContent, /고른 1개/);
    toggle.checked = false; toggle.listeners.change();
    assert.equal(r.node(`${prefix}-card-link-box`).hidden, true);
    assert.equal(r.calls.scene + r.calls.stage + r.calls.preview, 0);
});

test('opening settings restores CardInject choices and refreshes empty-data guidance', () => {
    const r = runtime(); r.settings.cardLinkEnabled = true;
    r.settings.cardLinkSelected = { 'a.png': ['traits'] };
    r.settings.cardLinkUseReply = false;
    r.api.show(true); r.api.setTab('settings'); r.api.updateUi();
    assert.equal(r.node(`${prefix}-card-link`).checked, true);
    assert.equal(r.node(`${prefix}-card-link-box`).hidden, false);
    assert.equal(r.node(`${prefix}-card-link-reply`).checked, false);
    assert.equal(r.node(`${prefix}-card-link-list`).children[0].children[1].checked, true);
    r.context.extensionSettings.cardinject.perChar = {};
    r.api.updateUi();
    assert.equal(r.node(`${prefix}-card-link-list`).children.length, 0);
    assert.match(r.node(`${prefix}-card-link-note`).textContent, /카테고리가 없어요/);
    delete r.context.extensionSettings.cardinject;
    r.api.updateUi();
    assert.match(r.node(`${prefix}-card-link-note`).textContent, /데이터를 찾지 못했어요/);
    assert.equal(r.calls.scene + r.calls.stage + r.calls.preview, 0);
});


test('settings diagnostics generate reports only while the problem-solving page is visible', () => {
    const r = runtime();
    let open = false;
    r.node(`ttotto-${nsfw ? 'nsfw' : 'sfw'}-settings`).querySelector = () => ({get open() {return open;}});
    r.settings.diagnosticsEnabled = true;
    r.api.show(true, 'settings'); r.api.renderDiagnostics(); assert.equal(r.calls.report, 0);
    open = true; r.api.renderDiagnostics(); assert.equal(r.calls.report, 1);
    r.api.show(true, 'state'); r.api.renderDiagnostics(); assert.equal(r.calls.report, 1);
    r.api.show(false, 'settings'); r.api.renderDiagnostics(); assert.equal(r.calls.report, 1);
});
