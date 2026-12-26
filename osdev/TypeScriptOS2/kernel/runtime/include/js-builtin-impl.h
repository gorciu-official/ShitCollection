#pragma once

#include "int-defs.h"

// null and int* definitions stolen from Utopia
//  (Utopia stole them from AurorOS)
#define NULL ((void*)0)

// yet another stolen Utopia code
typedef __builtin_va_list va_list;

#define va_start(ap, last) __builtin_va_start(ap, last)
#define va_arg(ap, type)   __builtin_va_arg(ap, type)
#define va_end(ap)         __builtin_va_end(ap)

// provided by the kernel
extern void *malloc(size_t size);
extern void free(void *ptr);

// yay builtins
typedef enum { JS_UNDEFINED, JS_STRING, JS_NUMBER, JS_ARRAY } js_compiler_internal$type;
typedef struct js_compiler_internal$value {
    js_compiler_internal$type type;
    const char *str;
    size_t len;
    int64_t num;
    struct js_compiler_internal$value *items; // only for JS_ARRAY
    int heap; // str comes from malloc
} js_compiler_internal$js_value;

static js_compiler_internal$js_value js_compiler_internal$undefined(void) { return (js_compiler_internal$js_value){ JS_UNDEFINED, (const char*)NULL, 0, 0, NULL, 0 }; }
static js_compiler_internal$js_value js_compiler_internal$string(const char *s, size_t len) { return (js_compiler_internal$js_value){ JS_STRING, s, len, 0, NULL, 0 }; }
static js_compiler_internal$js_value js_compiler_internal$number(int64_t n) { return (js_compiler_internal$js_value){ JS_NUMBER, (const char*)NULL, 0, n, NULL, 0 }; }
static inline js_compiler_internal$js_value js_compiler_internal$array(js_compiler_internal$js_value *items, size_t len) { return (js_compiler_internal$js_value){ JS_ARRAY, (const char*)NULL, len, 0, items, 0 }; }

// pointer to an element; traps on non-arrays, non-number and out of bounds indexes
static inline js_compiler_internal$js_value *js_compiler_internal$at(
    js_compiler_internal$js_value a, js_compiler_internal$js_value index) {
    if (a.type != JS_ARRAY || index.type != JS_NUMBER) __builtin_trap();
    if ((uint64_t)index.num >= a.len) __builtin_trap(); // negatives wrap to huge
    return &a.items[index.num];
}

static inline int64_t js_compiler_internal$to_number(js_compiler_internal$js_value v) {
    return v.type == JS_NUMBER ? v.num : 0;
}

static inline int js_compiler_internal$truthy(js_compiler_internal$js_value v) {
    if (v.type == JS_ARRAY) return 1;
    if (v.type == JS_STRING) return v.len != 0;
    return v.type == JS_NUMBER && v.num != 0;
}

static inline int js_compiler_internal$equals(
    js_compiler_internal$js_value a, js_compiler_internal$js_value b) {
    if (a.type != b.type) return 0;
    if (a.type == JS_NUMBER) return a.num == b.num;
    if (a.type == JS_UNDEFINED) return 1;
    if (a.type == JS_ARRAY) return a.items == b.items;
    if (a.len != b.len) return 0;
    for (size_t i = 0; i < a.len; i++)
        if (a.str[i] != b.str[i]) return 0;
    return 1;
}

// frees heap strings, does nothing for anything else (literals are safe)
static inline void js_compiler_internal$release(js_compiler_internal$js_value v) {
    if (v.type == JS_STRING && v.heap) free((void *)v.str);
}

// text of a value inside ${}; numbers are written into buf
static inline size_t js_compiler_internal$text(
    js_compiler_internal$js_value v, char buf[24], const char **out) {
    if (v.type == JS_STRING) { *out = v.str; return v.len; }
    if (v.type == JS_UNDEFINED) { *out = "undefined"; return 9; }
    if (v.type != JS_NUMBER) __builtin_trap(); // arrays are not supported
    uint64_t n = v.num < 0 ? 0 - (uint64_t)v.num : (uint64_t)v.num;
    size_t pos = 24;
    do { buf[--pos] = (char)('0' + n % 10); n /= 10; } while (n);
    if (v.num < 0) buf[--pos] = '-';
    *out = buf + pos;
    return 24 - pos;
}

static inline js_compiler_internal$js_value js_compiler_internal$template(
    const js_compiler_internal$js_value *parts, size_t count) {
    char buf[24];
    const char *text;
    size_t len = 0;
    for (size_t i = 0; i < count; i++)
        len += js_compiler_internal$text(parts[i], buf, &text);

    char *result = (char *)malloc(len + 1);
    if (!result) __builtin_trap();
    size_t pos = 0;
    for (size_t i = 0; i < count; i++) {
        size_t n = js_compiler_internal$text(parts[i], buf, &text);
        for (size_t j = 0; j < n; j++) result[pos++] = text[j];
    }
    result[pos] = 0;

    js_compiler_internal$js_value v = js_compiler_internal$string(result, len);
    v.heap = 1;
    return v;
}

static inline js_compiler_internal$js_value js$__builtin_free(int argc, ...) {
    if (argc != 1) __builtin_trap();
    va_list ap;
    va_start(ap, argc);
    js_compiler_internal$release(va_arg(ap, js_compiler_internal$js_value));
    va_end(ap);
    return js_compiler_internal$undefined();
}

