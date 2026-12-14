TARGET_DIR := target
SRC_DIR := src
PART_DIR := $(TARGET_DIR)/efi-part
EFI_DIR := $(PART_DIR)/EFI
BOOT_DIR := $(EFI_DIR)/BOOT
TARGET_BINARY := $(BOOT_DIR)/BOOTX64.EFI

CC := gcc
LD := ld
OBJCOPY := objcopy

ARCH := x86_64

EFI_INC := /usr/include/efi
EFI_ARCH_INC := $(EFI_INC)/$(ARCH)

EFI_LIB := /usr/lib
EFI_CRT := $(EFI_LIB)/crt0-efi-$(ARCH).o
EFI_LDS := $(EFI_LIB)/elf_$(ARCH)_efi.lds

OVMF_DIR := /usr/share/edk2/x64
OVMF_CODE := $(OVMF_DIR)/OVMF_CODE.4m.fd
OVMF_VARS_TEMPLATE := $(OVMF_DIR)/OVMF_VARS.4m.fd
OVMF_VARS := $(TARGET_DIR)/OVMF_VARS.fd

CFLAGS := \
	-I$(EFI_INC) \
	-I$(EFI_ARCH_INC) \
	-Iinclude \
	-fpic \
	-ffreestanding \
	-fno-stack-protector \
	-fno-stack-check \
	-fshort-wchar \
	-MMD -MP \
	-mno-red-zone \
	-maccumulate-outgoing-args \
	-Wall \
	-Wextra \
	-O2

LDFLAGS := \
	-nostdlib \
	-znocombreloc \
	-shared \
	-Bsymbolic \
	-L$(EFI_LIB) \
	-T$(EFI_LDS)

OBJCOPY_FLAGS := \
	-j .text \
	-j .sdata \
	-j .data \
	-j .rodata \
	-j .dynamic \
	-j .dynsym \
	-j .rel \
	-j .rela \
	-j .rel.* \
	-j .rela.* \
	-j .reloc \
	-I elf64-x86-64 \
	-O efi-app-$(ARCH) \
	--subsystem=10

SOURCES := $(shell find $(SRC_DIR) -type f \( -name '*.c' -o -name '*.asm' \))
OBJECTS := $(patsubst $(SRC_DIR)/%.c,$(TARGET_DIR)/%.o,$(filter %.c,$(SOURCES))) \
           $(patsubst $(SRC_DIR)/%.asm,$(TARGET_DIR)/%.o,$(filter %.asm,$(SOURCES)))

.PHONY: all clean run dirs

all: $(TARGET_BINARY)

dirs:
	mkdir -p $(BOOT_DIR)

$(TARGET_DIR)/%.o: $(SRC_DIR)/%.c
	mkdir -p $(dir $@)
	$(CC) $(CFLAGS) -c $< -o $@

$(TARGET_DIR)/%.o: $(SRC_DIR)/%.asm
	mkdir -p $(dir $@)
	nasm -f elf64 $< -o $@

$(TARGET_DIR)/boot.so: $(OBJECTS)
	$(LD) $(LDFLAGS) \
		$(EFI_CRT) \
		$^ \
		-o $@ \
		-lefi \
		-lgnuefi

$(TARGET_BINARY): $(TARGET_DIR)/boot.so | dirs
	$(OBJCOPY) $(OBJCOPY_FLAGS) $< $@

$(OVMF_VARS):
	mkdir -p $(TARGET_DIR)
	cp $(OVMF_VARS_TEMPLATE) $(OVMF_VARS)

clean:
	rm -rf $(TARGET_DIR)

run: all $(OVMF_VARS)
	qemu-system-x86_64 \
		-serial stdio \
		-m 512M \
		-drive if=pflash,format=raw,unit=0,readonly=on,file=$(OVMF_CODE) \
		-drive if=pflash,format=raw,unit=1,file=$(OVMF_VARS) \
		-drive format=raw,file=fat:rw:$(PART_DIR)

-include $(OBJECTS:.o=.d)
-include tests/test_kernel.mk
