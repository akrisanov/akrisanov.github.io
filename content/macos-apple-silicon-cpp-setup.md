+++
title = "My Modern C++ Setup on macOS and Apple silicon"
date = 2026-05-19
description = "Set up a modern C++ toolchain on macOS with Apple silicon with LLVM, CMake, Ninja, VS Code, Helix, and mise."
draft = false

[taxonomies]
tags = ["cpp", "macos", "apple-silicon", "llvm", "cmake", "developer-tooling"]

[extra]
keywords = "cpp, macos, apple-silicon, llvm, cmake, developer-tooling"
kind = "guide"
versions = "C++20"
static_thumbnail = "/images/social-macos-apple-silicon-cpp-setup.png"

+++

I’m just starting to learn modern C++, so I wanted a development setup I could reproduce on a Mac with Apple silicon. These were my goals.

- use a modern LLVM/Clang toolchain
- build projects with CMake and Ninja
- get proper language-server support in VS Code and Helix
- use sanitizers and static analysis from the beginning

This cheat sheet assumes you already have Homebrew installed.

<!-- more -->

## Install Xcode Command Line Tools

If you haven’t installed Apple’s command line tools yet, run the following command.

```bash
xcode-select --install
```

Check that the tools are available.

```bash
xcode-select -p
clang --version
```

macOS includes Apple Clang. I use a newer LLVM toolchain from Homebrew.

## Install the core C++ toolchain

```bash
brew install \
  llvm \
  cmake \
  ninja \
  ccache \
  git \
  pkg-config
```

Here’s what I use from these packages.

- `clang`
- `clang++`
- `clangd`
- `clang-format`
- `clang-tidy`
- CMake
- Ninja

Homebrew installs LLVM as a separate toolchain, so its binaries might not be on your `PATH`.
First, check where Homebrew installed LLVM.

```bash
brew --prefix llvm
```

On a Mac with Apple silicon, the prefix is usually `/opt/homebrew/opt/llvm`. I use that path throughout this guide. If yours is different, substitute it in the examples below.

Check the LLVM tools directly.

```shell
$(brew --prefix llvm)/bin/clang++ --version
$(brew --prefix llvm)/bin/clangd --version
$(brew --prefix llvm)/bin/clang-format --version
$(brew --prefix llvm)/bin/clang-tidy --version
```

If you use zsh, put Homebrew’s LLVM tools first on your `PATH`.

```shell
echo 'export PATH="$(brew --prefix llvm)/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
rehash
```

## Recommended project structure

For a small learning project, I use this structure:

```text
cpp-lab/
  CMakeLists.txt
  src/
    main.cpp
  tests/
    test_main.cpp
  build/
  .clang-format
  .clang-tidy
  .gitignore
```

For now, I create the files and directories by hand. Start with `cpp-lab/` and its `src/` and `tests/` subdirectories.
Run the rest of the project commands from `cpp-lab/`.

## Minimal modern CMake setup

I’m new to CMake, so I keep `CMakeLists.txt` minimal:

```cmake
cmake_minimum_required(VERSION 3.25)

project(cpp_lab LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

set(CMAKE_EXPORT_COMPILE_COMMANDS ON)

add_compile_options(
    -Wall
    -Wextra
    -Wpedantic
    -Wconversion
    -Wshadow
)

add_executable(cpp_lab src/main.cpp)
```

This line tells CMake to generate `compile_commands.json`.
That’s how `clangd` knows which compiler flags and include paths to use.

```cmake
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)
```

For now, I have one executable to build and no dependencies to manage.

## Minimal `main.cpp`

Before running CMake, save this little program as `src/main.cpp`.

```cpp
#include <iostream>
#include <string_view>

void greet(std::string_view name)
{
    std::cout << "Hello, " << name << "!\n";
}

int main()
{
    greet("modern C++");
}
```

## Build with LLVM and Ninja

Configure a debug build.

