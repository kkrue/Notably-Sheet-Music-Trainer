from typing import Any

import numpy as np
import onnxruntime as ort

from homr.transformer.configs import Config
from homr.transformer.vocabulary import EncodedSymbol
from homr.type_definitions import NDArray

_SPECIAL = ("[BOS]", "[EOS]", "[PAD]")


class ScoreDecoder:
    """
    Reads the symbols of one staff. The token by token loop runs next to the model in the
    browser (scan-worker.js), so its growing cache never has to cross into Python. Each symbol
    keeps how sure the model was of it (Sheet Music Trainer fork).
    """

    def __init__(self, config: Config) -> None:
        self.config = config
        self.fp16 = False
        vocabs = (
            config.rhythm_vocab,
            config.pitch_vocab,
            config.lift_vocab,
            config.position_vocab,
            config.articulation_vocab,
            config.slur_vocab,
        )
        self.inverse = [{v: k for k, v in vocab.items()} for vocab in vocabs]

    async def generate(
        self, start_tokens: NDArray, nonote_tokens: NDArray, **kwargs: Any
    ) -> list[EncodedSymbol]:
        rows = await ort.decode(kwargs["context"], self.config.max_seq_len, self.config.eos_token)
        symbols = []
        for tokens, attention, sure in rows:
            names = [vocab[int(t)] for vocab, t in zip(self.inverse, tokens, strict=True)]
            rhythm, pitch, lift, position, articulation, slur = names
            if any(n in _SPECIAL for n in names):
                continue
            symbol = EncodedSymbol(
                rhythm=rhythm,
                pitch=pitch,
                lift=lift,
                articulation=articulation,
                slur=slur,
                position=position,
                coordinates=np.array(attention),  # type: ignore[arg-type]
            )
            symbol.sure = sure
            symbols.append(symbol)
        return symbols


def get_decoder(config: Config) -> ScoreDecoder:
    return ScoreDecoder(config)
