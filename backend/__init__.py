"""Expose the Windows cuBLAS wheel to Python and CTranslate2 in this process."""
import os
import sysconfig
from pathlib import Path

if os.name == "nt":
    _bin = Path(sysconfig.get_path("purelib")) / "nvidia" / "cublas" / "bin"
    if (_bin / "cublas64_12.dll").is_file() and (_bin / "cublasLt64_12.dll").is_file():
        # Keep this handle open for lazily loaded DLLs during transcription.
        _dll_dir = os.add_dll_directory(str(_bin))
        os.environ["PATH"] = str(_bin) + os.pathsep + os.environ.get("PATH", "")
