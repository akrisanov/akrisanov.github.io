+++
title = "How to Plan LLM Inference Capacity for a Shared Platform"
description = "How many GPUs do you need for 400 users? Follow a coding agent from a single run to a load test and a capacity plan that accounts for failures."
date = 2026-07-29
draft = false

[taxonomies]
tags = ["llm-inference", "ai-infrastructure", "capacity-planning", "observability", "gpu", "performance"]

[extra]
selected = true
keywords = "llm inference capacity planning, gpu capacity, vllm benchmarking, ttft, tpot, goodput, multi-tenant inference, llm observability, enterprise"
kind = "guide"

static_thumbnail = "/images/social-planning-llm-inference-capacity.png"

+++

Here’s a question I keep getting about capacity planning for an internal LLM platform.

> We’ve picked a model. We’re rolling it out to 400 people. How many GPUs do we need?

What are those 400 people going to do with it?

Maybe they’ll ask a chat assistant a couple of questions a day. Or maybe they’ll give a coding agent
access to a repository and ask it to fix a failing test. How many times will the agent call the
model before the test passes?

Let’s work through the second case. I’ll make up the numbers so you can follow the calculation
and substitute your own measurements.

## Three different capacity questions

{% <callout kind="key_point"> %}
The model and the way you serve it determine how many GPUs it takes to start one replica.
The workload and your service-level objectives (SLOs) determine how many replicas you need.
{% </callout> %}

{% <reading_table layout="questions" detail="Inputs"> %}
| Question              | What it means                                              | Information required                                                                                                                      |
| --------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Replica footprint** | How many GPUs are required to start one model replica?     | Exact checkpoint and revision, precision or quantization, context limit, parallelism strategy, runtime version, and serving configuration |
| **Serving capacity**  | How much load can one warm replica sustain within the SLO? | A representative workload, target hardware, request arrival pattern, and load test                                                        |
| **Product capacity**  | How many replicas and GPUs are required in production?     | Peak offered load, SLO, isolation model, growth forecast, failure reserve, and degradation policy                                         |
{% </reading_table> %}

Suppose the model fits on two GPUs. We’ve answered the first question. We still don’t know
whether one replica can keep up with our developers on Monday morning.

And even if I have two GPUs sitting idle, it can take *minutes* to schedule a replica, load the weights,
allocate the key–value (KV) cache, warm up the runtime, and start routing requests to it.
If the morning rush is over by then, I’d rather keep a replica warm.

## Why user count is a weak capacity signal

Take that failing test. Here’s one way a single **run** of the agent could play out.

1. The model asks to see the test and the code it exercises. The agent reads both files.
2. The model suggests a patch. The agent applies it and runs the test. It still fails.
3. The agent sends the failure back to the model. The request times out.
4. The agent retries. This time it gets a revised patch, and the test passes.
5. The model summarizes the change for the developer.

One task, five requests to the model, including a retry. The second request contains two files.
The last one might produce a single sentence. And while the test suite is running, the developer
is waiting even if the GPU is idle.

