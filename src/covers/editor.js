import { BANDS, CHANNELS, EFFECTS, LIGHT, TOOLS, ZONES, emptyEdit, isStraight, straightLine } from '../editor/edit.ts';
import { LOOKS } from '../editor/looks.ts';
import { BAND_COLORS, CHANNEL_COLORS, CHANNEL_LABELS, CURVE_PRESETS, RAINBOW, iconOf } from '../editor/presets.ts';
import { PhotoRenderer } from '../editor/renderer.ts';
import { clamp, press } from '../lib/dom.js';
import { createCurve } from './curve.js';

const THUMB = 104;
const MAX_SIDE = 1600;
const MIXES = [['hue', 'Hue', 'Hue'], ['saturation', 'Sat', 'Saturation'], ['lightness', 'Light', 'Lightness']];
const TONES = [['hue', 'Hue', 'Hue'], ['strength', 'Strength', 'Strength']];

const title = name => name[0].toUpperCase() + name.slice(1);
const icon = name => `<svg class="icon" aria-hidden="true"><use href="/icons.svg#${name}"></use></svg>`;
const swatch = color => `<i class="swatch" style="background: ${color}"></i>`;

/** Обложка редактора — он сам в уменьшенном виде: те же разделы, та же шкала и та же обработка снимка. */
export function mountEditor(cover) {
    const $ = selector => cover.querySelector(selector);
    const photo = $('.editor__photo');
    const image = photo.querySelector('img');
    const canvas = document.createElement('canvas');
    const engine = new PhotoRenderer(canvas, () => draw());
    canvas.role = 'img';
    canvas.ariaLabel = image.alt;

    const track = $('.scale__track');
    const range = track.querySelector('input');
    const [name, output, resetButton] = [$('[data-name]'), $('[data-value]'), $('[data-reset]')];
    const [scale, presets, hint] = [track, $('[data-presets]'), $('[data-hint]')];
    const row = $('[data-tools]');
    const tabs = [...cover.querySelectorAll('[data-tab]')];
    const curveBox = $('.curve');

    let edit = emptyEdit();
    let past = [];
    let future = [];
    let tag = null;
    let plain = false;
    let point = null;
    const chosen = { tab: 'adjust', adjust: 'brightness', effects: 'structure', curves: 'rgb', colour: 'orange', toning: 'shadows', mix: 'saturation', tone: 'hue' };

    /* Правки и отмена: пока тянут одну шкалу, это один шаг */

    const change = (next, nextTag = null) => {
        if (nextTag === null || nextTag !== tag) past.push(edit);
        future = [];
        tag = nextTag;
        edit = next;
        update();
    };
    const seal = () => (tag = null);
    const step = (from, to) => {
        if (!from.length) return;
        to.push(edit);
        edit = from.pop();
        point = null;
        seal();
        update();
    };

    /** Что сейчас меняет шкала. */
    const control = () => {
        const { tab } = chosen;
        if (tab === 'adjust' || tab === 'effects') {
            const key = chosen[tab];
            const { label, min } = TOOLS.find(tool => tool.key === key);
            return { label, value: edit.adjust[key], min, max: 100, rest: 0, set: value => change({ ...edit, adjust: { ...edit.adjust, [key]: value } }, key) };
        }
        if (tab === 'looks' && edit.look) {
            return { label: 'Strength', value: edit.strength, min: 0, max: 100, rest: 100, set: strength => change({ ...edit, strength }, 'strength') };
        }
        if (tab === 'colour') {
            const { colour: band, mix } = chosen;
            return {
                label: `${title(band)} ${mix}`, params: MIXES, param: 'mix', value: edit.mixer[band][mix], min: -100, max: 100, rest: 0,
                set: value => change({ ...edit, mixer: { ...edit.mixer, [band]: { ...edit.mixer[band], [mix]: value } } }, `${band}-${mix}`),
            };
        }
        if (tab === 'toning') {
            const { toning: zone, tone } = chosen;
            const now = edit.tones[zone];
            // Оттенок без силы не виден, поэтому первая же правка оттенка её включает.
            const part = value => (tone === 'hue' ? { hue: value, strength: now.strength || 40 } : { strength: value });
            return {
                label: `${title(zone)} ${tone}`, params: TONES, param: 'tone', value: now[tone], min: 0, max: tone === 'hue' ? 360 : 100,
                rest: tone === 'hue' ? now.hue : 0, unit: tone === 'hue' ? '°' : '', rainbow: tone === 'hue',
                set: value => change({ ...edit, tones: { ...edit.tones, [zone]: { ...now, ...part(value) } } }, `${zone}-${tone}`),
            };
        }
        return null;
    };

    /** Инструменты раздела: подпись, картинка и отметка, что инструмент уже что-то меняет. */
    const LISTS = {
        looks: () => [
            { id: '', label: 'None', art: '<canvas class="look"></canvas>', on: !edit.look },
            ...LOOKS.map(({ id, label }) => ({ id, label, art: '<canvas class="look"></canvas>', on: edit.look === id })),
        ],
        adjust: () => LIGHT.map(({ key, label }) => ({ id: key, label, art: icon(iconOf(key)), changed: edit.adjust[key] !== 0 })),
        effects: () => EFFECTS.map(({ key, label }) => ({ id: key, label, art: icon(iconOf(key)), changed: edit.adjust[key] !== 0 })),
        curves: () => CHANNELS.map(id => ({ id, label: CHANNEL_LABELS[id], art: swatch(CHANNEL_COLORS[id]), changed: !isStraight(edit.curves[id]) })),
        colour: () => BANDS.map(id => ({ id, label: title(id), art: swatch(BAND_COLORS[id]), changed: Object.values(edit.mixer[id]).some(Boolean) })),
        toning: () =>
            ZONES.map((id, i) => {
                const { hue, strength } = edit.tones[id];
                return { id, label: title(id), art: swatch(`oklch(${0.42 + i * 0.22} ${(strength / 100) * 0.17} ${hue})`), changed: strength > 0 };
            }),
    };

    /* Отрисовка */

    let frame = 0;
    const draw = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
            const need = Math.max(photo.offsetWidth / engine.width, photo.offsetHeight / engine.height) * Math.min(devicePixelRatio, 2);
            const side = Math.max(engine.width, engine.height);
            const ratio = Math.min(need, Math.max(1, 1200 / side), MAX_SIDE / side);
            engine.render(edit, LOOKS.find(({ id }) => id === edit.look), { width: Math.round(engine.width * ratio), height: Math.round(engine.height * ratio), plain });
        });
    };

    let binsTimer = 0;
    const renderCurve = createCurve(curveBox, {
        onChange: points => change({ ...edit, curves: { ...edit.curves, [chosen.curves]: points } }, `curve-${chosen.curves}`),
        onChoose: index => {
            point = index;
            update();
        },
        onSeal: seal,
    });
    const updateBins = () => {
        clearTimeout(binsTimer);
        binsTimer = setTimeout(() => {
            const before = { ...edit, curves: emptyEdit().curves };
            renderCurve({ bins: engine.histogram(before, LOOKS.find(({ id }) => id === edit.look), engine.width / engine.height) });
        }, 60);
    };

    let thumbs = 0;
    const drawThumbs = () => {
        const side = Math.min(engine.width, engine.height);
        const [w, h] = [side / engine.width, side / engine.height];
        const empty = emptyEdit();
        const square = { ...empty, frame: { ...empty.frame, crop: { x: (1 - w) / 2, y: (1 - h) / 2, w, h } } };
        const queue = [...row.querySelectorAll('.look')].map((art, i) => [art, LOOKS[i - 1]]);
        cancelAnimationFrame(thumbs);
        // По одной за кадр, чтобы раздел открывался сразу.
        const next = () => {
            const [art, look] = queue.shift();
            art.width = art.height = THUMB;
            art.getContext('2d').putImageData(engine.thumbnail(square, look, THUMB, THUMB), 0, 0);
            if (queue.length) thumbs = requestAnimationFrame(next);
        };
        thumbs = requestAnimationFrame(next);
    };

    const updateStrip = () => {
        const now = control();
        const curves = chosen.tab === 'curves';
        scale.hidden = !now;
        presets.hidden = !curves;
        hint.hidden = Boolean(now) || curves;
        name.parentElement.hidden = !hint.hidden;
        if (curves) {
            const points = edit.curves[chosen.curves];
            name.textContent = CHANNEL_LABELS[chosen.curves];
            output.textContent = points[point] ? points[point].map(value => Math.round(value * 255)).join(' → ') : 'Tap the line';
            resetButton.hidden = isStraight(points);
        }
        if (!now) return;
        const part = value => (value - now.min) / (now.max - now.min);
        if (now.params) {
            if (!name.querySelector(`[data-param="${now.param}"]`)) {
                name.innerHTML = now.params.map(([id, label, full]) => `<button type="button" data-param="${now.param}" value="${id}" aria-label="${full}">${label}</button>`).join('');
            }
            press([...name.children], [...name.children].find(({ value }) => value === chosen[now.param]));
        } else name.textContent = now.label;
        output.textContent = `${now.min < 0 && now.value > 0 ? '+' : ''}${now.value}${now.unit ?? ''}`;
        resetButton.hidden = now.value === now.rest;
        Object.assign(range, { min: now.min, max: now.max, value: now.value, ariaLabel: now.label });
        track.style.setProperty('--p', part(now.value));
        track.style.setProperty('--from', part(now.min < 0 ? 0 : now.min));
        track.style.background = now.rainbow ? RAINBOW : '';
        track.classList.toggle('scale__track--paint', Boolean(now.rainbow));
    };

    const updateTools = () => {
        const list = LISTS[chosen.tab]();
        if (row.dataset.tools !== chosen.tab) {
            row.dataset.tools = chosen.tab;
            row.innerHTML = list.map(({ id, label, art }) => `<button type="button" value="${id}"><span class="tool__art">${art}</span>${label}</button>`).join('');
            row.scrollLeft = 0;
            if (chosen.tab === 'looks') drawThumbs();
        }
        list.forEach(({ id, art, changed, on }, i) => {
            const button = row.children[i];
            button.ariaPressed = String(on ?? id === chosen[chosen.tab]);
            button.firstChild.classList.toggle('is-changed', Boolean(changed));
            if (chosen.tab === 'toning') button.firstChild.innerHTML = art;
        });
    };

    const update = () => {
        updateStrip();
        updateTools();
        for (const tab of tabs) tab.classList.toggle('is-changed', LISTS[tab.dataset.tab]().some(({ id, on, changed }) => changed || (on && id)));
        $('[data-undo]').disabled = !past.length;
        $('[data-redo]').disabled = !future.length;
        $('[data-compare]').disabled = !past.length;
        const curves = chosen.tab === 'curves';
        curveBox.toggleAttribute('hidden', !curves);
        if (curves) {
            const size = Math.floor(Math.min(photo.offsetWidth - 44, photo.offsetHeight - 82));
            curveBox.style.width = curveBox.style.height = `${size}px`;
            renderCurve({ size, channel: chosen.curves, points: edit.curves[chosen.curves], chosen: point });
            updateBins();
        }
        draw();
    };

    /* Управление */

    const reveal = (list, button) => list.scrollTo({ left: button.offsetLeft - (list.clientWidth - button.offsetWidth) / 2, behavior: 'smooth' });
    for (const tab of tabs) {
        tab.addEventListener('click', () => {
            chosen.tab = tab.dataset.tab;
            point = null;
            seal();
            press(tabs, tab);
            reveal(tab.parentElement, tab);
            update();
        });
    }
    row.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        seal();
        if (chosen.tab === 'looks') change({ ...edit, look: button.value || null, strength: 100 });
        else {
            chosen[chosen.tab] = button.value;
            point = null;
            update();
        }
        reveal(row, button);
    });
    name.addEventListener('click', event => {
        const { param } = event.target.dataset;
        if (!param) return;
        chosen[param] = event.target.value;
        seal();
        update();
    });
    range.addEventListener('input', () => control().set(Number(range.value)));
    for (const type of ['pointerup', 'keyup', 'blur']) range.addEventListener(type, seal);
    resetButton.addEventListener('click', () => {
        seal();
        point = null;
        if (chosen.tab === 'curves') change({ ...edit, curves: { ...edit.curves, [chosen.curves]: straightLine() } });
        else control().set(control().rest);
        seal();
    });
    presets.innerHTML = CURVE_PRESETS.map(([label]) => `<button type="button">${label}</button>`).join('');
    presets.addEventListener('click', event => {
        const preset = CURVE_PRESETS.find(([label]) => label === event.target.textContent);
        if (!preset) return;
        point = null;
        change({ ...edit, curves: { ...edit.curves, [chosen.curves]: preset[1] } });
    });
    for (const list of [row, presets, tabs[0].parentElement]) dragToScroll(list);

    $('[data-undo]').addEventListener('click', () => step(past, future));
    $('[data-redo]').addEventListener('click', () => step(future, past));
    const compare = $('[data-compare]');
    const showPlain = value => {
        plain = value;
        draw();
    };
    compare.addEventListener('pointerdown', event => {
        compare.setPointerCapture(event.pointerId);
        showPlain(true);
    });
    compare.addEventListener('keydown', event => event.key === ' ' && showPlain(true));
    for (const type of ['pointerup', 'pointercancel', 'keyup', 'blur']) compare.addEventListener(type, () => showPlain(false));
    compare.addEventListener('contextmenu', event => event.preventDefault());

    let drag = null;
    photo.addEventListener('pointerdown', event => {
        const now = control();
        if (!now) return;
        photo.setPointerCapture(event.pointerId);
        drag = { x: event.clientX, value: now.value };
    });
    photo.addEventListener('pointermove', event => {
        if (!drag) return;
        const now = control();
        const value = drag.value + ((event.clientX - drag.x) / photo.offsetWidth) * (now.max - now.min) * 1.1;
        now.set(Math.round(clamp(value, now.min, now.max)));
    });
    const release = () => {
        drag = null;
        seal();
    };
    photo.addEventListener('pointerup', release);
    photo.addEventListener('pointercancel', release);

    /* Снимок. Он не уходит с устройства: браузер открывает его сам. */

    const show = picture => {
        engine.setPicture(picture);
        edit = emptyEdit();
        past = [];
        future = [];
        point = null;
        delete row.dataset.tools;
        update();
    };
    $('input[type="file"]').addEventListener('change', async event => {
        const [file] = event.target.files;
        event.target.value = '';
        if (!file) return;
        const label = $('.editor__open span');
        try {
            show(await createImageBitmap(file, { imageOrientation: 'from-image' }));
            canvas.ariaLabel = 'Your photo';
        } catch {
            label.textContent = 'This file won’t open';
            setTimeout(() => (label.textContent = 'Use your photo'), 2500);
        }
    });
    new ResizeObserver(() => engine.source && update()).observe(photo);
    image.loading = 'eager';
    return image.decode().then(() => {
        show(image);
        image.replaceWith(canvas);
    });
}

/** На странице колесо листает саму страницу, поэтому ряд тянут мышью. Пальцем он листается и так. */
function dragToScroll(list) {
    let from = null;
    let moved = false;
    list.addEventListener('pointerdown', event => {
        moved = false;
        if (event.pointerType === 'mouse') from = { x: event.clientX, left: list.scrollLeft };
    });
    addEventListener('pointermove', event => {
        if (!from) return;
        moved ||= Math.abs(event.clientX - from.x) > 5;
        if (moved) list.scrollLeft = from.left - (event.clientX - from.x);
    });
    addEventListener('pointerup', () => (from = null));
    list.addEventListener(
        'click',
        event => {
            if (moved) event.stopPropagation();
        },
        true,
    );
}
