+++
title = "Helix for Python Development"
description = "Set up Helix for Python development with LSP, ty type checking, Ruff formatting and linting, plus a few editor refinements."
date = 2026-03-29
draft = false

[taxonomies]
tags = ["helix", "python", "developer-tooling", "lsp"]

[extra]
keywords = "helix, python, developer-tooling, lsp, ty, ruff"
kind = "note"
static_thumbnail = "/images/social-helix-python.png"

+++

Visual Studio Code has been my main editor for years, both at work and on my personal projects.
I've used it across several languages and ecosystems.

Since I started using coding agents and chat interfaces, I've found myself wanting a quieter editor every
now and then. When I'm reading a book and reimplementing the examples, I can do without all the panels,
notifications, and status updates. That's when I use Helix, a terminal-based code editor.

I set up Helix for Go a while ago and didn't write down how I did it. This time I'm taking notes.
For Python, I use two language servers — ty for type checking and Ruff for linting. Ruff also formats
my code. I use debugpy for debugging.

I'm on macOS, so a few paths and shell commands may be different on your machine. The Helix configuration
itself should work on other operating systems as well.

First, let's see what Helix already knows about Python.

```bash
hx --health python
```

Here's what I got on my machine.

```text
Configured language servers:
  ✘ ty: 'ty' not found in $PATH
  ✘ ruff: 'ruff' not found in $PATH
  ✘ jedi: 'jedi-language-server' not found in $PATH
  ✘ pylsp: 'pylsp' not found in $PATH
Configured debug adapter: None
Configured formatter: None
Tree-sitter parser: ✓
Highlight queries: ✓
Textobject queries: ✓
Indent queries: ✓
```

Tree-sitter is all set, but Helix couldn't find any of the four language servers. I only need two of them.
I use [uv](/uv/) to install Ruff and ty.

```bash
uv tool install ruff
uv tool install ty
```

On my Mac, `uv tool install` puts the executables in `~/.local/bin`. If that's where yours ended up
and the directory isn't already on your `PATH`, here's how to add it in zsh.

```bash
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
```

Check that your shell can find both tools.

```bash
which ruff
which ty
```

If either command fails, double-check your `PATH`. Once you get a path for each tool, run the Helix
health check again.

```bash
hx --health python
```

```text
Configured language servers:
  ✓ ty: /Users/akrisanov/.local/bin/ty
  ✓ ruff: /Users/akrisanov/.local/bin/ruff
  ✘ jedi: 'jedi-language-server' not found in $PATH
  ✘ pylsp: 'pylsp' not found in $PATH
Configured debug adapter: None
Configured formatter: None
Tree-sitter parser: ✓
Highlight queries: ✓
Textobject queries: ✓
Indent queries: ✓
```

The two check marks next to `ty` and `ruff` are all I'm looking for here. I don't use `jedi` or `pylsp`,
so the two crosses can stay. And yes, it still says `Configured formatter: None`. We haven't told Helix
to use Ruff for formatting yet.

Add the following to `~/.config/helix/languages.toml` to enable both language servers and have Ruff
format Python files on save.

```toml
[[language]]
name = "python"
language-servers = ["ruff", "ty"]
auto-format = true
formatter = { command = "ruff", args = ["format", "-"] }

[language-server.ruff]
command = "ruff"
args = ["server"]

[language-server.ty]
command = "ty"
args = ["server"]
```

For debugging, install `debugpy` with pip.

```bash
pip install debugpy
```

Add the debugger configuration just after the `[language-server.ty]` section in `languages.toml`.

```toml
[language.debugger]
name = "debugpy"
transport = "stdio"
command = "python3"
args = ["-m", "debugpy.adapter"]

[[language.debugger.templates]]
name = "source"
request = "launch"
completion = [
  { name = "entrypoint", completion = "filename", default = "." }
]
args = { mode = "debug", program = "{0}" }
```

For a quick check, open a new `.py` file in Helix, type `answer=42`, and save it. If Ruff is doing
its job, you'll get `answer = 42`.
