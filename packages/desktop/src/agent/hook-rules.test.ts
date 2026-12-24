import { homedir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  MESSAGES,
  agyAsClaude,
  agyRedirected,
  asClaudeCall,
  decide,
  fromBash,
  oneForm,
  copilotAsClaude,
  copilotRedirected,
  grokAsClaude,
  opencodeAsClaude,
  opencodeRedirected,
  patchFiles,
  patchRedirected,
  grokRedirected,
  toCopy,
  type HookConfig,
  redirected,
} from "./hook-rules.ts";

const folder = "/Users/p/Vault";
const config: HookConfig = {
  folder,
  anurDir: path.join(folder, ".anur"),
  thread: "t1",
  log: "/tmp/log",
  copies: "/support/copies/t1",
  copiesRoot: "/support/copies",
};
const resolve = (p: string, cwd: string) => path.resolve(cwd, p);
const call = (tool_name: string, tool_input: Record<string, unknown>) =>
  decide({ tool_name, tool_input, cwd: folder }, config, resolve)?.reason ?? null;
const bash = (command: string) => call("Bash", { command });

describe("the hook's file tools", () => {
  it("blocks reads and writes in .anur/, in any letter case", () => {
    expect(call("Read", { file_path: ".anur/docs/d/threads/x/dev.jsonl" })).toBe(MESSAGES.anur);
    expect(call("Write", { file_path: `${folder}/.ANUR/x` })).toBe(MESSAGES.anur);
  });

  it("sends every read and edit of a doc to this thread's working copy, made from the doc", () => {
    const d = decide(
      { tool_name: "Edit", tool_input: { file_path: "notes/plan.md" }, cwd: folder },
      config,
      resolve,
    );
    expect(d).toEqual({
      reason: toCopy("notes/plan.md", "/support/copies/t1/notes/plan.md"),
      copy: { from: `${folder}/notes/plan.md`, to: "/support/copies/t1/notes/plan.md" },
    });
    expect(call("Read", { file_path: "notes/plan.md" })).toBe(
      toCopy("notes/plan.md", "/support/copies/t1/notes/plan.md"),
    );
    expect(call("Write", { file_path: `${folder}/new.md` })).toBe(
      toCopy("new.md", "/support/copies/t1/new.md"),
    );
  });

  it("lets the agent use its own working copies, and keeps it out of other threads'", () => {
    expect(call("Edit", { file_path: "/support/copies/t1/notes/plan.md" })).toBeNull();
    expect(call("Read", { file_path: "/support/copies/t2/notes/plan.md" })).toBe(
      MESSAGES.otherCopy,
    );
  });

  it("leaves the person's other files alone: instruction files, dot-folders and code", () => {
    expect(call("Edit", { file_path: "CLAUDE.md" })).toBeNull();
    expect(call("Write", { file_path: ".claude/skills/x/SKILL.md" })).toBeNull();
    expect(call("Edit", { file_path: "src/app.ts" })).toBeNull();
    expect(call("Write", { file_path: "/tmp/out.md" })).toBeNull();
  });
});

