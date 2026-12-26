import { log, MessageType } from "./lib/logger";  

log(MessageType.Log, "main", "Hello from TypeScript OS 2!")
log(MessageType.Log, "main", "---");
log(MessageType.Log, "main", "This is an operating system written entirely in the TypeScript programming");
log(MessageType.Log, "main", "   language (of course with some exceptions for really low level things)");
log(MessageType.Log, "main", "   made as human-slop competition for Catflare's clankered kernels lmfao.");
log(MessageType.Log, "main", "---");
log(MessageType.Log, "main", "   > Source code: https://github.com/gorciu-official/TypeScriptOS2");
log(MessageType.Log, "main", "   > Original version: https://github.com/nekoflare/typescript-os");
log(MessageType.Log, "main", "---");

// allocator is probably working at this point if it didn't fuck up previosuly
// as message logging needs an allocator
log(MessageType.Ok, "alloc", "Allocator working");

for (;;);
