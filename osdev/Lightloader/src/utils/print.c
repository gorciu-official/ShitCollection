#include <efi.h>
#include <efilib.h>

void _PrintErr(EFI_SYSTEM_TABLE* SystemTable) {
    EFI_SIMPLE_TEXT_OUT_PROTOCOL* out = SystemTable->ConOut;
    uefi_call_wrapper(out->SetAttribute, 2, out, EFI_TEXT_ATTR(EFI_LIGHTGRAY, EFI_BLACK));
    Print(L"[ ");
    uefi_call_wrapper(out->SetAttribute, 2, out, EFI_TEXT_ATTR(EFI_LIGHTRED, EFI_BLACK));
    Print(L" ERROR ");
    uefi_call_wrapper(out->SetAttribute, 2, out, EFI_TEXT_ATTR(EFI_LIGHTGRAY, EFI_BLACK));
    Print(L" ] ");
    uefi_call_wrapper(out->SetAttribute, 2, out, EFI_TEXT_ATTR(EFI_LIGHTGRAY, EFI_BLACK));
}

void _PrintOk(EFI_SYSTEM_TABLE* SystemTable) {
    EFI_SIMPLE_TEXT_OUT_PROTOCOL* out = SystemTable->ConOut;
    uefi_call_wrapper(out->SetAttribute, 2, out, EFI_TEXT_ATTR(EFI_LIGHTGRAY, EFI_BLACK));
    Print(L"[ ");
    uefi_call_wrapper(out->SetAttribute, 2, out, EFI_TEXT_ATTR(EFI_LIGHTGREEN, EFI_BLACK));
    Print(L"  OK  ");
    uefi_call_wrapper(out->SetAttribute, 2, out, EFI_TEXT_ATTR(EFI_LIGHTGRAY, EFI_BLACK));
    Print(L" ] ");
    uefi_call_wrapper(out->SetAttribute, 2, out, EFI_TEXT_ATTR(EFI_LIGHTGRAY, EFI_BLACK));
}

void _PrintInfo(EFI_SYSTEM_TABLE* SystemTable) {
    EFI_SIMPLE_TEXT_OUT_PROTOCOL* out = SystemTable->ConOut;
    uefi_call_wrapper(out->SetAttribute, 2, out, EFI_TEXT_ATTR(EFI_LIGHTGRAY, EFI_BLACK));
    Print(L"[ ");
    uefi_call_wrapper(out->SetAttribute, 2, out, EFI_TEXT_ATTR(EFI_LIGHTCYAN, EFI_BLACK));
    Print(L" INFO ");
    uefi_call_wrapper(out->SetAttribute, 2, out, EFI_TEXT_ATTR(EFI_LIGHTGRAY, EFI_BLACK));
    Print(L" ] ");
    uefi_call_wrapper(out->SetAttribute, 2, out, EFI_TEXT_ATTR(EFI_LIGHTGRAY, EFI_BLACK));
}