```bash
cmake -S . -B build -G Ninja \
  -DCMAKE_CXX_COMPILER=/opt/homebrew/opt/llvm/bin/clang++ \
  -DCMAKE_BUILD_TYPE=Debug
```

Build the project.

```bash
cmake --build build
```

Run the executable.

```bash
./build/cpp_lab
```

You should see the greeting.

```text
Hello, modern C++!
```

I keep the release build in a separate directory.

```bash
cmake -S . -B build-release -G Ninja \
  -DCMAKE_CXX_COMPILER=/opt/homebrew/opt/llvm/bin/clang++ \
  -DCMAKE_BUILD_TYPE=Release

cmake --build build-release
```

## Enable sanitizers early

I use AddressSanitizer for memory errors and UndefinedBehaviorSanitizer for undefined behavior:

```bash
cmake -S . -B build-asan -G Ninja \
  -DCMAKE_CXX_COMPILER=/opt/homebrew/opt/llvm/bin/clang++ \
  -DCMAKE_BUILD_TYPE=Debug \
  -DCMAKE_CXX_FLAGS="-fsanitize=address,undefined -fno-omit-frame-pointer"

cmake --build build-asan
./build-asan/cpp_lab
```

ThreadSanitizer is also useful for finding data races in concurrent code.

```bash
cmake -S . -B build-tsan -G Ninja \
  -DCMAKE_CXX_COMPILER=/opt/homebrew/opt/llvm/bin/clang++ \
  -DCMAKE_BUILD_TYPE=Debug \
  -DCMAKE_CXX_FLAGS="-fsanitize=thread -fno-omit-frame-pointer"

cmake --build build-tsan
./build-tsan/cpp_lab
```

AddressSanitizer and ThreadSanitizer can’t be used in the same build. That’s why I use separate build directories.

## Add clang-format

`clang-format` comes with LLVM and keeps the code style consistent.

My `.clang-format` uses four spaces for indentation and a 100-character line limit:

```yaml
BasedOnStyle: LLVM
IndentWidth: 4
ColumnLimit: 100
AllowShortFunctionsOnASingleLine: Empty
DerivePointerAlignment: false
PointerAlignment: Left
```

Format the source files in place:

```bash
find src tests \( -name '*.cpp' -o -name '*.hpp' \) | xargs clang-format -i
```

## Add clang-tidy

`clang-tidy` also comes with LLVM. It finds bugs, suggests improvements, and checks coding standards.

I enable checks from several categories in `.clang-tidy`:

```yaml
Checks: >
  clang-analyzer-*,
  bugprone-*,
  performance-*,
  modernize-*,
  readability-*,
  cppcoreguidelines-*

WarningsAsErrors: ''
HeaderFilterRegex: '.*'
FormatStyle: file
```

Run `clang-tidy` against the sample program.

```bash
clang-tidy src/main.cpp -p build
```

Review each suggestion before applying it. You don’t have to do everything `clang-tidy` tells you to.

## VS Code setup

Recommended extensions:

```text
llvm-vs-code-extensions.vscode-clangd
ms-vscode.cmake-tools
vadimcn.vscode-lldb
```

If you use `clangd`, disable Microsoft IntelliSense to avoid duplicate diagnostics.

Here’s what I put in `.vscode/settings.json`.

```json
{
  "clangd.path": "/opt/homebrew/opt/llvm/bin/clangd",
  "clangd.arguments": [
    "--background-index",
    "--clang-tidy",
    "--completion-style=detailed",
    "--header-insertion=iwyu"
  ],
  "C_Cpp.intelliSenseEngine": "disabled",
  "cmake.generator": "Ninja",
  "cmake.configureArgs": [
    "-DCMAKE_CXX_COMPILER=/opt/homebrew/opt/llvm/bin/clang++",
    "-DCMAKE_EXPORT_COMPILE_COMMANDS=ON"
  ]
}
```

If `clangd` does not understand your project, check that this file exists:

```bash
ls build/compile_commands.json
```

## Helix setup

