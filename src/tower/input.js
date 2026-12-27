const REPEAT_DELAY = 170;
const REPEAT_EVERY = 45;
/** Пауза после перехода на другую грань, чтобы башня не закрутилась от удержания. */
const TURN_PAUSE = 280;

const KEYS = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'rotate', KeyW: 'rotate',
    ArrowDown: 'down', KeyS: 'down',
    Space: 'drop',
    Escape: 'pause', KeyP: 'pause',
};
const REPEATABLE = new Set(['left', 'right', 'down']);

/**
 * Превращает клавиши, экранные кнопки и жесты в действия игры.
 * act(action) возвращает 'turn', если фигура перешла на другую грань.
 */
export class Input {
    constructor(act) {
        this.act = act;
        this.held = null;
        this.gesture = null;
        this.onKeyDown = event => {
            const action = KEYS[event.code];
            if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
            // Пробел на выбранной кнопке или ссылке нажимает её, а не роняет фигуру.
            if (action === 'drop' && event.target.closest?.('a, button, input, summary')) return;
            event.preventDefault();
            if (!event.repeat) this.press(action);
        };
        this.onKeyUp = event => this.release(KEYS[event.code]);
        this.onBlur = () => this.release();
        window.addEventListener('keydown', this.onKeyDown);
        window.addEventListener('keyup', this.onKeyUp);
        window.addEventListener('blur', this.onBlur);
    }

    press(action) {
        const result = this.act(action);
        if (REPEATABLE.has(action)) {
            this.held = action;
            this.wait = result === 'turn' ? TURN_PAUSE : REPEAT_DELAY;
        }
    }

    release(action = this.held) {
        if (action === this.held) this.held = null;
    }

    /** Фигура закрепилась: следующая не должна падать от старого нажатия или жеста. */
    pieceLocked() {
        this.release('down');
        if (this.gesture?.axis === 'y') this.gesture = null;
    }

    /** Автоповтор удержанной кнопки; вызывается каждый кадр. */
    tick(ms) {
        if (!this.held) return;
        this.wait -= ms;
        while (this.held && this.wait <= 0) {
            this.wait += this.act(this.held) === 'turn' ? TURN_PAUSE : REPEAT_EVERY;
        }
    }

    /**
     * Жесты на поле: вести в сторону — двигать, коснуться — повернуть,
     * вести вниз — опускать, смахнуть вниз — уронить.
     */
    attachGestures(element, getCellSize) {
        const down = event => {
            if (this.gesture || event.button > 0) return;
            element.setPointerCapture?.(event.pointerId);
            const { clientX: x, clientY: y, timeStamp: time } = event;
            this.gesture = { id: event.pointerId, x, y, startX: x, startY: y, time, axis: null, trail: [{ y, time }] };
        };
        const move = event => {
            const g = this.gesture;
            if (!g || event.pointerId !== g.id) return;
            const cell = Math.max(16, getCellSize());
            const { clientX: x, clientY: y, timeStamp: time } = event;
            g.trail.push({ y, time });
            while (g.trail.length > 2 && time - g.trail[0].time > 90) g.trail.shift();
            if (!g.axis) {
                const dx = Math.abs(x - g.startX);
                const dy = Math.abs(y - g.startY);
                if (Math.max(dx, dy) < 9) return;
                g.axis = dx > dy ? 'x' : 'y';
            }
            if (g.axis === 'x') {
                while (Math.abs(x - g.x) >= cell) {
                    const dir = Math.sign(x - g.x);
                    const turned = this.act(dir > 0 ? 'right' : 'left') === 'turn';
                    // После перехода на другую грань нужен новый, более длинный мах.
                    g.x = turned ? x + dir * cell : g.x + dir * cell;
                }
            } else {
                const speed = (y - g.trail[0].y) / Math.max(1, time - g.trail[0].time);
                while (this.gesture === g && y - g.y >= cell) {
                    if (speed < 0.9) this.act('down');
                    g.y += cell;
                }
            }
        };
        const up = event => {
            const g = this.gesture;
            if (!g || event.pointerId !== g.id) return;
            const { axis, trail, startY, time } = g;
            this.gesture = null;
            if (event.type === 'pointercancel') return;
            if (!axis) {
                if (event.timeStamp - time < 350) this.act('rotate');
                return;
            }
            const speed = (event.clientY - trail[0].y) / Math.max(1, event.timeStamp - trail[0].time);
            if (axis === 'y' && speed > 0.9 && event.clientY - startY > 40) this.act('drop');
        };
        element.addEventListener('pointerdown', down);
        element.addEventListener('pointermove', move);
        element.addEventListener('pointerup', up);
        element.addEventListener('pointercancel', up);
        return () => {
            element.removeEventListener('pointerdown', down);
            element.removeEventListener('pointermove', move);
            element.removeEventListener('pointerup', up);
            element.removeEventListener('pointercancel', up);
        };
    }

    dispose() {
        window.removeEventListener('keydown', this.onKeyDown);
        window.removeEventListener('keyup', this.onKeyUp);
        window.removeEventListener('blur', this.onBlur);
    }
}
