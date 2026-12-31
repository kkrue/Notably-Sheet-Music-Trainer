"""Stands in for ONNX Runtime inside the browser: every call goes to onnxruntime-web, which
runs beside Python in scan-worker.js. Part of Sheet Music Trainer's fork of homr (AGPL-3.0)."""
import os
import js
import numpy as np
from pyodide.ffi import to_js

KINDS = {"float32": np.float32, "int64": np.int64, "uint8": np.uint8, "int32": np.int32}


def _out(a):
    """Numbers on their way to the model, as a typed array and its shape."""
    a = np.ascontiguousarray(a)
    return to_js(memoryview(a.reshape(-1))), to_js(list(a.shape))


class InferenceSession:
    def __init__(self, path, providers=None, **_):
        self.name = os.path.basename(str(path))

    async def run(self, output_names, inputs):
        names = list(inputs)
        data, dims = zip(*(_out(inputs[n]) for n in names))
        out = await js.smtRun(self.name, to_js(names), to_js(list(data)), to_js(list(dims)))
        return [np.asarray(o.data.to_py(), dtype=KINDS[o.type]).reshape([int(d) for d in o.dims.to_py()]) for o in out]


async def decode(context, max_len, eos):
    data, dims = _out(context.astype(np.float32))
    rows = (await js.smtDecode(data, dims, max_len, eos)).to_py()
    return [([int(v) for v in r[:6]], [float(r[6]), float(r[7])], (float(r[8]), float(r[9]))) for r in rows]


def get_available_providers():
    return ["CPUExecutionProvider"]


def set_default_logger_severity(_):
    pass