I use Helix alongside VS Code. First, check that Helix can find the C++ tools.

```bash
hx --health cpp
```

Add this configuration to `~/.config/helix/languages.toml`:

```toml
[[language]]
name = "cpp"
language-servers = ["clangd"]
formatter = { command = "clang-format" }
auto-format = true

[language-server.clangd]
command = "/opt/homebrew/opt/llvm/bin/clangd"
args = [
  "--background-index",
  "--clang-tidy",
  "--completion-style=detailed",
  "--header-insertion=iwyu"
]
```

Useful Helix commands:

```text
:config-reload
:format
:sh cmake --build build
```

## mise setup

I use [mise](https://mise.jdx.dev/) to manage project environments and tasks. You can skip this section if you’re happy running the [CMake commands](#build-with-llvm-and-ninja) by hand.

I keep the tasks I use most often in `mise.toml` at the root of the project.

```toml
[tasks.configure]
description = "Configure the Debug build with CMake and Ninja"
run = """
LLVM_PREFIX="$(brew --prefix llvm)"

cmake -S . -B build -G Ninja \
  -DCMAKE_CXX_COMPILER="$LLVM_PREFIX/bin/clang++" \
  -DCMAKE_EXPORT_COMPILE_COMMANDS=ON \
  -DCMAKE_BUILD_TYPE=Debug
"""

[tasks.build]
description = "Build the project"
run = "cmake --build build"

[tasks.run]
description = "Run the executable"
run = "./build/cpp_lab"

[tasks.format]
description = "Format C++ source files"
run = """
find src tests -type f \\( -name '*.cpp' -o -name '*.hpp' -o -name '*.h' \\) 2>/dev/null \
  | xargs clang-format -i
"""

[tasks.tidy]
description = "Run clang-tidy on the main source file"
run = "clang-tidy src/main.cpp -p build"
```

With mise, I can build and run the same program, format the code, and run `clang-tidy`.

```bash
mise run configure
mise run build
mise run run
mise run format
mise run tidy
```

## `.gitignore`

```text
build/
build-*/
.cache/
.DS_Store
compile_commands.json
```

## Daily workflow

These are the mise commands I use day to day. I only run the last three when I need a clean build.

```bash
# Configure once
mise run configure

# Build
mise run build

# Run
mise run run

# Format
mise run format

# Static analysis
mise run tidy

# Clean build
rm -rf build
mise run configure
mise run build
```

## Quick troubleshooting

### `clang++` still points to Apple Clang

```bash
which clang++
```

If it does not point to Homebrew LLVM, update your `PATH`:

```bash
export PATH="/opt/homebrew/opt/llvm/bin:$PATH"
```

That fixes the current session. To make the change stick in zsh, add the same line to `~/.zshrc` as shown [above](#install-the-core-c-toolchain).

### `clangd` cannot find headers

```bash
ls build/compile_commands.json
```

If the file is missing, rerun CMake with the compilation database enabled.

```bash
cmake -S . -B build -G Ninja \
  -DCMAKE_CXX_COMPILER=/opt/homebrew/opt/llvm/bin/clang++ \
  -DCMAKE_EXPORT_COMPILE_COMMANDS=ON
```

If the file exists but `clangd` still can’t find it, create a symlink in the project root.

```bash
ln -sf build/compile_commands.json compile_commands.json
```

### Helix does not see `clangd`

```bash
which clangd
hx --health cpp
```

Make sure `languages.toml` points to:

```text
/opt/homebrew/opt/llvm/bin/clangd
```

### VS Code shows duplicate diagnostics

If you use `clangd`, disable Microsoft IntelliSense:

```json
{
  "C_Cpp.intelliSenseEngine": "disabled"
}
```

## Verify the setup

Here’s my final check. The last two commands are for Helix and mise. Skip either one if you don’t use that tool.

```bash
xcode-select -p
brew --version
clang++ --version
clangd --version
cmake --version
ninja --version
hx --health cpp
mise --version
```
