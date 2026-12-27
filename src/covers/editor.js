import { clamp, press } from '../lib/dom.js';

/** Те же пять ползунков, что и в самом редакторе. Ноль — снимок без изменений. */
const TOOLS = {
    brightness: ['Brightness', value => `brightness(${1 + value / 160})`],
    contrast: ['Contrast', value => `contrast(${1 + value / 130})`],
    saturation: ['Saturation', value => `saturate(${value < 0 ? 1 + value / 100 : 1 + value / 40})`],
    warmth: ['Warmth', () => ''],
    hue: ['Hue', value => `hue-rotate(${value * 1.8}deg)`],
};

/** Обложка редактора: шкала Snapseed правит снимок, а вести можно и по нему самому. */
export function mountEditor(cover) {
    const photo = cover.querySelector('.editor__photo');
    const image = photo.querySelector('img');
    const warmth = cover.querySelector('.editor__warmth');
    const track = cover.querySelector('.scale__track');
    const range = track.querySelector('input');
    const name = cover.querySelector('[data-name]');
    const output = cover.querySelector('[data-value]');
    const buttons = [...cover.querySelectorAll('[data-tool]')];
    const values = Object.fromEntries(Object.keys(TOOLS).map(key => [key, 0]));
    let tool = 'brightness';

    const draw = () => {
        const value = values[tool];
        range.value = value;
        track.style.setProperty('--p', (value + 100) / 200);
        output.textContent = value > 0 ? `+${value}` : value;
        image.style.filter = Object.entries(TOOLS)
            .map(([key, [, filter]]) => (values[key] ? filter(values[key]) : ''))
            .join(' ');
        warmth.style.background = values.warmth < 0 ? '#1f7dff' : '#ff8a1f';
        warmth.style.opacity = Math.abs(values.warmth) / 110;
    };
    const set = value => {
        values[tool] = Math.round(clamp(value, -100, 100));
        draw();
    };

    range.addEventListener('input', () => set(Number(range.value)));
    for (const button of buttons) {
        button.addEventListener('click', () => {
            tool = button.dataset.tool;
            const [label] = TOOLS[tool];
            press(buttons, button);
            name.textContent = label;
            range.setAttribute('aria-label', label);
            draw();
        });
    }

    let drag = null;
    photo.addEventListener('pointerdown', event => {
        photo.setPointerCapture(event.pointerId);
        drag = { x: event.clientX, value: values[tool] };
    });
    photo.addEventListener('pointermove', event => {
        if (drag) set(drag.value + ((event.clientX - drag.x) / photo.offsetWidth) * 220);
    });
    const release = () => (drag = null);
    photo.addEventListener('pointerup', release);
    photo.addEventListener('pointercancel', release);

    // Снимок не уходит с устройства: браузер открывает его сам.
    cover.querySelector('input[type="file"]').addEventListener('change', event => {
        const [file] = event.target.files;
        if (!file) return;
        URL.revokeObjectURL(image.src);
        image.src = URL.createObjectURL(file);
        image.alt = 'Your photo';
    });
    draw();
}
