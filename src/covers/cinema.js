import { flash, press } from '../lib/dom.js';

const ROWS = 5;
const SEATS = 10;
const PRICE = 5;
const VIP_PRICE = 10;
const TAKEN = new Set(['1-4', '1-5', '2-2', '2-8', '3-5', '3-6', '3-7', '4-1', '4-9', '5-2']);

/** Обложка кинотеатра: выбранное место сразу появляется в билете, а экран показывает вид с него. Последний ряд — VIP, как в приложении. */
export function mountCinema(cover) {
    const hall = cover.querySelector('[data-seats]');
    const screen = cover.querySelector('[data-screen]');
    const ticket = cover.querySelector('[data-ticket]');
    const callout = ticket.querySelector('[data-callout]');
    const fields = Object.fromEntries(['row', 'seat', 'price'].map(key => [key, ticket.querySelector(`[data-${key}]`)]));
    const seats = [];
    let chosen = null;

    /** Сбоку экран виден под углом, с задних рядов он меньше. */
    const look = seat => {
        const { row, seat: number, count } = seat.dataset;
        screen.style.setProperty('--side', ((number - 0.5) / count) * 2 - 1);
        screen.style.setProperty('--far', (row - 1) / (ROWS - 1));
    };

    const choose = seat => {
        chosen = seat;
        look(seat);
        press(seats, seat);
        fields.row.textContent = seat.dataset.row;
        fields.seat.textContent = seat.dataset.seat;
        fields.price.textContent = `€${seat.dataset.price}`;
    };

    for (let row = 1; row <= ROWS; row++) {
        const vip = row === ROWS;
        const line = document.createElement('div');
        line.className = 'seats__row';
        const count = vip ? SEATS / 2 : SEATS;
        for (let number = 1; number <= count; number++) {
            const seat = document.createElement('button');
            const price = vip ? VIP_PRICE : PRICE;
            seat.type = 'button';
            seat.className = vip ? 'seat seat--vip' : 'seat';
            seat.disabled = TAKEN.has(`${row}-${number}`);
            seat.ariaLabel = `Row ${row}, seat ${number}, ${vip ? 'VIP, ' : ''}€${price}`;
            Object.assign(seat.dataset, { row, seat: number, count, price });
            seat.addEventListener('click', () => choose(seat));
            seat.addEventListener('pointerenter', event => event.pointerType === 'mouse' && look(seat));
            seat.addEventListener('focus', () => look(seat));
            seats.push(seat);
            line.append(seat);
        }
        hall.append(line);
    }
    hall.addEventListener('pointerleave', () => look(chosen));
    hall.addEventListener('focusout', () => look(chosen));
    choose(seats.find(seat => seat.dataset.row === '5' && seat.dataset.seat === '4'));

    ticket.querySelector('[data-buy]').addEventListener('click', () => {
        if (chosen.disabled) {
            flash(callout, 'Choose another seat');
            return;
        }
        chosen.disabled = true;
        chosen.ariaPressed = 'false';
        flash(callout, 'Ticket purchased!');
        ticket.classList.remove('is-sold');
        void ticket.offsetWidth; // перезапускает анимацию штампа
        ticket.classList.add('is-sold');
    });
}
