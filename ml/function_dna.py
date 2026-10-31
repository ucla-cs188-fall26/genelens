"""Supervised function-to-DNA LoRA training and constrained inference.

Small example pairs verify the training pipeline, not biological generalization.
Use independently validated, held-out function/DNA pairs for research evaluation.
"""
import argparse
import json
import math
import os
import random
from pathlib import Path

os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
import torch
from transformers import AutoTokenizer, AutoModelForCausalLM, AutoConfig, LogitsProcessor, LogitsProcessorList

BASE_MODEL = "HuggingFaceTB/SmolLM2-135M"
BASE_REVISION = "93efa2f097d58c2a74874c7e644dbc9b0cee75a2"
INSTRUCT_MODEL = "HuggingFaceTB/SmolLM2-135M-Instruct"
INSTRUCT_REVISION = "12fd25f77366fa6b3b4b768ec3050bf629380bac"

def report(**data):
    print(json.dumps(data), flush=True)

def prompt(function):
    return "Function: " + function.strip() + "\nDNA: "

def pair_encoding(tokenizer, pair, max_tokens):
    prefix = tokenizer.encode(prompt(pair["function"]), add_special_tokens=False)
    output = tokenizer.encode(pair["dna"].upper() + tokenizer.eos_token, add_special_tokens=False)
    if len(prefix) + len(output) > max_tokens:
        raise ValueError("A pair exceeds maxTokens. Increase maxTokens or provide a shorter complete sequence; targets are never silently truncated.")
    return prefix + output, [-100] * len(prefix) + output

def load_base():
    tokenizer = AutoTokenizer.from_pretrained(BASE_MODEL, revision=BASE_REVISION)
    tokenizer.pad_token = tokenizer.eos_token
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = AutoModelForCausalLM.from_pretrained(BASE_MODEL, revision=BASE_REVISION, torch_dtype=torch.float32)
    return tokenizer, model.to(device), device

def train(config, output):
    from peft import LoraConfig, get_peft_model
    seed = int(config.get("seed", 42))
    random.seed(seed)
    torch.manual_seed(seed)
    torch.set_num_threads(min(8, os.cpu_count() or 1))
    report(status="loading", message="Loading SmolLM2-135M pretrained causal language model")
    tokenizer, base, device = load_base()
    model = get_peft_model(base, LoraConfig(r=8, lora_alpha=16, lora_dropout=0.0, target_modules=["q_proj", "v_proj"], task_type="CAUSAL_LM"))
    pairs = config["pairs"]
    held_out = config.get("validationPairs", [])
    encoded = [pair_encoding(tokenizer, p, int(config.get("maxTokens", 512))) for p in pairs]
    validation = [pair_encoding(tokenizer, p, int(config.get("maxTokens", 512))) for p in held_out]
    parameters = sum(p.numel() for p in model.parameters())
    trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)
    report(status="training", parameters=parameters, trainableParameters=trainable, device=device)
    optimizer = torch.optim.AdamW((p for p in model.parameters() if p.requires_grad), lr=float(config.get("learningRate", 0.001)))
    steps = int(config.get("steps", 20))
    losses = []
    def baseline(rows):
        if not rows:
            return None
        model.eval()
        with torch.no_grad():
            return sum(float(model(input_ids=torch.tensor([x], device=device), labels=torch.tensor([y], device=device)).loss.cpu()) for x, y in rows) / len(rows)
    initial_train_loss = baseline(encoded)
    initial_validation_loss = baseline(validation)
    model.train()
    for step in range(steps):
        x, y = encoded[step % len(encoded)]
        optimizer.zero_grad()
        loss = model(input_ids=torch.tensor([x], device=device), labels=torch.tensor([y], device=device)).loss
        if not torch.isfinite(loss):
            raise ValueError("Training loss is not finite; reduce the learning rate.")
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()
        value = float(loss.detach().cpu())
        losses.append(value)
        report(status="training", step=step+1, steps=steps, loss=value)
    model.eval()
    def evaluate(rows):
        if not rows:
            return None
        values = []
        with torch.no_grad():
            for x, y in rows:
                values.append(float(model(input_ids=torch.tensor([x], device=device), labels=torch.tensor([y], device=device)).loss.cpu()))
        return sum(values)/len(values)
    train_loss = evaluate(encoded)
    validation_loss = evaluate(validation)
    out = Path(output)
    out.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(out)
    tokenizer.save_pretrained(out)
    metrics = {"baseModel": BASE_MODEL, "parameters": parameters, "trainableParameters": trainable, "steps": steps, "pairs": len(pairs), "validationPairs": len(held_out), "losses": losses, "trainLoss": train_loss, "validationLoss": validation_loss, "validationPerplexity": math.exp(min(50, validation_loss)) if validation_loss is not None else None, "device": device, "seed": seed, "method": "Supervised causal language modelling with LoRA on function → DNA pairs", "limitations": "Example training data is synthetic. Training loss does not establish function, safety, or generalization. Assess held-out sequence and functional performance with validated datasets."}
    metrics.update(initialTrainLoss=initial_train_loss, initialValidationLoss=initial_validation_loss, baseModelRevision=BASE_REVISION, torchVersion=torch.__version__)
    (out / "metrics.json").write_text(json.dumps(metrics, indent=2))
    (out / "dataset.json").write_text(json.dumps(config, indent=2))
    report(status="complete", metrics=metrics)

