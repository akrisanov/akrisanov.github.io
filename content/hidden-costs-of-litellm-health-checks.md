+++
title = "Hidden Costs of LiteLLM's Health Checks"
description = "How we traced a $372.59 bill to LiteLLM’s model health checks and kept the checks running for our local models."
date = 2026-08-15
draft = false

[taxonomies]
tags = ["litellm", "llm-inference", "ai-infrastructure", "observability", "cost-optimization", "kubernetes"]

[extra]
selected = true
lead = "One API key made 63,011 requests and ran up a $372.59 bill. We used it only for health checks."
keywords = "litellm health checks, litellm proxy, llm gateway, background health checks, health check routing, kubernetes probes, llm cost optimization"
kind = "article"
toc = true

static_thumbnail = "/images/social-hidden-costs-of-litellm-health-checks.png"

+++

We run LiteLLM as an internal gateway for our local vLLM deployments and paid external models.
At the time, we had four replicas of the proxy running LiteLLM 1.82.x. They shared state through Redis.

We’d enabled background health checks. Here’s the relevant part of our config.

```yaml
general_settings:
  background_health_checks: true
  use_shared_health_check: true
  health_check_interval: 30
  health_check_concurrency: 4
```

We spotted the problem in the provider’s usage dashboard. In a week or two, the key we’d reserved for
health checks had made 63,011 successful requests and used 9.0 million tokens. A single deep-research model
accounted for $295.40 of the $372.59 bill. We saw similar charges in other environments.

## Were the Kubernetes probes responsible? {#what-was-not-causing-the-spend}

We had two things called “health checks” running at the same time. Only one of them could run up a bill.

{% <reading_table> %}
| Mechanism                  | Purpose                                         | Calls a model |
| -------------------------- | ----------------------------------------------- | ------------- |
| `/health/liveliness`       | Proxy liveness                                  | No            |
| `/health/readiness`        | Worker readiness and database connectivity, if configured | No |
| LiteLLM model health check | Test a deployment and update model health state | Yes           |
{% </reading_table> %}

Here’s what Kubernetes was calling.

```yaml
startupProbe:
  httpGet:
    path: /health/liveliness
    port: 4000

livenessProbe:
  httpGet:
    path: /health/liveliness
    port: 4000

readinessProbe:
  httpGet:
    path: /health/readiness
    port: 4000
```

Neither endpoint calls a model. `/health/liveliness` checks that the proxy process is up.
`/health/readiness` checks whether the worker can accept traffic. If you’ve configured a database
and the worker can’t reach it, the endpoint returns 503.

## What we were paying for {#root-cause}

We’d enabled LiteLLM’s **model health checks** for both local and paid deployments.
For a chat model (`model_info.mode: chat`), that meant sending a request to `/chat/completions`.

In LiteLLM 1.82.0, a check on a non-wildcard route requested at most one output token
unless you set `health_check_max_tokens` yourself.

One output token sounds cheap. The provider still has to process the prompt, though. And in the case
of a deep-research model, that limit didn’t cap all the work the provider could bill us for.

### Why so many requests?

Our config said `health_check_interval: 30`. If one pod called a deployment every 30 seconds
without caching the result, the arithmetic would be pretty simple.

```text
2 checks/minute x 60 minutes x 24 hours = 2,880 checks/day
2,880 x 30 days ≈ 86,400 checks/month per deployment
```

That’s 2,880 calls a day for **one deployment from one pod**. We had four pods.
Multiplying by four would be tempting. It would also ignore Redis.

We’d set `use_shared_health_check: true`. The loop ran every 30 seconds, but a pod could reuse
a result cached in Redis for up to 300 seconds by default. A trip around the loop didn’t
necessarily mean a trip to the provider.

As for `health_check_concurrency: 4`, that just limited how many checks could run at once.

Here’s the interesting bit in the 1.82.0 source. When there was no cached result,
one pod would acquire a Redis lock, run the checks, and publish the results. What about the other pods?

They waited two seconds.

If there was still nothing in the cache, they ran the checks themselves. So even with Redis up
and running, a slow round of checks could leave several pods calling the same paid model.

We knew which calls we’d paid for. We couldn’t tell how many of the 63,011 requests, if any,
came from pods giving up after those two seconds.

{% <callout kind="key_point"> %}
A LiteLLM model health check is inference traffic. If you pay for inference, you pay for the check too.
{% </callout> %}

## What we changed

We kept the checks for the local models. If one of our vLLM deployments stops responding, we want
LiteLLM to route around it. For the external models, we turned the checks off. In our case,
the little we learned from them wasn’t worth the bill.

### The same setup in LiteLLM 1.96.2

