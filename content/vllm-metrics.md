+++
title = "Monitoring vLLM in Production: Metrics, PromQL, Alerts, and Runbooks"
description = "A production guide to monitoring vLLM 0.23.x with Prometheus and Grafana, including key metrics, PromQL, alerts, and runbooks."
date = 2026-01-28
updated = 2026-06-18
draft = false

[taxonomies]
tags = ["vllm", "llm-inference", "observability", "prometheus", "grafana", "performance"]

[extra]
selected = true
split_title = true
lead = "A vLLM server can pass Kubernetes health checks while users experience slow or unstable responses."
keywords = "vllm, llm-inference, observability, prometheus, grafana, performance"
kind = "guide"
versions = "vLLM 0.23.x (V1)"
static_thumbnail = "/images/social-vllm-metrics.png"

+++

When somebody tells me “the model is slow,” the first thing I want to know is when they had to wait.
Did it take ten seconds to get the first word out? Or did the answer start right away and then
keep stopping halfway through a sentence?

{% <callout title="Version scope" scope={true}> %}
This guide targets vLLM 0.23.x and its default V1 engine. Metric names and semantics change between releases,
so verify the `/metrics` output of the exact version and serving configuration you run before copying queries
or alerts into production.
{% </callout> %}

If you’re in the middle of an incident, you can jump straight to the runbook.