describe("the hook's shell rules", () => {
  it("blocks naming .anur/, but lets the agent size or list it", () => {
    expect(bash("cat .anur/docs/d/threads/t2/dev.jsonl")).toBe(MESSAGES.anur);
    expect(bash("du -sh .anur")).toBeNull();
  });

  it("blocks a recursive read from a root that holds .anur/, unless it excludes it", () => {
    expect(bash("grep -rn retry .")).toBe(MESSAGES.recursive);
    expect(bash("grep -rn retry")).toBe(MESSAGES.recursive);
    expect(bash("grep -rn retry --exclude-dir=.anur .")).toBeNull();
    expect(bash("grep -rn retry notes/")).toBeNull();
    expect(bash("find . -name '*.md' | xargs cat")).toBe(MESSAGES.recursive);
    expect(bash("rg -uu secret")).toBe(MESSAGES.recursive);
  });

  it("keeps the shell out of other threads' working copies, named or searched (30.14)", () => {
    expect(bash("cat /support/copies/t2/notes/plan.md")).toBe(MESSAGES.otherCopy);
    expect(bash("grep -n retry /support/copies/T2/plan.md")).toBe(MESSAGES.otherCopy);
    expect(bash("cat /support/copies/t1/notes/plan.md")).toBeNull();
    expect(bash("ls /support/copies")).toBeNull();
    expect(bash("rg secret /support")).toBe(MESSAGES.searchCopies);
    expect(bash("find / -name '*.md' -exec cat {} +")).toBe(MESSAGES.searchCopies);
    expect(bash("grep -rn retry /support/copies/t1")).toBeNull();
    expect(call("mcp__x__read", { path: "/support/copies/t2/a.md" })).toBe(MESSAGES.otherCopy);
  });

  it("reads a path the way the shell does: home for ~ and $HOME, an escaped space as part of the name", () => {
    const home = path.join(homedir(), "Library/Application Support/Anur/copies");
    const c = { ...config, copiesRoot: home, copies: path.join(home, "t1") };
    const sh = (command: string) =>
      decide({ tool_name: "Bash", tool_input: { command }, cwd: folder }, c, resolve)?.reason ??
      null;
    expect(sh("cat ~/Library/Application\\ Support/Anur/copies/t2/plan.md")).toBe(
      MESSAGES.otherCopy,
    );
    expect(sh("cat ~/Library/Application\\ Support/Anur/copies/t1/plan.md")).toBeNull();
    expect(sh('cat "$HOME/Library/Application Support/Anur/copies/t2/plan.md"')).toBe(
      MESSAGES.otherCopy,
    );
    expect(sh("cat ${HOME}/Library/Application\\ Support/Anur/copies/t2/plan.md")).toBe(
      MESSAGES.otherCopy,
    );
  });

  it("lets rg and git grep search, since they skip .anur/ by its ignore files", () => {
    expect(bash("rg retry")).toBeNull();
    expect(bash("git grep retry")).toBeNull();
  });

  it("sends removing a doc to anur_remove_doc, so it can come back (30.43)", () => {
    expect(bash('rm "Go-to-market and Pricing.md"')).toBe(
      MESSAGES.removeDoc("Go-to-market and Pricing.md"),
    );
    expect(bash("rm -f /tmp/plan.md")).toBeNull();
    expect(bash("rm Go-to-market\\ and\\ Pricing.md")).toBe(
      MESSAGES.removeDoc("Go-to-market and Pricing.md"),
    );
    expect(bash("rm -f notes/plan.md")).toBe(MESSAGES.removeDoc("notes/plan.md"));
    expect(bash("rm build.log")).toBeNull();
    expect(bash("rm CLAUDE.md")).toBeNull();
  });

  it("blocks git clean -x unless it keeps .anur", () => {
    expect(bash("git clean -xfd")).toBe(MESSAGES.gitClean);
    expect(bash("git clean -xfd -e .anur")).toBeNull();
    expect(bash("git clean -fd")).toBeNull();
  });

  it("lets shell writes onto a doc run, as an agent can in Obsidian; Anur adopts them afterwards", () => {
    expect(bash("echo hi >> notes/plan.md")).toBeNull();
    expect(bash("sed -i '' s/a/b/ plan.md")).toBeNull();
    expect(
      bash(`python3 -I - Notes.md <<'EOF'\nimport sys\np=sys.argv[1]\nopen(p,'w').write('x')\nEOF`),
    ).toBeNull();
    expect(bash("git diff plan.md")).toBeNull();
    expect(bash("cat plan.md")).toBeNull();
  });
});

describe("the hook and other tools", () => {
  it("blocks an MCP argument that points into .anur/", () => {
    expect(call("mcp__fs__read", { target: { path: ".anur/x" } })).toBe(MESSAGES.anur);
    expect(call("mcp__fs__read", { path: "notes/plan.md" })).toBeNull();
  });
});

