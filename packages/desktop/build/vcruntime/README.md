# Microsoft's Visual C++ runtime, for Windows

`msvcp140.dll`, `msvcp140_1.dll`, `msvcp140_atomic_wait.dll`, `vcruntime140.dll` and `vcruntime140_1.dll` (x64, version 14.44.35211.0), packed beside the ONNX library in the Windows installer only. Search by meaning's library needs them, and a clean Windows doesn't have them.

They come unchanged from Microsoft's own installer, `https://aka.ms/vs/17/release/vc_redist.x64.exe` (SHA-256 `cc0ff0eb1dc3f5188ae6300faef32bf5beeba4bdd6e8e445a9184072096b713b`, fetched 2026-12-08), which Microsoft lets an app ship beside its own files. Each is signed by Microsoft; check with PowerShell's `Get-AuthenticodeSignature`.

To update: take the five `*.dll_amd64` files from the newer installer's x64 "Minimum Runtime" cabinet, rename them, and check their signatures on Windows.

Which ones are needed is what `onnxruntime.dll` and `onnxruntime_binding.node` import; a newer ONNX runtime may need others. The check: on a Windows with no Visual C++ runtime installed, the installed app's `resources/meaning` library loads the model.