An engine like vLLM batches requests together. A long prompt adds work during **prefill**, when
the model processes the input. A long answer keeps the request in **decode**, generating tokens
and occupying [KV-cache blocks](@/vllm.md#pagedattention). A shared, cached prefix can save some
of the prefill work on the next call.

## Start with workload classes

I’d split the traffic by what the product actually does. Even a single coding assistant might
handle several of these workloads.

{% <reading_table> %}
| Workload class                 | Typical shape                                                         |
| ------------------------------ | --------------------------------------------------------------------- |
| Interactive question answering | Short or medium prompt, short streamed response, latency-sensitive    |
| Document summarization         | Long prefill, medium output, often asynchronous                       |
| Structured extraction          | Medium prompt, constrained output, potentially high request rate      |
| Coding assistant               | Repository context, tool definitions, multi-turn interaction          |
| Agent task                     | Multiple LLM calls, tools, retrieval, retries, and context compaction |
| Batch generation               | High throughput, less strict per-request latency                      |
{% </reading_table> %}

If you replay only the successful demos, you’ll miss the runs where a tool failed,
the user gave up, or the agent had to summarize its own history to fit
the next request into the context window.

## Define SLOs before measuring capacity

“Comfortable for 400 users” is hard to put on a Grafana dashboard.

For our example, suppose we agree that at least 95% of calls must return the first token within
two seconds. A timeout counts as a miss. We also want 95% of runs to finish successfully within
a minute. These are two different clocks. A slow test suite could ruin the second number while
the first one looks perfectly fine.

For a streaming application, I’d ask where the user notices the delay.

- **Waiting for the answer to start?** Measure time to first token (TTFT) and how much of it the request spent in the queue.
- **Reading an answer that keeps pausing?** Check inter-token latency (ITL). Average time per output token (TPOT)
  can [hide a long pause](@/vllm-metrics.md#request-level-tpot).
- **Waiting for the job to finish?** Measure end-to-end latency for each model call and the duration of the entire run.

Agree on how to count errors, retries, and cancellations before the test. Decide which targets still apply
during a rollout or a node failure.

{% <callout kind="key_point"> %}
For sizing, I want the highest arrival rate a warm replica can sustain while meeting the
request-level targets. I’ll test the full run separately, tools and all.
{% </callout> %}

It helps to look at **goodput** alongside throughput. How many requests per second finished successfully
and met the latency targets? The [DistServe paper](https://www.usenix.org/conference/osdi24/presentation/zhong-yinmin)
explores this trade-off, and [vLLM Bench](https://docs.vllm.ai/en/latest/cli/bench/serve/) can report
goodput for request-level targets. You’ll still need the application to time a complete agent run.

## Observe the application and the inference platform

Suppose our developer waited 90 seconds for the fix. Would another GPU have helped?

### Application view

Start with a trace of that run. I want to see which call waited on the test suite, which one
timed out, and how much context the agent sent again on the retry. These are the fields I’d
record for each call.

{% <reading_table> %}
| Category    | Example fields                                                              |
| ----------- | --------------------------------------------------------------------------- |
| Correlation | `project`, `environment`, `session_id`, `run_id`, `llm_call_id`, `trace_id` |
| Model       | Requested alias, selected model, model revision                             |
| Work        | Input, output, cached, and reasoning tokens when the runtime exposes them   |
| Context     | Context length, `max_tokens`, shared-prefix indicator                       |
| Timing      | Request start, first-token time, completion time                            |
| Execution   | Streaming mode, finish reason, status                                       |
| Reliability | Timeout, cancellation, retry, attempt number                                |
| Scenario    | Workload class, agent-loop step, compaction or normal call                  |
{% </reading_table> %}

Group the calls by `run_id`. For the run as a whole, keep the duration, final status, models used,
token totals, largest context, and counts of model calls, tool calls, retries, and compactions.
Record whether the fix actually worked. A fast answer that leaves the test broken is of limited use.

[Langfuse](https://langfuse.com/docs/observability/overview), for example, lets you nest model calls,
retrieval, and tool calls in a trace and group related traces into [sessions](https://langfuse.com/docs/observability/data-model).

Keep IDs such as `run_id` in traces or logs. Using them as Prometheus labels would create a new
time series for every run. Pseudonymize user and business identifiers. For sizing, you can usually
omit the source code, prompts, tool arguments, and terminal output.

### Inference-platform view

Count incoming requests at the gateway and completions at the model server. If the gateway
receives 30 requests a second and the engine finishes 24, where do the other six go?
Check the queue, rejections, cancellations, and timeouts. The line for completed requests
can stay perfectly flat all the way through an incident.

For our 90-second run, line up the trace with the [vLLM metrics](https://docs.vllm.ai/en/latest/usage/metrics/).
If the agent spent 70 seconds running tests, I’d leave the GPUs alone. If it spent 70 seconds
in the scheduler queue, I’d check what else was running, how full the KV cache was, and whether
vLLM was preempting requests.

## Replay the bursts, too {#preserve-workload-shape-not-only-averages}

Say our 400 developers start 120 runs a minute during the morning rush. At five model calls per
run on average, that works out to 600 calls a minute, or 10 requests per second, once traffic settles.

Of course, the requests don’t arrive evenly. Some runs started in the previous minute.
Others are still waiting for a tool. Suppose the gateway trace shows 300 calls in the busiest
ten seconds. That’s **30 requests per second** over that window. I’d test that rate and
replay the burst to see how quickly the queue drains.

Keep arrival times, input and output lengths, generation settings, prefix reuse, and retries
together in a sanitized trace. You can’t reconstruct the run above from a P95 prompt length
and a P95 answer length. They may belong to two completely different requests.

In a **closed-loop** test, each virtual user waits for a response before sending the next request.
As the server slows down, the load generator politely sends it less work. That can hide overload.

For the replica test, I’d use **open-loop** arrivals. Send requests on a schedule even if the
previous ones are still running. [MLPerf’s server scenario](https://mlcommons.org/benchmarks/inference-datacenter/)
uses the same principle. For the full agent test, schedule the *starts* of runs independently
and let each run wait for its own tools and model calls.

## How I’d benchmark one replica {#a-defensible-benchmarking-process}

```mermaid
flowchart LR
    accTitle: The LLM capacity-planning loop
    accDescr: Product scenarios produce application traces. Sanitized traces are replayed against a pinned model configuration. The SLO boundary determines the initial replica count, which is then validated in production and updated with new telemetry.

    Scenarios["Product scenarios"]
    Telemetry["Application telemetry"]
    Replay["Sanitized workload replay"]
    Benchmark["Single-replica benchmark"]
    Boundary["SLO-constrained capacity"]
    Plan["Replica and reserve plan"]
    Production["Production validation"]

    Scenarios --> Telemetry
    Telemetry --> Replay
    Replay --> Benchmark
    Benchmark --> Boundary
    Boundary --> Plan
    Plan --> Production
    Production --> Telemetry
```

<p class="mermaid-caption">Figure 1. Replay production traffic when the model, serving configuration, or workload changes.</p>

### 1. Pin the complete serving configuration

I want to be able to repeat the test after the next upgrade. I’d save the following with the results.

- model checkpoint and revision
- tokenizer and revision
- precision or quantization
- maximum context length
- tensor, pipeline, expert, and data parallelism
- chat template and reasoning settings
- speculative decoding configuration
- inference runtime and version
- scheduler, batching, and KV-cache settings
- GPU type, count, interconnect, CPU, memory, and software stack

### 2. Use the target hardware

Use the GPU type, interconnect, and parallelism you plan to deploy. An external API can help you
decide whether the model writes decent patches. Its response time tells you very little about
how fast the same model will run on your two GPUs.

### 3. Replay representative work

Warm up the replica before collecting results. Replay the mix you saw at the gateway, including
the long prompts and the retries. Keep a separate measurement of cold-start time for the rollout
and failure tests.

Tools such as [vLLM Bench](https://docs.vllm.ai/en/latest/cli/bench/serve/) and
[NVIDIA AIPerf](https://docs.nvidia.com/aiperf/reference/ai-perf-metrics-reference) expose the latency and throughput
metrics needed for this experiment.

### 4. Increase offered load

Increase the arrival rate in steps. At each step, check whether the queue settles, how many calls
meet the latency targets, and what happens to errors, timeouts, and cancellations. If the KV cache
fills up and preemptions rise, check what happens to the gaps between tokens.

Here’s a **hypothetical** result for our two-GPU replica. Remember, at least 95% of calls
have to return the first token within two seconds.

{% <reading_table> %}
| Arrival rate     | First token within 2 seconds | Queue after a burst          |
| ---------------- | ---------------------------- | ---------------------------- |
| **6 requests/s** | 99%                          | Drains immediately           |
| **8 requests/s** | 96%                          | Drains before the next burst |
| **9 requests/s** | 91%                          | Keeps growing                |
{% </reading_table> %}

I’d use **8 requests per second** for the first estimate. That’s the highest arrival rate we
tested that passed. At nine, we’ve missed the target even if GPU utilization is still below 100%.

### 5. Repeat and record variance

Repeat the runs around the point where the queue starts growing. Save the trace or random seed,
warm-up period, test duration, and results from each run. A short test can miss a change in cache
reuse, thermal throttling, or the occasional very long answer.

## Turning the benchmark into a capacity plan

Here’s the arithmetic for a fixed mix of requests.

```text
sustainable_load_per_replica =
    highest offered load at which the required SLO attainment is preserved

base_replicas =
    ceil(projected_peak_offered_load / sustainable_load_per_replica)

reserve_replicas =
    capacity needed for failures, rollouts, and near-term growth

planned_replicas =
    base_replicas + reserve_replicas
```

We expect 30 requests per second at peak. One warm replica handled eight.

- **Normal operation.** 30 ÷ 8 = 3.75. Round up to four replicas. Three would handle only 24 requests per second.
- **One replica down.** Keep a fifth replica warm. The remaining four can still handle an estimated 32 requests per second.
- **GPU count.** Five replicas at two GPUs each give us **10 GPUs**.

That’s my first answer to the team rolling out the coding agent. It assumes the traffic still looks
like the replay and we can spread it evenly across replicas.

Now ask where those five replicas will run. Suppose we put two on one node, two on another,
and one on a third. Lose the first node and we’re down to three replicas. We’re six requests
per second short again.

If we need to survive the loss of any one of those nodes, I’d test **six replicas on three nodes**,
two per node. That’s **12 GPUs**. Lose a node and we still have four warm replicas.
We haven’t added a single user.

### Validate the full deployment {#6-validate-the-full-deployment}

At this point we know what one replica can handle. We still don’t know what happens when we put
six of them behind a load balancer. A router that favors cached prefixes might send half the
traffic to the same replica.

Run the full agent workflow with the production routing policy. Take a replica out, restore it,
then repeat the test with a whole node out. Do 95% of calls still get their first token within two
seconds? Do 95% of runs finish successfully within a minute? Check both before signing off.

Try a rollout and a rollback, too. If you take one replica offline for an upgrade and then lose
two more on another node, you’re back to three. Decide whether you need to cover both events
at once. Budget separately for growth.

## Capacity on a shared platform

Say another team starts summarizing documents on our six replicas every morning.
They need the summaries by the end of the day. Our developers would quite like
to get their tests fixed before lunch.

I’d first check whether both workloads still meet their targets when they run together.
Use a stable project identity at the gateway and carry it through to the inference server
so you can tell whose requests are waiting and whose are occupying the cache.

{% <reading_table> %}
| Model                  | Characteristics                                                                   | Suitable for                               |
| ---------------------- | --------------------------------------------------------------------------------- | ------------------------------------------ |
| **Shared replicas**    | Potentially highest utilization, shared queues, quotas and concurrency limits     | Small or non-critical workloads            |
| **Dedicated replicas** | Separate endpoints and queues, possibly on shared GPU nodes              | Important products with predictable demand |
| **Reserved capacity**  | Guaranteed GPU allocation or nodes, dedicated replicas, explicit failover reserve | Critical products with strict SLOs         |
{% </reading_table> %}

For this pair of workloads, I’d cap the number of concurrent summaries and pause the batch job
if the interactive queue starts growing. If the client can retry, the gateway can reject excess
requests early. Other options include limiting context or output length, reducing agent parallelism,
or falling back to a smaller model the product team has already evaluated.

Agree on those choices before the first busy morning. If neither team can tolerate a slowdown,
benchmark them separately and price the isolation into the plan.

## Common sizing mistakes

**“We tested with 30 users and multiplied the result.”**

Was each of them waiting for the previous response? Check the arrival rate at the gateway.
You might have measured the patience of 30 people.

**“Average latency is fine.”**

The developer whose test took 90 seconds would probably disagree. Check the slowest runs
and the percentage that met the target. For a quiet service, collect enough samples before
you draw conclusions from P99.

**“We have two spare GPUs.”**

Can you place the replica on them? Two free GPUs on different nodes won’t help a replica
that needs both on the same host.

So, how many GPUs for 400 developers? I’d test the coding agent on **12 GPUs** if we have to
survive a node failure, or **10** if we only have to cover a single replica. For the chat
assistant, I’d start over with its own trace.

## Appendix: A practical sizing request {#a-practical-sizing-request}

Here’s what I’d ask a product team to send me. If the product hasn’t launched yet, mark the estimates
and say which assumptions you’d like to test first.

### 1. Product and scenarios

- product or service name
- owner and technical contact
- environments
- workload classes
- interactive, asynchronous, batch, or agentic execution
- expected launch date and growth stages

### 2. Model candidates

- exact model identifiers and revisions
- tokenizer revision
- quality-evaluation results
- context-length requirement
- reasoning, multimodal, tool-calling, or structured-output requirements
- acceptable fallback models

### 3. Workload profile

- expected active users or jobs
- requests or agent runs per time window
- LLM calls per run
- input tokens p50, p95, and p99
- output tokens p50, p95, and p99
- context length p50, p95, and p99
- concurrent LLM calls
- peak-to-average ratio and burst duration
- expected growth over the next 6–12 months
- representative trace or dataset

### 4. SLO

- TTFT target and attainment percentage
- ITL target and attainment percentage
- request-level TPOT target and attainment percentage
- end-to-end LLM latency
- agent-run or job duration
- queue-time limit
- error and timeout rate
- overload behavior

### 5. Reliability and isolation

- shared, dedicated, or reserved capacity
- required availability
- acceptable capacity after a replica, GPU, node, or failure-domain loss
- rollout and rollback requirements
- maximum recovery time
- allowed degradation modes

### 6. Observability and data handling

- tracing system
- token-usage collection
- correlation IDs
- prompt and application versioning
- pseudonymization
- retention and access rules
- confirmation that sensitive prompts, outputs, tool arguments, source code, and documents are not recorded by
  default

## Further reading

{% <further_reading> %}

- [vLLM Bench: online serving benchmark](https://docs.vllm.ai/en/latest/cli/bench/serve/)
  <span class="further-reading-description">Reference CLI and metrics for benchmarking an OpenAI-compatible serving endpoint.</span>
- [vLLM production metrics](https://docs.vllm.ai/en/latest/usage/metrics/)
  <span class="further-reading-description">Serving-system signals for latency, queues, token throughput, and KV-cache usage.</span>
- [NVIDIA AIPerf metrics reference](https://docs.nvidia.com/aiperf/reference/ai-perf-metrics-reference)
  <span class="further-reading-description">Definitions for the latency and throughput metrics reported by NVIDIA AIPerf.</span>
- [DistServe: goodput-optimized LLM serving](https://www.usenix.org/conference/osdi24/presentation/zhong-yinmin)
  <span class="further-reading-description">The OSDI paper that frames LLM serving capacity around SLO-constrained goodput.</span>
- [Langfuse observability overview](https://langfuse.com/docs/observability/overview)
  <span class="further-reading-description">Tracing concepts for connecting LLM calls, retrieval, tools, and application logic.</span>
- [Langfuse data model](https://langfuse.com/docs/observability/data-model)
  <span class="further-reading-description">How traces, observations, scores, and sessions represent an application workload.</span>
- [MLPerf inference scenarios and metrics](https://mlcommons.org/benchmarks/inference-datacenter/)
  <span class="further-reading-description">Standard inference scenarios and latency constraints, including open-loop server testing.</span>
{% </further_reading> %}