describe("every home's .anur/ (18.15.2)", () => {
  const homes: HookConfig = {
    ...config,
    anurDirs: [path.join(folder, ".anur"), path.join(folder, "api", ".anur")],
  };
  const at = (tool_name: string, tool_input: Record<string, unknown>, cwd = folder) =>
    decide({ tool_name, tool_input, cwd }, homes, resolve)?.reason ?? null;

  it("closes a repo's .anur/ to the file tools, the shell and other tools, as the folder's", () => {
    expect(at("Read", { file_path: "api/.anur/docs/d/threads/x/dev.jsonl" })).toBe(MESSAGES.anur);
    expect(at("Edit", { file_path: `${folder}/api/.anur/decisions/sam.jsonl` })).toBe(
      MESSAGES.anur,
    );
    expect(at("Read", { file_path: ".anur/home-id" }, path.join(folder, "api"))).toBe(
      MESSAGES.anur,
    );
    expect(at("Bash", { command: "cat api/.anur/docs/d/threads/t/dev.jsonl" })).toBe(MESSAGES.anur);
    expect(at("mcp__x__read", { path: `${folder}/api/.anur/docs` })).toBe(MESSAGES.anur);
    // The repo's own code stays open.
    expect(at("Read", { file_path: "api/src/index.ts" })).toBeNull();
    expect(at("Bash", { command: "cat api/src/index.ts" })).toBeNull();
  });

  it("refuses a recursive read from a folder holding a repo's .anur/, unless it leaves .anur out", () => {
    expect(at("Bash", { command: "grep -rn retry api" })).toBe(MESSAGES.recursive);
    expect(at("Bash", { command: "grep -rn retry ." }, path.join(folder, "api"))).toBe(
      MESSAGES.recursive,
    );
    expect(at("Bash", { command: "grep -rn --exclude-dir=.anur retry api" })).toBeNull();
    // A recursive read inside the repo's code, below its .anur/, is fine.
    expect(at("Bash", { command: "grep -rn retry api/src" })).toBeNull();
  });

  it("still guards only the folder's .anur/ when no homes are given, as before", () => {
    expect(call("Read", { file_path: "api/.anur/x" })).toBeNull();
    expect(call("Read", { file_path: ".anur/x" })).toBe(MESSAGES.anur);
  });
});

describe("docs edited in place, as Anur Connect's web chats do (Design - Web Spaces)", () => {
  const inPlace: HookConfig = {
    ...config,
    anurDirs: [path.join(folder, ".anur"), path.join(folder, "repo", ".anur")],
    redirect: false,
  };
  const at = (tool_name: string, tool_input: Record<string, unknown>) =>
    decide({ tool_name, tool_input, cwd: folder }, inPlace, resolve)?.reason ?? null;
  it("lets the agent read, edit and remove a doc where it is", () => {
    expect(at("Edit", { file_path: "Plan.md" })).toBeNull();
    expect(at("Read", { file_path: `${folder}/notes/Idea.md` })).toBeNull();
    expect(at("Bash", { command: "rm Plan.md" })).toBeNull();
  });
  it("still holds every home's .anur/ and other threads' copies", () => {
    expect(at("Read", { file_path: "repo/.anur/personal/x.jsonl" })).toBe(MESSAGES.anur);
    expect(at("Write", { file_path: ".anur/space.json" })).toBe(MESSAGES.anur);
    expect(at("Read", { file_path: "/support/copies/t2/Plan.md" })).toBe(MESSAGES.otherCopy);
  });
});

