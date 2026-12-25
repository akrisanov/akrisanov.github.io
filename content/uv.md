+++
title = "uv: Managing Python Versions, Dependencies, Tools, and Scripts"
description = "A concise uv cheat sheet for managing Python versions, environments, dependencies, tools, and scripts in one workflow."
date = 2025-09-10
draft = false

[taxonomies]
tags = ["python", "uv", "developer-tooling", "package-management", "cheat-sheet"]

[extra]
keywords = "python, uv, developer-tooling, package-management, virtualenv, cheat-sheet"
kind = "guide"
static_thumbnail = "/images/social-uv.png"

+++

If you’ve used Cargo, `uv` will feel familiar. It works across platforms and manages [Python projects](https://docs.astral.sh/uv/guides/projects/),
[command-line tools](https://docs.astral.sh/uv/guides/tools/),
[single-file scripts](https://docs.astral.sh/uv/guides/scripts/), and
[Python versions](https://docs.astral.sh/uv/guides/install-python/).

You can jump straight to the section you need in this cheat sheet.

## Installation & Updates

```bash
# Install
curl -LsSf https://astral.sh/uv/install.sh | sh

# Update
uv self update
```

## Managing Python Versions

If you use pyenv, mise, asdf, or your OS package manager to install Python, uv can handle that job too.

```bash
# List available versions
uv python list

# Install Python 3.13
uv python install 3.13
```

This works across operating systems, doesn’t require admin rights, and leaves your system Python alone.

You can also use [mise](https://github.com/jdx/mise) alongside uv if you prefer a global version manager.

## Projects & Dependencies

To start a new project, run these commands from the parent directory. The first one creates `myproject/` and puts `pyproject.toml` inside it.

```bash
uv init myproject
cd myproject
```

Already in an empty `myproject/` directory? If you want to use Python 3.13, run this instead.

```bash
uv init -p 3.13 --name myproject
```

Either way, you’re now in the project directory. Sync the environment.

```bash
uv sync
```

Add Litestar as a project dependency and pytest as a development dependency.

```bash
uv add litestar
uv add pytest --dev
```

Look for `uv.lock` next to `pyproject.toml`. It serves much the same purpose as `Pipfile.lock` or `poetry.lock`. You can generate it on Windows and use it to deploy on Linux.

If you’ve edited `pyproject.toml` by hand, you can update the lockfile explicitly.

```bash
uv lock
```

## Virtual Environments

To create and activate a virtual environment in Bash or zsh, run these two commands.

```bash
uv venv
source .venv/bin/activate
```

Or skip activation and let uv run your application. Here I’m assuming the entry point is `app.py`.

```bash
uv run python app.py
```

## Scripts

You don’t need a whole project just to run one script. Let’s create `script.py`.

```bash
uv init --script script.py --python 3.13
```

Replace the contents of `script.py` with this example. The dependency on `requests` goes right in the script.

```python
# /// script
# requires-python = ">=3.13"
# dependencies = [
#     "requests",
# ]
# ///
import requests

print(requests.get("https://akrisanov.com"))
```

Run the script. uv reads the metadata at the top of the file and installs `requests` for you.

```bash
uv run script.py
```

On Unix-like systems, put `#!/usr/bin/env -S uv run` on the first line and run `chmod +x script.py`. Then you can run `./script.py` directly.

## Tools

If you use pipx to install command-line tools, `uv tool install` does the same job. Each tool gets its own environment.

```bash
uv tool install ruff
uv tool install httpie
```

If you only need HTTPie once, skip the installation and use `uvx` instead.

```bash
uvx httpie
```

You can also run Jupyter in your current project without adding it or its dependencies to `pyproject.toml`.

```bash
uv run --with jupyter jupyter notebook
```

When you run a command in a project, `uv run` checks the lockfile and environment and updates them if needed.

Developing your own CLI tool? Create a package in a new directory and install it in editable mode.

```bash
uv init --package your_tool
cd your_tool
uv tool install . -e
```

See the [tools documentation](https://docs.astral.sh/uv/concepts/tools/).

## Replacing pip-tools

If you keep your dependencies in `requirements.in`, you can replace `pip-compile` and `pip-sync` with these two commands. The first writes `requirements.txt`. The second syncs your virtual environment with it.

```bash
uv pip compile requirements.in -o requirements.txt
uv pip sync requirements.txt
```

## Building and Publishing Packages

From the package directory, build the distributions and check the files in `dist/`.

```bash
uv build
```

When you’re ready to upload them to PyPI, run `uv publish`.

## Pre-commit Hooks

If your project already has a pre-commit configuration, you can run the hooks on all files with `pre-commit-uv`.

```bash
uv run --with pre-commit-uv pre-commit-uv run --all-files
```

## GitHub Actions

Use [`astral-sh/setup-uv`](https://github.com/astral-sh/setup-uv) to install uv in your workflow.

## Docker

If you already have a Python image, you can copy `uv` and `uvx` from `ghcr.io/astral-sh/uv:latest`. That image contains just the binaries. The [Docker guide](https://docs.astral.sh/uv/guides/integration/docker/) also lists images that include Python.

See also Hynek Schlawack’s [Production-ready Python Docker Containers with uv](https://hynek.me/articles/docker-uv/).

## Workspaces

Use a [workspace](https://docs.astral.sh/uv/concepts/projects/workspaces/) to manage multiple packages together.

For example, you might keep a FastAPI application and several libraries in one repository, each as a separate Python package.

Each package has its own `pyproject.toml`, while the workspace uses one lockfile and a consistent set of dependencies.

## Notes and Limitations

- `uv sync` respects `.python-version`, but the `UV_PYTHON` environment variable takes precedence.
- For managed CPython installations, uv uses [python-build-standalone](https://github.com/astral-sh/python-build-standalone), which Astral maintains. These builds don’t need an installer. They can lack CPU-specific optimizations and run slightly slower than system builds (about 1–3%).
- The cache can grow quite large.
- Some projects rely on the more permissive dependency resolution rules in older versions of pip. You may run into conflicts when switching them to uv.
- Faster dependency installation can shorten CI runs and container builds.

## Further Reading

- [Dependency Sources](https://docs.astral.sh/uv/concepts/projects/dependencies/#dependency-sources)
  — explains how uv resolves dependencies
- [uv with Django](https://blog.pecar.me/uv-with-django)
- [PEP 723 – Inline script metadata](https://peps.python.org/pep-0723/)
- [WIP: Using uv run as a task runner](https://github.com/astral-sh/uv/issues/5903)
