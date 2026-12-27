export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Отмечает нажатой одну кнопку из набора. */
export function press(buttons, chosen) {
    for (const button of buttons) button.ariaPressed = String(button === chosen);
}

/** Один раз вызывает callback, когда до элемента осталось меньше экрана. */
export function whenNear(element, callback) {
    const observer = new IntersectionObserver(
        entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            observer.disconnect();
            callback();
        },
        { rootMargin: '100% 0px' },
    );
    observer.observe(element);
}

/** Показывает подсказку и прячет её через пару секунд. */
export function flash(callout, text, time = 2200) {
    clearTimeout(callout.timer);
    callout.textContent = text;
    callout.classList.add('is-shown');
    callout.timer = setTimeout(() => callout.classList.remove('is-shown'), time);
}