describe("Kiro's tools, read as Claude Code's", () => {
  const kiro = (tool_name: string, tool_input: Record<string, unknown>) =>
    decide(asClaudeCall({ tool_name, tool_input, cwd: config.folder }), config, resolve);

  it("holds read_file, fs_write and str_replace to the file rules", () => {
    expect(kiro("read_file", { path: ".anur/docs/x.jsonl" })?.reason).toBe(MESSAGES.anur);
    expect(kiro("fs_write", { path: "plan.md", text: "x" })?.reason).toBe(
      toCopy("plan.md", path.join(config.copies, "plan.md")),
    );
    expect(kiro("str_replace", { path: "src/app.ts", oldStr: "a", newStr: "b" })).toBeNull();
  });

  it("holds execute_bash to the shell rules, and other tools to the .anur check", () => {
    expect(kiro("execute_bash", { command: "grep -rn secret ." })?.reason).toBe(MESSAGES.recursive);
    expect(kiro("execute_bash", { command: "rg secret" })).toBeNull();
    expect(kiro("web_fetch", { url: "https://example.com" })).toBeNull();
    expect(kiro("load_resource", { uri: path.join(config.folder, ".anur", "x") })?.reason).toBe(
      MESSAGES.anur,
    );
  });

  it("points a call on a doc at the working copy, keeping the rest of its input", () => {
    expect(
      redirected({ file_path: "/f/plan.md", old_string: "a", new_string: "b" }, "/c/plan.md"),
    ).toEqual({
      file_path: "/c/plan.md",
      old_string: "a",
      new_string: "b",
    });
    expect(redirected({ notebook_path: "/f/n.ipynb", new_source: "x" }, "/c/n.ipynb")).toEqual({
      notebook_path: "/c/n.ipynb",
      new_source: "x",
    });
  });
});

describe("the hook on Windows", () => {
  it("refuses PowerShell, whose commands the rules can't read", () => {
    expect(call("PowerShell", { command: "Get-Content .anur\\docs\\d\\x.jsonl" })).toBe(
      MESSAGES.powershell,
    );
  });

  it("reads a path as Git's bash writes it", () => {
    expect(fromBash("/c/Users/ana/Vault/.anur", true)).toBe("C:\\Users\\ana\\Vault\\.anur");
    expect(fromBash("/d", true)).toBe("D:\\");
    expect(fromBash("/usr/bin/git", true)).toBe("/usr/bin/git");
    expect(fromBash("notes/plan.md", true)).toBe("notes/plan.md");
    expect(fromBash("/c/Users/ana", false)).toBe("/c/Users/ana");
  });

  it("finds a folder in a command however its path was written", () => {
    const root = oneForm("C:\\Users\\ana\\AppData\\Anur\\copies", true);
    expect(root).toBe("c:/users/ana/appdata/anur/copies");
    for (const cmd of [
      "cat /c/Users/ana/AppData/Anur/copies/t2/plan.md",
      'cat "C:/Users/ana/AppData/Anur/copies/t2/plan.md"',
      "cat C:\\Users\\ana\\AppData\\Anur\\copies\\t2\\plan.md",
      "cat 'c:\\\\users\\\\ana\\\\appdata\\\\anur\\\\copies\\\\t2'",
    ])
      expect(oneForm(cmd, true)).toContain(root);
    expect(oneForm("cat /Support/Copies/t2", false)).toBe("cat /support/copies/t2");
  });
});