class DNAOnly(LogitsProcessor):
    def __init__(self, tokenizer, device):
        allowed = []
        for i in range(len(tokenizer)):
            text = tokenizer.decode([i], skip_special_tokens=False)
            if text and all(c in "ACGT" for c in text):
                allowed.append(i)
        if not allowed:
            raise ValueError("Tokenizer has no DNA tokens.")
        self.allowed = torch.tensor(allowed + [tokenizer.eos_token_id], device=device)
    def __call__(self, input_ids, scores):
        mask = torch.full_like(scores, -float("inf"))
        mask[:, self.allowed] = 0
        return scores + mask

def generate(config, checkpoint):
    from peft import PeftModel
    torch.set_num_threads(min(8, os.cpu_count() or 1))
    tokenizer, base, device = load_base()
    model = PeftModel.from_pretrained(base, checkpoint).eval()
    torch.manual_seed(int(config.get("seed", 42)))
    encoded = tokenizer(prompt(config["function"]), return_tensors="pt").to(device)
    with torch.no_grad():
        output = model.generate(**encoded, max_new_tokens=int(config.get("maxTokens", 100)), do_sample=config.get("temperature", 0.0)>0, **({"temperature":config["temperature"]} if config.get("temperature",0)>0 else {}), logits_processor=LogitsProcessorList([DNAOnly(tokenizer, device)]), pad_token_id=tokenizer.eos_token_id)
    sequence = tokenizer.decode(output[0][encoded.input_ids.shape[1]:], skip_special_tokens=True)
    report(status="complete", sequence=sequence, function=config["function"], limitations="Model-generated candidate; requested biological function has not been experimentally verified.")

def pretrained(config, output):
    """Unmodified pretrained text generation; no LoRA and no DNA token mask."""
    mode = config.get("mode")
    if mode not in ("base", "chat"):
        raise ValueError("Choose base or chat pretrained inference.")
    model_id, revision = (INSTRUCT_MODEL, INSTRUCT_REVISION) if mode == "chat" else (BASE_MODEL, BASE_REVISION)
    if config.get("model", model_id) != model_id:
        raise ValueError("Unsupported pretrained model.")
    text = config.get("prompt")
    messages = config.get("messages") or []
    if not isinstance(text, str) or not text.strip() or len(text) > 12000:
        raise ValueError("Prompt must contain 1–12,000 characters.")
    if not isinstance(messages, list) or len(messages) > 16 or any(not isinstance(message, dict) or message.get("role") not in ("system", "user", "assistant") or not isinstance(message.get("content"), str) or not message["content"].strip() for message in messages):
        raise ValueError("Invalid bounded chat messages.")
    if sum(len(message["content"]) for message in messages) + len(text) > 12000:
        raise ValueError("Chat history and prompt exceed 12,000 characters.")
    max_tokens = config.get("maxTokens", 128)
    temperature = config.get("temperature", 0)
    if not isinstance(max_tokens, int) or isinstance(max_tokens, bool) or not 1 <= max_tokens <= 256:
        raise ValueError("Generation length must be 1–256 tokens.")
    if not isinstance(temperature, (int, float)) or not math.isfinite(temperature) or not 0 <= temperature <= 2:
        raise ValueError("Temperature must be 0–2.")
    torch.set_num_threads(min(8, os.cpu_count() or 1))
    torch.manual_seed(42)
    report(status="loading", model=model_id, message="Loading cached pretrained weights; first use may download public Hugging Face model files.")
    tokenizer = AutoTokenizer.from_pretrained(model_id, revision=revision, trust_remote_code=False)
    tokenizer.pad_token = tokenizer.eos_token
    metadata = AutoConfig.from_pretrained(model_id, revision=revision, trust_remote_code=False)
    context_limit = int(metadata.max_position_embeddings)
    if mode == "chat":
        if not tokenizer.chat_template:
            raise ValueError("The selected instruction tokenizer has no chat template.")
        formatted = tokenizer.apply_chat_template(messages + [{"role": "user", "content": text}], tokenize=False, add_generation_prompt=True)
        encoded = tokenizer(formatted, return_tensors="pt", add_special_tokens=False, truncation=False)
    else:
        if messages:
            raise ValueError("Base completion does not accept chat messages.")
        encoded = tokenizer(text, return_tensors="pt", truncation=False)
    prompt_tokens = int(encoded.input_ids.shape[1])
    if prompt_tokens + max_tokens > context_limit:
        raise ValueError(f"Prompt uses {prompt_tokens} tokens; prompt plus requested {max_tokens} output tokens exceeds the {context_limit}-token model context. Shorten the prompt; it is never silently truncated.")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = AutoModelForCausalLM.from_pretrained(model_id, revision=revision, torch_dtype=torch.float32, trust_remote_code=False).to(device).eval()
    encoded = encoded.to(device)
    with torch.inference_mode():
        tokens = model.generate(**encoded, max_new_tokens=max_tokens, do_sample=temperature > 0, **({"temperature": temperature} if temperature > 0 else {}), pad_token_id=tokenizer.eos_token_id)
    generated = tokens[0][prompt_tokens:]
    response = tokenizer.decode(generated, skip_special_tokens=True)
    report(status="complete", text=response, model=model_id, revision=revision, mode=mode, device=device, promptTokens=prompt_tokens, generatedTokens=int(generated.shape[0]), contextLimit=context_limit,
           limitations="Unmodified small pretrained language model. Responses may be inaccurate; this is not a biological design validator, a DNA function predictor, or an experimentally validated sequence generator.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["train", "generate", "pretrained"])
    parser.add_argument("--config", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    try:
        config = json.loads(Path(args.config).read_text())
        {"train": train, "generate": generate, "pretrained": pretrained}[args.command](config, args.output)
    except Exception as error:
        report(status="failed", error=str(error))
        raise
