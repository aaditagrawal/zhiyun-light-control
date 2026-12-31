"""Prepare the original General Sans faces locally from Fontshare."""

from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import Request, urlopen
from zipfile import ZipFile

DESTINATION = Path(__file__).resolve().parents[1] / "apps/android/assets/fonts"
URL = "https://api.fontshare.com/v2/fonts/download/general-sans"
MAX_BYTES = 16 * 1024 * 1024
LICENSE_HASH = "145e7fe2429a3336ba215c070ef722000e01348a3e1baaa127e871bb5012f554"
FONTS = {
    "GeneralSans-Light.ttf": "3dafccbe82a8a71b79d78049d65665c3020af89cb960737fabfc0003f87efe1d",
    "GeneralSans-Regular.ttf": "2e758fefe5a80a0c910505473de241a74cf6dd914ad6d576d571b610ee8efaf1",
    "GeneralSans-Medium.ttf": "21a95d0f3b25dbe4ccbe3d7f45664069249ff1ccd030172878e7f68d85833cea",
}


def verified_faces(payload: bytes) -> dict[str, bytes]:
    """Check all members and the license before writing any file."""
    with ZipFile(BytesIO(payload)) as archive:
        def read(member: str, digest: str) -> bytes:
            info = archive.getinfo("GeneralSans_Complete/" + member)
            if info.file_size > MAX_BYTES:
                raise ValueError(f"Unexpected size for {member}")
            data = archive.read(info)
            if sha256(data).hexdigest() != digest:
                raise ValueError(f"Fontshare changed {member}. Review the file before updating.")
            return data

        read("License/FFL.txt", LICENSE_HASH)
        return {name: read("Fonts/WEB/fonts/" + name, digest) for name, digest in FONTS.items()}


def main() -> None:
    license_file = DESTINATION / "GeneralSans-FFL.txt"
    if sha256(license_file.read_bytes()).hexdigest() != LICENSE_HASH:
        raise ValueError("Restore the original General Sans license before building.")
    if all(
        (DESTINATION / name).is_file()
        and sha256((DESTINATION / name).read_bytes()).hexdigest() == digest
        for name, digest in FONTS.items()
    ):
        print("Verified local General Sans files.")
        return

    request = Request(URL, headers={"User-Agent": "Lighttime-font-setup/1.0"})
    with urlopen(request, timeout=30) as response:
        payload = response.read(MAX_BYTES + 1)
    if len(payload) > MAX_BYTES:
        raise ValueError("Unexpected Fontshare archive size")
    for name, data in verified_faces(payload).items():
        with NamedTemporaryFile(dir=DESTINATION, suffix=".download", delete=False) as temporary:
            temporary.write(data)
        Path(temporary.name).replace(DESTINATION / name)
    print("Verified General Sans Light, Regular and Medium from Fontshare.")


if __name__ == "__main__":
    main()