Two differences from 1.82.0 are worth mentioning. In 1.96.2, a pod that can’t get the lock
polls Redis for up to the lifetime of the lock before falling back to local checks.
The default output limit for a non-wildcard chat route is 16 tokens, with per-model and global overrides.

In 1.96.2, you can turn on background checks globally and exclude each paid deployment.
Here’s how to configure that.

```yaml
general_settings:
  background_health_checks: true
  use_shared_health_check: true

  health_check_interval: 30
  health_check_staleness_threshold: 90
  health_check_concurrency: 4
  enable_health_check_routing: true
  health_check_ignore_transient_errors: true

  health_check_skip_disabled_background_models: true
```

With that config, a local deployment gets checked automatically.

```yaml
model_list:
  - model_name: internal-model
    litellm_params:
      model: hosted_vllm/internal-model
      api_base: http://internal-vllm:8000/v1
    model_info:
      mode: chat
```

For each paid deployment, set `disable_background_health_check` in `model_info`.

```yaml
model_list:
  - model_name: external-model
    litellm_params:
      model: "<provider>/<model>"
      api_key: os.environ/EXTERNAL_PROVIDER_API_KEY
    model_info:
      mode: chat
      disable_background_health_check: true
```

There are two flags here, and it’s easy to miss the second one.

- `disable_background_health_check: true` skips this deployment in the background loop. It defaults to `false`.
- `health_check_skip_disabled_background_models: true` in `general_settings` also skips it in shared checks
  and on-demand `/health` checks. LiteLLM 1.82.0-stable didn’t have this setting.

The deployment still serves regular user requests.

## What I would configure from the start

If I were setting up a gateway for both local and paid models again, I’d do a few things from day one.

- Point Kubernetes at `/health/liveliness` and `/health/readiness`.
- Keep model checks where I’d actually use the results to route traffic.
- Leave paid models out by default. If an external provider needs a regular check, set a schedule and a budget.
- Share results across pods and check what happens when one pod can’t get the lock.
- Check both `health_check_interval` and `DEFAULT_SHARED_HEALTH_CHECK_TTL`. One sets the pace of the loop.
  The other tells me how long a result can stay in the cache.

For shared checks, I’d start with this endpoint.

```text
GET /health/shared-status
```

It tells you whether Redis is available, who holds the lock, how old the cached result is,
and which pod produced it.

Then I’d go back to the provider’s usage dashboard and look at the key we use for health checks.
That’s where we found the $372.59 in the first place.

{% <callout title="Ecosystem snapshot" as_of="2026-08-15"> %}
The incident happened on LiteLLM 1.82.x. The two-second wait comes from the 1.82.0-stable source.
The configuration in “What we changed” was checked against 1.96.2. Check the behavior of the version you run.
{% </callout> %}

## Sources and further reading

{% <further_reading> %}

- [LiteLLM: Health Checks](https://docs.litellm.ai/docs/proxy/health)
  <span class="further-reading-description">Proxy and model health-check endpoints, configuration, and behavior.</span>
- [LiteLLM: Shared Health Check State Across Pods](https://docs.litellm.ai/docs/proxy/shared_health_check)
  <span class="further-reading-description">Redis-backed coordination and caching for multi-pod deployments.</span>
- [LiteLLM: Health Check Driven Routing](https://docs.litellm.ai/docs/proxy/health_check_routing)
  <span class="further-reading-description">How health-check results affect deployment routing.</span>
- [LiteLLM 1.82.0 source: `proxy/health_check.py`](https://github.com/BerriAI/litellm/blob/v1.82.0-stable/litellm/proxy/health_check.py)
  <span class="further-reading-description">The incident-era health-check request and one-token default.</span>
- [LiteLLM 1.82.0 source: `shared_health_check_manager.py`](https://github.com/BerriAI/litellm/blob/v1.82.0-stable/litellm/proxy/health_check_utils/shared_health_check_manager.py)
  <span class="further-reading-description">The incident-era shared locks, cached results, and two-second fallback to local checks.</span>
- [LiteLLM 1.96.2 source: `proxy/health_check.py`](https://github.com/BerriAI/litellm/blob/v1.96.2/litellm/proxy/health_check.py)
  <span class="further-reading-description">Health check requests, token limits, and deployment exclusions in 1.96.2.</span>
- [LiteLLM 1.96.2 source: `shared_health_check_manager.py`](https://github.com/BerriAI/litellm/blob/v1.96.2/litellm/proxy/health_check_utils/shared_health_check_manager.py)
  <span class="further-reading-description">How long a pod waits for a cached result in 1.96.2 and when it runs its own checks.</span>
{% </further_reading> %}
