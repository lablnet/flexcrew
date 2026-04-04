"""Reusable LangChain tools for file system, shell, and project operations.

All tools are registered here. The CodingAgent binds them to the LLM.

There are TWO separate search systems (this is what "multiple search adapters" refers to):
- Local code/project search   → agentbuild/tools/adapters/       (ripgrep + filename + symbol)
- External **web search**      → agentbuild/tools/adapters/web/   (DuckDuckGo by default + pluggable for Google, Bing, Tavily, etc.)
"""

from agentbuild.tools.file_tools import (
    FILE_TOOLS,
    edit_file,
    grep,
    list_files,
    project_tree,
    read_file,
    set_workspace as set_file_workspace,
    write_file,
)
from agentbuild.tools.fs_tools import FS_TOOLS, create_directory, delete_path, file_info, move_path, set_workspace as set_fs_workspace
from agentbuild.tools.git_tools import GIT_TOOLS, git_add, git_commit, git_diff, git_diff_staged, git_log, git_status, set_workspace as set_git_workspace
from agentbuild.tools.memory_tools import MEMORY_TOOLS, read_project_memory, write_project_memory, load_project_memory, set_workspace as set_mem_workspace
from agentbuild.tools.patch_tools import PATCH_TOOLS, apply_proposed_edit, apply_search_replace, propose_edit, set_workspace as set_patch_workspace
from agentbuild.tools.search_tools import SEARCH_TOOLS, filename_search, glob_find, symbol_search, text_search, set_workspace as set_search_workspace
from agentbuild.tools.shell_tools import SHELL_TOOLS, run_shell, set_approval_handler, set_workspace as set_shell_workspace
from agentbuild.tools.web_tools import WEB_TOOLS, web_search, web_search_simple

ALL_TOOLS = (
    FILE_TOOLS
    + SEARCH_TOOLS          # Local code search (ripgrep + adapters)
    + WEB_TOOLS             # External web search (DuckDuckGo by default + adapter system)
    + FS_TOOLS
    + GIT_TOOLS
    + PATCH_TOOLS
    + MEMORY_TOOLS
    + SHELL_TOOLS
)


def configure_tools(workspace):
    """Bind the workspace to every tool category that needs it.
    Web search tools do not require a workspace (they are external).
    """
    set_file_workspace(workspace)
    set_search_workspace(workspace)
    set_fs_workspace(workspace)
    set_git_workspace(workspace)
    set_patch_workspace(workspace)
    set_mem_workspace(workspace)
    set_shell_workspace(workspace)

