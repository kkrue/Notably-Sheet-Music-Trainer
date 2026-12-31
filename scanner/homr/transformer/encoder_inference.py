import numpy as np
import onnxruntime as ort

from homr.transformer.configs import Config
from homr.type_definitions import NDArray


class Encoder:
    """Runs in the browser's own model runner (Sheet Music Trainer fork)."""

    def __init__(self, config: Config) -> None:
        self.session = ort.InferenceSession(config.filepaths.encoder_path)

    def generate(self, x: NDArray) -> NDArray:
        return self.session.run(None, {"input": x.astype(np.float32)})[0]
