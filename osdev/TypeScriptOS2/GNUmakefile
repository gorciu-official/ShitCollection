.PHONY: kernel

all: kernel
	rm -rf   target/iso_root
	mkdir -p target/iso_root/boot
	mkdir -p target/iso_root/boot/limine
	cp ./target/kernel.bin target/iso_root/boot/kernel.bin 
	cp ./kernel/meta/limine.conf target/iso_root/boot
	git clone https://github.com/Limine-Bootloader/Limine --branch v11.x-binary --depth 1 target/limine
	cp target/limine/limine-bios.sys target/iso_root/boot/limine/
	cp target/limine/limine-bios-cd.bin target/iso_root/boot/limine/
	cp target/limine/limine-uefi-cd.bin target/iso_root/boot/limine/
	xorriso -as mkisofs \
    	-b boot/limine/limine-bios-cd.bin \
    	-no-emul-boot \
    	-boot-load-size 4 \
    	-boot-info-table \
    	--efi-boot boot/limine/limine-uefi-cd.bin \
    	-efi-boot-part \
    	--efi-boot-image \
    	-isohybrid-gpt-basdat \
    	-o target/tsos2.iso \
    	target/iso_root	

kernel: deps 
	rm -rf target
	cd kernel && tsc && npm run esbuild
	mkdir -p target/c
	deno run -A ./transpiler/main.ts ./target/out.js ./target/c/kernel.c
	find kernel -type f \( -name '*.c' -o -name '*.h' \) -exec cp {} target/c/ \;
	gcc target/c/*.c -mgeneral-regs-only -Itarget/c -static -ffreestanding -nostdlib -fno-stack-protector -Tkernel/meta/linker.ld -g -o target/kernel.bin

deps:
	@echo "Installing Typescript and ESBuild from NPM"
	command -v npm >/dev/null 2>&1 || { echo -e "\033[91;1mNo NPM, install it from your distribution's package manager\033[0m"; exit 1; }
	npm install -g typescript
	cd kernel && npm install esbuild
