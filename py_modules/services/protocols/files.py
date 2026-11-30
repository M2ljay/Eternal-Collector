"""Filesystem seam Protocols for service file I/O.

Each Protocol owns the raw POSIX-style file operations one service
needs against one logical subtree (cover art, ROM downloads, the
launcher download queue, firmware/BIOS files, RetroDECK migration
flows, installed ROMs, save files, SteamGridDB artwork cache).
Implementations live in adapters; services see only the I/O seams.

Implementations are synchronous — services that call from an async
context offload via ``loop.run_in_executor``.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Protocol

if TYPE_CHECKING:
    from collections.abc import Callable
    from contextlib import AbstractContextManager

    from models.adoption import ArchiveMemberInfo, ExistingContent, MoveOutcome, TopLevelEntry, TopLevelName
    from models.prune import (
        MutationOutcome,
        RecoveryArtifact,
        SealedSourceClaims,
        SourceClaim,
        SteamRecoverySnapshot,
    )

    from domain.console_ids import TitleIdAnswer
    from domain.disc_ids import DiscCode, Ps2ElfCrc
    from domain.game_mods import InstallOutcome, ModEntryInfo, PlannedWrite, SourceEntry
    from domain.prune import BundleReadmeContext
    from domain.save_bundles import BundleLayout


class DirectoryFileListerFn(Protocol):
    """Recursively list the absolute paths of every file under a directory.

    The narrow read seam the disc resolver needs to enumerate a multi-file
    ROM's install directory: it cares only about which files are present, not
    their sizes. Returns absolute paths; idempotent on a missing directory
    (returns ``[]``). Backed by the same recursive walk the download file store
    uses, exposed as a call-shaped Protocol so the resolver never depends on the
    whole ``DownloadFileStore`` surface.
    """

    def __call__(self, directory: str) -> list[str]: ...


class CoverArtFileStore(Protocol):
    """Filesystem seam for cover-art file operations.

    Owns the raw POSIX calls ArtworkService uses to manage cover art across the
    plugin-owned per-ROM cover cache and the shared Steam grid directory: the
    per-ROM cache is downloaded/seeded into, ``copy_file`` publishes the active
    version's cache cover onto the Steam grid as ``{app_id}p.png``, and the read
    seams back the base64 queries and orphan pruning. Path construction,
    registry lookups, and orphan detection remain a service concern; this
    Protocol exposes only the I/O seams.

    Implementations are synchronous — services that call from an async
    context offload via ``loop.run_in_executor``.
    """

    def exists(self, path: str) -> bool:
        """Return True when *path* refers to an existing file or directory."""
        ...

    def make_dirs(self, path: str) -> None:
        """Create *path* and any missing parents. Idempotent."""
        ...

    def remove_file(self, path: str) -> None:
        """Delete *path*. Idempotent: a missing file is not an error."""
        ...

    def rename(self, src: str, dst: str) -> None:
        """Atomically rename *src* to *dst*, replacing any existing file at *dst*."""
        ...

    def copy_file(self, src: str, dst: str) -> None:
        """Copy the file *src* to *dst*, leaving *src* in place.

        Publishes a per-ROM cache cover onto the Steam grid (or seeds the cache
        from an existing grid cover) without consuming the source, so every
        sibling version keeps its own cache file. The destination's parent
        directory must already exist; callers create it via :meth:`make_dirs`.
        """
        ...

    def listdir(self, directory: str) -> list[str]:
        """Return the entries in *directory*."""
        ...

    def is_dir(self, path: str) -> bool:
        """Return True when *path* exists and is a directory."""
        ...

    def read_bytes(self, path: str) -> bytes:
        """Return the contents of *path* as raw bytes."""
        ...

    def write_text_atomic(self, path: str, content: str) -> None:
        """Atomically write *content* to *path* as UTF-8 text.

        Writes to a temp file beside *path* and ``os.replace``s it into place;
        the temp file is removed on any failure. Backs the per-ROM cover-validator
        sidecar (#1454).
        """
        ...


class VitaAppLinker(Protocol):
    """Makes a downloaded PS Vita app folder runnable by Vita3K (``adapters.vita3k_install``)."""

    def prepare(self, rom_dir: str) -> str | None:
        """Link the app in *rom_dir* into Vita3K and return its ``.psvita`` launch file, or ``None``."""
        ...


class DownloadFileStore(Protocol):
    """Filesystem seam for ROM download target operations.

    Owns the raw POSIX calls DownloadService uses to manage downloaded
    ROM files: temp-file lifecycle, atomic renames, disk-space probes,
    ZIP extraction with ZIP-slip protection, post-extract URL-decoding,
    and file-size scans for launch-file detection. Path construction,
    queue management, and progress callbacks remain a service concern;
    this Protocol exposes only the I/O seams.

    Implementations are synchronous — services that call from an async
    context offload via ``loop.run_in_executor``.
    """

    def exists(self, path: str) -> bool:
        """Return True when *path* refers to an existing file or directory."""
        ...

    def describe_path(self, path: str) -> ExistingContent | None:
        """Describe whatever occupies *path*, or ``None`` when nothing does.

        The one ``stat`` the download pre-flight runs before it commits to
        writing: it answers what is in the way, how big it is and when it was
        last touched, so the collision can be shown rather than overwritten. A
        directory reports the recursive total of its contents, comparable with
        the server's ``fs_size_bytes`` for a multi-file ROM — which makes this
        an ``os.walk`` of the whole tree, so callers offload it.

        Existence is answered without following, and ``kind`` is the same rule
        the two listings apply, so a symlink is reported as occupying its path —
        as a link, which may not be adopted — rather than as nothing at all.
        Where the listings leave out what is neither file, directory nor link,
        this reports it with no ``kind``: something that is there must not come
        back as nothing.
        """
        ...

    def checksum(self, path: str, algorithm: str, progress_callback: Callable[[int], None] | None = None) -> str:
        """Return *path*'s hex digest under *algorithm* (``"md5"`` or ``"crc32"``).

        The content check the adopt dialog runs on request, matched against the
        digest RomM published for the same file. One read pass; the callback
        receives each chunk's byte count as a delta so a caller hashing a whole
        directory accumulates across files. Raises ``ValueError`` for an
        algorithm the store cannot compute.
        """
        ...

    def list_top_level_entries(self, directory: str) -> tuple[TopLevelEntry, ...]:
        """Describe what sits directly inside *directory*, without descending.

        The Download click's read of the platform directory, which ranks what it
        finds and so needs each entry's size and mtime. It stays on the top level
        deliberately: a single multi-file install can hold tens of thousands of
        files, and a user's own subfolders are their filing, not the plugin's. A
        directory entry therefore reports size 0 — its recursive total is not
        something this read pays for. Idempotent on a missing directory (returns
        ``()``).

        Admits exactly what :meth:`list_top_level_names` admits: an entry is a
        file, a directory or a symlink, judged without following it, and anything
        else is not listed at all.
        """
        ...

    def list_top_level_names(self, directory: str) -> tuple[TopLevelName, ...]:
        """Name and kind of everything directly inside *directory*, nothing more.

        The same read for the caller that only matches names — the game-detail
        page. Dropping the ``stat`` that fills in size and mtime is the whole
        point: it is one syscall per ROM on a folder that can hold a whole
        platform's library, and this one runs on every game page. Same
        top-level-only rule, same admitted set, same ``()`` on a directory that
        cannot be read.
        """
        ...

    def list_archive_members(self, path: str) -> tuple[ArchiveMemberInfo, ...] | None:
        """Describe what sits inside the archive at *path*, or ``None``.

        Reads the central directory only, so every member's internal name,
        uncompressed size and CRC32 arrive without a byte being decompressed.
        ``None`` says the store could not read *path* as an archive — a loose
        file, a format it does not open, or a damaged container — which is an
        absence of evidence for the caller to report as such, never a verdict on
        the content. Directory entries are omitted: they carry no content and
        RomM does not list them either.
        """
        ...

    def checksum_archive_member(
        self,
        path: str,
        member_name: str,
        algorithm: str,
        progress_callback: Callable[[int], None] | None = None,
    ) -> str:
        """Return the hex digest of one member's **decompressed** bytes.

        The comparison RomM's ``archive_members`` can be held to: its per-member
        digests are taken over the same decompressed content, while the
        archive's own bytes match nothing the server publishes. *member_name* is
        a name this store returned from :meth:`list_archive_members`. Streams in
        chunks with the same delta callback as :meth:`checksum`, and raises when
        the member cannot be read — an unsupported compression method or a
        container damaged since it was listed — so the caller reports that it
        could not confirm rather than a mismatch it never observed.
        """
        ...

    def remove_file(self, path: str) -> None:
        """Delete *path*. Idempotent: a missing file is not an error."""
        ...

    def remove_tree(self, path: str) -> None:
        """Recursively delete *path*. Idempotent: a missing directory is not an error."""
        ...

    def make_dirs(self, path: str) -> None:
        """Create *path* and any missing parents. Idempotent."""
        ...

    def rename(self, src: str, dst: str) -> None:
        """Atomically rename *src* to *dst*, replacing any existing file at *dst*."""
        ...

    def move_dir(self, src: str, dst: str) -> None:
        """Atomically move the whole directory *src* to *dst*.

        Moves the entire subtree (never a single file inside it), so the
        ES-DE directory-collapse rename can never split a multi-file ROM
        (ADR-0008). *dst* must not already exist — callers probe with
        ``exists`` first and skip the move on collision. Same-filesystem
        only (``os.replace`` semantics); the extract dir and its rename
        target are siblings under the platform folder.
        """
        ...

    def copy_file(self, src: str, dst: str) -> None:
        """Copy the file *src* to *dst*, leaving *src* in place.

        Used to heal a mis-suffixed dump file (``PS3_DISC.SFB.txt`` →
        ``PS3_DISC.SFB``) — a correctly-named copy is written while the
        original is preserved. Callers probe with ``exists`` first.
        """
        ...

    def disk_free(self, path: str) -> int:
        """Return the free space in bytes for the filesystem hosting *path*."""
        ...

    def file_size(self, path: str) -> int:
        """Return the size in bytes of the file at *path*, or 0 if it's missing.

        Used by the resume pre-flight to discount the bytes already held by a
        partial ``.tmp``. A missing path reports 0 (no partial to discount).
        """
        ...

    def walk_files_matching_suffixes(self, base_dir: str, suffixes: tuple[str, ...]) -> list[str]:
        """Recursively list files under *base_dir* whose name ends with any of *suffixes*.

        Returns absolute paths. Idempotent on missing *base_dir*
        (returns ``[]``). Pure listing — does not mutate the filesystem;
        callers own the removal loop and any per-file error handling.
        """
        ...

    def extract_zip(
        self,
        archive_path: str,
        dest_dir: str,
        safe_root: str,
        progress_callback: Callable[[int, int], None] | None = None,
    ) -> None:
        """Extract *archive_path* into *dest_dir* with ZIP-slip protection.

        *safe_root* is the boundary outside of which extraction is
        rejected. Implementations resolve both *dest_dir* and *safe_root*
        via ``os.path.realpath`` and verify that every member resolves
        within *safe_root* before extracting.

        When *progress_callback* is supplied it is invoked with
        ``(extracted, total)`` uncompressed byte counts as members stream
        out; with it left ``None`` the extraction is silent and produces
        byte-identical output.
        """
        ...

    def extract_windows_archive(
        self,
        archive_path: str,
        extract_dir: str,
        safe_root: str,
        progress_callback: Callable[[int, int], None] | None = None,
    ) -> str:
        """Extract a single-file native-Windows ``.zip`` and resolve its default launch target.

        Combines :meth:`extract_zip` (ZIP-slip protected), :meth:`remove_file`
        of *archive_path*, and :meth:`decode_url_encoded_names` — the same
        extraction shape :meth:`extract_zip`'s other callers use — then resolves
        the default launch target the way ``domain.windows_launch.resolve_launch_path``
        does: the first ``.exe``/``.sh`` found (alphabetical by basename), or
        *extract_dir* itself when the archive holds neither. The one place a
        ``DownloadFileStore`` method makes a domain-level decision rather than a
        raw I/O call — kept here (not in the download service) purely so
        ``services/downloads/service.py`` stays under its module-size ceiling; the
        decision itself is the same pure kernel every other native-Windows read
        resolves through.
        """
        ...

    def decode_url_encoded_names(self, directory: str) -> None:
        """Recursively rename URL-encoded entries under *directory*.

        Files and subdirectories whose names contain ``%XX`` escapes are
        renamed in place to their decoded form. Walks bottom-up so
        nested encoded directories are handled correctly.
        """
        ...

    def scan_files_with_sizes(self, directory: str) -> list[tuple[str, int]]:
        """Recursively list files under *directory* with their sizes.

        Returns a list of ``(absolute_path, size_bytes)`` tuples. Files
        whose size cannot be read report size ``0`` so callers can still
        reason over the list.
        """
        ...

    def write_text_atomic(self, path: str, content: str) -> None:
        """Atomically write *content* to *path* as UTF-8 text.

        Writes to a temp file beside *path* and ``os.replace``s it to
        the final destination. The temp file is removed on any failure.
        """
        ...


class AdoptionMoveStore(Protocol):
    """Filesystem seam for carrying an adopted ROM and its saves to canonical names.

    Spans the ``roms``, ``saves`` and ``states`` trees at once, which is why it
    is its own seam: a ROM adopted under the user's own name has to arrive at the
    server's name together with everything RetroArch named after it, and no
    single-tree store can express that.

    Implementations are synchronous — services that call from an async
    context offload via ``loop.run_in_executor``.
    """

    def list_names(self, directory: str) -> tuple[str, ...]:
        """Return the file names directly inside *directory*; ``()`` when it does not exist."""
        ...

    def exists(self, path: str) -> bool:
        """Return True when *path* is taken, a dangling symlink included."""
        ...

    def is_file(self, path: str) -> bool:
        """Return True when *path* is a regular file, following symlinks.

        What the save-backup funnel can act on: it moves a regular file aside and
        reports ``False`` for anything else. Asking first is what lets a colliding
        target that is a directory be refused **by name, before anything moves**,
        rather than no-opping the quarantine and failing later at the link.
        """
        ...

    def move_pairs(self, pairs: tuple[tuple[str, str], ...]) -> MoveOutcome:
        """Carry every ``(source, target)`` pair, keeping a failure recoverable.

        Implementations link-then-unlink where the filesystem allows it, so a
        failure while staging leaves the originals exactly as they were, and fall
        back to rename-with-rollback where it does not (a directory, or a set
        spanning a mount boundary). The outcome partitions the pairs by where the
        content actually ended up — never a bare success, never a bare failure.
        """
        ...


class FirmwareFileStore(Protocol):
    """Filesystem seam for firmware/BIOS file operations.

    Owns the raw POSIX calls FirmwareService uses to manage firmware
    downloads under the RetroDECK BIOS directory: existence probes,
    atomic temp-file lifecycle, parent-directory creation, MD5 hashing
    of downloaded payloads, and BIOS registry JSON reads. Path
    construction, registry lookups, and download orchestration remain a
    service concern; this Protocol exposes only the I/O seams.

    Implementations are synchronous — services that call from an async
    context offload via ``loop.run_in_executor``.
    """

    def exists(self, path: str) -> bool:
        """Return True when *path* refers to an existing file or directory."""
        ...

    def remove_file(self, path: str) -> None:
        """Delete *path*. Idempotent: a missing file is not an error."""
        ...

    def rename(self, src: str, dst: str) -> None:
        """Atomically rename *src* to *dst*, replacing any existing file at *dst*."""
        ...

    def make_dirs(self, path: str) -> None:
        """Create *path* and any missing parents. Idempotent."""
        ...

    def checksum_md5(self, path: str) -> str:
        """Return the hex-encoded MD5 digest of *path*'s contents."""
        ...

    def read_bytes(self, path: str) -> bytes:
        """Return the contents of *path* as raw bytes."""
        ...


class MigrationFileStore(Protocol):
    """Filesystem seam for RetroDECK path and save-sort migration I/O.

    Owns the raw POSIX calls MigrationService uses to walk source
    locations, create destination directories, and relocate files when
    the RetroDECK home path changes or RetroArch save sorting flips.
    Path construction, conflict policy, and state updates remain a
    service concern; this Protocol exposes only the I/O seams.

    The Protocol distinguishes ``move`` from ``rename`` because the two
    migration flows have different filesystem semantics. ``move`` is
    the cross-device-safe shutil-style relocation used for RetroDECK
    home changes (e.g., internal SSD to SD card); it falls back to
    copy+delete on ``EXDEV``. ``rename`` is the same-filesystem atomic
    ``os.replace`` used inside the saves tree where source and
    destination are guaranteed to share a filesystem.

    Implementations are synchronous — services that call from an async
    context offload via ``loop.run_in_executor``.
    """

    def exists(self, path: str) -> bool:
        """Return True when *path* refers to an existing file or directory."""
        ...

    def is_dir(self, path: str) -> bool:
        """Return True when *path* exists and is a directory."""
        ...

    def make_dirs(self, path: str) -> None:
        """Create *path* and any missing parents. Idempotent."""
        ...

    def remove_file(self, path: str) -> None:
        """Delete the file at *path*. Idempotent: a missing file is not an error."""
        ...

    def remove_tree(self, path: str) -> None:
        """Recursively delete *path*. Idempotent: a missing directory is not an error."""
        ...

    def move(self, src: str, dst: str) -> None:
        """Cross-filesystem-safe move from *src* to *dst*.

        Uses ``shutil.move`` semantics: a same-filesystem rename when
        possible, falling back to copy+delete on ``EXDEV``. Use this
        for RetroDECK home migrations where source and destination may
        live on different filesystems.
        """
        ...

    def rename(self, src: str, dst: str) -> None:
        """Atomically rename *src* to *dst*, replacing any existing file at *dst*.

        Uses ``os.replace`` semantics — same-filesystem only. Use this
        for save-sort migrations inside the saves tree where source
        and destination are guaranteed to share a filesystem.
        """
        ...

    def get_mtime(self, path: str) -> float:
        """Return the mtime of *path* as a Unix timestamp."""
        ...

    def walk_files(self, base_dir: str) -> list[tuple[str, list[str], list[str]]]:
        """Return ``os.walk``-style ``(dirpath, dirnames, filenames)`` triples for *base_dir*.

        Mirrors ``os.walk`` exactly: returns raw triples so callers
        retain control over directory pruning (e.g., skipping hidden
        directories).
        """
        ...


class RomFileStore(Protocol):
    """Filesystem seam for installed ROM file operations.

    Owns the raw POSIX calls RomRemovalService uses when physically
    removing an installed ROM (single file or multi-file ROM directory).
    Path-safety checks live in ``lib.path_safety``; this Protocol
    exposes only the I/O seams.

    Implementations are synchronous — services that call from an async
    context offload via ``loop.run_in_executor``.
    """

    def is_dir(self, path: str) -> bool:
        """Return True when *path* exists and is a directory."""
        ...

    def exists(self, path: str) -> bool:
        """Return True when *path* refers to an existing file or directory."""
        ...

    def remove_file(self, path: str) -> None:
        """Delete *path*. Idempotent: a missing file is not an error."""
        ...

    def remove_tree(self, path: str) -> None:
        """Recursively delete *path* and all contents."""
        ...

    def claim_source(self, path: str, safe_root: str, *, digest: bool = True) -> SourceClaim:
        """Capture the current no-follow source and complete subtree identity.

        With *digest* false the claim carries no content hashes and is
        authorized by exact identity and writer exclusion alone — the form a
        caller takes when it seals and consumes the claim itself, with no
        separately held copy of the bytes for a hash to bind the deletion to.
        """
        ...

    def remove_claimed(
        self,
        path: str,
        safe_root: str,
        claim: SourceClaim,
        on_progress: Callable[[int, int], None] | None = None,
    ) -> MutationOutcome:
        """Remove only the complete claimed source tree and report durable progress.

        *on_progress* receives (files removed, files claimed) after each
        unlink, on the calling thread.
        """
        ...

    def reclaim_staged_source(self, path: str, safe_root: str) -> MutationOutcome:
        """Finish removing the staging entries an interrupted removal of *path* left behind.

        Reports ``changed`` false when the parent holds no such entry. The
        caller must hold its own proof that *path* is the ROM's, because a
        partially consumed claim can no longer be revalidated.
        """
        ...


class SaveFileStore(Protocol):
    """Filesystem seam for local save file operations.

    Owns the raw POSIX, ``open()``, ``tempfile``, and ``hashlib``-on-file
    calls SaveService and its sub-services use when reading, writing,
    backing up, hashing, and removing local save files under the
    RetroDECK saves directory. Path construction and platform-specific
    extension lookup remain a domain concern; this Protocol exposes only
    the I/O seams.

    Implementations are synchronous — services that call from an async
    context offload via ``loop.run_in_executor``.
    """

    def exists(self, path: str) -> bool:
        """Return True when *path* refers to an existing file or directory."""
        ...

    def is_file(self, path: str) -> bool:
        """Return True when *path* exists and is a regular file."""
        ...

    def is_dir(self, path: str) -> bool:
        """Return True when *path* exists and is a directory."""
        ...

    def is_symlink(self, path: str) -> bool:
        """Return True when *path* is a symbolic link, including dangling links."""
        ...

    def canonical_path(self, path: str) -> str:
        """Return the canonical real path used for exact ownership comparison."""
        ...

    def is_within(self, path: str, root: str) -> bool:
        """Return whether canonical *path* is contained by canonical *root*."""
        ...

    def make_dirs(self, path: str) -> None:
        """Create *path* and any missing parents. Idempotent."""
        ...

    def remove_file(self, path: str) -> None:
        """Delete *path*. Idempotent: a missing file is not an error."""
        ...

    def listdir(self, directory: str) -> list[str]:
        """Return the entry names in *directory*; empty list if it does not exist."""
        ...

    def rename(self, src: str, dst: str) -> None:
        """Atomically rename *src* to *dst*, replacing any existing file at *dst*.

        Uses ``os.replace`` semantics — same-filesystem only.
        """
        ...

    def claim_source(self, path: str, safe_root: str) -> SourceClaim:
        """Capture the current no-follow source and complete subtree identity."""
        ...

    def ensure_directory(self, path: str, safe_root: str) -> None:
        """Create a directory through anchored no-follow parents and fsync each creation."""
        ...

    def rename_claimed(self, src: str, dst: str, safe_root: str, claim: SourceClaim) -> MutationOutcome:
        """Rename only the complete claimed source and report durable progress."""
        ...

    def get_mtime(self, path: str) -> float:
        """Return the mtime of *path* as a Unix timestamp."""
        ...

    def get_size(self, path: str) -> int:
        """Return the size of *path* in bytes."""
        ...

    def checksum_md5(self, path: str) -> str:
        """Return the hex-encoded MD5 digest of *path*'s contents.

        Non-security use: drift detection between the local file and the
        recorded ``last_sync_hash`` baseline. A collision here would mean
        two different save files treated as identical — "sync misses an
        update", not a security breach.
        """
        ...

    def content_hash(self, path: str) -> str:
        """Return RomM's zip-aware content hash for *path*.

        Identical to :meth:`checksum_md5` for a plain file; for a zip archive
        (a multi-file save) the per-entry combined hash RomM computes, so a
        zipped save converges on its content rather than mismatching on the
        archive container's framing. A file that sniffs as a zip but cannot be
        read as one falls back to the plain MD5 rather than raising, so one
        unreadable save never aborts a sync sweep. Non-security use, like
        ``checksum_md5``.

        Inside a :meth:`hash_memo_scope` the result is memoized per file; see
        that method.
        """
        ...

    def hash_memo_scope(self) -> AbstractContextManager[None]:
        """Bound a per-run :meth:`content_hash` memo to a single sync run.

        Within the returned scope, ``content_hash`` caches each save's digest
        keyed by ``(path, mtime_ns, size)`` so one sync run's repeated hashings
        of the same file (negotiate inventory, the newest-wins matrix, the
        post-op baseline write) read it once. The memo is discarded on scope exit
        — never a process-lifetime cache — and a file overwritten mid-run
        re-hashes on its new stat. Reentrant: nested scopes share one memo. The
        engine opens exactly one outermost scope per device-gated save-sync run.
        """
        ...

    def make_temp_path(self, suffix: str = "") -> str:
        """Return a fresh, unique path safe to write to.

        Backed by ``tempfile.mkstemp`` so the file is created atomically
        (``O_EXCL``) before the fd is closed. The caller owns the file
        and is responsible for removing it.
        """
        ...

    def read_bytes(self, path: str) -> bytes:
        """Return the contents of *path* as raw bytes."""
        ...

    def pack_save_folder(self, folder: str, bundle_path: str) -> None:
        """Write the save folder *folder* as a deterministic zip at *bundle_path*.

        An unchanged folder yields byte-identical output (sorted entries, fixed
        timestamps and attributes, stored uncompressed), and the file is only
        rewritten when its bytes change — so a bundled save's hash and mtime
        stay put between syncs.
        """
        ...

    def unpack_save_bundle(self, bundle_path: str, dest_dir: str) -> None:
        """Extract a bundle into the not-yet-existing directory *dest_dir*.

        Entry names are untrusted: any absolute, drive-qualified, ``..`` or
        otherwise escaping name raises ``PathTraversalError`` before anything is
        written. A failure leaves no *dest_dir* behind.
        """
        ...

    def remove_tree(self, path: str, within: str) -> None:
        """Delete directory *path* recursively; refuses a symlink or anything not strictly below *within*."""
        ...

    def pack_member_bundle(self, root: str, layout: BundleLayout, bundle_path: str) -> bool:
        """Write the entries a member bundle *layout* owns under *root* as a deterministic zip.

        Same byte-stability and rewrite-only-on-change rules as
        :meth:`pack_save_folder`. Returns ``False``, writing nothing, when the
        layout owns no local entry.
        """
        ...

    def list_bundle_members(self, root: str, layout: BundleLayout) -> list[tuple[str, str]]:
        """Every local entry *layout* owns under *root*, as ``(path relative to root, zip name)``."""
        ...

    def unpack_member_bundle(self, bundle_path: str, dest_dir: str, layout: BundleLayout) -> None:
        """Extract a member bundle into the not-yet-existing *dest_dir*, mirroring its zip layout.

        Every entry must be safe (as for :meth:`unpack_save_bundle`) and belong
        to a member *layout* owns — a GCI member's own header must name the
        layout's game — else ``PathTraversalError`` before anything is written.
        """
        ...

    def move_entry(self, src: str, dst: str) -> None:
        """Move file or folder *src* to the not-yet-existing *dst*, across volumes if need be."""
        ...


class SavestateFileStore(Protocol):
    """Read-only filesystem seam for the savestate backup.

    The backup reads savestates and never writes, renames or removes one, so the
    seam offers nothing that could. Satisfied by the save-file adapter, whose
    methods of the same names answer the same questions.
    """

    def is_file(self, path: str) -> bool:
        """Return True when *path* exists and is a regular file."""
        ...

    def get_mtime(self, path: str) -> float:
        """Return the mtime of *path* as a Unix timestamp."""
        ...

    def get_size(self, path: str) -> int:
        """Return the size of *path* in bytes."""
        ...

    def checksum_md5(self, path: str) -> str:
        """Return the hex MD5 of *path*'s bytes — the savestate is opaque, never decompressed."""
        ...


class DiscCodeReader(Protocol):
    """Reads the game identifier a disc image carries (``domain.disc_ids``)."""

    def read_disc_code(self, path: str, family: str) -> DiscCode | None:
        """The identifier of the image at *path* read as a *family* disc, or ``None`` when it cannot be read exactly."""
        ...

    def disc_code_problem(self, path: str, family: str) -> tuple[str, str] | None:
        """Why the last :meth:`read_disc_code` of *path* as *family* found no identifier, else ``None``.

        ``(kind, detail)``: *kind* is ``unreadable``, ``unsupported_format``,
        ``unsupported_image`` or ``no_disc_id``; *detail* is a short reason for
        the log and the user (``unsupported CHD codec b'zstd'``).
        """
        ...


class Ps2ElfCrcReader(Protocol):
    """Reads PCSX2's CRC of a PS2 image's boot executable (``domain.disc_ids.ps2_elf_crc``)."""

    def read_ps2_elf_crc(self, path: str) -> Ps2ElfCrc:
        """The CRC of the ELF the image's ``SYSTEM.CNF`` boots, or why it could not be read."""
        ...


class ConsoleIdReader(Protocol):
    """Reads the files PS3 and Xbox 360 games are identified by out of their disc images."""

    def read_iso_member(self, path: str, parts: tuple[str, ...], limit: int) -> bytes | None:
        """The file *parts* inside the ISO 9660 image at *path* (at most *limit* bytes), or ``None``."""
        ...

    def read_xbox360_title_id(self, path: str) -> TitleIdAnswer:
        """The Xbox 360 title ID of a ``.iso`` (from ``default.xex``) or ``.xex``, or why it could not be read."""
        ...


class YamlCodec(Protocol):
    """Reads and writes YAML documents (RPCS3's patch files) with every scalar read as text."""

    def load(self, text: str) -> object:
        """The document in *text*; raises ``ValueError`` when it is not YAML."""
        ...

    def dump(self, document: object) -> str:
        """*document* as block-style YAML text."""
        ...


class GameModStore(Protocol):
    """Filesystem seam for game mod folders, the Downloads folder mods are installed from, and their backups.

    Every path a write or move touches is confined below the folder it is
    handed (``lib.path_safety.safe_join``); a name a caller supplies is never
    taken as a path on its own. Nothing here deletes: replaced and removed
    entries are moved to the backup path given.
    """

    def downloads_folder(self) -> str:
        """The folder mod sources are picked from (``%USERPROFILE%\\Downloads``)."""
        ...

    def is_file(self, path: str) -> bool: ...

    def is_dir(self, path: str) -> bool: ...

    def load_text(self, path: str) -> str | None:
        """A small UTF-8 text file's content (BOM dropped), or ``None`` when missing, too large or not UTF-8."""
        ...

    def list_folder(self, folder: str, limit: int) -> tuple[list[ModEntryInfo], bool]:
        """The top-level entries of *folder* with folder totals, and whether more than *limit* were left out."""
        ...

    def stat_names(self, folder: str, names: tuple[str, ...]) -> list[ModEntryInfo]:
        """The entries of *folder* among *names* that exist, without listing the folder."""
        ...

    def list_sources(self, folder: str, limit: int) -> tuple[list[ModEntryInfo], bool]:
        """*folder*'s top-level entries, newest first, sizes for files only; and whether any were left out."""
        ...

    def source_path(self, name: str) -> str | None:
        """The Downloads entry *name* (one plain component that exists there), or ``None``."""
        ...

    def source_stamp(self, path: str) -> str | None:
        """A stamp that changes when the file or folder at *path* changes, or ``None`` when it is gone."""
        ...

    def read_source_entries(self, path: str) -> list[SourceEntry]:
        """The entries a zip, folder or single file would install, unvalidated. Raises ``OSError`` / ``ValueError``."""
        ...

    def probe_kinds(self, root: str, rel_paths: tuple[str, ...]) -> dict[str, str]:
        """``"file"`` / ``"dir"`` / ``"other"`` / ``"missing"`` for each ``/``-relative path below *root*."""
        ...

    def install(
        self, source: str, root: str, writes: tuple[PlannedWrite, ...], replaces: frozenset[str], backup: str
    ) -> InstallOutcome:
        """Move each of *replaces* to *backup*, then write every planned file below *root*.

        Stops at the first failure and reports how far it got; never writes
        over a file that is not in *replaces*.
        """
        ...

    def move_to_backup(self, root: str, name: str, backup: str) -> None:
        """Move the entry *name* of *root* (or *root* itself when *name* is empty) to the new path *backup*."""
        ...

    def list_file_names(self, folder: str, limit: int) -> list[str]:
        """The plain files directly in *folder* (no folders, no links), at most *limit*; ``[]`` when absent."""
        ...

    def read_zip_text(self, zip_path: str, member: str) -> str | None:
        """The UTF-8 text of *member* of the zip *zip_path*, or ``None`` when either is missing or unreadable."""
        ...

    def create_text(self, path: str, new_text: str) -> bool:
        """Write *new_text* as the new file *path* (its folder created); ``False`` when the file already exists."""
        ...

    def read_bytes(self, path: str, limit: int) -> bytes | None:
        """The first *limit* bytes of the plain file *path*, or ``None`` when it is missing or unreadable."""
        ...

    def find_files(self, root: str, name: str, limit: int) -> list[str]:
        """Paths (relative to *root*, ``\\``-separated) of files named *name* below *root*, not below another match."""
        ...

    def copy_to_backup(self, path: str, backup: str) -> None:
        """Copy the file or folder *path* to *backup* (a path that must not exist yet); the original stays."""
        ...

    def run_installer(self, exe: str, args: tuple[str, ...], timeout: float) -> tuple[int | None, str]:
        """Run *exe* with *args* (output captured); ``(exit code, output)``, the code ``None`` if it did not finish."""
        ...

    def replace_text(self, path: str, expected: str, new_text: str, backup: str) -> bool:
        """Copy *path* to *backup*, then rewrite it as *new_text* — only while its content is still *expected*."""
        ...

    def open_folder(self, path: str) -> bool:
        """Open the existing folder *path* in the system file manager; ``False`` when that cannot be done."""
        ...

    def running_executable_names(self) -> frozenset[str] | None:
        """Lower-cased executable names of every running process, or ``None`` when they cannot be read."""
        ...


class SgdbArtworkCache(Protocol):
    """Filesystem seam for the SteamGridDB artwork cache directory.

    Owns the raw POSIX calls SteamGridService uses to manage cached
    SGDB artwork (heroes, logos, grids, icons) under the plugin runtime
    directory. Path construction and pruning policy remain a service
    concern; this Protocol exposes only the I/O seams.

    Implementations are synchronous — services that call from an async
    context offload via ``loop.run_in_executor``.
    """

    def cache_dir(self) -> str:
        """Return the absolute path to the SGDB artwork cache directory.

        Idempotently ensures the directory exists before returning.
        """
        ...

    def exists(self, path: str) -> bool:
        """Return True when *path* refers to an existing file or directory."""
        ...

    def remove_file(self, path: str) -> None:
        """Delete *path*. Idempotent: a missing file is not an error."""
        ...

    def listdir(self, directory: str) -> list[str]:
        """Return the entries in *directory*."""
        ...

    def is_dir(self, path: str) -> bool:
        """Return True when *path* exists and is a directory."""
        ...

    def read_bytes(self, path: str) -> bytes:
        """Return the contents of *path* as raw bytes."""
        ...

    def write_bytes_atomic(self, path: str, data: bytes) -> None:
        """Write *data* to ``path.tmp`` and rename it over *path*; no partial file is ever visible."""
        ...


class RecoveryBundleStore(Protocol):
    """Build and seal verified recovery bundles under the plugin recovery root."""

    def root(self) -> str: ...
    def free_bytes(self) -> int: ...
    def measure_path(self, path: str, safe_root: str) -> int: ...
    def validate_sources(self, bundle_path: str, bundle_digest: str | None = None) -> bool: ...
    def source_claims(self, bundle_path: str) -> SealedSourceClaims: ...
    def seal_bundle(
        self,
        bundle_id: str,
        snapshot: dict[str, object],
        artifacts: list[RecoveryArtifact],
        readme_context: BundleReadmeContext,
        playtime_text: str,
        should_abort: Callable[[], bool] | None = None,
    ) -> str: ...


class PruneArtifactStore(Protocol):
    """Own per-ROM cover and SteamGridDB cache artifacts during cleanup."""

    def recovery_artifacts(self, rom_ids: list[int]) -> list[RecoveryArtifact]: ...
    def remove(self, rom_ids: list[int], claims: dict[str, SourceClaim] | None = None) -> MutationOutcome: ...


class SteamRecoveryStore(Protocol):
    """Own per-shortcut Steam Input/grid recovery files and controller state."""

    def snapshot(self, app_id: int) -> SteamRecoverySnapshot: ...
    def validate_state(self, app_id: int, snapshot: SteamRecoverySnapshot) -> bool: ...
    def remove_state(
        self,
        app_id: int,
        snapshot: SteamRecoverySnapshot,
        claims: dict[str, SourceClaim],
    ) -> MutationOutcome: ...


class PluginUpdateFileStore(Protocol):
    """Filesystem seam for the plugin self-update's staging folder.

    Owns the staged download, the snapshot of the installed plugin folder kept
    for a rollback, and the small JSON records beside them. Paths are built by
    the service; this Protocol only touches the files.
    """

    def ensure_dir(self, path: str) -> None: ...
    def read_json(self, path: str) -> dict[str, object] | None: ...
    def write_json(self, path: str, data: dict[str, object]) -> None: ...
    def remove(self, path: str) -> None: ...
    def digest(self, path: str) -> tuple[int, str] | None:
        """``(size, sha256_hex)`` of the file at *path*, or ``None`` when it is absent."""
        ...

    def archive_folder(self, source_dir: str, top_folder: str, dest_path: str) -> tuple[int, str]:
        """Zip *source_dir* as ``top_folder/...`` into *dest_path*; return ``(size, sha256_hex)``.

        Leaves out ``__pycache__`` folders, ``.pyc`` files and ``.log`` files.
        Raises ``OSError`` when the archive cannot be written.
        """
        ...


class NowPlayingStore(Protocol):
    """The shared "now playing" file other plugins read while a ROM runs.

    One JSON document at a location fixed by the composition root, outside this
    plugin's own folders (``docs/architecture/now-playing-presence.md``).
    """

    def read(self) -> object | None:
        """The decoded document, or ``None`` when the file is absent or not JSON."""
        ...

    def write(self, document: dict[str, object]) -> None:
        """Replace the file with *document* atomically. Raises ``OSError`` on failure."""
        ...

    def remove(self) -> None:
        """Delete the file. Idempotent."""
        ...


class InstallFileScanner(Protocol):
    """Reads the installed plugin folder for the install-integrity check.

    Paths are relative to the plugin folder, with forward slashes, as the
    install manifest names them. Synchronous; the service offloads the hash
    pass to an executor.
    """

    def read_file(self, rel_path: str) -> bytes | None:
        """The file's bytes, or ``None`` when it does not exist."""
        ...

    def sizes(self, rel_paths: list[str]) -> dict[str, int | None]:
        """Each path's size, ``None`` for a path that is absent or not a regular file."""
        ...

    def python_tree(self, rel_root: str) -> tuple[frozenset[str], frozenset[str]]:
        """``(every .py file, every folder)`` below *rel_root*, ``__pycache__`` left out."""
        ...

    def sha256(self, rel_path: str) -> str | None:
        """The file's SHA-256 hex digest, or ``None`` when it cannot be read."""
        ...


class InstallRepairStore(Protocol):
    """Restores files into the installed plugin folder from a kept copy of the same build, and moves leftovers out.

    The copy is a release zip the self-update downloaded and verified earlier;
    which zip, and whether its contents are the running build, is the
    service's decision. Paths are manifest-style (relative to the plugin
    folder, forward slashes). Synchronous; never deletes anything: a leftover
    is moved to a kept folder outside the plugin folder, not removed.
    """

    def cached_release(self, version: str) -> str | None:
        """The path of the kept release zip for *version*, or ``None`` when there is none."""
        ...

    def read_members(self, archive_path: str, rel_paths: list[str]) -> dict[str, bytes]:
        """The named files from the zip's single top folder; a file the zip lacks is left out.

        Returns ``{}`` when the archive cannot be read or has no single top folder.
        """
        ...

    def write_file(self, rel_path: str, data: bytes) -> None:
        """Replace the file at *rel_path* with *data* atomically, creating its folder. Raises ``OSError``."""
        ...

    def set_aside(self, rel_path: str, batch: str) -> str:
        """Move the file at *rel_path* out of the plugin folder into the kept folder *batch*; answer where it went.

        An earlier file already at the destination is kept: the new one takes a
        numbered name beside it. Raises ``OSError`` when the move fails.
        """
        ...
