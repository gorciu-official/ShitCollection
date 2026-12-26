import '../../lib/ffi.js';

export function inb(port: number): number {
    return __builtin_port_read(port);
}

export function outb(port: number, value: number): void {
    __builtin_port_write(port, value);
}
