import '../lib/ffi.js';
import * as com1 from '../drivers/com1.js';

export enum MessageType {
    Ok, Log, Warn, Error
};

enum AnsiColor {
    Reset, Bold, Gray, Green, Red, Blue, Yellow, Purple 
}

const colorSequences: Record<AnsiColor, string> = {
    [AnsiColor.Reset]:  "\x1b[0m",
    [AnsiColor.Bold]:   "\x1b[1m",
    [AnsiColor.Gray]:   "\x1b[90m",
    [AnsiColor.Red]:    "\x1b[91m",
    [AnsiColor.Green]:  "\x1b[92m",
    [AnsiColor.Blue]:   "\x1b[94m",
    [AnsiColor.Yellow]: "\x1b[93m",
    [AnsiColor.Purple]: "\x1b[95m",
};

const msgTypeColors: Record<MessageType, AnsiColor> = {
    [MessageType.Error]: AnsiColor.Red,
    [MessageType.Ok]: AnsiColor.Green,
    [MessageType.Warn]: AnsiColor.Yellow,
    [MessageType.Log]: AnsiColor.Blue
};

const messageTypeStrs: Record<MessageType, string> = {
    [MessageType.Log]:   "log     ",
    [MessageType.Ok]:    "okay    ",
    [MessageType.Warn]:  "warning ",
    [MessageType.Error]: "error   ",
};

export function log(type: MessageType, module: string, msg: string) {
    const partTimerType = 
        `${colorSequences[AnsiColor.Gray]}[0.000] ${colorSequences[msgTypeColors[type]]}${colorSequences[AnsiColor.Bold]}${messageTypeStrs[type]}${colorSequences[AnsiColor.Reset]}`;
    const partKernelModule = 
        `${colorSequences[AnsiColor.Gray]}| ${colorSequences[AnsiColor.Reset]}tsos2-kernel  ${colorSequences[AnsiColor.Gray]}$ ${colorSequences[AnsiColor.Purple]}${module}`;
    const partLast = 
        `${colorSequences[AnsiColor.Gray]}: ${colorSequences[AnsiColor.Reset]}${msg}\n`;

    com1.print(partTimerType);
    com1.print(partKernelModule);
    com1.print(partLast);

    __builtin_free(partTimerType);
    __builtin_free(partKernelModule);
    __builtin_free(partLast);
}
