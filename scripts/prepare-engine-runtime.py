#!/usr/bin/env python3
"""Fetch pinned official CPU-only stable-diffusion.cpp release bundles.

This script writes only under .local/native/runtime/{windows,macos}. It uses
GitHub's public release metadata to verify names, sizes, and SHA-256 digests
before extraction. It never downloads model weights or installs system tools.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

REPO = 'leejet/stable-diffusion.cpp'
TAG = 'master-1352-400a530'
COMMIT = '400a53052b71177602590abfb33f8a39829d7d0a'
API_URL = f'https://api.github.com/repos/{REPO}/releases/tags/{TAG}'
ASSETS = {
    'windows': {
        'name': 'sd-master-400a530-bin-win-cpu-x64.zip',
        'size': 21088491,
        'sha256': '3e33a8c40f7527dcf2a9e0942f44df200529badc1ba7e747c3bc023dcd7e4be0',
        'platform': 'Windows x64 CPU, GGML dynamic CPU variants including Haswell/AVX2',
    },
    'macos': {
        'name': 'sd-master-400a530-bin-Darwin-macOS-26.7.3-arm64.zip',
        'size': 49982121,
        'sha256': '102e391f5a3cebfba1c31aa78d00bf3f26a6f5fcb013e5100797234af396a904',
        'platform': 'macOS arm64',
    },
}


def digest_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def read_json(url: str) -> dict:
    request = urllib.request.Request(url, headers={'Accept': 'application/vnd.github+json', 'User-Agent': 'Kaleb3DWork-runtime-preparer'})
    with urllib.request.urlopen(request, timeout=60) as response:
        if response.status != 200:
            raise RuntimeError(f'GitHub release metadata request returned HTTP {response.status}')
        return json.load(response)


def download(url: str, destination: Path) -> None:
    # curl handles GitHub's large release-asset redirects more reliably than
    # urllib on some local proxy/network setups. It is an existing system tool.
    if not shutil.which('curl'):
        raise RuntimeError('curl is required to fetch the pinned GitHub release asset')
    subprocess.run([
        'curl', '--fail', '--location', '--silent', '--show-error', '--retry', '3',
        '--connect-timeout', '30', '--max-time', '900', '--output', str(destination), url,
    ], check=True)


def safe_members(archive: zipfile.ZipFile, staging: Path) -> list[dict]:
    records = []
    for member in archive.infolist():
        name = member.filename.replace('\\', '/')
        pure = PurePosixPath(name)
        if pure.is_absolute() or any(part in ('..', '') for part in pure.parts):
            raise RuntimeError(f'Unsafe archive path: {member.filename!r}')
        if member.is_dir():
            continue
        target = staging.joinpath(*pure.parts).resolve()
        if staging.resolve() not in target.parents:
            raise RuntimeError(f'Archive path escapes staging folder: {member.filename!r}')
        records.append({'name': name, 'size': member.file_size, 'sha256': hashlib.sha256(archive.read(member)).hexdigest()})
    return records


def verify_or_install(platform: str, metadata: dict, runtime_root: Path, *, install: bool, cached_archive: Path | None = None) -> dict:
    expected = ASSETS[platform]
    assets = {asset.get('name'): asset for asset in metadata.get('assets', [])}
    asset = assets.get(expected['name'])
    if not asset:
        raise RuntimeError(f'Pinned {platform} asset is missing from the official release: {expected["name"]}')
    url = asset.get('browser_download_url', '')
    expected_prefix = f'https://github.com/{REPO}/releases/download/{TAG}/'
    if not url.startswith(expected_prefix):
        raise RuntimeError(f'Unexpected download URL for {expected["name"]}: {url}')
    api_digest = str(asset.get('digest', '')).removeprefix('sha256:').lower()
    if api_digest != expected['sha256'] or int(asset.get('size', -1)) != expected['size']:
        raise RuntimeError(f'Official release metadata changed for {expected["name"]}; review and pin a new revision')
    target = runtime_root / platform
    if target.exists():
        manifest = target / 'runtime-manifest.json'
        if not manifest.is_file():
            raise RuntimeError(f'Refusing to replace existing runtime directory without a manifest: {target}')
        saved = json.loads(manifest.read_text(encoding='utf-8'))
        if saved.get('release', {}).get('tag') != TAG or saved.get('archive', {}).get('sha256') != expected['sha256']:
            raise RuntimeError(f'Existing runtime at {target} has a different release pin')
        for item in saved.get('files', []):
            file_path = target / item['name']
            if not file_path.is_file() or file_path.stat().st_size != item['size'] or digest_file(file_path) != item['sha256']:
                raise RuntimeError(f'Packaged runtime file failed verification: {file_path}')
        return {'platform': platform, 'state': 'verified-existing', 'path': str(target), 'files': len(saved.get('files', [])), 'archive_sha256': expected['sha256']}
    if not install:
        return {'platform': platform, 'state': 'not-installed', 'expected_asset': expected['name'], 'archive_sha256': expected['sha256']}
    runtime_root.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=f'.{platform}-runtime-', dir=runtime_root))
    archive_path = staging.parent / f'.{platform}-{TAG}.zip'
    try:
        if cached_archive is not None:
            source = cached_archive.expanduser().resolve()
            if not source.is_file():
                raise RuntimeError(f'Cached release archive does not exist: {source}')
            shutil.copyfile(source, archive_path)
        else:
            download(url, archive_path)
        if archive_path.stat().st_size != expected['size']:
            raise RuntimeError(f'Archive size mismatch for {expected["name"]}')
        actual_digest = digest_file(archive_path)
        if actual_digest != expected['sha256']:
            raise RuntimeError(f'Archive SHA-256 mismatch for {expected["name"]}: {actual_digest}')
        with zipfile.ZipFile(archive_path) as archive:
            bad = archive.testzip()
            if bad:
                raise RuntimeError(f'Archive CRC failed for {bad}')
            files = safe_members(archive, staging)
            archive.extractall(staging)
        names = {item['name'] for item in files}
        required = {'stable-diffusion.cpp.txt', 'ggml.txt', 'boringssl.txt', 'libwebp.txt', 'libwebm.txt', 'opus.txt'}
        if not required.issubset(names):
            raise RuntimeError(f'License notices missing from {expected["name"]}: {sorted(required - names)}')
        if platform == 'windows':
            required_bins = {'sd-cli.exe', 'stable-diffusion.dll', 'ggml.dll', 'ggml-base.dll', 'ggml-cpu-haswell.dll'}
            if not required_bins.issubset(names):
                raise RuntimeError(f'CPU CLI/AVX2 files missing: {sorted(required_bins - names)}')
            if any('cuda' in name.lower() for name in names):
                raise RuntimeError('CPU-only asset unexpectedly contains CUDA-named files')
        else:
            required_bins = {'sd-cli', 'libstable-diffusion.dylib'}
            if not required_bins.issubset(names):
                raise RuntimeError(f'macOS CLI files missing: {sorted(required_bins - names)}')
        file_manifest = []
        for record in files:
            file_path = staging / record['name']
            record['executable'] = bool(file_path.stat().st_mode & 0o111)
            file_manifest.append(record)
        release_info = {
            'tag': TAG,
            'commit': COMMIT,
            'url': metadata.get('html_url'),
            'published_at': metadata.get('published_at'),
            'release_author': (metadata.get('author') or {}).get('login'),
            'official_github_digest': asset.get('digest'),
        }
        manifest = {
            'runtime': 'stable-diffusion.cpp',
            'platform': platform,
            'target': expected['platform'],
            'cpu_only': platform == 'windows',
            'release': release_info,
            'archive': {'name': expected['name'], 'url': url, 'size': expected['size'], 'sha256': expected['sha256']},
            'build': {
                'workflow_url': f'https://github.com/{REPO}/blob/{COMMIT}/.github/workflows/build.yml',
                'notes': 'Windows matrix CPU configuration enables GGML_CPU_ALL_VARIANTS and dynamic backend loading; CPU asset has no CUDA dependencies.' if platform == 'windows' else 'Official arm64 macOS release asset. Archive includes the CLI, server, shared library, launch scripts, and release notices.',
            },
            'runtime_dependencies': {
                'bundled_release_files': 'All executable and DLL files from the official CPU ZIP are retained.',
                'windows_app_local_or_installed': [
                    'MSVCP140.dll',
                    'MSVCP140_CODECVT_IDS.dll',
                    'VCRUNTIME140.dll',
                    'VCRUNTIME140_1.dll',
                    'VCOMP140.DLL',
                ] if platform == 'windows' else [],
                'windows_os_provided': [
                    'KERNEL32.dll', 'ADVAPI32.dll', 'WS2_32.dll', 'CRYPT32.dll', 'SHELL32.dll',
                    'api-ms-win-crt-* Universal C Runtime API sets',
                ] if platform == 'windows' else [],
                'microsoft_v14_redist': {
                    'required_for_clean_windows': platform == 'windows',
                    'version_reference': '14.50.35710 (Microsoft Learn v14 FAQ)',
                    'official_download': 'https://aka.ms/vc14/vc_redist.x64.exe',
                    'learn': 'https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist',
                    'app_local_deployment': 'Microsoft permits placing individual redistributable DLLs beside an app executable, but recommends central deployment for servicing. No MSVC files are bundled in this folder.',
                } if platform == 'windows' else None,
                'cuda': 'not required; this is the CPU asset' if platform == 'windows' else None,
            },
            'license_notice_files': sorted(name for name in names if name.lower().endswith('.txt')),
            'files': sorted(file_manifest, key=lambda item: item['name']),
        }
        (staging / 'runtime-manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
        if target.exists():
            raise RuntimeError(f'Refusing to replace runtime that appeared during preparation: {target}')
        staging.rename(target)
        return {'platform': platform, 'state': 'installed-and-hash-verified', 'path': str(target), 'files': len(files), 'archive_sha256': expected['sha256']}
    finally:
        archive_path.unlink(missing_ok=True)
        if staging.exists():
            shutil.rmtree(staging, ignore_errors=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--windows-only', action='store_true', help='skip the macOS arm64 bundle')
    parser.add_argument('--macos-only', action='store_true', help='skip the Windows x64 CPU bundle')
    parser.add_argument('--verify-only', action='store_true', help='verify already packaged bundle manifests without downloading')
    parser.add_argument('--windows-archive', type=Path, help='use a previously downloaded Windows archive, still checked against the official pinned SHA-256')
    parser.add_argument('--macos-archive', type=Path, help='use a previously downloaded macOS archive, still checked against the official pinned SHA-256')
    args = parser.parse_args()
    if args.windows_only and args.macos_only:
        parser.error('choose at most one platform-only option')
    platforms = ['windows']
    if args.windows_only:
        platforms = ['windows']
    if args.macos_only:
        platforms = ['macos']
    root = Path(__file__).resolve().parents[1] / '.local/native/runtime'
    metadata = read_json(API_URL)
    if metadata.get('tag_name') != TAG or (metadata.get('target_commitish') or '').lower() != COMMIT:
        raise RuntimeError('Official release tag/commit does not match the pinned runtime metadata')
    cached = {'windows': args.windows_archive, 'macos': args.macos_archive}
    results = [verify_or_install(name, metadata, root, install=not args.verify_only, cached_archive=cached[name]) for name in platforms]
    print(json.dumps({'release': TAG, 'results': results}, indent=2))
    return 0


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f'prepare-engine-runtime: {error}', file=sys.stderr)
        raise SystemExit(1)
