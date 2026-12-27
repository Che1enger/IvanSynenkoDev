/** Тема: по умолчанию как в системе, выбор кнопкой запоминается. Первую установку делает скрипт в index.html. */
export function mountTheme(button) {
    const root = document.documentElement;
    const show = theme => {
        root.dataset.theme = theme;
        button.ariaPressed = String(theme === 'dark');
        button.querySelector('use').setAttribute('href', `/icons.svg#${theme === 'dark' ? 'sun' : 'moon'}`);
    };
    show(root.dataset.theme === 'dark' ? 'dark' : 'light');

    button.addEventListener('click', () => {
        const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
        show(theme);
        try {
            localStorage.setItem('theme', theme);
        } catch {
            // хранилище закрыто: тема продержится до перезагрузки
        }
    });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', event => {
        try {
            if (localStorage.getItem('theme')) return;
        } catch {
            return;
        }
        show(event.matches ? 'dark' : 'light');
    });
}
