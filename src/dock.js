import { clamp } from './lib/dom.js';

/** Нижняя панель: вкладки разделов и шкала прокрутки, за которую можно тянуть страницу. */
export function mountDock(dock) {
    const scale = dock.querySelector('[data-dock-scale]');
    const tabs = [...dock.querySelectorAll('a')];
    const sections = tabs.map(tab => document.querySelector(tab.hash));
    const hero = document.querySelector('.hero');
    let queued = false;

    const update = () => {
        queued = false;
        const middle = innerHeight * 0.45;
        const range = document.documentElement.scrollHeight - innerHeight;
        scale.style.setProperty('--p', clamp(scrollY / range, 0, 1).toFixed(4));
        dock.classList.toggle('is-shown', hero.getBoundingClientRect().bottom < innerHeight * 0.6);
        let current = -1;
        sections.forEach((section, i) => {
            if (section.getBoundingClientRect().top <= middle) current = i;
        });
        // Последний раздел короче экрана: в самом низу страницы это всегда он.
        if (scrollY >= range - 2) current = sections.length - 1;
        tabs.forEach((tab, i) => (i === current ? tab.setAttribute('aria-current', 'true') : tab.removeAttribute('aria-current')));
    };
    const queue = () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(update);
    };
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    update();

    const scrub = event => {
        const box = scale.getBoundingClientRect();
        const part = clamp((event.clientX - box.left) / box.width, 0, 1);
        scrollTo({ top: part * (document.documentElement.scrollHeight - innerHeight), behavior: 'instant' });
    };
    scale.addEventListener('pointerdown', event => {
        scale.setPointerCapture(event.pointerId);
        scrub(event);
    });
    scale.addEventListener('pointermove', event => scale.hasPointerCapture(event.pointerId) && scrub(event));
}
