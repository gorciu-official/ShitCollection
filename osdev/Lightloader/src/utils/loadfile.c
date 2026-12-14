#include <efi.h>
#include <efilib.h>

EFI_FILE* LoadFile(EFI_FILE* Directory, CHAR16* Path, EFI_HANDLE ImageHandle, EFI_SYSTEM_TABLE* SystemTable){
    EFI_STATUS Status;
    EFI_FILE*  LoadedFile;

    EFI_LOADED_IMAGE_PROTOCOL* LoadedImage;
    Status = uefi_call_wrapper(SystemTable->BootServices->HandleProtocol, 3,
        ImageHandle,
        &gEfiLoadedImageProtocolGuid,
        (void**)&LoadedImage
    );

    if (EFI_ERROR(Status)) return NULL;

    EFI_SIMPLE_FILE_SYSTEM_PROTOCOL* FileSystem;
    Status = uefi_call_wrapper(SystemTable->BootServices->HandleProtocol, 3,
        LoadedImage->DeviceHandle,
        &gEfiSimpleFileSystemProtocolGuid,
        (void**)&FileSystem
    );

    if (EFI_ERROR(Status)) return NULL;
    if (Directory == NULL) {
        Status = uefi_call_wrapper(FileSystem->OpenVolume, 2, FileSystem, &Directory);
        if (EFI_ERROR(Status)) return NULL;
    }

    Status = uefi_call_wrapper(Directory->Open, 5,
        Directory,
        &LoadedFile,
        Path,
        EFI_FILE_MODE_READ,
        0
    );

    if (EFI_ERROR(Status)) return NULL;
    return LoadedFile;
}
