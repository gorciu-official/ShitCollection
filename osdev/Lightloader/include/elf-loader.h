#pragma once

#include <efi.h>
#include <elf.h>

EFI_STATUS LoadELF(
    EFI_FILE *File,
    EFI_SYSTEM_TABLE *SystemTable,
    EFI_PHYSICAL_ADDRESS *EntryPoint
);
