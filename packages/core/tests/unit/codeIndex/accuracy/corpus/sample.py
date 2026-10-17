import os
from dataclasses import dataclass

MAX_SIZE = 10  #@ variable MAX_SIZE end
DEFAULT_NAME: str = "guest"  #@ variable DEFAULT_NAME end


def plain(value):  #@ function plain
    text = "def fake(): pass"
    return text + str(value)  #@end plain


@dataclass
class User(Base):  #@ class User
    """A user.

    def hidden(self): pass
    """
    name: str = "x"  #@ variable name end optional
    LIMIT = 3  #@ variable LIMIT end

    def __init__(self, name):  #@ function __init__
        self.name = name  #@end __init__

    @property
    def label(self) -> str:  #@ function label
        return self.name.title()  #@end label

    @staticmethod
    async def load(  #@ function load
        path: str,
    ) -> "User":
        def parse(line):  #@ function parse optional
            return line.strip()  #@end parse
        with open(path) as handle:
            return User(parse(handle.read()))  #@end load User


class Empty: pass  #@ class Empty end


def with_default(items=(1, 2), *, key=lambda item: item):  #@ function with_default
    if not items:
        return None
    return sorted(items, key=key)[0]  #@end with_default


if os.environ.get("DEBUG"):
    def debug_only():  #@ function debug_only optional
        return True
