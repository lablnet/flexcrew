"""Basic tests for core workspace reusability."""

from agentbuild.core.workspace import Workspace


def test_list_and_read(tmp_path):
    (tmp_path / "foo.py").write_text("print('hi')")
    (tmp_path / "bar.txt").write_text("hello")

    ws = Workspace(tmp_path)
    files = [str(f) for f in ws.list_files()]
    assert "foo.py" in files or any("foo" in f for f in files)

    content = ws.read_file("foo.py")
    assert "print" in content


def test_edit(tmp_path):
    f = tmp_path / "test.txt"
    f.write_text("hello world")
    ws = Workspace(tmp_path)
    result = ws.edit_file("test.txt", "hello", "hi")
    assert "Edited" in result or "OK" in result
    assert "hi world" in f.read_text()