#define JS_V js_compiler_internal$js_value
#define JS_N(v) js_compiler_internal$to_number(v)
#define JS_U(v) ((uint64_t)JS_N(v))
#define JS_I(v) ((int32_t)JS_N(v))
#define JS_BIN(name, result) \
    static inline JS_V js_compiler_internal$##name(JS_V a, JS_V b) { \
        return js_compiler_internal$number(result); \
    }
#define JS_UN(name, result) \
    static inline JS_V js_compiler_internal$##name(JS_V a) { \
        return js_compiler_internal$number(result); \
    }

JS_BIN(add, (int64_t)(JS_U(a) + JS_U(b)))
JS_BIN(sub, (int64_t)(JS_U(a) - JS_U(b)))
JS_BIN(mul, (int64_t)(JS_U(a) * JS_U(b)))
JS_BIN(eq, js_compiler_internal$equals(a, b))
JS_BIN(ne, !js_compiler_internal$equals(a, b))
JS_BIN(lt, JS_N(a) < JS_N(b))
JS_BIN(gt, JS_N(a) > JS_N(b))
JS_BIN(le, JS_N(a) <= JS_N(b))
JS_BIN(ge, JS_N(a) >= JS_N(b))
JS_BIN(band, JS_I(a) & JS_I(b))
JS_BIN(bor, JS_I(a) | JS_I(b))
JS_BIN(bxor, JS_I(a) ^ JS_I(b))
JS_BIN(shl, (int32_t)((uint32_t)JS_I(a) << (JS_I(b) & 31)))
JS_BIN(shr, JS_I(a) >> (JS_I(b) & 31))
JS_BIN(ushr, (uint32_t)JS_I(a) >> (JS_I(b) & 31))
JS_UN(neg, (int64_t)(0 - JS_U(a)))
JS_UN(plus, JS_N(a))
JS_UN(bnot, ~JS_I(a))
JS_UN(not, !js_compiler_internal$truthy(a))

static inline JS_V js_compiler_internal$div(JS_V a, JS_V b) {
    int64_t y = JS_N(b);
    if (y == 0) __builtin_trap();
    if (y == -1) return js_compiler_internal$neg(a);
    return js_compiler_internal$number(JS_N(a) / y);
}

static inline JS_V js_compiler_internal$mod(JS_V a, JS_V b) {
    int64_t y = JS_N(b);
    if (y == 0) __builtin_trap();
    return js_compiler_internal$number(y == -1 ? 0 : JS_N(a) % y);
}

static inline JS_V js_compiler_internal$length(JS_V s) {
    if (s.type != JS_STRING && s.type != JS_ARRAY) __builtin_trap();
    return js_compiler_internal$number(s.len);
}

static inline JS_V js_compiler_internal$char_code_at(JS_V s, JS_V index) {
    if (s.type != JS_STRING) __builtin_trap();
    uint64_t i = JS_U(index);
    if (i >= s.len) return js_compiler_internal$number(0);
    return js_compiler_internal$number((uint8_t)s.str[i]);
}

static inline JS_V js$__builtin_memory_write(int argc, ...) {
    if (argc < 2) __builtin_trap();
    va_list ap;
    va_start(ap, argc);
    uintptr_t addr = (uintptr_t)JS_N(va_arg(ap, JS_V));
    uint32_t value = (uint32_t)JS_N(va_arg(ap, JS_V));
    int size = argc > 2 ? JS_I(va_arg(ap, JS_V)) : 1;
    va_end(ap);
    if (size == 1) *(volatile uint8_t *)addr = (uint8_t)value;
    else if (size == 2) *(volatile uint16_t *)addr = (uint16_t)value;
    else if (size == 4) *(volatile uint32_t *)addr = value;
    else __builtin_trap();
    return js_compiler_internal$undefined();
}

static inline JS_V js$__builtin_memory_read(int argc, ...) {
    if (argc < 1) __builtin_trap();
    va_list ap;
    va_start(ap, argc);
    uintptr_t addr = (uintptr_t)JS_N(va_arg(ap, JS_V));
    int size = argc > 1 ? JS_I(va_arg(ap, JS_V)) : 1;
    va_end(ap);
    uint32_t value = 0;
    if (size == 1) value = *(volatile uint8_t *)addr;
    else if (size == 2) value = *(volatile uint16_t *)addr;
    else if (size == 4) value = *(volatile uint32_t *)addr;
    else __builtin_trap();
    return js_compiler_internal$number(value);
}

static inline JS_V js$__builtin_port_read(int argc, ...) {
    if (argc != 1) __builtin_trap();
    va_list ap;
    va_start(ap, argc);
    uint16_t port = (uint16_t)JS_I(va_arg(ap, JS_V));
    va_end(ap);
    uint8_t value;
    __asm__ volatile ("inb %1, %0" : "=a"(value) : "Nd"(port));
    return js_compiler_internal$number(value);
}

static inline JS_V js$__builtin_port_write(int argc, ...) {
    if (argc != 2) __builtin_trap();
    va_list ap;
    va_start(ap, argc);
    uint16_t port = (uint16_t)JS_I(va_arg(ap, JS_V));
    uint8_t value = (uint8_t)JS_I(va_arg(ap, JS_V));
    va_end(ap);
    __asm__ volatile ("outb %0, %1" : : "a"(value), "Nd"(port));
    return js_compiler_internal$undefined();
}

#undef JS_BIN
#undef JS_UN
#undef JS_I
#undef JS_U
#undef JS_N
#undef JS_V
