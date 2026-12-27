import { prefersReducedMotion } from './dom.js';

const TAP_SHIFT = 8; // если палец сдвинулся меньше, это касание, а не поворот

/**
 * Башня на странице: загружает Three.js, рисует кадры, только пока холст на экране,
 * и даёт крутить башню пальцем или мышью.
 *
 * @param {HTMLElement} box элемент с холстом внутри
 * @param {object} options
 * @param {string} options.view точка зрения, см. VIEWS в tower/renderer.js
 * @param {{ width: number, height: number }} options.size размер грани в клетках
 * @param {() => void} [options.onGrab] башню взяли пальцем
 * @param {(x: number, y: number) => void} [options.onTap] коснулись точки холста
 * @param {(ms: number) => void} [options.onFrame] перед каждым кадром
 * @returns {Promise<object | null>} null — браузер не умеет WebGL
 */
export async function createTowerView(box, { view, size, onGrab, onTap, onFrame }) {
    const canvas = box.querySelector('canvas');
    let renderer;
    try {
        const { TowerRenderer } = await import('../tower/renderer.js');
        renderer = new TowerRenderer(canvas, { view, size, reducedMotion: prefersReducedMotion() });
    } catch {
        return null; // страница понятна и без 3D
    }
    const tower = { renderer, canvas, free: true, grabbed: false, visible: false };

    new ResizeObserver(([{ contentRect }]) => {
        renderer.resize(contentRect.width, contentRect.height);
    }).observe(box);

    let from = null;
    canvas.addEventListener('pointerdown', event => {
        if (!tower.free || event.button > 0) return;
        canvas.setPointerCapture(event.pointerId);
        from = { x: event.clientX, startX: event.clientX, startY: event.clientY };
        tower.grabbed = true;
        onGrab?.();
    });
    canvas.addEventListener('pointermove', event => {
        if (!from) return;
        renderer.turn -= (event.clientX - from.x) / (renderer.cellSize * renderer.columns);
        renderer.turnTarget = renderer.turn;
        renderer.dirty = true;
        from.x = event.clientX;
    });
    const release = event => {
        if (!from) return;
        const shift = Math.hypot(event.clientX - from.startX, event.clientY - from.startY);
        from = null;
        tower.grabbed = false;
        renderer.turnTarget = Math.round(renderer.turn);
        if (event.type === 'pointerup' && shift < TAP_SHIFT) {
            const rect = canvas.getBoundingClientRect();
            onTap?.(event.clientX - rect.left, event.clientY - rect.top);
        }
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);

    let last = 0;
    let raf = 0;
    const loop = now => {
        raf = requestAnimationFrame(loop);
        const ms = Math.min(now - last, 100);
        last = now;
        onFrame?.(ms);
        renderer.frame(ms / 1000);
    };
    new IntersectionObserver(([entry]) => {
        tower.visible = entry.isIntersecting;
        cancelAnimationFrame(raf);
        if (!tower.visible) return;
        last = performance.now();
        raf = requestAnimationFrame(loop);
    }).observe(box);
    return tower;
}
