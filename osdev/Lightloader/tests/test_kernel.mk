test-kernel:
	gcc -m64 \
		-ffreestanding \
		-fno-pie \
		-fno-stack-protector \
		-fno-builtin \
		-nostdlib \
		-static \
		-Wall -Wextra \
		-T tests/test_kernel.ld \
		-o $(PART_DIR)/kernel.bin \
		tests/test_kernel.c 
