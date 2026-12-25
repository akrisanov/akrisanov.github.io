+++
title = "Running Kubernetes with a GPU Inside WSL2 on My RTX Laptop"
description = "Run Kubernetes with NVIDIA GPU support inside WSL2 on a laptop, from k3s setup and validation to the limits of local GPU workloads."
date = 2026-04-22
draft = false

[taxonomies]
tags = ["kubernetes", "wsl2", "nvidia", "gpu", "k3s", "ml-infrastructure"]

[extra]
keywords = "kubernetes, wsl2, nvidia, gpu, k3s, ml-infrastructure"
kind = "guide"
versions = "Windows 11 · Ubuntu 24.04"
static_thumbnail = "/images/social-wsl-nvidia-gpu.png"

+++

I wanted to try a few things on my laptop without renting a GPU in the cloud.

- run Kubernetes
- schedule GPU workloads
- experiment with CUDA, inference, and device plugins

I used a Lenovo Legion laptop with an RTX GPU. This is the combination that worked for me.

- Windows 11 with an NVIDIA driver that supports WSL
- WSL2 (Ubuntu 24.04)
- K3s (containerd)
- NVIDIA Container Toolkit
- NVIDIA device plugin

The part that wasn’t obvious to me was that the NVIDIA device plugin itself needed `runtimeClassName: nvidia`.

## Prerequisites

Before you start, make sure you have the following installed.

- Windows 11
- The latest NVIDIA driver **with WSL support** for your GPU
- WSL2 with Ubuntu (24.04 in my case)

I also used Podman for a quick check before installing K3s. You’ll need it if you want to run the test in step 3.

## Step 1: Don’t install Linux NVIDIA drivers

{% <callout kind="warning" title="NVIDIA drivers in WSL2"> %}
Don’t install Linux NVIDIA drivers or `nvidia-utils-*` inside WSL. They can conflict with the driver components Windows provides.
{% </callout> %}

First, check whether Ubuntu can see your GPU. Run this inside WSL.

```bash
nvidia-smi
```

If your GPU shows up, go straight to step 2. If the shell can’t find `nvidia-smi`, add `/usr/lib/wsl/lib` to your `PATH` and try again.

```bash
echo 'export PATH=$PATH:/usr/lib/wsl/lib' >> ~/.bashrc
source ~/.bashrc
nvidia-smi
```

Make sure `nvidia-smi` lists your GPU before you continue.

## Step 2: Install the NVIDIA Container Toolkit {#step-2-install-nvidia-container-toolkit}

```bash
curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey | \
  sudo gpg --dearmor -o /usr/share/keyrings/nvidia-container-toolkit-keyring.gpg

curl -s -L https://nvidia.github.io/libnvidia-container/stable/deb/nvidia-container-toolkit.list | \
  sed 's#deb https://#deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://#g' | \
  sudo tee /etc/apt/sources.list.d/nvidia-container-toolkit.list

sudo apt update
sudo apt install -y nvidia-container-toolkit
```

## Step 3: Check GPU access in a Podman container {#step-3-verify-gpu-in-containers-podman}

Generate the CDI configuration for the GPU.

```bash
sudo mkdir -p /etc/cdi
sudo nvidia-ctk cdi generate --output=/etc/cdi/nvidia.yaml
```

Now run `nvidia-smi` inside a container. You should see the same GPU you saw in step 1.

```bash
podman run --rm --device=nvidia.com/gpu=all ubuntu nvidia-smi
```

## Step 4: Install K3s

Check which process is running as PID 1 inside WSL.

```bash
ps -p 1 -o comm=
```

You should see a single word.

```text
systemd
```

Once `systemd` is running, install K3s.

```bash
curl -sfL https://get.k3s.io | sh -
```

Copy the K3s configuration so you can run `kubectl` as your regular user. If you already have a `~/.kube/config` file, back it up first.

```bash
mkdir -p ~/.kube
sudo cp /etc/rancher/k3s/k3s.yaml ~/.kube/config
sudo chown $USER:$USER ~/.kube/config
export KUBECONFIG=~/.kube/config
```

Check that the node is listed as `Ready`.

```bash
kubectl get nodes
```

## Step 5: Enable the NVIDIA runtime in K3s {#step-5-enable-nvidia-runtime-in-k3s}

```bash
sudo nvidia-ctk runtime configure --runtime=containerd
sudo systemctl restart k3s
```

Look for the NVIDIA runtime in the containerd configuration that K3s generated.

```bash
sudo grep nvidia /var/lib/rancher/k3s/agent/etc/containerd/config.toml
```

## Step 6: Install the NVIDIA device plugin {#step-6-install-nvidia-device-plugin}

```bash
kubectl apply -f \
https://raw.githubusercontent.com/NVIDIA/k8s-device-plugin/v0.17.1/deployments/static/nvidia-device-plugin.yml
```

Check the DaemonSet and its pod.

```bash
kubectl get ds -n kube-system | grep nvidia
kubectl get pods -n kube-system | grep nvidia
```

## Step 7: Run the device plugin with the NVIDIA runtime

On my laptop, the plugin started but couldn’t find any GPUs. Here’s what I saw in the logs.

```text
No devices found. Waiting indefinitely.
```

The trick was to set `runtimeClassName` to `nvidia` for the plugin pod itself. I patched the DaemonSet.

```bash
kubectl patch daemonset nvidia-device-plugin-daemonset \
  -n kube-system \
  --type='merge' \
  -p '{"spec":{"template":{"spec":{"runtimeClassName":"nvidia"}}}}'
```

Then I restarted the plugin pod.

```bash
kubectl delete pod -n kube-system -l name=nvidia-device-plugin-ds
```

Once the pod is running again, check how many GPUs the node reports. I have just one node on my laptop, so I’m looking at the first item in the list.

```bash
kubectl get nodes -o jsonpath='{.items[0].status.capacity.nvidia\.com/gpu}'
```

This is the result I’d expect on a laptop with one GPU.

```text
1
```

## Step 8: Run a GPU workload

For a quick smoke test, I used NVIDIA’s CUDA `nbody` sample. The pod requests one GPU.

```bash
cat <<'EOF' | kubectl apply -f -
apiVersion: v1
kind: Pod
metadata:
  name: cuda-smoke-test
spec:
  restartPolicy: Never
  runtimeClassName: nvidia
  containers:
  - name: cuda
    image: nvcr.io/nvidia/k8s/cuda-sample:nbody
    args: ["nbody", "-gpu", "-benchmark"]
    resources:
      limits:
        nvidia.com/gpu: 1
EOF
```

Watch the pod until its status changes to `Completed`.

```bash
kubectl get pod cuda-smoke-test -w
```

Press `Ctrl+C` to stop watching, then check the logs.

```bash
kubectl logs cuda-smoke-test
```

Look for the `nbody` benchmark results. At that point, you’ve run a CUDA workload on your local Kubernetes cluster.

## Limits

This setup works well for a few things.

- learning Kubernetes GPU scheduling
- testing inference workloads
- experimenting with device plugins
- prototyping LLM infrastructure locally

I wouldn’t use it for any of the following.

- performance benchmarking
- multi-GPU experiments
- production-like environments

One last thing. Save the working DaemonSet configuration if you want to reuse it.

```bash
kubectl get ds nvidia-device-plugin-daemonset -n kube-system -o yaml > nvidia-device-plugin-wsl2.yaml
```