- [Waiting for the first token?](#scenario-1-ttft-rises-and-queue-time-rises) Check how long requests spend in the queue.
- [Does the stream keep pausing?](#scenario-2-itl-rises-while-queue-time-remains-low) Check the gaps between tokens.

The examples below use Prometheus and Grafana.

## What vLLM can tell you {#observability-boundary}

The user starts waiting as soon as they hit Send. Here’s the path a typical request takes.

```text
Client
  -> API gateway or ingress
  -> authentication, quotas, and routing
  -> vLLM API server
  -> scheduler and model executor
  -> streaming response
  -> client
```

If the client waits ten seconds and vLLM accounts for only one of them, where did the other
nine go? To find out, you’ll need three sets of metrics.

- **Gateway.** Incoming request rate, HTTP status codes, upstream latency, retries, timeouts, and client disconnects.
- **vLLM.** Queue time, time to first token (TTFT), inter-token latency (ITL), request latency,
  throughput, preemptions, and [key–value (KV) cache](@/vllm.md#kv-cache-fragmentation) usage.
- **GPU and host.** Utilization, memory, power, clock speeds, throttling, PCIe or NVLink errors, and node health.

## Metric names and Prometheus conventions

The OpenAI-compatible server exposes Prometheus metrics at `/metrics`. Look for the `vllm:` prefix.

```text
vllm:num_requests_running
vllm:time_to_first_token_seconds
vllm:prompt_tokens_total
```

Prometheus keeps the colon. Some OpenTelemetry pipelines and managed monitoring services
rename metrics on the way in. If a query returns nothing, compare the names in your monitoring
backend with what the server actually exposes.

```bash
curl -s http://<vllm-host>:8000/metrics | grep '^vllm:' | head -50
```

How you query a metric depends on its type.

- **Histograms.** For classic histograms, look for the `_bucket`, `_sum`, and `_count` series.
  Use `rate()` on the buckets and `histogram_quantile()` to estimate latency percentiles.
- **Counters.** Look for the `_total` suffix. Use `rate()` for a per-second rate or `increase()` for a count over an interval.
- **Gauges.** These tell you what’s happening now. Query them directly or aggregate them across replicas.

I group the examples by `model_name`. Add labels such as `cluster`, `namespace`, or `service` if you
need to tell deployments apart. If you lump two models together, a busy little model can easily
hide a slowdown in a larger one.

## User-visible latency metrics

Start with TTFT for the empty chat window and ITL for the pauses. To compare decode speed
across requests, look at time per output token (TPOT).

### TTFT: time to first token

```text
vllm:time_to_first_token_seconds
```

vLLM measures how long it takes to produce the first output token. That includes processing
the request, waiting in the scheduler queue, and running prefill to get the first token.
The client’s clock also covers the trip through the gateway, routing, and the network.

Before blaming the GPU, look at queue time. If it hasn’t changed, check whether prompts got
longer, whether fewer tokens came from the prefix cache, and how long prefill took.

### ITL: inter-token latency

```text
vllm:inter_token_latency_seconds
```

ITL measures the time between successive output tokens inside vLLM. If a stream keeps pausing,
look at the long gaps. If ITL looks fine on the server, check whether the gateway or client is
buffering the response.

### TPOT: time per output token {#request-level-tpot}

```text
vllm:request_time_per_output_token_seconds
```

For each completed request, vLLM records the average time per output token during decode.
That’s useful for comparing requests. It can also hide a perfectly miserable streaming experience.

Say you get 101 tokens. The 100 gaps between them add up to five seconds. That’s 50 ms per gap
on average. You’d get the same average if the stream froze for two seconds halfway through
and squeezed the other 99 gaps into the remaining three seconds.

That’s why I keep both histograms. TPOT gives me one average per request. ITL shows the
distribution of the gaps.

### Supporting latency metrics

- Time in the scheduler queue — `vllm:request_queue_time_seconds`
- End-to-end latency inside vLLM — `vllm:e2e_request_latency_seconds`
- Time spent on prefill — `vllm:request_prefill_time_seconds`
- Time spent on decode — `vllm:request_decode_time_seconds`

## PromQL for latency percentiles

### P95 TTFT

```text
histogram_quantile(
  0.95,
  sum by (le, model_name) (
    rate(vllm:time_to_first_token_seconds_bucket[5m])
  )
)
```

### P99 inter-token latency

```text
histogram_quantile(
  0.99,
  sum by (le, model_name) (
    rate(vllm:inter_token_latency_seconds_bucket[5m])
  )
)
```

### P95 request-level TPOT

```text
histogram_quantile(
  0.95,
  sum by (le, model_name) (
    rate(vllm:request_time_per_output_token_seconds_bucket[5m])
  )
)
```

### P95 queue time

```text
histogram_quantile(
  0.95,
  sum by (le, model_name) (
    rate(vllm:request_queue_time_seconds_bucket[5m])
  )
)
```

### P95 vLLM end-to-end latency

```text
histogram_quantile(
  0.95,
  sum by (le, model_name) (
    rate(vllm:e2e_request_latency_seconds_bucket[5m])
  )
)
```

How many observations went into that percentile? A dozen requests give you a dozen TTFT
samples, but they might give you thousands of inter-token gaps. Show the sample count next
to each percentile and widen the time window if there’s too little traffic. Prometheus
estimates percentiles from the histogram buckets, so the bucket boundaries matter too.

## Interpreting latency signals

Start with the symptom and read across the row to decide what to check next.

{% <reading_table layout="signals"> %}
| TTFT   | Queue time | ITL    | What to check first |
| ------ | ---------- | ------ | ------------------- |
| High   | High       | Stable | Are requests arriving faster than you can serve them? Are long prompts keeping the scheduler busy? |
| High   | Low        | Stable | Did prompts get longer, did prefix-cache hits drop, or did the first model step slow down? |
| Stable | Low        | High   | Check concurrency, GPU memory bandwidth, throttling, and communication between GPUs during decode. |
| High   | High       | High   | Look for saturation, frequent preemptions, a noisy neighbor on a shared deployment, or a hardware problem. |
{% </reading_table> %}

Check your hunch against request traces, prompt lengths, cache hits, preemptions, and GPU metrics.

## Throughput and offered load

How much work is coming in, and how much is vLLM getting through? I’d put the incoming
request rate from the gateway next to these three queries.

### Prompt tokens per second

```text
sum by (model_name) (
  rate(vllm:prompt_tokens_total[5m])
)
```

### Generated tokens per second

```text
sum by (model_name) (
  rate(vllm:generation_tokens_total[5m])
)
```

### Completed engine requests per second

```text
sum by (model_name) (
  rate(vllm:request_success_total[5m])
)
```

The last query counts requests as they finish. When the service is overloaded, that line can
go flat while the incoming request rate keeps climbing. That’s why you need the gateway panel.

A drop in generated tokens per second is just as easy to misread. Maybe you’re getting fewer requests.
Maybe the answers got shorter. Or somebody started sending entire documents in the prompt,
and the GPU is spending more time on prefill.

If the traffic looks the same, check queue time, TTFT, ITL, and how many requests are running at
once. Then compare the model and serving configuration with the last healthy deployment.

## Workload shape

I keep these histograms next to the latency and throughput panels.

- `vllm:request_prompt_tokens`
- `vllm:request_generation_tokens`
- `vllm:request_params_max_tokens`
- `vllm:request_prefill_kv_computed_tokens`

The first two tell you how many tokens went in and how many came out. The third tells you what
limit the client asked for. A client can ask for 4,096 tokens and get a perfectly good answer in 20.

Compare prompt length with `vllm:request_prefill_kv_computed_tokens`. If prompts got longer but
most of the extra tokens came from a common cached prefix, the engine may be doing very little extra work.

## Scheduler and KV-cache pressure

What happens when the KV cache fills up? In V1, vLLM can pause a request and free its cache blocks
to make room for another request. When the first request resumes, the engine has to recompute
the missing state. If that happens halfway through an answer, the user sees a pause.

### Scheduler state

- `vllm:num_requests_running`: requests included in active model-execution batches
- `vllm:num_requests_waiting`: requests waiting for scheduler capacity
- `vllm:num_requests_waiting_by_reason`: waiting requests partitioned by reason
- `vllm:num_preemptions_total`: cumulative number of preemptions

A few requests in the queue after a burst are normal. Look for a backlog that keeps growing
or requests that consistently wait longer than your service objective allows.

### KV-cache usage

```text
vllm:kv_cache_usage_perc
```

Despite the `_perc` suffix, this gauge is a fraction. A value of `0.95` means 95% of the
allocated KV cache is in use.

Would I page somebody at 95%? It depends on what usually happens at 95% on that deployment.
Context lengths, concurrency, prefix reuse, speculative decoding, and the model itself all matter.

I’d be much more concerned if several things happened at once.

- KV-cache usage is near its usual ceiling.
- Requests spend longer in the queue.
- The scheduler preempts more requests.
- TTFT, ITL, or end-to-end latency rises.

### Preemption rate

```text
sum by (model_name) (
  rate(vllm:num_preemptions_total[5m])
)
```

One preemption during a burst tells you very little. Compare the rate with a load test at
similar concurrency. Does it stay high after the burst? Did latency go up with it?

### Prefix-cache effectiveness

With automatic prefix caching enabled, you can calculate the hit ratio from two counters.
Both count tokens. A hit on a long system prompt counts for more than a hit on a short greeting.

```text
sum by (model_name) (
  rate(vllm:prefix_cache_hits_total[5m])
)
/
clamp_min(
  sum by (model_name) (
    rate(vllm:prefix_cache_queries_total[5m])
  ),
  1
)
```

A low hit ratio is hardly surprising if every prompt is different. If the same clients are sending
the same prompts and the ratio suddenly drops, check whether prefill time and TTFT went up.

There’s a catch on quiet deployments. `clamp_min` puts a floor of one token per second
on the denominator. Below that rate, the query can understate the hit ratio.

## Request completion and failures

The name `request_success_total` is a little misleading. It counts requests that finished
in the engine. The `finished_reason` label tells you how they ended.

```text
vllm:request_success_total{finished_reason="..."}
```

### Completed requests by reason

```text
sum by (model_name, finished_reason) (
  rate(vllm:request_success_total[5m])
)
```

Suppose a gateway starts rejecting requests because a client has hit its quota.
You’ll see the 429s at the gateway. How would vLLM count a request it never saw?

The same blind spot applies to authentication failures, malformed requests, and routing errors
that happen upstream. A client can also time out or disconnect while the engine is still working.
How cancellations show up depends on the serving path and version.

Measure availability and error rates at the HTTP layer. Use `vllm:request_success_total` to see
what happened to requests that reached the engine.

## Dashboard

I’d put the first six panels at the top. They tell you how much traffic is coming in, whether
requests are failing, and where users are waiting. The rest help explain why.

1. Incoming request rate and HTTP error rate at the gateway or API server
2. P95 and P99 TTFT
3. P95 and P99 ITL
4. P95 request-level TPOT
5. P95 vLLM end-to-end latency
6. P95 queue time and the number of requests currently waiting
7. Preemption rate and KV-cache usage
8. Prompt tokens and generated tokens per second
9. Prompt-length and output-length distributions
10. Prefix-cache hit ratio when prefix caching is enabled
11. GPU utilization, memory, power, clocks, throttling, and hardware errors

vLLM ships [Grafana and Perses dashboards](https://github.com/vllm-project/vllm/tree/v0.23.0/examples/observability/dashboards).
I’d start there and add deployment labels, gateway metrics, service level objectives (SLOs),
and links to GPU metrics for individual pods.

## Alerts

In the first example, P95 TTFT has to stay above three seconds for ten minutes before the alert
fires. Those numbers are examples. Pick thresholds and durations that make sense for your SLOs
and check them against a representative load test. Adjust the labels to match your deployment.

{% raw %}
```yaml
groups:
  - name: vllm-serving
    rules:
      - alert: VLLMHighTTFT
        expr: |
          histogram_quantile(
            0.95,
            sum by (le, cluster, model_name) (
              rate(vllm:time_to_first_token_seconds_bucket[5m])
            )
          ) > 3
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "vLLM TTFT is above the service objective"
          description: "P95 TTFT for {{ $labels.model_name }} is {{ $value | printf \"%.2f\" }} seconds."

      - alert: VLLMQueueTimeHigh
        expr: |
          histogram_quantile(
            0.95,
            sum by (le, cluster, model_name) (
              rate(vllm:request_queue_time_seconds_bucket[5m])
            )
          ) > 2
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "vLLM requests are spending too long in the scheduler queue"
          description: "P95 queue time for {{ $labels.model_name }} is {{ $value | printf \"%.2f\" }} seconds."

      - alert: VLLMPreemptionRelatedDegradation
        expr: |
          sum by (cluster, model_name) (
            increase(vllm:num_preemptions_total[10m])
          ) > 0
          and
          histogram_quantile(
            0.95,
            sum by (le, cluster, model_name) (
              rate(vllm:time_to_first_token_seconds_bucket[5m])
            )
          ) > 3
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "vLLM preemptions correlate with degraded TTFT"
          description: "Requests are being recomputed while TTFT is above the service objective."
```
{% endraw %}

In the third rule, both sides of `and` use the same labels, `cluster` and `model_name`.
A preemption on one model shouldn’t trigger a page because a different model is slow.
Even for the same model, the two events can coincide for unrelated reasons.

For availability and latency SLOs, I’d use multi-window burn-rate alerts. The percentile rules
above are short enough to show how the queries fit together.

## Runbook: metrics to diagnosis

### Scenario 1: TTFT and queue time rise together {#scenario-1-ttft-rises-and-queue-time-rises}

**Signals**

- P95 TTFT increases
- P95 queue time increases
- `vllm:num_requests_waiting` remains above its normal baseline

**Likely causes**

- requests arrive faster than the deployment can serve them
- prompt lengths increased
- long prefills keep the scheduler busy
- traffic is distributed unevenly across replicas

**Actions**

1. Compare the incoming request rate and prompt lengths with the last healthy period
2. Check whether all replicas receive comparable traffic and remain healthy
3. Compare prefill and decode times to see what’s keeping requests in the queue
4. Apply admission control or shed non-critical load if latency is unstable
5. Check whether another replica would shorten the queue before scaling out

### Scenario 2: ITL rises while queue time stays low {#scenario-2-itl-rises-while-queue-time-remains-low}

**Signals**

- P95 or P99 ITL increases
- queue time remains close to normal
- generated tokens per second may fall

**Likely causes**

- too many requests running at once
- GPU memory-bandwidth pressure
- GPU clock or power throttling
- time spent coordinating work across GPUs
- a model, kernel, or runtime change

**Actions**

1. Check GPU clocks, power, temperature, utilization, and hardware-error metrics
2. Compare the model and vLLM configuration with the last healthy release
3. Run a representative load test before changing `max_num_seqs` or `max_num_batched_tokens`
4. If you reduce concurrency, check that shorter gaps between tokens are worth any drop in throughput or increase in queue time

### Scenario 3: Preemptions increase

**Signals**

- `rate(vllm:num_preemptions_total[5m])` rises
- KV-cache usage is near its normal ceiling
- queue time, TTFT, ITL, or end-to-end latency worsens

**Likely cause**

The active requests need more KV-cache space than the engine has available. It keeps evicting
blocks and recomputing the missing state.

**Actions**

1. Limit incoming traffic if the queue keeps growing
2. Check whether prompt lengths, output limits, or concurrency changed
3. Reproduce the workload in a controlled load test
4. Vary `max_num_seqs` and `max_num_batched_tokens` one at a time and compare preemptions, latency, and throughput
5. Before increasing `gpu_memory_utilization`, check memory usage at startup and under peak load.
   Leave headroom for CUDA graphs, communication buffers, runtime workspaces, and model-specific allocation spikes.
6. Add replicas or GPU capacity if this is the level of demand you expect to sustain

### Scenario 4: HTTP errors or client cancellations rise

**Signals**

- gateway or API-server 4xx/5xx rates increase
- upstream timeouts or client disconnects increase
- vLLM engine completion rate may fall or remain flat

**Likely causes**

- authentication or quota failures
- gateway timeout configuration
- malformed or unsupported requests
- overloaded routing or admission layers
- clients giving up while requests wait
- engine or CUDA failures

**Actions**

1. Check HTTP status codes, timeout reasons, and upstream latency at the gateway
2. Correlate failures with vLLM queue time and TTFT
3. Inspect vLLM and GPU logs for runtime or hardware errors
4. Compare the errors the gateway returned with the requests that actually reached vLLM

## Further reading

{% <further_reading> %}

- [vLLM production metrics](https://docs.vllm.ai/en/v0.23.0/usage/metrics/)
  <span class="further-reading-description">Metric definitions and examples for monitoring vLLM in production.</span>
- [vLLM metrics design](https://docs.vllm.ai/en/v0.23.0/design/metrics/)
  <span class="further-reading-description">Design notes for the vLLM metrics system and its collectors.</span>
- [vLLM monitoring dashboards](https://github.com/vllm-project/vllm/tree/v0.23.0/examples/observability/dashboards)
  <span class="further-reading-description">Reference Grafana and Perses dashboards for vLLM.</span>
- [Prometheus metric and label naming](https://prometheus.io/docs/concepts/data_model/)
  <span class="further-reading-description">Prometheus rules for metric names, labels, and time series.</span>
{% </further_reading> %}
