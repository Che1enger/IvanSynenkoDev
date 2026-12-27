/** Имя-наклейка: разбивает слово на буквы, чтобы каждая стояла чуть криво. */
export function mountLogos() {
    for (const logo of document.querySelectorAll('[data-logo]')) {
        const letters = [...logo.textContent].map(letter => {
            const span = document.createElement('span');
            span.textContent = letter;
            span.ariaHidden = 'true';
            return span;
        });
        logo.replaceChildren(...letters);
    }
}
