import gzip
import importlib.util
import pathlib
import struct
import unittest

source = pathlib.Path(__file__).resolve().parents[1] / 'scripts' / 'kernel_image.py'
spec = importlib.util.spec_from_file_location('kernel_image', source)
kernel = importlib.util.module_from_spec(spec)
spec.loader.exec_module(kernel)


class KernelImageTests(unittest.TestCase):
    def image(self):
        data = bytearray(4096)
        data[56:60] = b'ARM\x64'
        struct.pack_into('<Q', data, 16, len(data))
        return bytes(data)

    def test_raw_and_gzip_images(self):
        image = self.image()
        self.assertEqual(kernel.normalize_image(image), image)
        self.assertEqual(kernel.normalize_image(gzip.compress(image)), image)

    def test_efi_zboot_with_trailing_signature(self):
        image = self.image()
        payload = gzip.compress(image)
        header = bytearray(512)
        header[:2] = b'MZ'
        header[4:8] = b'zimg'
        struct.pack_into('<II', header, 8, len(header), len(payload))
        self.assertEqual(kernel.normalize_image(bytes(header) + payload + b'EFI-signature'), image)

    def test_rejects_invalid_bounds_and_non_arm_payload(self):
        header = bytearray(64)
        header[4:8] = b'zimg'
        struct.pack_into('<II', header, 8, 500, 100)
        with self.assertRaises(ValueError):
            kernel.normalize_image(bytes(header))
        with self.assertRaises(ValueError):
            kernel.normalize_image(gzip.compress(b'not a kernel'))

    def test_rejects_wrapped_image_when_checking_packaging_input(self):
        with self.assertRaises(ValueError):
            kernel.validate_image(gzip.compress(self.image()))


if __name__ == '__main__':
    unittest.main()
