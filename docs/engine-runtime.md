# Local image engine runtime

**Powered by Stability AI**

Kaleb3DWork packages the Windows CPU build of `stable-diffusion.cpp` under
`.local/native/runtime/windows/`. The bundle is pinned to the official release
tag `master-1352-400a530`, commit
`400a53052b71177602590abfb33f8a39829d7d0a`.

## Windows package

The upstream archive is
[`sd-master-400a530-bin-win-cpu-x64.zip`](https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1352-400a530/sd-master-400a530-bin-win-cpu-x64.zip).
Its size is 21,088,491 bytes and its SHA-256 is
`3e33a8c40f7527dcf2a9e0942f44df200529badc1ba7e747c3bc023dcd7e4be0`. The
packaged files and hashes are recorded in
`.local/native/runtime/windows/runtime-manifest.json`.

This is the upstream CPU archive. The pinned upstream build workflow enables
GGML CPU variants and dynamic backend loading. The package includes
`ggml-cpu-haswell.dll`, which is the AVX2-capable Haswell backend, along with
other CPU backends. No CUDA-named files are present. On a machine without a
compatible AVX2 processor, the runtime must select a supported backend instead
of the Haswell backend.

The preparation folder retains the upstream archive contents. The installer includes the CLI, 12 Windows DLLs, model, provenance and licenses. Server binaries and launch scripts stay out of the installer. The upstream license notices are listed below.

- `stable-diffusion.cpp.txt`
- `ggml.txt`
- `boringssl.txt`
- `libwebp.txt`
- `libwebm.txt`
- `opus.txt`

## Windows runtime dependencies

The DLL import tables of the packaged CLI and shared libraries reference these
Microsoft runtime DLLs, which are not included in the upstream ZIP:

- `MSVCP140.dll`
- `MSVCP140_CODECVT_IDS.dll`
- `VCRUNTIME140.dll`
- `VCRUNTIME140_1.dll`
- `VCOMP140.DLL`

A clean Windows 11 computer therefore needs the matching x64 Microsoft Visual
C++ v14 Redistributable available before the engine can start. The official
Microsoft Learn page describes supported redistributable versions and
architecture matching at [Latest supported Visual C++ Redistributable
downloads](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist).
Microsoft's x64 installer endpoint is
[`https://aka.ms/vc14/vc_redist.x64.exe`](https://aka.ms/vc14/vc_redist.x64.exe).
The package is not included here and no installer was run as part of preparing
this runtime.

Microsoft documents app-local deployment of redistributable DLLs, while
recommending central deployment for servicing. This project does not copy
Microsoft DLLs into the app. See Microsoft's
[Visual C++ file redistribution guidance](https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files?view=msvc-170)
and [Visual Studio license terms](https://aka.ms/VCRedistLicense) before
considering any redistribution.

The bundle also imports normal Windows system libraries, including
`KERNEL32.dll`, `ADVAPI32.dll`, `WS2_32.dll`, `CRYPT32.dll`, and `SHELL32.dll`,
plus Universal CRT API sets supplied by supported Windows versions. Those are
operating-system components. No CUDA runtime is required.

## Model and image operations

The [SD-Turbo checkpoint](https://huggingface.co/stabilityai/sd-turbo) is pinned at revision `b261bac6fd2cf515557d5d0707481eafa0485ec2`. The Windows build includes a mixed Q4_0 GGUF converted from float32 through float16. The model, manifest, [license](https://huggingface.co/stabilityai/sd-turbo/blob/main/LICENSE.md) and modification notice are installed in `resources/picture-engine`. The software is intended for this private family pilot. Review the [use policy](https://stability.ai/use-policy) before use or redistribution.

The app runs an allowlisted CPU CLI with an argument array, no shell, a reduced environment and a fresh temporary directory. It checks binary and library hashes before each call and the model on first use. Prompts are single arguments. The output is a 512 × 512 image. Generation uses three steps, remix uses four with 0.32 or 0.58 strength. Both use Euler A, SGM uniform, epsilon prediction and CFG 1. The app validates the output, converts it to a JPEG and removes scratch files on ordinary completion or cancellation. A host crash can interrupt cleanup. A single job runs at a time, with an eight-minute process timeout.

The app keeps the prompt, seed, model digest, operation and settings with the local picture. Remixes can change details, colors and the number of objects. Inspect before accepting. SubQ assistance is optional and separately billed. It can produce an editable description. Local inference uses CPU time and memory.

## Building from a fresh source checkout

These steps use the development Mac, the model library Python with NumPy and the pinned macOS arm64 converter. They download the official archives and full checkpoint and need several GB of temporary space. Skip weight conversion if the hash-verified `photo.gguf` already exists. The runtime preparer alone downloads no weights.

```sh
python3 scripts/prepare-engine-runtime.py --windows-only
python3 scripts/prepare-engine-runtime.py --macos-only
mkdir -p .local/native/tooling
cp .local/native/runtime/macos/sd-cli .local/native/runtime/macos/libstable-diffusion.dylib .local/native/tooling/
chmod +x .local/native/tooling/sd-cli
"../../3D Models/.venv/bin/python" scripts/prepare-weights.py .local/native/tooling/sd-cli
npm run win
npm run verify:win
```

The preparer checks the official metadata, digest, member paths and per-file hashes. Use `--windows-archive PATH` or `--macos-archive PATH` for a cached original. `desktop/engine.json` pins the expected files. The GGUF must be exactly 1,741,665,440 bytes with SHA-256 `86b37fa2a37c350c46d4d603ce15a0cc465fc34f487dd8b0248e194b032b3959`. The package check extracts the NSIS payload and verifies the actual executable, DLLs, model, manifest and license.

## Verification limits

Archive integrity, official release metadata, package file hashes, CPU build
configuration, and DLL import tables were checked on macOS. The Windows
executables were not launched on Windows, so successful startup on a clean
Windows 11 installation remains unverified until the x64 VC++ runtime
dependency is available and exercised there.

References:

- [Pinned GitHub release](https://github.com/leejet/stable-diffusion.cpp/releases/tag/master-1352-400a530)
- [Pinned upstream build workflow](https://github.com/leejet/stable-diffusion.cpp/blob/400a53052b71177602590abfb33f8a39829d7d0a/.github/workflows/build.yml)
- [Pinned upstream README](https://github.com/leejet/stable-diffusion.cpp/blob/400a53052b71177602590abfb33f8a39829d7d0a/README.md)
- [Pinned upstream model documentation](https://github.com/leejet/stable-diffusion.cpp/blob/400a53052b71177602590abfb33f8a39829d7d0a/docs/models/sd.md)
