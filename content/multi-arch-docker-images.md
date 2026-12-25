+++
title = "Building Multi-Arch Images for Arm and x86"
description = "Build and publish multi-architecture Docker images for Arm64 and x86_64 locally when CI pipelines are unavailable."
date = 2023-08-10
draft = false

[taxonomies]
tags = ["docker", "containers", "multi-arch", "devops"]

[extra]
keywords = "docker, containers, multi-arch, devops, arm64, amd64"
kind = "article"
static_thumbnail = "/images/social-multi-arch-docker-images.png"

+++

At work, I am involved in the development of a machine learning SDK and cloud services for
privacy and data protection. Like almost every company in this space, we rely heavily on
Python's scientific ecosystem. Because it's quite mature and depends on native libraries
that have been in development for years, getting these packages to work on new architectures
can be tedious.

I am one of the few developers on our team who have stuck with macOS. I have a MacBook Pro
with an M1 chip. There is no easy way for me to bootstrap our development environment in a matter
of minutes. I have to use Conda, install specific versions of Python packages, patch some native
libraries, and even create a symlink from an OS-specific package to its generic name
(I'm talking to you, TensorFlow). People on `x86_64` generally won't have
this problem — almost every package we use comes with a prebuilt wheel for their OS of choice.
Moreover, to install the SDK as a dependency of, say, an HTTP API service, I had to build
it from source with `pip install -e '.'`.

A few months ago, we didn't even support Arm64 in our builds. This changed when
I introduced a GitHub Actions pipeline to build Python wheels for Linux `x86_64`, `aarch64`, and `universal`.
Instead of manually compiling some native libraries on my machine, I moved the work to GitHub and
its Linux instances. From that moment on, I could just get the package from a private PyPI registry.
The sad truth is that I still use Conda and sometimes patch one or two transitive dependencies for
my M1 chip. But other than that, no trouble so far.

Today I needed to ship a new API service with our SDK bundled in. That meant building two
Docker images on my M1 Mac — one for `linux/arm64` and one for `linux/amd64`.

I still haven't found an easy way to get the SDK running on Arm64 without Conda.
Here's my `Dockerfile.arm64`.

```dockerfile
FROM python:3.9-slim-buster AS base

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

# Install Conda

RUN apt-get update && apt-get -y upgrade
RUN apt-get install -y --no-install-recommends build-essential g++ gcc libssl-dev cmake git wget
RUN rm -rf /var/lib/apt/lists/*

ENV PATH="/root/miniconda3/bin:${PATH}"
ARG PATH="/root/miniconda3/bin:${PATH}"

RUN wget \
    https://repo.anaconda.com/miniconda/Miniconda3-latest-Linux-aarch64.sh \
    && mkdir /root/.conda \
    && bash Miniconda3-latest-Linux-aarch64.sh -b \
    && rm -f Miniconda3-latest-Linux-aarch64.sh

# Create a Conda environment and install native dependencies

RUN --mount=type=cache,target=/root/.cache \
    conda init bash && . /root/.bashrc && \
    conda update conda && \
    conda create -n de_agent python=3.9 && \
    conda env config vars set -n de_agent LD_PRELOAD=/usr/lib/aarch64-linux-gnu/libgomp.so.1 && \
    conda activate de_agent && \
    conda install gdal llvmdev dm-tree -y && \
    pip install --upgrade pip setuptools wheel && \
    pip install h3

# Copy application files

WORKDIR /app

COPY app/ .
COPY logging.yaml .
COPY main.py .
COPY requirements.txt ./

# Install Python packages

ARG DE_AGENT_PYPI_TOKEN

RUN --mount=type=cache,target=/root/.cache \
    . /root/.bashrc && conda activate de_agent && \
    pip install -r requirements.txt --extra-index-url=https://${DE_AGENT_PYPI_TOKEN}:@pypi.****.ai/pypi/ && \
    pip install numpy==1.23.5

# Cleanup

RUN apt -qy purge --auto-remove build-essential g++ gcc libssl-dev cmake git wget
RUN apt autoremove && apt clean
RUN rm -rf /var/lib/apt/lists/*

# Create a user

RUN groupadd -r de_agent && useradd -r -m -g de_agent de_agent
RUN chown -R de_agent:de_agent /app

USER de_agent

# Run the web application

EXPOSE 8000

ENTRYPOINT ["PYTHONPATH=.", "python", "main.py"]
```

As you can see, the Dockerfile is quite verbose. I also get to ship the Conda binaries
and related files with the service. That's the price I pay.

Fortunately, the `linux/amd64` build doesn't need all this machinery. Here's `Dockerfile.amd64`.

```dockerfile
FROM python:3.9-slim-buster AS base

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

# Install system packages

RUN apt-get update && apt-get -y upgrade
RUN apt-get install -y --no-install-recommends build-essential g++ gcc libssl-dev cmake git wget
RUN rm -rf /var/lib/apt/lists/*

# Copy application files

WORKDIR /app

COPY app/ .
COPY logging.yaml .
COPY main.py .
COPY requirements.txt ./

# Install Python dependencies

ARG DE_AGENT_PYPI_TOKEN

RUN --mount=type=cache,target=/root/.cache \
    pip install -r requirements.txt --extra-index-url=https://${DE_AGENT_PYPI_TOKEN}:@pypi.****.ai/pypi/

# Cleanup

RUN apt -qy purge --auto-remove build-essential g++ gcc libssl-dev cmake git wget
RUN apt autoremove && apt clean
RUN rm -rf /var/lib/apt/lists/*

# Create a user

RUN groupadd -r de_agent && useradd -r -m -g de_agent de_agent
RUN chown -R de_agent:de_agent /app

USER de_agent

# Run the web application

EXPOSE 8000

ENTRYPOINT ["PYTHONPATH=.", "python", "main.py"]
```

So how do I build the x86 image on my M1 Mac? It turns out Docker Desktop supports
[building multi-arch images for Arm and x86](https://www.docker.com/blog/multi-arch-images/).
Once I found that out, I added two targets to my Makefile.

```makefile
build: # Build a Docker image for x86_64
 docker buildx build --platform linux/amd64 -t de-agent:amd64-latest --build-arg DE_AGENT_PYPI_TOKEN=${DE_AGENT_PYPI_TOKEN} -f Dockerfile.amd64 --no-cache .

build-arm: # Build a Docker image for arm64
 docker  buildx build --platform linux/arm64 -t de-agent:arm64-latest --build-arg DE_AGENT_PYPI_TOKEN=${DE_AGENT_PYPI_TOKEN} -f Dockerfile.arm64 --no-cache .
```

I use `make build-arm` for the Arm64 image. Here's how I build the amd64 image.

```bash
make build
```

<figure class="article-figure">
  <img
    src="/images/docker-arm-build.webp"
    alt="Docker Desktop showing the locally built amd64 image"
    width="1894"
    height="198"
    loading="lazy"
    decoding="async"
  />
  <figcaption class="media-caption">Docker image built for the amd64 architecture</figcaption>
</figure>

You could argue that this is a lot of hassle for a local build and that a proper CI pipeline
could handle it easily. I agree — as I've mentioned, I like taking work off my shoulders and giving it
to some machine in the cloud. But in situations where CI is not available, creating multi-arch
images can save the day. It certainly did for me.
