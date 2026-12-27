import { curveThrough } from '../editor/curves.ts';
import { CHANNEL_COLORS, hills } from '../editor/presets.ts';
import { clamp } from '../lib/dom.js';

const GAP = 0.02; // точки не слипаются
const REACH = 24; // насколько мимо точки можно попасть, px
const THROW = 36; // оттащили точку за край настолько — она удаляется, px
const MAX_POINTS = 12;
const ARROWS = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, 0.01], ArrowDown: [0, -0.01] };

/** Кривая поверх снимка с тем же управлением, что в редакторе. */
export function createCurve(svg, { onChange, onSeal, onChoose }) {
    let state = { size: 1, channel: 'rgb', points: [], bins: null, chosen: null };
    let drag = null;

    const render = next => {
        state = { ...state, ...next };
        const { size, channel, points, bins, chosen } = state;
        const color = CHANNEL_COLORS[channel];
        const curve = curveThrough(points);
        const line = Array.from({ length: 101 }, (_, i) => `${i ? 'L' : 'M'}${(i / 100) * size},${(1 - curve(i / 100)) * size}`).join('');
        const shown = channel === 'rgb' ? ['red', 'green', 'blue'] : [channel];
        const hill = name => `<path class="curve__hill" fill="${CHANNEL_COLORS[name]}" d="${hills(bins[['red', 'green', 'blue', 'luma'].indexOf(name)], size)}"/>`;
        const grid = [1, 2, 3].map(i => `M${(size * i) / 4},0V${size}M0,${(size * i) / 4}H${size}`).join('');
        const focused = svg.contains(document.activeElement);
        svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
        svg.innerHTML = `${bins ? shown.map(hill).join('') : ''}
            <path class="curve__grid" d="${grid}M0,${size}L${size},0"/>
            <path class="curve__shade" d="${line}"/><path class="curve__line" stroke="${color}" d="${line}"/>
            ${points
                .map(([x, y], i) => {
                    const place = `cx="${x * size}" cy="${(1 - y) * size}" r="${i === chosen ? 9 : 7}" fill="${i === chosen ? color : '#121212'}" stroke="${color}"`;
                    const [from, to] = [Math.round(x * 255), Math.round(y * 255)];
                    return `<circle class="curve__point" ${place} tabindex="0" role="slider" aria-label="Curve point ${i + 1}" aria-valuemin="0" aria-valuemax="255" aria-valuenow="${to}" aria-valuetext="input ${from}, output ${to}"/>`;
                })
                .join('')}`;
        if (focused && chosen !== null) focus();
    };
    const focus = () => svg.querySelectorAll('circle')[state.chosen]?.focus({ preventScroll: true });
    const choose = chosen => {
        if (chosen !== state.chosen) onChoose(chosen);
    };
    const at = event => {
        const box = svg.getBoundingClientRect();
        return [(event.clientX - box.left) / box.width, 1 - (event.clientY - box.top) / box.height];
    };
    const move = (points, index, x, y) => {
        const min = index ? points[index - 1][0] + GAP : 0;
        const max = index < points.length - 1 ? points[index + 1][0] - GAP : 1;
        return points.with(index, [clamp(x, min, max), clamp(y, 0, 1)]);
    };
    const inner = (points, index) => index > 0 && index < points.length - 1;

    svg.addEventListener('pointerdown', event => {
        event.stopPropagation();
        svg.setPointerCapture(event.pointerId);
        const [x, y] = at(event);
        let { points } = state;
        const far = points.map(([px, py]) => Math.hypot(px - x, py - y) * state.size);
        let index = far.indexOf(Math.min(...far));
        if (far[index] > REACH) {
            index = points.findIndex(([px]) => px > x);
            const free = index > 0 && x - points[index - 1][0] > GAP && points[index][0] - x > GAP;
            if (!free || points.length >= MAX_POINTS) return;
            // Новая точка встаёт на линию, поэтому касание само по себе ничего не портит.
            points = points.toSpliced(index, 0, [x, curveThrough(points)(x)]);
            onChange(points);
        }
        drag = { index, dx: points[index][0] - x, dy: points[index][1] - y, points };
        choose(index);
    });
    svg.addEventListener('pointermove', event => {
        if (!drag) return;
        const [x, y] = at(event);
        const out = THROW / state.size;
        const thrown = inner(drag.points, drag.index) && (x < -out || x > 1 + out || y < -out || y > 1 + out);
        onChange(thrown ? drag.points.toSpliced(drag.index, 1) : move(drag.points, drag.index, x + drag.dx, y + drag.dy));
        choose(thrown ? null : drag.index);
    });
    const release = () => {
        if (!drag) return;
        drag = null;
        focus();
        onSeal();
    };
    svg.addEventListener('pointerup', release);
    svg.addEventListener('pointercancel', release);

    const remove = index => {
        if (!inner(state.points, index)) return;
        onChange(state.points.toSpliced(index, 1));
        choose(null);
        onSeal();
    };
    const indexOf = event => [...svg.querySelectorAll('circle')].indexOf(event.target);
    svg.addEventListener('dblclick', event => remove(indexOf(event)));
    svg.addEventListener('focusin', event => choose(indexOf(event)));
    svg.addEventListener('keydown', event => {
        const index = indexOf(event);
        if (index < 0) return;
        if (event.key === 'Delete' || event.key === 'Backspace') remove(index);
        else if (ARROWS[event.key]) {
            const [x, y] = state.points[index];
            onChange(move(state.points, index, x + ARROWS[event.key][0], y + ARROWS[event.key][1]));
        } else return;
        event.preventDefault();
    });
    svg.addEventListener('keyup', onSeal);

    return render;
}
