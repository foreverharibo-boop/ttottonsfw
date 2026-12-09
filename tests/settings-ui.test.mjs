import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers/layout-dom.mjs';
const source = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');
const helper = fs.readFileSync(new URL('../settings-ui.js', import.meta.url), 'utf8');
const kind = source.includes("const MODULE_NAME = 'ttotto-nsfw'") ? 'nsfw' : 'sfw';
const prefix = kind === 'sfw' ? 'tsf' : 'tns';
function setup() {
    const root = fixture(kind);
    const api = vm.runInNewContext(helper + '\nstandaloneSettingsUi;');
    return { root, api, section: root.querySelector(`#${prefix}-panel-settings`) };
}
test('all original settings keep values, constraints and bindings across every settings tab', () => {
    const {root, api, section} = setup();
    const controls = section.querySelectorAll('input,select,textarea,button');
    const metadata = new Map(controls.map((node, i) => {
        node.value = 'saved-' + i; node.checked = i % 2 === 0; node.disabled = i % 3 === 0;
        return [node, {attrs: {...node.attrs}, value: node.value, checked: node.checked, disabled: node.disabled}];
    }));
    const optionValues = section.querySelectorAll('option').map(n => n.getAttribute('value'));
    const notes = section.querySelectorAll('small');
    const state = root.querySelector(`#${prefix}-panel-state`).childNodes.slice();
    const checkbox = root.querySelector(`#${prefix}-chat-enabled`);
    let changes = 0; checkbox.addEventListener('change', () => changes++);
    let reports = 0;
    const controller = api.mount(root, prefix, () => reports++);
    const tabs = section.querySelectorAll('.ttu-settings-tab');
    const pages = section.querySelectorAll('.ttu-settings-page');
    assert.equal(tabs.length, kind === 'sfw' ? 8 : 10);
    for (const [i, tab] of tabs.entries()) {
        tab.click();
        assert.equal(pages.filter(p => !p.hidden).length, 1);
        assert.equal(pages[i].hidden, false);
        assert.equal(tab.getAttribute('aria-controls'), pages[i].id);
        assert.equal(tabs.filter(t => t.getAttribute('aria-selected') === 'true').length, 1);
        assert.equal(api.mount(root, prefix), controller);
    }
    assert.equal(reports, 1);
    assert.equal(api.diagnosticsVisible(root, prefix), true);
    tabs[0].click(); assert.equal(api.diagnosticsVisible(root, prefix), false);
    for (const [node, meta] of metadata) {
        assert.ok(section.querySelectorAll('input,select,textarea,button').includes(node), node.id);
        assert.deepEqual({attrs: node.attrs, value: node.value, checked: node.checked, disabled: node.disabled}, meta);
    }
    // Values are compared by their original option nodes, since grouping changes DOM order.
    assert.deepEqual(section.querySelectorAll('option').map(n => n.getAttribute('value')).sort(), optionValues.sort());
    for (const note of notes) assert.ok(section.querySelectorAll('small').includes(note));
    assert.deepEqual(root.querySelector(`#${prefix}-panel-state`).childNodes, state);
    checkbox.fire('change'); assert.equal(changes, 1);
    const help = checkbox.closest('.ttu-help-wrap');
    help.querySelector('button').click();
    assert.equal(help.querySelector('.ttu-help-copy').hidden, false);
    assert.equal(changes, 1);
    controller.select('pace');
    const current = tabs.find(t => t.getAttribute('aria-selected') === 'true');
    current.fire('keydown', {key:'End'});
    assert.equal(tabs.at(-1).getAttribute('aria-selected'), 'true');
    tabs.at(-1).fire('keydown', {key:'ArrowRight'});
    assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
    assert.equal(section.querySelectorAll('.ttu-settings-tablist').length, 1);
    const card = root.querySelector(`#${prefix}-card-link-box`);
    assert.equal(card.hidden, true); card.hidden = false;
    controller.select('hints');
    assert.equal(card.closest('.ttu-settings-page').hidden, false);
    assert.equal(card.hidden, false);
    if (kind === 'nsfw') {
        controller.select('prompt');
        for (const suffix of ['custom-character','custom-prompt-scope','custom-prompt','custom-kinks-scope','custom-kinks']) {
            assert.equal(root.querySelector(`#${prefix}-${suffix}`).closest('.ttu-settings-page').hidden, false);
        }
    }
});
test('diagnostics remain accessible after switching the original main tabs and reopening', () => {
    const {root, api, section} = setup();
    const controller = api.mount(root, prefix);
    for (const button of root.querySelectorAll(`[data-${prefix}-tab]`)) {
        button.dataset[`${prefix}Tab`] = button.getAttribute(`data-${prefix}-tab`);
    }
    const document = {
        getElementById: id => id === root.id ? root : root.querySelector('#' + id),
        querySelectorAll: () => root.querySelectorAll(`[data-${prefix}-tab]`),
    };
    const start = source.indexOf('function setTab(tab) {');
    const end = source.indexOf('\nfunction populateProfiles()', start);
    const env = {document, standaloneSettingsUi: api, element: id => document.getElementById(id)};
    vm.runInNewContext('let activeUiTab;\n' + source.slice(start, end) + '\nglobalThis.setTab = setTab;', env);
    env.setTab('settings'); controller.select('diagnostics');
    const diagnostic = root.querySelector(`#${prefix}-panel-diagnostics`);
    assert.equal(section.hidden, false); assert.equal(diagnostic.hidden, false);
    env.setTab('state'); assert.equal(section.hidden, true);
    env.setTab('settings'); assert.equal(section.hidden, false);
    assert.equal(controller.selected, 'diagnostics'); assert.equal(diagnostic.hidden, false);
    controller.select('pace'); env.setTab('diagnostics');
    assert.equal(section.hidden, false); assert.equal(controller.selected, 'diagnostics');
});
test('shipped script and stylesheet contain their tested settings helpers exactly', () => {
    assert.equal(source.split('// BEGIN settings-ui.js\n')[1].split('\n// END settings-ui.js')[0], helper);
    const css = fs.readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    const layout = fs.readFileSync(new URL('../settings-ui.css', import.meta.url), 'utf8');
    assert.equal(css.split('/* BEGIN settings-ui.css */\n')[1].split('\n/* END settings-ui.css */')[0], layout);
});