// The rules use this machine's own path rules, so Windows paths are tried only there.
describe.runIf(process.platform === "win32")("the hook's rules, run on Windows", () => {
  const wFolder = "C:\\Users\\p\\Vault";
  const w: HookConfig = {
    folder: wFolder,
    anurDir: `${wFolder}\\.anur`,
    thread: "t1",
    log: "C:\\Temp\\log",
    copies: "C:\\Support\\copies\\t1",
    copiesRoot: "C:\\Support\\copies",
  };
  const wCall = (tool_name: string, tool_input: Record<string, unknown>) =>
    decide({ tool_name, tool_input, cwd: wFolder }, w, resolve)?.reason ?? null;
  const wBash = (command: string) => wCall("Bash", { command });

  it("blocks .anur/ by a Windows path and by bash's form of it", () => {
    expect(wCall("Read", { file_path: `${wFolder}\\.anur\\docs\\x.jsonl` })).toBe(MESSAGES.anur);
    expect(wCall("Read", { file_path: "/c/Users/p/Vault/.anur/docs/x.jsonl" })).toBe(MESSAGES.anur);
    expect(wBash("cat /c/Users/p/Vault/.anur/docs/x.jsonl")).toBe(MESSAGES.anur);
    expect(wBash("cat .anur/docs/x.jsonl")).toBe(MESSAGES.anur);
    expect(wBash("grep -rn secret .")).toBe(MESSAGES.recursive);
    expect(wBash("grep -rn secret /c/Users/p")).toBe(MESSAGES.recursive);
  });

  it("sends a doc to the working copy, and keeps other threads' copies closed", () => {
    expect(wCall("Edit", { file_path: `${wFolder}\\notes\\plan.md` })).toBe(
      toCopy("notes\\plan.md", "C:\\Support\\copies\\t1\\notes\\plan.md"),
    );
    expect(wCall("Read", { file_path: "C:\\Support\\copies\\t2\\plan.md" })).toBe(
      MESSAGES.otherCopy,
    );
    expect(wBash("cat /c/Support/copies/t2/plan.md")).toBe(MESSAGES.otherCopy);
    expect(wBash("cat C:/Support/copies/t2/plan.md")).toBe(MESSAGES.otherCopy);
    expect(wBash("cat /c/Support/copies/t1/plan.md")).toBeNull();
    expect(wBash("rg secret /c/")).toBe(MESSAGES.searchCopies);
  });
});

describe("Grok's tools, read as Claude Code's", () => {
  const grok = (tool_name: string, tool_input: Record<string, unknown>) =>
    decide(grokAsClaude({ tool_name, tool_input, cwd: config.folder }), config, resolve);

  it("holds read_file, write and search_replace to the file rules, in the field each names", () => {
    expect(grok("read_file", { target_file: ".anur/docs/x.jsonl" })?.reason).toBe(MESSAGES.anur);
    expect(grok("write", { file_path: "plan.md", content: "x" })?.copy?.to).toBe(
      path.join(config.copies, "plan.md"),
    );
    expect(grok("search_replace", { file_path: "src/app.ts", old_string: "a" })).toBeNull();
  });

  it("holds its grep to the rule for a recursive grep, and its shell to the shell rules", () => {
    expect(grok("grep", { pattern: "secret", path: config.folder })?.reason).toBe(
      MESSAGES.recursive,
    );
    expect(grok("grep", { pattern: "it's", path: path.join(config.folder, "src") })).toBeNull();
    expect(grok("run_terminal_command", { command: "git clean -xfd" })?.reason).toBe(
      MESSAGES.gitClean,
    );
    expect(grok("list_dir", { target_directory: path.join(config.folder, ".anur") })?.reason).toBe(
      MESSAGES.anur,
    );
  });

  it("points its call on a doc at the working copy in its own field", () => {
    expect(grokRedirected({ target_file: "/f/plan.md" }, "/c/plan.md")).toEqual({
      target_file: "/c/plan.md",
    });
    expect(grokRedirected({ file_path: "/f/plan.md", old_string: "a" }, "/c/plan.md")).toEqual({
      file_path: "/c/plan.md",
      old_string: "a",
    });
  });
});

