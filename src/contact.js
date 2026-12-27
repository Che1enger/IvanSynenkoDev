import { flash } from './lib/dom.js';

/** Почта копируется одной кнопкой. */
export function mountContact(section) {
    const button = section.querySelector('[data-copy]');
    const callout = button.querySelector('[data-callout]');
    button.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(button.dataset.copy);
            flash(callout, 'Email copied');
        } catch {
            flash(callout, 'Select the address and copy it');
        }
    });
}
