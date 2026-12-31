"""Browser model calls are asynchronous. This finds every function that (directly or through
others) makes one, and turns it into a coroutine that is awaited. Run by build.py."""
import ast, pathlib, re
def convert(root: pathlib.Path, seeds: set[tuple[str, str]]):
    files = {p: p.read_text() for p in root.rglob('*.py')}
    asyncs = set(seeds)  # (class or '', function)
    names = lambda: {n for _, n in asyncs}
    # methods that share a name with something harmless: only awaited on these receivers
    recv = {'run': ('_segnet_inference', 'self.session', 'self.model'), 'predict': ('model', 'inference', 'get_model()', 'staff_relations.get_model()', '_model'), 'generate': ('self.encoder', 'self.decoder'), 'read': ('reader', '_get_reader()', '_reader'), 'extract': ()}
    def hit(call):
        f = call.func
        if isinstance(f, ast.Name): return f.id in names() and (f.id not in recv or f.id == 'extract')
        if isinstance(f, ast.Attribute) and f.attr in names():
            if f.attr in recv: return ast.unparse(f.value) in recv[f.attr] or 'get_model(' in ast.unparse(f.value) and f.attr == 'predict'
            return True
        return False
    changed = True; edits = {}
    while changed:
        changed = False; edits = {p: [] for p in files}
        for p, src in files.items():
            tree = ast.parse(src)
            def walk(node, cls, fn):
                for c in ast.iter_child_nodes(node):
                    if isinstance(c, ast.ClassDef): walk(c, c.name, None); continue
                    if isinstance(c, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        if (cls, c.name) in asyncs and isinstance(c, ast.FunctionDef): edits[p].append((c.lineno, c.col_offset, 'def'))
                        walk(c, cls, c); continue
                    if isinstance(c, ast.Call) and hit(c) and fn is not None:
                        nonlocal changed
                        if (cls, fn.name) not in asyncs: asyncs.add((cls, fn.name)); changed = True
                        edits[p].append((c.lineno, c.col_offset, 'call', c.end_lineno, c.end_col_offset))
                    walk(c, cls, fn)
            walk(tree, '', None)
    for p, es in edits.items():
        if not es: continue
        lines = files[p].split('\n'); ins = []
        for e in es:
            if e[2] == 'def': ins.append((e[0], e[1], 'async '))
            else: ins += [(e[0], e[1], '(await '), (e[3], e[4], ')')]
        for ln, col, s in sorted(set(ins), reverse=True):
            b = lines[ln-1].encode(); lines[ln-1] = (b[:col] + s.encode() + b[col:]).decode()
        out = '\n'.join(lines); ast.parse(out); p.write_text(out)
    return sorted(asyncs)
