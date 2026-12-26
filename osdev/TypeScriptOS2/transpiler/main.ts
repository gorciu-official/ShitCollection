// deno run --allow-read --allow-write js2c.ts input.js out.c

// ───────────── LEXER ─────────────
type Kind =
    | "ident" | "string" | "number" | "punct" | "eof"
    | "tpl_full" | "tpl_head" | "tpl_mid" | "tpl_tail"; // kawałki `a ${b} c`
interface Token {
    kind: Kind;
    value: string;
    line: number;
    newlineBefore: boolean;
}

const ESCAPES: Record<string, string> = {
    n: "\n",
    t: "\t",
    r: "\r",
    b: "\b",
    f: "\f",
    v: "\v",
    "0": "\0",
};

function lex(src: string): Token[] {
    const tokens: Token[] = [];
    // flaga "y" = dopasowanie dokładnie od pozycji lastIndex
    const rules: [Kind | "skip", RegExp][] = [
        ["skip", /\s+|\/\/[^\n\r]*|\/\*[\s\S]*?\*\//y],
        ["ident", /[\p{ID_Start}$_][\p{ID_Continue}$]*/uy],
        [
            "number",
            /0[xX][0-9a-fA-F]+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/y,
        ],
        [
            "string",
            /"(?:\\(?:\r\n|[\s\S])|[^"\\\n\r])*"|'(?:\\(?:\r\n|[\s\S])|[^'\\\n\r])*'/y,
        ],
        // kolejność ma znaczenie: dłuższe operatory najpierw
        [
            "punct",
            /=>|===|!==|>>>=|<<=|>>=|>>>|==|!=|<=|>=|<<|>>|&&|\|\||\+\+|--|[+\-*\/%&|^]=|[(){}\[\];:,.+\-*\/%<>=!&|^~]/y,
        ],
    ];
    let pos = 0, line = 1, newlineBefore = false;

    // dla każdego otwartego ${ : liczba niedomkniętych '{' w środku
    const braces: number[] = [];
    const chunk = /((?:\\[\s\S]|\$(?!\{)|[^\\`$])*)(`|\$\{)/y;

    // czyta tekst szablonu po '`' (head) albo po '}' zamykającym ${
    function template(head: boolean) {
        chunk.lastIndex = pos + 1;
        const match = chunk.exec(src);
        if (!match) throw new SyntaxError(`linia ${line}: niezamknięty szablon`);
        const [, raw, end] = match;
        const open = end !== "`";
        const kind: Kind = head ? (open ? "tpl_head" : "tpl_full") : (open ? "tpl_mid" : "tpl_tail");
        tokens.push({ kind, value: unescape(raw.replace(/\r\n?/g, "\n")), line, newlineBefore });
        newlineBefore = false;
        line += raw.split("\n").length - 1;
        pos = chunk.lastIndex;
        if (open) braces.push(0);
    }

    outer: while (pos < src.length) {
        if (src[pos] === "`") {
            template(true);
            continue;
        }
        if (src[pos] === "}" && braces.at(-1) === 0) {
            braces.pop();
            template(false);
            continue;
        }
        if (braces.length && src[pos] === "{") braces[braces.length - 1]++;
        if (braces.length && src[pos] === "}") braces[braces.length - 1]--;
        for (const [kind, re] of rules) {
            re.lastIndex = pos;
            const text = re.exec(src)?.[0];
            if (text === undefined) continue;
            if (kind !== "skip") {
                const value = kind === "string"
                    ? unescape(text.slice(1, -1))
                    : text;
                tokens.push({ kind, value, line, newlineBefore });
                newlineBefore = false;
            }
            const newlines = text.split("\n").length - 1;
            line += newlines;
            if (newlines && kind === "skip") newlineBefore = true;
            pos = re.lastIndex;
            continue outer;
        }
        throw new SyntaxError(
            `linia ${line}: nieoczekiwany znak '${src[pos]}'`,
        );
    }
    if (braces.length) throw new SyntaxError(`linia ${line}: niezamknięty szablon`);
    tokens.push({ kind: "eof", value: "<eof>", line, newlineBefore: true });
    return tokens;
}

function unescape(s: string): string {
    return s.replace(
        /\\(?:u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|(\r\n|[\s\S]))/g,
        (_, u1, u2, x, c) => {
            const hex = u1 ?? u2 ?? x;
            if (hex) return String.fromCodePoint(parseInt(hex, 16));
            if (c === "\n" || c === "\r\n" || c === "\r") return "";
            return ESCAPES[c] ?? c;
        },
    );
}

// ───────────── PARSER ─────────────
type Expr =
    | { type: "String"; value: string }
    | { type: "Number"; value: number }
    | { type: "Template"; parts: Expr[] }
    | { type: "Identifier"; name: string }
    | { type: "Array"; elements: Expr[] }
    | { type: "Member"; object: Expr; property: string }
    | { type: "Index"; object: Expr; index: Expr }
    | { type: "Call"; callee: Expr; args: Expr[] }
    | { type: "Arrow"; body: Stmt[] }
    | { type: "FunctionExpr"; params: string[]; body: Stmt[] } // tylko dla enumów
    | { type: "Object"; props: { key: Expr; value: Expr }[] } // enumy i stałe tablice
    | { type: "Unary"; op: string; arg: Expr }
    | { type: "Binary"; op: string; left: Expr; right: Expr }
    | { type: "Assign"; op: string; target: Expr; value: Expr }
    | { type: "Update"; op: string; target: Expr; prefix: boolean };
type DeclKind = "let" | "const" | "var";
type Decl = { name: string; init?: Expr };
type Case = { test?: Expr; body: Stmt[] }; // brak test = default
type Stmt =
    | { type: "Switch"; value: Expr; cases: Case[] }
    | { type: "ExprStmt"; expr: Expr }
    | { type: "Var"; kind: DeclKind; decls: Decl[] }
    | { type: "Function"; name: string; params: string[]; body: Stmt[] }
    | { type: "Return"; value?: Expr }
    | { type: "If"; test: Expr; then: Stmt; else?: Stmt }
    | { type: "While"; test: Expr; body: Stmt }
    | { type: "For"; init?: Stmt; test?: Expr; update?: Expr; body: Stmt }
    | { type: "Block"; body: Stmt[] }
    | { type: "Break" }
    | { type: "Continue" }
    | { type: "Empty" };

const KEYWORDS = new Set(
    "let const var function return if else for while do break continue new class switch case default"
        .split(" "),
);

// im wyższa liczba, tym mocniej wiąże operator
const PRECEDENCE: Record<string, number> = {
    "||": 1, "&&": 2, "|": 3, "^": 4, "&": 5,
    "==": 6, "!=": 6, "===": 6, "!==": 6,
    "<": 7, ">": 7, "<=": 7, ">=": 7,
    "<<": 8, ">>": 8, ">>>": 8,
    "+": 9, "-": 9, "*": 10, "/": 10, "%": 10,
};

const ASSIGN_OPS = new Set(
    "= += -= *= /= %= &= |= ^= <<= >>= >>>=".split(" "),
);

const assignable = (e: Expr) => e.type === "Identifier" || e.type === "Index";

function parse(tokens: Token[]): Stmt[] {
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];
    const is = (v: string) => peek().kind === "punct" && peek().value === v;
    const eat = (v: string) => is(v) && (pos++, true);
    const isWord = (w: string) => peek().kind === "ident" && peek().value === w;
    const eatWord = (w: string) => isWord(w) && (pos++, true);
    const isDecl = () => isWord("let") || isWord("const") || isWord("var");
    const fail = (msg: string): never => {
        throw new SyntaxError(
            `linia ${peek().line}: ${msg}, dostałem '${peek().value}'`,
        );
    };
    const expect = (v: string) => {
        if (!eat(v)) fail(`oczekiwano '${v}'`);
    };
    const name = (): string => {
        if (peek().kind !== "ident" || KEYWORDS.has(peek().value)) {
            fail("oczekiwano nazwy");
        }
        return next().value;
    };
    // uproszczone ASI: średnik można pominąć przed '}', EOF lub nową linią
    const atEnd = () =>
        is(";") || is("}") || peek().kind === "eof" || peek().newlineBefore;
    const semi = () => {
        if (!eat(";") && !atEnd()) fail("oczekiwano ';'");
    };

    function block(): Stmt[] {
        expect("{");
        const body: Stmt[] = [];
        while (!eat("}")) body.push(statement());
        return body;
    }

    function condition(): Expr {
        expect("(");
        const test = expression();
        expect(")");
        return test;
    }

    // lista wyrażeń po przecinku, aż do znaku zamykającego (dozwolony końcowy przecinek)
    function list(close: string): Expr[] {
        const items: Expr[] = [];
        while (!eat(close)) {
            items.push(expression());
            if (!is(close)) expect(",");
        }
        return items;
    }

    function parameters(): string[] {
        const params: string[] = [];
        expect("(");
        while (!eat(")")) {
            params.push(name());
            if (!is(")")) expect(",");
        }
        return params;
    }

    function switchStatement(): Stmt {
        const value = condition();
        const cases: Case[] = [];
        expect("{");
        while (!eat("}")) {
            let test: Expr | undefined;
            if (eatWord("case")) test = expression();
            else if (!eatWord("default")) fail("oczekiwano 'case' lub 'default'");
            else if (cases.some((c) => !c.test)) fail("drugi 'default'");
            expect(":");
            const body: Stmt[] = [];
            while (!is("}") && !isWord("case") && !isWord("default")) body.push(statement());
            cases.push({ test, body });
        }
        return { type: "Switch", value, cases };
    }

    function declaration(): Stmt {
        const kind = next().value as DeclKind;
        const decls: Decl[] = [];
        do {
            const id = name();
            const init = eat("=") ? expression() : undefined;
            if (kind === "const" && !init) fail("const wymaga wartości");
            decls.push({ name: id, init });
        } while (eat(","));
        return { type: "Var", kind, decls };
    }

    function statement(): Stmt {
        if (eat(";")) return { type: "Empty" };
        if (is("{")) return { type: "Block", body: block() };
        if (isDecl()) {
            const decl = declaration();
            semi();
            return decl;
        }
        if (eatWord("function")) {
            const id = name();
            const params = parameters();
            return { type: "Function", name: id, params, body: block() };
        }
        if (eatWord("switch")) return switchStatement();
        if (eatWord("return")) {
            const value = atEnd() ? undefined : expression();
            semi();
            return { type: "Return", value };
        }
        if (eatWord("if")) {
            const test = condition();
            const then = statement();
            const otherwise = eatWord("else") ? statement() : undefined;
            return { type: "If", test, then, else: otherwise };
        }
        if (eatWord("while")) {
            const test = condition();
            return { type: "While", test, body: statement() };
        }
        if (eatWord("for")) {
            expect("(");
            let init: Stmt | undefined;
            if (isDecl()) init = declaration();
            else if (!is(";")) init = { type: "ExprStmt", expr: expression() };
            expect(";");
            const test = is(";") ? undefined : expression();
            expect(";");
            const update = is(")") ? undefined : expression();
            expect(")");
            return { type: "For", init, test, update, body: statement() };
        }
        for (const [word, type] of [["break", "Break"], ["continue", "Continue"]] as const) {
            if (eatWord(word)) {
                semi();
                return { type };
            }
        }
        const expr = expression();
        semi();
        return { type: "ExprStmt", expr };
    }

    function expression(): Expr {
        const left = binary(1);
        if (peek().kind === "punct" && ASSIGN_OPS.has(peek().value)) {
            if (!assignable(left)) fail("można przypisać tylko do zmiennej lub elementu tablicy");
            const op = next().value;
            return { type: "Assign", op, target: left, value: expression() };
        }
        return left;
    }

    function binary(min: number): Expr {
        let left = unary();
        while (peek().kind === "punct" && (PRECEDENCE[peek().value] ?? 0) >= min) {
            const op = next().value;
            const right = binary(PRECEDENCE[op] + 1);
            left = { type: "Binary", op, left, right };
        }
        return left;
    }

    function update(op: string, target: Expr, prefix: boolean): Expr {
        if (!assignable(target)) return fail(`'${op}' wymaga zmiennej lub elementu tablicy`);
        return { type: "Update", op, target, prefix };
    }

    function unary(): Expr {
        if (is("!") || is("-") || is("+") || is("~")) {
            const op = next().value;
            return { type: "Unary", op, arg: unary() };
        }
        if (is("++") || is("--")) {
            const op = next().value;
            return update(op, unary(), true);
        }
        const expr = postfix();
        if ((is("++") || is("--")) && !peek().newlineBefore) {
            return update(next().value, expr, false);
        }
        return expr;
    }

    function postfix(): Expr {
        let expr = primary();
        while (true) {
            if (eat(".")) {
                if (peek().kind !== "ident") fail("oczekiwano nazwy po '.'");
                expr = { type: "Member", object: expr, property: next().value };
            } else if (eat("[")) {
                const index = expression();
                expect("]");
                expr = { type: "Index", object: expr, index };
            } else if (eat("(")) {
                expr = { type: "Call", callee: expr, args: list(")") };
            } else return expr;
        }
    }

    // { a: 1, "b": 2, 3: 4, [E.A]: 5 }, '{' już zjedzone
    function objectLiteral(): Expr {
        const props: { key: Expr; value: Expr }[] = [];
        while (!eat("}")) {
            let key: Expr;
            if (eat("[")) {
                key = expression();
                expect("]");
            } else {
                const t = peek();
                if (t.kind === "number") key = { type: "Number", value: Number(t.value) };
                else if (t.kind === "string" || t.kind === "ident") key = { type: "String", value: t.value };
                else fail("oczekiwano klucza");
                next();
            }
            expect(":");
            props.push({ key: key!, value: expression() });
            if (!is("}")) expect(",");
        }
        return { type: "Object", props };
    }

    function template(): Expr {
        const parts: Expr[] = [];
        const text = () => {
            const { value } = next();
            if (value) parts.push({ type: "String", value });
        };
        text(); // tpl_head
        while (true) {
            parts.push(expression());
            if (peek().kind === "tpl_tail") break;
            if (peek().kind !== "tpl_mid") fail("oczekiwano '}'");
            text();
        }
        text(); // tpl_tail
        return { type: "Template", parts };
    }

    function primary(): Expr {
        const t = peek();
        if (t.kind === "tpl_head") return template();
        if (t.kind === "string" || t.kind === "tpl_full") {
            return next(), { type: "String", value: t.value };
        }
        if (t.kind === "number") {
            return next(), { type: "Number", value: Number(t.value) };
        }
        if (eatWord("function")) {
            const params = parameters();
            return { type: "FunctionExpr", params, body: block() };
        }
        if (t.kind === "ident") {
            // nie ma osobnego typu bool: true/false to 1/0
            if (t.value === "true" || t.value === "false") {
                return next(), { type: "Number", value: Number(t.value === "true") };
            }
            return { type: "Identifier", name: name() };
        }
        if (eat("{")) return objectLiteral();
        if (eat("[")) return { type: "Array", elements: list("]") };
        if (eat("(")) {
            // '()' to początek arrow function, inaczej zwykłe nawiasy
            if (eat(")")) {
                expect("=>");
                return { type: "Arrow", body: block() };
            }
            const inner = expression();
            expect(")");
            return inner;
        }
        return fail("oczekiwano wyrażenia");
    }

    const program: Stmt[] = [];
    while (peek().kind !== "eof") program.push(statement());
    return program;
}

// ───────────── CODEGEN ─────────────
const RUNTIME = `// Hello world!
#include "js-builtin-impl.h"
`;

const BUILTINS: Set<string> = new Set([
    "js$__builtin_memory_write",
    "js$__builtin_memory_read",
    "js$__builtin_port_read",
    "js$__builtin_port_write",
    "js$__builtin_free"
]);

const T = "js_compiler_internal$js_value";
const UNDEFINED = "js_compiler_internal$undefined()";

const BINARY: Record<string, string> = {
    "+": "add", "-": "sub", "*": "mul", "/": "div", "%": "mod",
    "==": "eq", "===": "eq", "!=": "ne", "!==": "ne",
    "<": "lt", ">": "gt", "<=": "le", ">=": "ge",
    "&": "band", "|": "bor", "^": "bxor",
    "<<": "shl", ">>": "shr", ">>>": "ushr",
};
const UNARY: Record<string, string> = {
    "!": "not", "-": "neg", "+": "plus", "~": "bnot",
};

function cString(s: string): string {
    let out = "";
    const bytes = new TextEncoder().encode(s);
    for (const b of bytes) {
        const ch = String.fromCharCode(b);
        if (ch === '"' || ch === "\\" || ch === "?") out += "\\" + ch;
        else if (b >= 32 && b < 127) out += ch;
        else out += "\\" + b.toString(8).padStart(3, "0");
    }
    return `js_compiler_internal$string("${out}", ${bytes.length})`;
}

function cNumber(n: number): string {
    let s = Number.isFinite(n) ? String(n) : "1.0 / 0.0";
    if (/^\d+$/.test(s)) s += ".0"; // inaczej duże liczby przepełnią int w C
    return `js_compiler_internal$number(${s})`;
}

function path(e: Expr): string {
    if (e.type === "Identifier") return `js$${e.name}`;
    if (e.type === "Member") return `${path(e.object)}$${e.property}`;
    throw new Error(`nieobsługiwany element ścieżki: ${e.type}`);
}

// var ma zasięg funkcji, więc szukamy też w blokach i pętlach
function varNames(s: Stmt | undefined): string[] {
    switch (s?.type) {
        case "Var":
            return s.kind === "var" ? s.decls.map((d) => d.name) : [];
        case "Block":
            return s.body.flatMap(varNames);
        case "If":
            return [...varNames(s.then), ...varNames(s.else)];
        case "While":
            return varNames(s.body);
        case "For":
            return [...varNames(s.init), ...varNames(s.body)];
        case "Switch":
            return s.cases.flatMap((c) => c.body.flatMap(varNames));
        default:
            return [];
    }
}

// ───────────── ENUMY ─────────────
interface Enum {
    members: Map<string, Expr>;
    lookup: Map<number | string, Expr>; // dla dostępu z niestałym kluczem
}

function constant(e: Expr): number | undefined {
    if (e.type === "Number") return e.value;
    if (e.type === "Unary" && e.op === "-" && e.arg.type === "Number") return -e.arg.value;
}

// rozpoznaje wyjście tsc/esbuild: (function (E2) {...})(E || (E = {}))
function matchEnum(s: Stmt): [string, Enum] | undefined {
    if (s.type !== "ExprStmt" || s.expr.type !== "Call") return;
    const { callee, args } = s.expr;
    if (callee.type !== "FunctionExpr" || callee.params.length !== 1 || args.length !== 1) return;
    const [arg] = args;
    if (arg.type !== "Binary" || arg.op !== "||" || arg.left.type !== "Identifier") return;
    const param = callee.params[0];
    const result: Enum = { members: new Map(), lookup: new Map() };

    // E2["klucz"] = wartość
    const entry = (e: Expr) => {
        if (
            e.type !== "Assign" || e.op !== "=" || e.target.type !== "Index" ||
            e.target.object.type !== "Identifier" || e.target.object.name !== param
        ) return;
        return { key: e.target.index, value: e.value };
    };

    for (const line of callee.body) {
        const outer = line.type === "ExprStmt" ? entry(line.expr) : undefined;
        if (!outer) return;
        const inner = entry(outer.key); // liczbowy: E2[E2["A"] = 0] = "A"
        const { key, value } = inner ?? outer;
        if (key.type !== "String") return;
        const n = constant(value);
        if (n === undefined && value.type !== "String") return;
        result.members.set(key.value, value);
        if (inner && n !== undefined) result.lookup.set(n, key);
    }
    return [arg.left.name, result];
}

// literał, ujemna liczba albo E.A / E["A"] ze znanego enuma
function fold(e: Expr, enums: Map<string, Enum>): Expr {
    if (e.type === "String" || e.type === "Number") return e;
    const n = constant(e);
    if (n !== undefined) return { type: "Number", value: n };
    if ((e.type === "Member" || e.type === "Index") && e.object.type === "Identifier") {
        const key = e.type === "Member" ? e.property : e.index.type === "String" ? e.index.value : undefined;
        const found = key === undefined ? undefined : enums.get(e.object.name)?.members.get(key);
        if (found) return fold(found, enums);
    }
    throw new Error("obiekt może zawierać tylko stałe klucze i wartości");
}

function table(props: { key: Expr; value: Expr }[], enums: Map<string, Enum>): Enum {
    const result: Enum = { members: new Map(), lookup: new Map() };
    for (const prop of props) {
        const key = fold(prop.key, enums) as Extract<Expr, { type: "String" | "Number" }>;
        const value = fold(prop.value, enums);
        const text = String(key.value);
        // w JS o[1] i o["1"] to to samo
        const n = Number(text);
        result.members.set(text, value);
        result.lookup.set(String(n) === text ? n : text, value);
    }
    return result;
}

function extractEnums(program: Stmt[]) {
    const enums = new Map<string, Enum>();
    const rest = program.filter((s) => {
        const found = matchEnum(s);
        if (found) enums.set(...found);
        return !found;
    });
    // usuwamy też "var E;" i obiekty-tablice, w C ich nie ma
    const cleaned = rest.map((s): Stmt => {
        if (s.type !== "Var") return s;
        const decls = s.decls.filter((d) => {
            if (d.init?.type === "Object") {
                enums.set(d.name, table(d.init.props, enums));
                return false;
            }
            return d.init || !enums.has(d.name);
        });
        return { ...s, decls };
    });
    return { enums, rest: cleaned };
}

const indent = (code: string) => code.replace(/^(?=.)/gm, "    ");

interface Scope {
    vars: Map<string, { c: string; kind: DeclKind }>;
    boundary: boolean; // true = początek funkcji
}

function generate(source: Stmt[]): string {
    const { enums, rest: program } = extractEnums(source);
    const lambdas: string[] = [];
    const arrays: string[] = []; // statyczna pamięć dla tablic
    let counter = 0;
    let inFunction = false;
    let loopDepth = 0;
    let switchDepth = 0;

    const globals: Scope = { vars: new Map(), boundary: false };
    let scopes: Scope[] = [globals];
    const userFunctions = new Set<string>();

    function declare(name: string, kind: DeclKind): string {
        const scope = scopes[scopes.length - 1];
        if (scope.vars.has(name)) throw new Error(`ponowna deklaracja: ${name}`);
        const c = scope === globals ? `js$${name}` : `js$${name}$${counter++}`;
        scope.vars.set(name, { c, kind });
        return c;
    }

    // zwraca nazwy C nowo zadeklarowanych zmiennych
    function hoistVars(stmts: Stmt[]): string[] {
        const scope = scopes[scopes.length - 1];
        return [...new Set(stmts.flatMap(varNames))].flatMap((name) => {
            const found = scope.vars.get(name);
            if (!found) return [declare(name, "var")];
            if (found.kind !== "var") throw new Error(`ponowna deklaracja: ${name}`);
            return [];
        });
    }

    function lookup(name: string) {
        let crossed = false;
        for (let i = scopes.length - 1; i >= 0; i--) {
            const found = scopes[i].vars.get(name);
            if (found) {
                if (crossed && i > 0) {
                    throw new Error(`domknięcia nie są obsługiwane: ${name}`);
                }
                return found;
            }
            crossed ||= scopes[i].boundary;
        }
        throw new Error(`nieznana zmienna: ${name}`);
    }

    function writable(name: string): string {
        const v = lookup(name);
        if (v.kind === "const") throw new Error(`przypisanie do const: ${name}`);
        return v.c;
    }

    function scoped<R>(boundary: boolean, fn: () => R): R {
        scopes.push({ vars: new Map(), boundary });
        try {
            return fn();
        } finally {
            scopes.pop();
        }
    }

    // C nie gwarantuje kolejności obliczania argumentów, a JS tak,
    // więc najpierw zapisujemy je po kolei do zmiennych (GNU statement expression)
    function ordered(values: string[], use: (names: string[]) => string) {
        const names = values.map(() => `js$tmp$${counter++}`);
        const temps = values.map((v, i) => `${T} ${names[i]} = ${v}; `).join("");
        return `({ ${temps}${use(names)}; })`;
    }

    const op = (name: string) => `js_compiler_internal$${name}`;
    const truthy = (e: Expr) => `${op("truthy")}(${expr(e)})`;

    // daje 'use' l-wartość C; obiekt i indeks są obliczane dokładnie raz
    function lvalue(target: Expr, use: (c: string) => string): string {
        if (target.type === "Identifier") return use(writable(target.name));
        if (target.type !== "Index") throw new Error(`nie można przypisać do: ${target.type}`);
        return ordered([expr(target.object), expr(target.index)], ([a, i]) => {
            const ref = `js$ref$${counter++}`;
            return `${T} *${ref} = ${op("at")}(${a}, ${i}); ${use(`(*${ref})`)}`;
        });
    }

    // nowa statyczna tablica; każde miejsce w kodzie ma własny, jeden bufor
    function storage(length: number): string {
        const name = `js$arr$${counter++}`;
        arrays.push(`static ${T} ${name}[${Math.max(length, 1)}];`);
        return name;
    }

    // Array(N): N elementów undefined, N musi być stałą
    function sizedArray(args: Expr[]): string {
        const [size] = args;
        if (args.length !== 1 || size.type !== "Number" || !Number.isInteger(size.value)) {
            throw new Error("Array(n) wymaga jednej stałej liczby całkowitej");
        }
        const store = storage(size.value);
        const i = `js$tmp$${counter++}`;
        return `({ for (size_t ${i} = 0; ${i} < ${size.value}; ${i}++) ${store}[${i}] = ${UNDEFINED}; ` +
            `${op("array")}(${store}, ${size.value}); })`;
    }

    // E.A, E["A"], E[n]; undefined gdy to nie jest dostęp do enuma
    function enumAccess(object: Expr, key: Expr): string | undefined {
        if (object.type !== "Identifier" || scopes.some((s) => s.vars.has(object.name))) return;
        const found = enums.get(object.name);
        if (!found) return;
        if (key.type === "String") {
            const value = found.members.get(key.value);
            if (!value) throw new Error(`brak w enumie: ${object.name}.${key.value}`);
            return expr(value);
        }
        // niestały klucz: łańcuch porównań
        return ordered([expr(key)], ([k]) =>
            [...found.lookup].reduceRight(
                (other, [id, value]) => {
                    const c = typeof id === "number" ? cNumber(id) : cString(id);
                    return `${op("truthy")}(${op("eq")}(${k}, ${c})) ? ${expr(value)} : (${other})`;
                },
                UNDEFINED,
            ));
    }

    function switchCode(s: Extract<Stmt, { type: "Switch" }>): string {
        return scoped(false, () => {
            if (s.cases.some((c) => c.body.some((x) => x.type === "Var" && x.kind !== "var"))) {
                throw new Error("let/const w case wymaga klamer { }");
            }
            // C nie zrobi switcha po strukturze: wybieramy numer case'a, resztę robi C
            const value = `js$tmp$${counter++}`;
            const match = `js$tmp$${counter++}`;
            let code = `${T} ${value} = ${expr(s.value)};\n`;
            code += `int ${match} = ${s.cases.findIndex((c) => !c.test)};\n`;
            const tests = s.cases.flatMap((c, i) =>
                c.test
                    ? [`if (${op("truthy")}(${op("eq")}(${value}, ${expr(c.test)}))) ${match} = ${i};\n`]
                    : []
            );
            code += tests.join("else ");
            switchDepth++;
            const clauses = s.cases.map((c, i) => `case ${i}: ;\n${indent(body(c.body))}`).join("");
            switchDepth--;
            code += `switch (${match}) {\n${clauses}}\n`;
            return `{\n${indent(code)}}\n`;
        });
    }

    // jeden malloc na cały wynik
    function templateCode(parts: Expr[]): string {
        return ordered(parts.map(expr), (names) => {
            const list = `js$parts$${counter++}`;
            const result = `js$tmp$${counter++}`;
            // zagnieżdżony szablon jest już skopiowany i nikt inny go nie widzi
            const frees = names
                .filter((_, i) => parts[i].type === "Template")
                .map((n) => `${op("release")}(${n}); `)
                .join("");
            return `${T} ${list}[] = { ${names.join(", ")} }; ` +
                `${T} ${result} = ${op("template")}(${list}, ${names.length}); ${frees}${result}`;
        });
    }

    function expr(e: Expr): string {
        switch (e.type) {
            case "String":
                return cString(e.value);
            case "Number":
                return cNumber(e.value);
            case "Template":
                return templateCode(e.parts);
            case "Identifier":
                if (e.name === "undefined") return UNDEFINED;
                return lookup(e.name).c;
            case "Array": {
                const values = e.elements.map(expr);
                const store = storage(values.length);
                // najpierw wszystkie wartości, potem zapis: a = [a[1], a[0]] działa
                return ordered(values, (n) =>
                    n.map((v, i) => `${store}[${i}] = ${v}; `).join("") +
                    `${op("array")}(${store}, ${n.length})`);
            }
            case "Index":
                return enumAccess(e.object, e.index) ?? ordered([expr(e.object), expr(e.index)], ([a, i]) => `*${op("at")}(${a}, ${i})`);
            case "Member": {
                const member = enumAccess(e.object, { type: "String", value: e.property });
                if (member) return member;
                if (e.property !== "length") throw new Error(`nieznana właściwość: ${e.property}`);
                return `${op("length")}(${expr(e.object)})`;
            }
            case "Unary":
                return `${op(UNARY[e.op])}(${expr(e.arg)})`;
            case "Binary": {
                const left = expr(e.left), right = expr(e.right);
                if (e.op === "&&" || e.op === "||") {
                    // short-circuit, wynikiem jest jeden z operandów
                    return ordered([left], ([a]) => {
                        const test = `${op("truthy")}(${a})`;
                        return e.op === "&&"
                            ? `${test} ? (${right}) : ${a}`
                            : `${test} ? ${a} : (${right})`;
                    });
                }
                return ordered([left, right], (n) => `${op(BINARY[e.op])}(${n.join(", ")})`);
            }
            case "Assign":
                return lvalue(e.target, (target) => {
                    if (e.op === "=") return `(${target} = ${expr(e.value)})`;
                    const fn = op(BINARY[e.op.slice(0, -1)]);
                    return ordered([target, expr(e.value)], ([a, b]) => `${target} = ${fn}(${a}, ${b})`);
                });
            case "Update":
                return lvalue(e.target, (target) => {
                    const fn = op(e.op === "++" ? "add" : "sub");
                    return ordered([`${op("plus")}(${target})`], ([old]) => {
                        const set = `${target} = ${fn}(${old}, ${cNumber(1)})`;
                        return e.prefix ? set : `${set}; ${old}`;
                    });
                });
            case "Call": {
                if (e.callee.type === "Arrow") {
                    if (e.args.length) {
                        throw new Error("argumenty lambdy nie są obsługiwane");
                    }
                    return `${lambda(e.callee.body)}()`;
                }
                if (e.callee.type === "Member" && e.callee.property === "charCodeAt") {
                    const values = [e.callee.object, e.args[0] ?? { type: "Number", value: 0 } as Expr].map(expr);
                    return ordered(values, (n) => `${op("char_code_at")}(${n.join(", ")})`);
                }
                if (e.callee.type === "Identifier" && e.callee.name === "Array" && !userFunctions.has("Array")) {
                    return sizedArray(e.args);
                }
                const name = path(e.callee);
                const isUser = e.callee.type === "Identifier" &&
                    userFunctions.has(e.callee.name) &&
                    !scopes.slice(1).some((s) => s.vars.has((e.callee as { name: string }).name));
                if (!isUser && !BUILTINS.has(name)) {
                    throw new Error(`nieznana funkcja: ${name}`);
                }
                const args = e.args.map(expr);
                if (args.length < 2) {
                    return `${name}(${[args.length, ...args].join(", ")})`;
                }
                return ordered(args, (n) => `${name}(${[n.length, ...n].join(", ")})`);
            }
            default:
                throw new Error(`nieobsługiwane wyrażenie: ${e.type}`);
        }
    }

    const block = (stmts: Stmt[]) => `{\n${indent(body(stmts))}}\n`;
    const body = (stmts: Stmt[]): string => stmts.map(stmt).join("");
    // ciało if/pętli zawsze w klamrach i z własnym zakresem
    const nested = (s: Stmt) =>
        scoped(false, () => block(s.type === "Block" ? s.body : [s]));

    function loop(s: Stmt): string {
        loopDepth++;
        try {
            return nested(s);
        } finally {
            loopDepth--;
        }
    }

    function varDecl(kind: DeclKind, { name, init }: Decl): string {
        if (kind === "var") {
            // deklaracja jest już wyniesiona, zostaje samo przypisanie
            if (!init) return "";
            const target = lookup(name);
            if (target.kind !== "var") throw new Error(`ponowna deklaracja: ${name}`);
            return `${target.c} = ${expr(init)};\n`;
        }
        const value = init ? expr(init) : UNDEFINED;
        // globalne są już zadeklarowane na górze pliku
        if (scopes.length === 1) return `js$${name} = ${value};\n`;
        return `${T} ${declare(name, kind)} = ${value};\n`;
    }

    function stmt(s: Stmt): string {
        switch (s.type) {
            case "ExprStmt":
                // dyrektywy typu "use strict" nic nie robią w C
                return s.expr.type === "String" ? "" : `${expr(s.expr)};\n`;
            case "Var":
                return s.decls.map((d) => varDecl(s.kind, d)).join("");
            case "Block":
                return scoped(false, () => block(s.body));
            case "If": {
                const test = truthy(s.test);
                const otherwise = s.else ? `else ${nested(s.else)}` : "";
                return `if (${test}) ${nested(s.then)}${otherwise}`;
            }
            case "While":
                return `while (${truthy(s.test)}) ${loop(s.body)}`;
            case "For":
                return scoped(false, () => {
                    const init = s.init ? stmt(s.init) : "";
                    const test = s.test ? truthy(s.test) : "";
                    const update = s.update ? expr(s.update) : "";
                    const code = `for (; ${test}; ${update}) ${loop(s.body)}`;
                    return `{\n${indent(init + code)}}\n`;
                });
            case "Return":
                if (!inFunction) throw new Error("return poza funkcją");
                return `return ${s.value ? expr(s.value) : UNDEFINED};\n`;
            case "Switch":
                return switchCode(s);
            case "Break":
            case "Continue":
                if (!loopDepth && !(s.type === "Break" && switchDepth)) {
                    throw new Error(`${s.type.toLowerCase()} poza pętlą`);
                }
                return `${s.type.toLowerCase()};\n`;
            case "Empty":
                return "";
            case "Function":
                throw new Error(`funkcje można definiować tylko na top level: ${s.name}`);
        }
    }

    // generuje ciało funkcji z czystymi zakresami lokalnymi
    function fnBody(params: string[], stmts: Stmt[]): string {
        const saved = { inFunction, loopDepth, switchDepth };
        inFunction = true;
        loopDepth = 0;
        switchDepth = 0;
        const code = scoped(true, () => {
            // parametry jako "var", bo 'var' może je powtórzyć
            const names = params.map((p) => declare(p, "var"));
            let head = names.map((n) => `${T} ${n} = ${UNDEFINED};\n`).join("");
            if (names.length) {
                head += "va_list ap;\nva_start(ap, argc);\n" +
                    names.map((n, i) => `if (argc > ${i}) ${n} = va_arg(ap, ${T});\n`).join("") +
                    "va_end(ap);\n";
            }
            head += hoistVars(stmts).map((c) => `${T} ${c} = ${UNDEFINED};\n`).join("");
            return head + body(stmts) + `return ${UNDEFINED};\n`;
        });
        ({ inFunction, loopDepth, switchDepth } = saved);
        return indent(code);
    }

    // C nie ma lambd, więc wynosimy je na top level
    function lambda(stmts: Stmt[]): string {
        const name = `js$lambda$${counter++}`;
        const code = fnBody([], stmts); // najpierw zagnieżdżone, żeby były zadeklarowane wyżej
        lambdas.push(`static ${T} ${name}(void) {\n${code}}\n`);
        return name;
    }

    // hoisting: najpierw zbieramy globalne i funkcje
    const declarations: string[] = [];
    const inits: string[] = [];
    const hoistGlobal = (c: string) => {
        declarations.push(`static ${T} ${c};`);
        inits.push(`${c} = ${UNDEFINED};\n`);
    };
    for (const s of program) {
        if (s.type === "Var" && s.kind !== "var") {
            for (const { name } of s.decls) hoistGlobal(declare(name, s.kind));
        } else if (s.type === "Function") {
            if (userFunctions.has(s.name)) throw new Error(`ponowna deklaracja: ${s.name}`);
            userFunctions.add(s.name);
            declarations.push(`static ${T} js$${s.name}(int argc, ...);`);
        }
    }
    hoistVars(program).forEach(hoistGlobal);
    for (const name of userFunctions) {
        if (globals.vars.has(name)) throw new Error(`ponowna deklaracja: ${name}`);
    }

    const functions: string[] = [];
    let main = inits.join("");
    for (const s of program) {
        if (s.type === "Function") {
            functions.push(
                `static ${T} js$${s.name}(int argc, ...) {\n${fnBody(s.params, s.body)}}\n`,
            );
        } else main += stmt(s);
    }

    scopes = [globals];
    return [
        RUNTIME,
        ...(arrays.length ? [arrays.join("\n") + "\n"] : []),
        ...(declarations.length ? [declarations.join("\n") + "\n"] : []),
        ...lambdas,
        ...functions,
        `int kmain(void) {\n${indent(main)}    return 0;\n}\n`,
    ].join("\n");
}

// ───────────── CLI ─────────────
const [input, output] = Deno.args;
if (!input) {
    console.error("użycie: js2c.ts <input.js> [output.c]");
    Deno.exit(1);
}
const c = generate(parse(lex(await Deno.readTextFile(input))));
if (output) await Deno.writeTextFile(output, c);
else console.log(c);
