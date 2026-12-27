import { press } from '../lib/dom.js';

/** Обложка ARZNI: товар поворачивается за курсором, остальные стоят на полке. */
export function mountArzni(cover) {
    const product = cover.querySelector('[data-product]');
    const image = product.querySelector('img');
    const buttons = [...cover.querySelectorAll('[data-img]')];

    for (const button of buttons) {
        button.addEventListener('click', () => {
            press(buttons, button);
            image.src = button.querySelector('img').src;
            image.alt = button.dataset.alt;
            product.classList.remove('is-new');
            void product.offsetWidth; // перезапускает анимацию
            product.classList.add('is-new');
        });
    }
    cover.addEventListener('pointermove', event => {
        const box = cover.getBoundingClientRect();
        product.style.setProperty('--tx', ((event.clientX - box.left) / box.width - 0.5) * 2);
        product.style.setProperty('--ty', ((event.clientY - box.top) / box.height - 0.5) * 2);
    });
    cover.addEventListener('pointerleave', () => {
        product.style.setProperty('--tx', 0);
        product.style.setProperty('--ty', 0);
    });
}