describe("Copilot's tools, read as Claude Code's", () => {
  const copilot = (tool_name: string, tool_input: Record<string, unknown>) =>
    decide(copilotAsClaude({ tool_name, tool_input, cwd: config.folder }), config, resolve);

  it("holds Read to the file rules by its path, and points it at the working copy there", () => {
    expect(copilot("Read", { path: ".anur/docs/x.jsonl" })?.reason).toBe(MESSAGES.anur);
    expect(copilot("Read", { path: "plan.md" })?.copy?.to).toBe(
      path.join(config.copies, "plan.md"),
    );
    expect(copilotRedirected({ path: "/f/plan.md", view_range: [1, 3] }, "/c/plan.md")).toEqual({
      path: "/c/plan.md",
      view_range: [1, 3],
    });
  });

  it("holds its search tool to the rule for a recursive grep", () => {
    expect(copilot("Grep", { pattern: "x", paths: [config.folder] })?.reason).toBe(
      MESSAGES.recursive,
    );
    expect(copilot("Grep", { pattern: "x", paths: [path.join(config.folder, "src")] })).toBeNull();
  });

  it("reads a patch's files, and points only the ones asked at new paths", () => {
    const patch = [
      "*** Begin Patch",
      "*** Update File: plan.md",
      "@@",
      "-a",
      "+b",
      "*** Add File: src/new.ts",
      "+x",
      "*** End Patch",
    ].join("\n");
    expect(patchFiles(patch)).toEqual([
      { kind: "Update File", file: "plan.md" },
      { kind: "Add File", file: "src/new.ts" },
    ]);
    const to = new Map([["plan.md", "/c/plan.md"]]);
    expect(patchRedirected(patch, to)).toBe(
      patch.replace("Update File: plan.md", "Update File: /c/plan.md"),
    );
  });
});

describe("Antigravity's tools, read as Claude Code's", () => {
  const agy = (tool_name: string, tool_input: Record<string, unknown>) =>
    decide(agyAsClaude({ tool_name, tool_input, cwd: config.folder }), config, resolve);

  it("holds its file tools to the file rules by their Path, and its command to the shell rules", () => {
    expect(agy("read_file", { Path: ".anur/docs/x.jsonl" })?.reason).toBe(MESSAGES.anur);
    expect(agy("edit_file", { Path: "plan.md", Target: "a", Replacement: "b" })?.copy?.to).toBe(
      path.join(config.copies, "plan.md"),
    );
    expect(agy("write_file", { Path: "src/app.ts", Content: "x" })).toBeNull();
    expect(agy("run_command", { CommandLine: "git clean -xfd" })?.reason).toBe(MESSAGES.gitClean);
    // Only the field to change goes back: agy merges it into the call.
    expect(agyRedirected("/c/plan.md")).toEqual({ Path: "/c/plan.md" });
  });

  it("holds its other tools, a sub-agent's prompt included, to naming nothing in .anur/", () => {
    const secret = path.join(config.anurDir, "docs/x.jsonl");
    expect(agy("call_mcp_tool", { ServerName: "fs", Arguments: { file: secret } })?.reason).toBe(
      MESSAGES.anur,
    );
    expect(agy("invoke_subagent", { Prompt: "Summarise the plan." })).toBeNull();
  });
});

describe("OpenCode's tools, read as Claude Code's", () => {
  const oc = (tool_name: string, tool_input: Record<string, unknown>) =>
    decide(opencodeAsClaude({ tool_name, tool_input, cwd: config.folder }), config, resolve);

  it("holds read, edit and write to the file rules by their filePath", () => {
    expect(oc("read", { filePath: ".anur/docs/x.jsonl" })?.reason).toBe(MESSAGES.anur);
    expect(oc("edit", { filePath: "plan.md", oldString: "a", newString: "b" })?.copy?.to).toBe(
      path.join(config.copies, "plan.md"),
    );
    expect(oc("write", { filePath: "src/app.ts", content: "x" })).toBeNull();
    expect(opencodeRedirected({ filePath: "/f/plan.md", oldString: "a" }, "/c/plan.md")).toEqual({
      filePath: "/c/plan.md",
      oldString: "a",
    });
  });

  it("holds its grep to the rule for a recursive grep, and its bash to the shell rules", () => {
    expect(oc("grep", { pattern: "x" })?.reason).toBe(MESSAGES.recursive);
    expect(oc("grep", { pattern: "x", path: path.join(config.folder, "src") })).toBeNull();
    expect(oc("bash", { command: "git clean -xfd" })?.reason).toBe(MESSAGES.gitClean);
  });
});
