#include <efibind.h>
#include <efi.h>
#include <efilib.h>

#include <elf.h>
#include <string.h>

#include "utils.h"
#include "constants.h"
#include "elf-loader.h"
#include "memory-map.h"

typedef void (*function_ptr_t)(void);

EFI_STATUS EFIAPI
efi_main(EFI_HANDLE ImageHandle, EFI_SYSTEM_TABLE *SystemTable) {
    InitializeLib(ImageHandle, SystemTable);

    uefi_call_wrapper(SystemTable->ConOut->ClearScreen, 1, SystemTable->ConOut);

    PrintInfo(SystemTable, L"Lightloader " LIGHTLOADER_VERSION);
    PrintInfo(SystemTable, L"EUPL v1.2 licensed, source code at https://github.com/gorciu-official/Lightloader");

    PrintMemoryMap(SystemTable);

    EFI_FILE* KernelFile = LoadFile(NULL, L"kernel.bin", ImageHandle, SystemTable);
    if (!KernelFile) {
        PrintErr(SystemTable, L"Failed to find kernel binary!");
        FreezeExecution(SystemTable);
    }

    PrintOk(SystemTable, L"Kernel has been found.");

    EFI_PHYSICAL_ADDRESS KernelEntry = 0;

    EFI_STATUS Status = LoadELF(
        KernelFile,
        SystemTable,
        &KernelEntry
    );
    
    if (EFI_ERROR(Status)) {
        PrintErr(
            SystemTable, L"Failed to load ELF kernel: %s (%d)",
            Status == EFI_LOAD_ERROR
                ? L"Load failed"
                : Status == EFI_OUT_OF_RESOURCES 
                ? L"Out of resources"
                : L"Unknown error",
            Status
        );
        FreezeExecution(SystemTable);
    }
    
    PrintOk(SystemTable, L"Kernel has been successfully loaded!");
    
    function_ptr_t Kernel = (function_ptr_t)(UINTN)KernelEntry;

    // super scary
    PrintInfo(SystemTable, L"Handing control.");
    Kernel();

    PrintErr(SystemTable, L"Kernel has exited, freezing execution.");
    FreezeExecution(SystemTable);

    return EFI_SUCCESS;
}
