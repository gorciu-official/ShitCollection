#include <efi.h>
#include <efilib.h>

#include "utils.h"

static CHAR16* MemoryMapTypeName(unsigned int type) {
    static CHAR16* Names[] = {
        L"EFI reserved memory",         
        L"EFI loader code",               
        L"EFI loader data",               
        L"EFI boot services code",        
        L"EFI boot services data",        
        L"EFI runtime services code",     
        L"EFI runtime services data",     
        L"EFI conventional memory",       
        L"EFI unusable memory",           
        L"EFI ACPI reclaim memory",       
        L"EFI ACPI memory NVS",           
        L"EFI memory-mapped I/O",         
        L"EFI memory-mapped I/O (port)",  
        L"EFI PAL code",                  
        L"EFI persistent memory"          
    };

    if (type >= sizeof(Names) / sizeof(Names[0]))
        return L"Unknown / Reserved";

    return Names[type];
}

static BOOLEAN IsBootServices(UINT32 Type) {
    return Type == EfiBootServicesCode || Type == EfiBootServicesData;
}

static BOOLEAN IsAcpi(UINT32 Type) {
    return Type == EfiACPIMemoryNVS || Type == EfiACPIReclaimMemory;
}

typedef struct {
    BOOLEAN Active;
    UINT32 Type;    
    BOOLEAN HasCode, HasData; 
    EFI_PHYSICAL_ADDRESS Start, End;
    UINT64 Pages;
    UINTN Count; 
} MemRun;

static BOOLEAN CanMerge(const MemRun *Run, const EFI_MEMORY_DESCRIPTOR *Desc) {
    if (!Run->Active || Run->End != Desc->PhysicalStart)
        return FALSE; 

    if (IsBootServices(Run->Type) && IsBootServices(Desc->Type))
        return TRUE; 

    return Run->Type == Desc->Type;
}

static void FlushRun(EFI_SYSTEM_TABLE *SystemTable, MemRun *Run) {
    if (!Run->Active || Run->Pages < 128)
        return;

    CHAR16 *Name;
    if (IsBootServices(Run->Type) && Run->HasCode && Run->HasData)
        Name = L"EFI boot services (code/data)";
    else if (IsAcpi(Run->Type))
        Name = L"EFI ACPI memory";
    else
        Name = MemoryMapTypeName(Run->Type);

    PrintInfo(
        SystemTable,
        L"  * [0x%lx-0x%lx] type: %s (%u), pages: %lu, regions: %lu",
        Run->Start,
        Run->End,
        Name,
        Run->Type,
        Run->Pages,
        (UINT64)Run->Count
    );

    Run->Active = FALSE;
}

static void StartRun(MemRun *Run, const EFI_MEMORY_DESCRIPTOR *Desc) {
    Run->Active  = TRUE;
    Run->Type    = Desc->Type;
    Run->HasCode = (Desc->Type == EfiBootServicesCode);
    Run->HasData = (Desc->Type == EfiBootServicesData);
    Run->Start   = Desc->PhysicalStart;
    Run->End     = Desc->PhysicalStart + Desc->NumberOfPages * EFI_PAGE_SIZE;
    Run->Pages   = Desc->NumberOfPages;
    Run->Count   = 1;
}

void PrintMemoryMap(EFI_SYSTEM_TABLE *SystemTable) {
    EFI_STATUS Status;
    EFI_MEMORY_DESCRIPTOR *MemoryMap = NULL;
    UINTN MemoryMapSize = 0;
    UINTN MapKey;
    UINTN DescriptorSize;
    UINT32 DescriptorVersion;

    Status = uefi_call_wrapper(
        SystemTable->BootServices->GetMemoryMap,
        5,
        &MemoryMapSize,
        MemoryMap,
        &MapKey,
        &DescriptorSize,
        &DescriptorVersion
    );

    if (Status != EFI_BUFFER_TOO_SMALL) {
        Print(L"GetMemoryMap size query failed: 0x%lx\r\n", Status);
        return;
    }

    MemoryMapSize += 2 * DescriptorSize;

    Status = uefi_call_wrapper(
        SystemTable->BootServices->AllocatePool,
        3,
        EfiLoaderData,
        MemoryMapSize,
        (VOID **)&MemoryMap
    );

    if (EFI_ERROR(Status)) {
        Print(L"Memory map allocation failed: 0x%lx\r\n", Status);
        return;
    }

    Status = uefi_call_wrapper(
        SystemTable->BootServices->GetMemoryMap,
        5,
        &MemoryMapSize,
        MemoryMap,
        &MapKey,
        &DescriptorSize,
        &DescriptorVersion
    );

    if (EFI_ERROR(Status)) {
        Print(L"GetMemoryMap failed: 0x%lx\r\n", Status);
        FreePool(MemoryMap);
        return;
    }

    PrintInfo(SystemTable, L"UEFI memory map dump:");

    MemRun Run = { 0 };

    for (UINTN Offset = 0; Offset < MemoryMapSize; Offset += DescriptorSize) {
        EFI_MEMORY_DESCRIPTOR *Desc =
            (EFI_MEMORY_DESCRIPTOR *)((UINT8 *)MemoryMap + Offset);

        if (CanMerge(&Run, Desc)) {
            Run.End   += Desc->NumberOfPages * EFI_PAGE_SIZE;
            Run.Pages += Desc->NumberOfPages;
            Run.Count++;
            if (Desc->Type == EfiBootServicesCode) Run.HasCode = TRUE;
            if (Desc->Type == EfiBootServicesData) Run.HasData = TRUE;
        } else {
            FlushRun(SystemTable, &Run);
            StartRun(&Run, Desc);
        }
    }

    FlushRun(SystemTable, &Run);

    PrintInfo(SystemTable, L"End of map. Some entries were hidden due to a small number of pages they occupied or were folded with others.");

    FreePool(MemoryMap);
}
