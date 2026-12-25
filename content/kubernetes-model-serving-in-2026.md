+++
title = "Kubernetes Model Serving in 2026: What Changed Since 2024"
description = "An update on OCI model volumes, inference-aware routing, KServe, llm-d, multi-node inference, GPU scheduling, and the remaining gaps."
date = 2026-07-26
draft = false

[taxonomies]
tags = ["kubernetes", "llm-inference", "ai-infrastructure", "gpu", "gateway-api"]

[extra]
selected = true
split_title = true
keywords = "kubernetes, model serving, llm inference, kserve, llm-d, gateway api inference extension, leaderworkerset, dynamic resource allocation, gpu scheduling"
kind = "article"
toc = true
static_thumbnail = "/images/social-kubernetes-model-serving-in-2026.png"

+++

In October 2024, [Yuan Tang](https://www.linkedin.com/in/terrytangyuan/) published
[AI/ML Innovation in the Kubernetes Ecosystem](https://terrytangyuan.github.io/2024/10/22/ai-ml-innovation-in-the-kubernetes-ecosystem/).
He wrote about Kubeflow Model Registry, KServe ModelCars, and TrustyAI. Toward the end, he also
looked ahead to multi-node serving, inference-aware gateways, speculative decoding, low-rank
adaptation (LoRA) adapters, and APIs for generative AI.

I went back to that article with a practical question. If I had to serve a model on Kubernetes
today, what would I do differently?

For one model with a few replicas, surprisingly little. I’d still start with a plain `Deployment`.
The interesting question is what would make me install another controller.

{% <callout title="Ecosystem snapshot" as_of="2026-07-26"> %}
I’m comparing the 2024 setup with Kubernetes 1.36, KServe 0.18, and the Gateway API Inference
Extension as of July 2026. Check which versions your cluster and gateway support.
{% </callout> %}

<nav class="article-decision-guide" aria-label="Deployment guidance">
  <span class="article-decision-guide-label">Choose a deployment:</span>
  <a href="#case-1-one-model-one-or-a-few-replicas">Single model</a>
  <a href="#case-2-a-shared-production-llm-service">Shared LLM service</a>
  <a href="#case-3-models-that-require-several-nodes">Multi-node model</a>
  <a href="#case-4-large-scale-or-heterogeneous-inference">Heterogeneous inference</a>
</nav>

## From isolated features to an inference stack

In 2024, getting the weights onto a node could justify a sidecar. In Kubernetes 1.36, I can
mount them directly from a registry. I can also give the gateway a pool of model servers to
choose from and manage several pods as a single replica. Here’s where those changes fit.

{% <reading_table layout="compare"> %}
| Concern                | Typical approach in 2024                                | State in 2026                                                                      |
| ---------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Model distribution     | Object storage, init containers, KServe ModelCars       | Stable Open Container Initiative (OCI) image volumes and optional node-local caches         |
| Serving API            | Mostly `InferenceService` and engine-specific manifests | `InferenceService` for predictive serving and `LLMInferenceService` for generative AI |
| Request routing        | Service-level or round-robin load balancing             | `InferencePool` plus inference-aware endpoint selection                            |
| Large-model execution  | Custom multi-node deployments, often tied to Ray        | `LeaderWorkerSet` for groups of pods and distributed execution in the model engine  |
| Prefill and decode     | Usually colocated in the same replicas                  | Optional separation into specialized prefill and decode pools                      |
| Accelerator allocation | Device Plugins and extended resources                   | Stable Dynamic Resource Allocation (DRA) core APIs, with support depending on the driver                                    |
| Group scheduling       | External batch schedulers or custom operators           | Native workload-aware scheduling in alpha                         |
| Model metadata         | Early Kubeflow Model Registry                           | Kubeflow Hub combines registry and federated catalog capabilities                  |
| AI traffic policy      | Product-specific gateways and middleware                | The Kubernetes AI Gateway Working Group is developing common patterns             |
{% </reading_table> %}

## What I would deploy today

### Case 1: One model, one or a few replicas

Say I have one model that fits on one GPU. I’d start with a tested image of [vLLM](https://vllm.ai/),
SGLang, or TensorRT-LLM, a `Deployment`, and a `Service`. If the cluster already runs KServe,
a basic `InferenceService` may be less work.

I’d use the existing gateway, mount the weights or fetch them from object storage, and collect
Prometheus metrics at the gateway, model server, GPU, and node. With one replica, I can tell you
exactly which pod an inference-aware router is going to pick.

### Case 2: A shared production LLM service

Now several teams use the same model. One runs a batch job that summarizes documents. Another
has a chat application whose users would like to see the first word of the answer sometime today.

I’d agree on a latency target for chat and a deadline for the batch job. Then I’d set quotas,
priorities, concurrency limits, and maximum input and output lengths. I’d watch queue time,
prompt lengths, and the gaps between tokens as the mix of requests changes.

If one replica has a queue while another sits idle, I’d try an `InferencePool` and an endpoint
picker. If we keep writing the same deployment and routing code for every new model, I’d look
at KServe’s `LLMInferenceService`. Those are two separate decisions.

### Case 3: Models that require several nodes

Suppose one replica needs 16 GPUs and each node has eight. Two such nodes give me **one replica**.
If a node dies, I’ve lost the whole thing. Adding a third eight-GPU node gives me somewhere to
start a replacement worker, assuming the other node is still usable. It doesn’t give me a second
warm replica.

I’d use `LeaderWorkerSet` to manage the group. Before letting it serve traffic, I’d kill a worker
during generation, take a node out, and time the recovery. I’d also try a rolling update.
Where will Kubernetes put the new copy while the old one is still holding all 16 GPUs?

### Case 4: Large-scale or heterogeneous inference

If I have several kinds of accelerators, I’d first check whether the scheduler can place each
workload on a suitable device. That’s where I’d evaluate DRA and the vendor’s driver.

If long prompts keep interrupting active streams, I’d try [llm-d](https://github.com/llm-d/llm-d/)
and compare separate prefill and decode pools with the existing deployment. I’d test on the
same kind of network we use in production. Transferring the key–value (KV) cache between
workers can eat up the time you just saved.

## Where the components fit

Here’s the request path for the more elaborate setup. You can run the first case above
without most of it.

```mermaid
flowchart TD
    accTitle: The layers of a Kubernetes model-serving stack
    accDescr: Requests pass from a client through an AI gateway and Gateway API route to an inference-aware endpoint picker, model-serving workloads, and the underlying GPU, network, cache, and storage infrastructure.

    Client["Client"]

    Gateway["`**AI or API gateway**

    • Authentication
    • Quotas and token limits
    • Payload policy and guardrails`"]

    Route["Gateway API route"]

    InferencePool["`**InferencePool + endpoint picker**

    • Queue-aware routing
    • Prefix/KV-cache affinity
    • Model or adapter availability`"]

    Workloads["`**Model-serving workloads**

    • Single-node replicas
    • Multi-node replicas
    • Separate prefill and decode pools`"]

    Infrastructure["`**Infrastructure**

    GPU, network, local model cache,
    and remote storage`"]

    Client --> Gateway
    Gateway --> Route
    Route --> InferencePool
    InferencePool --> Workloads
    Workloads --> Infrastructure
```

<p class="mermaid-caption">Figure 1. A production inference request crosses several independently operated layers.</p>

The gateway enforces policy. The endpoint picker chooses a model server. The engine executes
the model. KServe can create and manage the resources behind that path, including groups of
pods that form one replica.

## 1. OCI image volumes simplify model delivery

KServe ModelCars let you package weights in a container image and expose them to the model
server through a passive sidecar. That gave you registry distribution and node caching at a
time when Kubernetes had no stable way to mount an image directly.

The `image` volume source arrived in alpha in Kubernetes 1.31, reached beta in 1.33, and
[became stable in 1.36](https://kubernetes.io/blog/2026/04/22/kubernetes-v1-36-release/).

With image volumes, I can mount the model at `/models/llama` without a sidecar.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: model-server
spec:
  containers:
    - name: server
      image: example.com/model-server:v1
      volumeMounts:
        - name: model
          mountPath: /models/llama
          readOnly: true
  volumes:
    - name: model
      image:
        reference: registry.example.com/models/llama:2026-07
        pullPolicy: IfNotPresent
```

I’d still consider ModelCars if I had older clusters to support or tooling built around KServe.

What happens when the pod lands on a node that’s never seen the model? Say the node has to
download 200 GB at an effective 1 GB/s. That’s 200 seconds just to get the bytes across the
network. We haven’t loaded a single weight into GPU memory yet.

Time a cold start and a warm start on the same node. Then try starting several nodes at once.
Registry rate limits, layer decompression, disk space, and eviction policies tend to get
a lot more interesting on the second test.

If the download dominates startup time, KServe’s
[Local Model Cache](https://kserve.github.io/website/docs/model-serving/generative-inference/modelcache/localmodel)
can prefetch the weights onto local NVMe so several pods can reuse them.

## 2. Inference-aware routing gets a standard API

A Kubernetes `Service` sees two ready replicas. Which one should get the next request?

Suppose replica A already has the prompt prefix in its KV cache. Replica B has
an empty queue. Let’s make up a few numbers and look only at queue time and prefill.

- **A** needs 50 ms for prefill with the cached prefix, but the request has to wait 400 ms. Total time is 450 ms.
- **B** needs 300 ms to process the whole prompt and can start immediately. Total time is 300 ms.

I’d send this request to B. If the wait on A drops below 250 ms, I’d pick A. Of course, if only
A has the requested LoRA adapter loaded, we can save ourselves the arithmetic.

Round-robin routing knows none of this. The 2024 article called the idea an “LLM Instance Gateway.”
The [Gateway API Inference Extension](https://gateway-api-inference-extension.sigs.k8s.io/)
now gives gateways a standard way to delegate the choice to an endpoint picker.

```mermaid
flowchart LR
    accTitle: The inference-aware request path
    accDescr: An HTTPRoute sends a request to an InferencePool, which consults an endpoint picker before selecting a model-server pod.

    HTTPRoute["HTTPRoute"]
    InferencePool["InferencePool"]
    EndpointPicker["Endpoint picker"]
    ModelServer["Selected model-server pod"]

    HTTPRoute --> InferencePool
    InferencePool --> EndpointPicker
    EndpointPicker --> ModelServer
```

<p class="mermaid-caption">Figure 2. Gateway API delegates model-server selection to an inference-aware endpoint picker.</p>

An `HTTPRoute` points to an `InferencePool`. The pool identifies the eligible endpoints.
The gateway asks the picker to select one using information such as queue depth, cached prefixes,
and adapter availability.

As of July 2026, the project [describes the extension as generally available](https://github.com/kubernetes-sigs/gateway-api-inference-extension#status).
The project owns the pool API and conformance work. Much of the endpoint selection and model
rewriting logic has moved to the [llm-d router](https://github.com/llm-d/llm-d-router).

That distinction matters when you’re choosing a gateway. Check which signals its picker actually
gets from your model server and what it does when those signals go stale.

## 3. KServe separates predictive and generative serving

I’d keep using `InferenceService` for predictive models. For an LLM, I might want each replica
to span several pods, a separate pool for prefill, and a gateway that knows which endpoints can
serve a given request. KServe 0.17 presented `LLMInferenceService` as the API for that setup.

In [0.18](https://kserve.github.io/website/blog/kserve-0.18-release), KServe added autoscaling for
`LeaderWorkerSet` groups, OpenAI Responses API routing, namespace-scoped model caching, and
llm-d 0.6 integration. It also added a multi-node option for `InferenceService` without Ray.

Here’s a simplified `LLMInferenceService` with three replicas, one GPU per replica, and managed routing.
The model URI and image tag are placeholders.

```yaml
apiVersion: serving.kserve.io/v1alpha2
kind: LLMInferenceService
metadata:
  name: my-llm
spec:
  model:
    uri: hf://organization/model
    name: organization--model
  replicas: 3
  template:
    containers:
      - name: main
        image: vllm/vllm-openai:<tested-version>
        resources:
          limits:
            nvidia.com/gpu: "1"
  router:
    gateway:
      managed: {}
    route:
      httpRoute: {}
    scheduler:
      pool: {}
```

The example uses `serving.kserve.io/v1alpha2`. Before upgrading KServe, check whether your
existing manifests still work and whether you can roll back after upgrading the custom resource
definitions (CRDs).

I’d check the prerequisites for each part of the deployment separately.

- **Serving.** Check the Kubernetes version required by your KServe release, cert-manager, and the model engine.
- **Routing.** For the example above, check Gateway API, the Inference Extension, a compatible gateway, and the inference router.
- **Multi-node execution.** Adding `spec.worker` tells KServe to create a `LeaderWorkerSet`. You’ll need its controller.
- **Separate prefill workers.** Add `spec.prefill` and check how the engine transfers KV state between pools.
- **Autoscaling.** Some configurations also require [KEDA](https://keda.sh/).

Then try taking the router or the gateway down. Which component reports the failure?
Can you tell from the status of the serving resource why a request failed?

## 4. LeaderWorkerSet makes multi-node inference declarative

Back to the 16-GPU replica. If I scale a plain `Deployment` from two pods to three, I get another
pod. What I want is another *pair* of pods that know about each other.

[LeaderWorkerSet](https://lws.sigs.k8s.io/docs/overview/) makes the group the unit of replication.
In this example, a group consists of a leader and one worker. Scaling from one group to two
gives me four pods and requires 32 GPUs.

The engine still has to split the work across those GPUs. With tensor or expert parallelism,
I’d check how much time the GPUs spend waiting for one another. Two groups with the same GPU
count can behave quite differently depending on which nodes and network links they get.

[llm-d](https://llm-d.ai/docs/0.7), which joined the CNCF Sandbox in March 2026, brings together
prefix-aware routing, distributed KV caching, multi-node execution, and workload-aware autoscaling.
One of the more interesting things you can try with it is splitting a request across two pools.

### Prefill/decode disaggregation

During **prefill**, the model processes the prompt. Long prompts can keep the GPU busy with
computation. During **decode**, the model generates the answer one token at a time and often
spends much of its time moving data.

If a long prefill makes somebody else’s answer pause halfway through a sentence, you can run
the two phases on different workers and scale each pool independently.

```mermaid
flowchart LR
    accTitle: Disaggregated prefill and decode
    accDescr: A request is processed by a prefill worker, its KV state is transferred to a decode worker, and the response is streamed to the client.

    Request["Request"]
    Prefill["Prefill worker"]
    KVTransfer["Transfer KV state"]
    Decode["Decode worker"]
    Response["Streamed response"]

    Request --> Prefill
    Prefill --> KVTransfer
    KVTransfer --> Decode
    Decode --> Response
```

<p class="mermaid-caption">Figure 3. Disaggregation introduces an explicit KV-state transfer between prefill and decode.</p>

Now the decode worker needs the KV state from the prefill worker. Suppose we have 4 GiB to
transfer and the effective bandwidth is 20 GiB/s. The transfer alone takes 200 ms. How much
of that can the runtime overlap with computation?

I’d replay the same mix of long prompts and short chats on both setups. Compare time to first
token and the gaps between streamed tokens. If the gaps get shorter but everybody waits longer
for the first token, take a look at the network trace before ordering more GPUs.

## 5. DRA improves accelerator allocation—but depends on drivers

Here’s how I’d ask a device plugin for eight GPUs.

```yaml
resources:
  limits:
    nvidia.com/gpu: "8"
```

Which eight? The resource count alone says nothing about the GPU model, memory size,
interconnect, or sharing mode.

[Dynamic Resource Allocation](https://kubernetes.io/docs/concepts/scheduling-eviction/dynamic-resource-allocation/)
lets you describe device requirements with `DeviceClass`, `ResourceClaim`, and `ResourceClaimTemplate`.
The core APIs became stable in Kubernetes 1.34. Work on device health, partitionable devices,
and consumable capacity continued in 1.36.

If the device plugin already gives me what I need, I’d keep it. For a mixed fleet, I’d try
placing a real workload with the vendor’s DRA driver first.

- Can I select a device with enough memory? How does the driver represent Multi-Instance GPU (MIG) or time slicing?
- If a device fails, does the controller responsible for recovery find out?
- Does the managed cluster support those features? Can I upgrade the driver while older workloads still use the device plugin?

## 6. Workload-aware scheduling arrives in alpha

Suppose the scheduler finds eight free GPUs for the leader of our 16-GPU replica.
The other eight won’t be available for an hour. We’ve just reserved eight GPUs for an hour
to serve precisely zero requests.

Kubernetes 1.35 introduced the foundations for gang scheduling. Kubernetes 1.36 expanded
the work with the `Workload` and `PodGroup` APIs and a scheduling cycle that can consider
a group of pods together. The feature is still **alpha** in 1.36.

It’s easy to confuse this with `LeaderWorkerSet`. They solve different problems.

- `LeaderWorkerSet` tells the controller which pods form a replica and how to manage them together.
- Group scheduling lets the scheduler check whether it can place the required pods together before committing resources.

I’d test the scheduler and workload controller together before retiring an existing queue or scheduler.

## 7. Kubeflow Hub expands model discovery and governance

Say I find a model on Hugging Face and want to know whether our team approved that exact
revision for production. Those are two separate lookups in
[Kubeflow Hub](https://www.kubeflow.org/docs/components/hub/).

- The **Model Catalog** lets me search across configured sources. It stores no model weights.
- The **Model Registry** keeps track of versions, artifacts, lineage, and lifecycle metadata,
  including any approvals our deployment process records.

The registry can feed a deployment workflow. The weights still have to come from an OCI
registry, object storage, or a cache. I’d keep the metadata lookup out of the request path.

As of July 2026, the registry is an opt-in alpha component in Kubeflow Community Distribution
1.9 and newer. Its REST API is still versioned as `v1alpha3`.

## 8. AI policy moves toward gateways

TrustyAI has grown beyond explainability to cover evaluation, bias and drift analysis,
and language-model testing. A different question comes up once the model is serving traffic.

Say a team exhausts its token quota on a self-hosted model. Can it keep going by switching
to an external provider? I’d like the answer to depend on our policy, not on which endpoint
the developer happened to pick.

The gateway sees requests to both providers, so it’s a natural place to enforce quotas and
access rules. The [Kubernetes AI Gateway Working Group](https://kubernetes.io/blog/2026/03/09/announcing-ai-gateway-wg/)
is also looking at payload inspection, guardrails, caching, routing, regional failover, and
access to external providers. In July 2026, these are areas of work. Check what your gateway
actually implements.

## What is still not solved

The part I’d spend the most time on is a rollout under load. Start with a busy service,
drain a GPU node, and deploy a new revision of the model.

1. Can the scheduler place a complete replacement replica while the old one is still running?
2. How long before the new replica can serve its first request on a node with an empty cache?
3. What happens to open streams when the old pods stop accepting traffic?
4. If I roll back, can the previous controller still read the resources the new one wrote?

The answers depend on the cluster, drivers, gateway, and model engine you actually run together.
A compatibility matrix will only get you so far.

{% <callout kind="key_point"> %}
For one model, I’d still start with that plain `Deployment`. Before adding a controller,
I’d want to be able to point to a request, a failed rollout, or an idle GPU and explain
what the controller would have changed.
{% </callout> %}

## Sources and further reading

{% <further_reading> %}

- [AI/ML Innovation in the Kubernetes Ecosystem (2024)](https://terrytangyuan.github.io/2024/10/22/ai-ml-innovation-in-the-kubernetes-ecosystem/)
  <span class="further-reading-description">The original ecosystem overview revisited by this article.</span>
- [Kubernetes 1.36 release notes](https://kubernetes.io/blog/2026/04/22/kubernetes-v1-36-release/)
  <span class="further-reading-description">Upstream changes including stable OCI image volumes.</span>
- [Gateway API Inference Extension](https://gateway-api-inference-extension.sigs.k8s.io/)
  <span class="further-reading-description">API definitions and concepts for inference-aware routing.</span>
- [KServe 0.18 release](https://kserve.github.io/website/blog/kserve-0.18-release)
  <span class="further-reading-description">Generative inference and model-serving control-plane changes.</span>
- [KServe LLMInferenceService overview](https://kserve.github.io/website/docs/model-serving/generative-inference/llmisvc/llmisvc-overview)
  <span class="further-reading-description">The serving API designed for generative AI and its architecture.</span>
- [LeaderWorkerSet overview](https://lws.sigs.k8s.io/docs/overview/)
  <span class="further-reading-description">A Kubernetes API for groups of cooperating pods.</span>
- [llm-d documentation](https://llm-d.ai/docs/0.7)
  <span class="further-reading-description">Distributed inference, routing, and disaggregation components.</span>
- [Kubernetes Dynamic Resource Allocation](https://kubernetes.io/docs/concepts/scheduling-eviction/dynamic-resource-allocation/)
  <span class="further-reading-description">The upstream resource-allocation model used by accelerator drivers.</span>
- [Kubeflow Hub](https://www.kubeflow.org/docs/components/hub/)
  <span class="further-reading-description">Model registry and federated catalog capabilities.</span>
- [Kubernetes AI Gateway Working Group](https://kubernetes.io/blog/2026/03/09/announcing-ai-gateway-wg/)
  <span class="further-reading-description">The effort to standardize AI gateway patterns in Kubernetes.</span>
{% </further_reading> %}
