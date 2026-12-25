+++
title = "Why vLLM Scales: Paging the KV Cache for Faster LLM Inference"
description = "How PagedAttention lets vLLM serve more requests on the same GPU, and why higher throughput doesn’t always mean a shorter wait for the first token."
date = 2026-01-27
draft = false

[taxonomies]
tags = ["vllm", "llm-inference", "gpu", "performance"]

[extra]
split_title = true
keywords = "vllm, llm-inference, gpu, performance, ai-infrastructure"
kind = "article"
toc = true
static_thumbnail = "/images/social-vllm.png"

+++

Say you’re serving a model with [vLLM](https://vllm.ai/) and you see this on your dashboard.

- Generated tokens/sec ↑
- P99 time to first token (TTFT) unchanged, or worse

How come the GPU is generating more tokens per second and you’re still staring at an empty chat window?

To see how vLLM fits more requests on the same GPU, let’s follow one of them.

## Prefill and decode

### Prefill

You send a prompt. Once the scheduler gets to your request, the model processes the prompt and
produces the first output token. If you’ve pasted a couple of thousand lines of code into the chat,
this part can take a while.

Along the way, the model computes attention keys and values for the prompt tokens. Keeping them
around saves the model from computing them all over again for the next token.
That’s the **key–value cache**, or **KV cache**.

### Decode

The model generates the rest of the answer one token at a time. At each step it reads from the KV cache
and adds to it. Moving all that data around often makes memory bandwidth the bottleneck.

Now imagine you have a few dozen requests in flight, each with its own growing KV cache.
How much GPU memory do you set aside for each one?

## KV-cache fragmentation

You know how long the prompt is. You don’t know how long the answer will be.

Suppose your serving engine needs one contiguous chunk of GPU memory per request.
You could reserve enough space for the maximum sequence length, say 4,096 tokens.
What if the prompt and the answer together add up to 17 tokens?

Most of that memory sits idle while other requests wait. And as requests finish, you can end up
with plenty of free memory in total and no single gap large enough for the next request.
That’s external fragmentation.

In Figure 2 of the [PagedAttention paper](https://arxiv.org/abs/2309.06180), the authors compared
three allocation strategies for an Orca-style server. Only 20.4–38.2% of the memory set aside for the KV cache
actually held token data. With vLLM, the figure was 96.3%.

## PagedAttention

PagedAttention borrows the idea of paging from the way operating systems manage virtual memory.
The tokens have a logical order,
but their keys and values don’t have to sit next to each other in GPU memory.

1. **Split the KV cache into fixed-size blocks.** Say each block holds the keys and values for 16 tokens.
2. **Put the blocks wherever they fit in GPU memory.** Two consecutive blocks can be far apart.
3. **Keep a block table.** It tells the attention kernel where to find each logical block in physical memory.
4. **Allocate the next block when you need it.** There’s no need to guess how long the answer will be.

Back to our 17 tokens. The first 16 fill one block. Token 17 goes into a second block.
That leaves 15 empty slots. Token 18 can go right next to token 17.

Those empty slots are internal fragmentation. Only the last block of a sequence can be partially full.

## Block size

Why not use one token per block and get rid of those empty slots altogether?

You’d have a lot more blocks to keep track of. Smaller blocks waste less space at the end of each
sequence, but the block table grows and so does the indexing overhead. Larger blocks make the opposite
trade-off. The best size depends on the workload.

## Effects of a paged KV cache

**Batching.** With less memory tied up in unused slots, vLLM can fit more requests in a batch.
With continuous batching, a new request can take the place of a finished one on the next
iteration. There’s no need to wait for the rest of the batch.

**Sharing.** Say you ask for three completions of the same prompt. All three can share the prompt
blocks. If one sequence needs to write to a shared block, it gets a private copy. That’s copy-on-write.
With prefix caching enabled, separate requests can also reuse full blocks from a common prefix,
such as a long system prompt.

**Memory pressure.** You can still run out of room. In [vLLM V1](https://docs.vllm.ai/en/v0.23.0/configuration/optimization/),
the scheduler can preempt a request, free its blocks, and recompute the missing KV cache when the
request resumes. That extra work shows up in latency.

### How much faster?

In their [2023 benchmarks](https://vllm.ai/blog/2023-06-20-vllm), the vLLM team ran LLaMA-7B on
an NVIDIA A10G and LLaMA-13B on a 40 GB A100. They sampled prompt and output lengths from ShareGPT.

For one completion per request, vLLM delivered 2.2–2.5× the throughput of Hugging Face Text Generation
Inference (TGI) and 14–24× that of Hugging Face Transformers. For three parallel completions, the
figure for TGI was 3.3–3.5×. The team also reported memory savings of up to 55% from sharing
blocks in parallel sampling and beam search.

### Back to the empty chat window

The GPU can generate more tokens per second simply by working on more requests at once.
Your request may still spend just as long in the queue. And once it gets to the front,
the model still has to process the uncached part of your prompt.

I’d put [queue time and prefill time](@/vllm-metrics.md#supporting-latency-metrics) next to TTFT
on the dashboard. If the queue is growing, check how much work is coming in. If the queue is short
but prefill is taking longer, check the prompt lengths and how much of each prompt the engine can reuse.

Those extra tokens per second? They may all be going to somebody else.
