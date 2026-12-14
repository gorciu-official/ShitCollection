#pragma once

#include <efi.h>

extern void _PrintErr(EFI_SYSTEM_TABLE* SystemTable);
extern void _PrintOk(EFI_SYSTEM_TABLE* SystemTable);
extern void _PrintInfo(EFI_SYSTEM_TABLE* SystemTable);
extern EFI_FILE* LoadFile(EFI_FILE* Directory, CHAR16* Path, EFI_HANDLE ImageHandle, EFI_SYSTEM_TABLE* SystemTable);
extern void FreezeExecution(EFI_SYSTEM_TABLE* SystemTable);

#define PrintOk(st, ...) \
    do { \
        _PrintOk(st); \
        Print(__VA_ARGS__); \
        Print(L"\n"); \
    } while (0)

#define PrintErr(st, ...) \
    do { \
        _PrintErr(st); \
        Print(__VA_ARGS__); \
        Print(L"\n"); \
    } while (0)

#define PrintInfo(st, ...) \
    do { \
        _PrintInfo(st); \
        Print(__VA_ARGS__); \
        Print(L"\n"); \
    } while (0)
