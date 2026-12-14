---
description: Try ModJolt on a Mac by installing the opt-in pyenv mod, which reads requires-python from pyproject.toml. Use when someone wants to see ModJolt work, or wants that pyenv behaviour.
---

The person wants to try ModJolt. Do the pyenv journey and stop when a step needs their approval.

1. Run `modjolt --version`. Continue only once it prints a version. If it says Node.js is missing or too old, tell them its words and stop. If `modjolt` is not found, point them at https://github.com/modjolt/modjolt . Do not download a script and pipe it into a shell.
2. Follow the ModJolt skill. Run `modjolt find "pyenv pyproject"` and import the exact catalog ref it prints (pyenv v2.9.0, opt-in via `PYENV_PYPROJECT=1`). It needs no browser and no virtual machine. On a Mac it is the path that can be finished today.
3. When ModJolt prints `modjolt approve`, stop. Ask them to run that command in their own terminal. Do not approve it, type it for them, or simulate it.
4. After they approve and the checks pass, show `pyenv version` with `PYENV_PYPROJECT=1` set and with it unset. Say plainly whether their everyday `pyenv` on PATH was changed (`modjolt use --link`) or only the copy was.
