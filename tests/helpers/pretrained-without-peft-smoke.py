"""Actual function body under tiny tensor/token adapters; never model evidence."""
import contextlib
import importlib.abc
import io
import json
import runpy
import sys
import types

attempts = []
class PoisonPeft(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path=None, target=None):
        if fullname == "peft" or fullname.startswith("peft."):
            attempts.append(fullname)
            raise RuntimeError("PEFT_IMPORT_FORBIDDEN_FOR_PRETRAINED")
sys.meta_path.insert(0, PoisonPeft())
calls = []
torch = types.ModuleType("torch")
torch.float32 = "original-float32-option"
torch.cuda = types.SimpleNamespace(is_available=lambda: False)
torch.set_num_threads = lambda count: calls.append(("threads", count))
torch.manual_seed = lambda seed: calls.append(("seed", seed))
torch.inference_mode = contextlib.nullcontext
sys.modules["torch"] = torch
class Tokens(list):
    @property
    def shape(self): return (len(self),)
    def __getitem__(self, key):
        result = super().__getitem__(key)
        return Tokens(result) if isinstance(key, slice) else result
class Encoded(dict):
    def __init__(self):
        self.input_ids = types.SimpleNamespace(shape=(1, 3))
        super().__init__(input_ids=self.input_ids)
    def to(self, device): return self
class Tokenizer:
    eos_token = "EOS"
    eos_token_id = 0
    chat_template = "existing-template"
    def __call__(self, text, **options):
        calls.append(("tokenize", options))
        return Encoded()
    def apply_chat_template(self, messages, **options):
        calls.append(("chat", messages, options))
        return "controlled formatted prompt"
    def decode(self, tokens, **options):
        assert tokens == [4, 5]
        return "controlled adapter output; no inference"
class Model:
    def to(self, device): return self
    def eval(self): return self
    def generate(self, **options):
        calls.append(("generate", options["max_new_tokens"], options["do_sample"]))
        return [Tokens([1, 2, 3, 4, 5])]
class AutoTokenizer:
    @staticmethod
    def from_pretrained(model, **options):
        calls.append(("tokenizer-load", model, options))
        return Tokenizer()
class AutoConfig:
    @staticmethod
    def from_pretrained(model, **options):
        calls.append(("config-load", model, options))
        return types.SimpleNamespace(max_position_embeddings=8192)
class AutoModel:
    @staticmethod
    def from_pretrained(model, **options):
        calls.append(("model-load", model, options))
        return Model()
transformers = types.ModuleType("transformers")
transformers.AutoTokenizer = AutoTokenizer
transformers.AutoConfig = AutoConfig
transformers.AutoModelForCausalLM = AutoModel
transformers.LogitsProcessor = object
transformers.LogitsProcessorList = list
sys.modules["transformers"] = transformers
original = runpy.run_path(sys.argv[1], run_name="actual_pretrained_dynamic_smoke")
for mode, model, revision in [("base", original["BASE_MODEL"], original["BASE_REVISION"]), ("chat", original["INSTRUCT_MODEL"], original["INSTRUCT_REVISION"])]:
    calls.clear()
    captured = io.StringIO()
    with contextlib.redirect_stdout(captured):
        original["pretrained"]({"mode": mode, "model": model, "prompt": "original prompt", "messages": [], "maxTokens": 128, "temperature": 0}, "unused")
    result = json.loads(captured.getvalue().splitlines()[-1])
    assert result["status"] == "complete" and result["mode"] == mode
    assert result["revision"] == revision and result["generatedTokens"] == 2
    assert ("generate", 128, False) in calls and ("seed", 42) in calls
    assert not attempts
    for call in calls:
        if call[0].endswith("-load"):
            assert call[1] == model and call[2]["revision"] == revision and call[2]["trust_remote_code"] is False
for operation in ["train", "generate"]:
    try:
        original[operation]({}, "unused")
        raise AssertionError("Original adapter path no longer imports PEFT")
    except RuntimeError as error:
        assert "PEFT_IMPORT_FORBIDDEN" in str(error)
assert len(attempts) == 2
print(json.dumps({"base": True, "chat": True, "trainingAdapterStillRequired": True, "scope": "dynamic original function smoke with controlled tensor/token adapters, not real inference"}))
