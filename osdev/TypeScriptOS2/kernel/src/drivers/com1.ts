import { outb, inb } from '../arch/x86_64/pmio.js';

const COM1: number = 0x3F8;

const DATA: number = COM1 + 0;
const IER: number = COM1 + 1;
const FCR: number = COM1 + 2;
const LCR: number = COM1 + 3;
const MCR: number = COM1 + 4;
const LSR: number = COM1 + 5;

export function init(): void {
    outb(IER, 0x00);
    outb(LCR, 0x80);
    outb(DATA, 0x01);
    outb(IER, 0x00);
    outb(LCR, 0x03);
    outb(FCR, 0xC7);
    outb(MCR, 0x0B);
}

function ready(): boolean {
    return (inb(LSR) & 0x20) !== 0;
}

function putchar(c: number): void {
    while (!ready()) {
    }

    outb(DATA, c & 0xFF);
}

export function print(s: string): void {
    for (let i: number = 0; i < s.length; i++) {
        putchar(s.charCodeAt(i));
    }
}
