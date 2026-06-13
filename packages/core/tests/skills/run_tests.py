"""Run skill smoke tests, optionally requiring every runtime-dependent test to execute."""
import argparse
from pathlib import Path
import sys
import unittest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--require-runtime', action='store_true', help='Fail if any test is skipped')
    args = parser.parse_args()
    suite = unittest.defaultTestLoader.discover(str(Path(__file__).parent), pattern='test_*.py')
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    if args.require_runtime and result.skipped:
        print('Full verification is incomplete: install the missing test dependencies listed above.', file=sys.stderr)
        return 1
    return 0 if result.wasSuccessful() else 1


if __name__ == '__main__':
    sys.exit(main())
