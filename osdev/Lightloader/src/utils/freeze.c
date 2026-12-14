#include <efi.h>
#include <efilib.h>

#include <utils.h>

void FreezeExecution(EFI_SYSTEM_TABLE* SystemTable) {
    PrintErr(SystemTable, L"Freezing execution.");
    for (;;);
}
