import { clamp } from './lib/dom.js';

const REACH = { x: 26, y: 13 }; // насколько радужка отходит от центра, % её размера

/** Портрет: глаза следят за курсором, пока он виден. */
export function mountPortrait(portrait) {
    let visible = false;
    new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(portrait);
    addEventListener(
        'pointermove',
        event => {
            if (!visible) return;
            const box = portrait.getBoundingClientRect();
            const dx = event.clientX - (box.left + box.width / 2);
            const dy = event.clientY - (box.top + box.height / 2);
            portrait.style.setProperty('--ex', clamp(dx / (box.width * 0.8), -1, 1) * REACH.x);
            portrait.style.setProperty('--ey', clamp(dy / (box.height * 0.7), -1, 1) * REACH.y);
        },
        { passive: true },
    );
}
