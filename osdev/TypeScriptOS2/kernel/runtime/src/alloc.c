#include "int-defs.h"
#include "limine.h"

#define ALIGN 16
#define ALIGN_THIS_THING _Alignas(ALIGN)
#define HEAP_MAGIC 0xC0FFEE11DEADBEEFull

static bool initialised = false;

__attribute__((used, section(".limine_requests")))
static volatile struct limine_memmap_request memmap_req = {
    .id = { LIMINE_COMMON_MAGIC, 0x67cf3d9d378a806f, 0xe304acdfc50c3c62 }
};

__attribute__((used, section(".limine_requests")))
static volatile struct limine_hhdm_request hhdm_req = {
    .id = { LIMINE_COMMON_MAGIC, 0x48dcf1cb8ad2b852, 0x63984e959a98244b }
};

struct block {
    ALIGN_THIS_THING size_t size; // excluding da header
    uint64_t magic;
    struct block *prev, *next; 
    int free;
};

static struct block *head;
static size_t heap_size;

// yay spinlocks (edition minimal)
static char lock;

static uint64_t heap_lock(void)
{
    uint64_t flags;
    __asm__ volatile("pushfq; popq %0; cli" : "=r"(flags) :: "memory");
    while (__atomic_test_and_set(&lock, __ATOMIC_ACQUIRE))
        __asm__ volatile("pause");
    return flags;
}

static void heap_unlock(uint64_t flags)
{
    __atomic_clear(&lock, __ATOMIC_RELEASE);
    __asm__ volatile("pushq %0; popfq" :: "r"(flags) : "memory", "cc");
}


// begin stolen code
static int heap_init(void)
{
    struct limine_memmap_response *map = memmap_req.response;
    struct limine_hhdm_response *hhdm = hhdm_req.response;
    if (!map || !hhdm)
        return -1;

    struct limine_memmap_entry *best = NULL;
    for (uint64_t i = 0; i < map->entry_count; i++) {
        struct limine_memmap_entry *e = map->entries[i];
        if (e->type == LIMINE_MEMMAP_USABLE && (!best || e->length > best->length))
            best = e;
    }
    if (!best || best->length <= sizeof(struct block))
        return -1;

    head = (struct block *)(uintptr_t)(best->base + hhdm->offset);
    heap_size = (best->length - sizeof(struct block)) & ~(size_t)(ALIGN - 1);
    *head = (struct block){ .size = heap_size, .magic = HEAP_MAGIC, .free = 1 };initialised = true;
    return 0;
}

void *malloc(size_t n)
{
    if (!initialised) heap_init(); 

    if (n == 0 || n > heap_size) 
        return NULL;
    n = (n + ALIGN - 1) & ~(size_t)(ALIGN - 1);

    void *ret = NULL;
    uint64_t flags = heap_lock();

    for (struct block *b = head; b; b = b->next) { 
        if (!b->free || b->size < n)
            continue;

        if (b->size - n >= sizeof(struct block) + ALIGN) { 
            struct block *r = (struct block *)((uint8_t *)(b + 1) + n);
            *r = (struct block){ .size = b->size - n - sizeof(*r),
                                 .magic = HEAP_MAGIC,
                                 .prev = b, .next = b->next, .free = 1 };
            if (r->next)
                r->next->prev = r;
            b->next = r;
            b->size = n;
        }
        b->free = 0;
        ret = b + 1;
        break;
    }

    heap_unlock(flags);
    return ret;
}

static void merge_next(struct block *b)
{
    struct block *n = b->next;
    b->size += sizeof(*n) + n->size;
    b->next = n->next;
    if (b->next)
        b->next->prev = b;
    n->magic = 0;
}

void free(void *p)
{
    if (!p)
        return;

    struct block *b = (struct block *)p - 1;
    uint64_t flags = heap_lock();

    if (b->magic == HEAP_MAGIC && !b->free) { 
        b->free = 1;
        if (b->next && b->next->free)
            merge_next(b);
        if (b->prev && b->prev->free)
            merge_next(b->prev);
    }

    heap_unlock(flags);
}
