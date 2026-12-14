#include <efi.h>
#include <efilib.h>
#include <elf.h>
#include <string.h>

#include "elf-loader.h"
#include "utils.h"

#define ELF_MAGIC "\x7f" "ELF"

EFI_STATUS LoadELF(
    EFI_FILE *File,
    EFI_SYSTEM_TABLE *SystemTable,
    EFI_PHYSICAL_ADDRESS *EntryPoint
) {
    EFI_STATUS Status;

    Elf64_Ehdr Header;
    UINTN Size = sizeof(Header);

    Status = uefi_call_wrapper(
        File->Read, 3, File, &Size, &Header
    );

    if (
        EFI_ERROR(Status) || Size != sizeof(Header) ||
        memcmp(Header.e_ident, ELF_MAGIC, 4) != 0 ||
        Header.e_ident[EI_CLASS] != ELFCLASS64 ||
        Header.e_ident[EI_DATA] != ELFDATA2LSB ||
        Header.e_machine != EM_X86_64 || 
        Header.e_type != ET_EXEC || 
        Header.e_phentsize != sizeof(Elf64_Phdr)
    ) {
        PrintErr(SystemTable, L"Header validation failed");
        return EFI_LOAD_ERROR;
    }

    UINTN PhdrSize = Header.e_phnum * sizeof(Elf64_Phdr);

    Elf64_Phdr *Phdrs = AllocatePool(PhdrSize);

    if (!Phdrs)
        return EFI_OUT_OF_RESOURCES;

    Status = uefi_call_wrapper(
        File->SetPosition, 2, File, Header.e_phoff
    );

    if (EFI_ERROR(Status)) {
        FreePool(Phdrs);
        return Status;
    }

    Size = PhdrSize;

    Status = uefi_call_wrapper(
        File->Read, 3, File, &Size, Phdrs
    );

    if (EFI_ERROR(Status) || Size != PhdrSize) {
        FreePool(Phdrs);
        return EFI_LOAD_ERROR;
    }

    for (UINTN i = 0; i < Header.e_phnum; i++) {
        Elf64_Phdr *Phdr = &Phdrs[i];

        if (Phdr->p_type != PT_LOAD)
            continue;

        if (Phdr->p_memsz < Phdr->p_filesz) {
            FreePool(Phdrs);
            return EFI_LOAD_ERROR;
        }

        EFI_PHYSICAL_ADDRESS Address = Phdr->p_paddr;

        UINTN Pages = EFI_SIZE_TO_PAGES(Phdr->p_memsz);

        Status = uefi_call_wrapper(
            SystemTable->BootServices->AllocatePages,
            4,
            AllocateAddress,
            EfiLoaderData,
            Pages,
            &Address
        );

        if (EFI_ERROR(Status)) {
            PrintErr(
                SystemTable, 
                L"AllocatePages failed"
                L"Address: 0x%lx, Pages: %lu, Status: 0x%lx",
                Address, Pages, Status
            );
        
            FreePool(Phdrs);
            return Status;
        }

        Status = uefi_call_wrapper(
            File->SetPosition, 2, File, Phdr->p_offset
        );

        if (EFI_ERROR(Status)) {
            FreePool(Phdrs);
            return Status;
        }

        Size = Phdr->p_filesz;

        Status = uefi_call_wrapper(
            File->Read, 3, File, &Size,
            (VOID *)(UINTN)Address
        );

        if (EFI_ERROR(Status) || Size != Phdr->p_filesz) {
            FreePool(Phdrs);
            return EFI_LOAD_ERROR;
        }

        memset(
            (VOID *)(UINTN)(Address + Phdr->p_filesz),
            0,
            Phdr->p_memsz - Phdr->p_filesz
        );
    }

    *EntryPoint = Header.e_entry;

    FreePool(Phdrs);

    return EFI_SUCCESS;
}
