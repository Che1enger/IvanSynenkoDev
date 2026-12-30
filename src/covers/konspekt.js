import { clamp, prefersReducedMotion, press } from '../lib/dom.js';

/** Где в mind map стоят темы: край листа по каждой оси. Четвёртая тема — итог. */
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const EDGE = 0.045; // отступ тем от края листа, доля его ширины и высоты
const BEND = 40; // уже этого линии вбок не изогнуться, px
const STEP = 12; // сдвиг темы стрелкой, px

/** Обложка Konspekt: один и тот же текст встаёт по Корнеллу, планом или в mind map. На листе можно писать, а темы в mind map — таскать. */
export function mountKonspekt(cover) {
    const sheet = cover.querySelector('[data-sheet]');
    const lines = cover.querySelector('[data-lines]');
    const title = sheet.querySelector('[data-title]');
    const cues = [...sheet.querySelectorAll('[data-cue]')];
    const notes = [...sheet.querySelectorAll('[data-note]')];
    const parts = [title, ...cues, ...notes];
    const switcher = cover.querySelector('.segmented');
    const buttons = [...cover.querySelectorAll('[data-method]')];
    /** Место темы от 0 до 1 по каждой оси, чтобы на другой ширине листа всё осталось на своих местах. */
    const spots = CORNERS.map(([x, y]) => ({ x: (x + 1) / 2, y: (y + 1) / 2 }));
    const paths = cues.map((cue, i) => {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.style.stroke = `var(--topic-${i + 1})`;
        path.setAttribute('pathLength', 1);
        return path;
    });
    lines.append(...paths);

    const isMap = () => sheet.dataset.sheet === 'map';
    const center = part => ({ x: part.offsetLeft + part.offsetWidth / 2, y: part.offsetTop + part.offsetHeight / 2 });

    /** Откуда и докуда может ездить тема. Место под заметку оставлено и сверху, и снизу. */
    const room = i => {
        const [cue, note] = [cues[i], notes[i]];
        const { clientWidth, clientHeight } = sheet;
        const width = Math.max(cue.offsetWidth, note.offsetWidth);
        const top = clientHeight * EDGE + note.offsetHeight;
        return {
            left: clientWidth * EDGE + (width - cue.offsetWidth) / 2,
            top,
            width: clientWidth * (1 - 2 * EDGE) - width,
            height: clientHeight - 2 * top - cue.offsetHeight,
        };
    };

    /** Ставит темы на места и ведёт к ним линии. Линия выходит с той стороны заголовка, где стоит тема, а заметка — с другой стороны от линии. */
    function place() {
        if (!isMap()) return;
        const middle = center(title);
        cues.forEach((cue, i) => {
            const note = notes[i];
            const { left, top, width, height } = room(i);
            const x = left + width * spots[i].x;
            const y = top + height * spots[i].y;
            const above = y + cue.offsetHeight / 2 < middle.y;
            cue.style.left = `${x}px`;
            cue.style.top = `${y}px`;
            note.style.left = `${x + (cue.offsetWidth - note.offsetWidth) / 2}px`;
            note.style.top = `${above ? y - note.offsetHeight : y + cue.offsetHeight}px`;
            const end = center(cue);
            const side = Math.sign(end.x - middle.x) || 1;
            const near = Math.abs(end.x - middle.x) < title.offsetWidth / 2 + cue.offsetWidth / 2 + BEND;
            // Рядом по высоте тянем линию вбок, а когда тема прямо над заголовком или под ним — сверху или снизу
            const from = near ? middle : { x: middle.x + (side * title.offsetWidth) / 2, y: middle.y };
            const to = near ? end : { x: end.x - (side * cue.offsetWidth) / 2, y: end.y };
            const [dx, dy] = near ? [0, (to.y - from.y) / 2] : [(to.x - from.x) / 2, 0];
            paths[i].setAttribute('d', `M${from.x} ${from.y}C${from.x + dx} ${from.y + dy} ${to.x - dx} ${to.y - dy} ${to.x} ${to.y}`);
        });
    }

    /** Меняет метод: каждый кусок текста едет со старого места на новое. */
    function lay(method) {
        const before = parts.map(part => part.getBoundingClientRect());
        sheet.dataset.sheet = method;
        sheet.scrollTop = 0;
        const map = isMap();
        for (const part of parts) {
            part.removeAttribute('style');
            write(part, !map);
        }
        for (const cue of cues) {
            cue.tabIndex = 0;
            if (!map) continue;
            cue.role = 'button';
            cue.ariaLabel = `${cue.textContent}. Drag it or use the arrow keys`;
        }
        place();
        if (prefersReducedMotion()) return;
        parts.forEach((part, i) => {
            const now = part.getBoundingClientRect();
            const move = `translate(${before[i].left - now.left}px, ${before[i].top - now.top}px)`;
            part.animate([{ transform: move }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(0.2, 0.85, 0.25, 1)' });
        });
        if (map) for (const path of paths) path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 1, offset: 0.4 }, { strokeDashoffset: 0 }], { duration: 900, easing: 'ease-out' });
    }

    function write(part, on) {
        part.role = on ? 'textbox' : null;
        part.ariaLabel = on ? (part === title ? 'Title' : cues.includes(part) ? 'Topic' : 'Note') : null;
        if (!on) {
            part.contentEditable = 'false';
            return;
        }
        try {
            part.contentEditable = 'plaintext-only';
        } catch {
            part.contentEditable = 'true'; // старый Firefox
        }
    }

    buttons.forEach((button, i) =>
        button.addEventListener('click', () => {
            if (button.dataset.method === sheet.dataset.sheet) return;
            press(buttons, button);
            switcher.style.setProperty('--index', i);
            lay(button.dataset.method);
        }),
    );

    sheet.addEventListener('keydown', event => {
        // Заголовок и темы — одна строка
        if (event.key === 'Enter' && !event.isComposing && !notes.includes(event.target)) event.preventDefault();
    });

    const moveBy = (i, dx, dy) => {
        const { width, height } = room(i);
        const spot = spots[i];
        spot.x = clamp(spot.x + dx / Math.max(1, width), 0, 1);
        spot.y = clamp(spot.y + dy / Math.max(1, height), 0, 1);
        place();
    };
    cues.forEach((cue, i) => {
        let last = null;
        cue.addEventListener('pointerdown', event => {
            if (!isMap() || event.button) return;
            cue.setPointerCapture(event.pointerId);
            last = event;
            for (const other of cues) other.style.zIndex = other === cue ? 3 : '';
        });
        cue.addEventListener('pointermove', event => {
            if (!last) return;
            moveBy(i, event.clientX - last.clientX, event.clientY - last.clientY);
            last = event;
        });
        for (const type of ['pointerup', 'pointercancel']) cue.addEventListener(type, () => (last = null));
        cue.addEventListener('keydown', event => {
            const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ?? [];
            if (!isMap() || dx === undefined) return;
            event.preventDefault();
            moveBy(i, dx * STEP, dy * STEP);
        });
    });
    new ResizeObserver(place).observe(sheet);
    lay('cornell');
}
