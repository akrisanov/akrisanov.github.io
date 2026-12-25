+++
title = "Generating a Lockfile for a Python Project Using GitHub Actions"
description = "How to use GitHub Actions and pip-tools to compile a requirements-lock.txt file from your project's dependencies."
date = 2023-10-12
draft = false

[taxonomies]
tags = ["python", "github-actions", "dependency-management", "pip-tools"]

[extra]
keywords = "python, github-actions, dependency-management, pip-tools"
kind = "note"
static_thumbnail = "/images/social-using-github-actions-to-generate-a-lockfile-for-python-project.png"

+++

If you're working on a project that needs to be packaged for an environment other than your own,
the CI/CD server is your best friend. Tools like GitHub Actions can save you time and
the hassle of building dependencies you won't use in development.

For example, many developers love Macs, especially the ones that come with Apple silicon.
The sad truth is that we rarely deploy our code on servers with those processors and macOS.
Most of the time, our projects run on Linux. Unfortunately, Python alone can't guarantee a
reproducible environment across platforms.

Run the following command to get a list of all the dependencies your package will need, and
you may get different results on macOS, Linux, Windows, and so on.

```bash
pip-compile --allow-unsafe --generate-hashes --no-emit-index-url --output-file=requirements-lock.txt
```

<p class="media-caption code-caption">Using pip-tools to compile <code>requirements-lock.txt</code> from your dependencies</p>

<!-- more -->

Not all dependencies have universal wheels. Moreover, users can install different versions of Python.

Now that you see the problem, let's take a quick look at possible solutions.

```yaml
name: Build requirements-lock.txt

on:
  workflow_dispatch:

jobs:
  build-requirements-lock:
    runs-on: ubuntu-22.04
    steps:
      - uses: actions/checkout@v3
      - name: Set up Python 3.9
        uses: actions/setup-python@v3
        with:
          python-version: "3.9"
      - name: Install pip and pip-tools
        run: |
          pip install --upgrade pip
          pip install --upgrade pip-tools
      - name: Run pip-compile
        run: |
          pip-compile --allow-unsafe --generate-hashes --no-emit-index-url --output-file=requirements-lock.txt
      - name: Upload requirements-lock artifact
        uses: actions/upload-artifact@v3.1.1
        with:
          name: requirements-lock
          path: requirements-lock.txt
          retention-days: 3
```

<p class="media-caption code-caption">The <code>build-requirements-lock</code> workflow</p>

The GitHub Actions manifest above defines a workflow that you can trigger manually
on any branch you like.

Suppose you're upgrading some dependencies in `requirements.txt`. `pip install -r requirements.txt`
works fine. Now you want to generate a new lockfile for your users. You commit the changes to your
branch, wait for the tests to pass, and trigger the workflow.

<figure class="article-figure">
  <img
    src="/images/gh-actions-lockfile.webp"
    alt="GitHub Actions page showing a successful lockfile workflow run"
    width="2992"
    height="1318"
    loading="lazy"
    decoding="async"
  />
  <figcaption class="media-caption">GitHub Actions workflow</figcaption>
</figure>

A freshly generated `requirements-lock.txt` appears among the downloadable artifacts.
You download the file and add it to the repo.

Another option might be to run a similar workflow in a Docker container. I posted a note about
multi-architecture builds a few months ago. [Take a look!](/multi-arch-docker-images/)
Just make sure you choose the same architecture and Python version as your target environment.

{% <callout title="Alternative dependency tools"> %}
Other tools like Poetry might do the job better and provide more convenient ways to manage lockfiles.
But if you have reasons not to use them, it's totally fine to stick with good old pip.
{% </callout> %}
