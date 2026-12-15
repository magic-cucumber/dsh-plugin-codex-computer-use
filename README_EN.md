[简体中文](README.md) · English

# dsh-plugin-codex-computer-use

Use Codex Computer Use in DeepSeek.

## Introduction

Enter `/computer-use <task>` in [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) to let the agent inspect and operate Mac apps. The plugin connects to the Computer Use runtime bundled with ChatGPT for macOS through MCP. App approval requests appear in DeepSeek Harness.

Only the agent that received the command gets the tools and [operating guide](skills/computer-use/SKILL.md) for that turn. Regular chats leave the tools unloaded.

## Installation

Requires macOS. Install DeepSeek Harness Desktop and [ChatGPT](https://openai.com/chatgpt/desktop/). Place ChatGPT at `/Applications/ChatGPT.app`. Launch DeepSeek Harness once to initialize the desktop profile.

Run this command in Terminal to install version 1.0 from GitHub.

```bash
"/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh" plugin --profile desktop add "git+https://github.com/magic-cucumber/dsh-plugin-codex-computer-use.git#v1.0.0"
```

Restart DeepSeek Harness. Under **Plugins**, check that both the plugin and its **Computer use command** component are enabled.

## Quick start

Enter the following in an idle conversation and press Return.

```text
/computer-use Open Notes and check that its window is visible. Leave all notes unchanged.
```

Use `/computer-use` alone for help. You can attach images or files to a task.

```mermaid
flowchart TD
    A["Submit a /computer-use task"] --> B["Load tools and guidance for this turn"]
    B --> C{"App access granted?"}
    C -->|Yes| D["Operate the app and verify the result"]
    C -->|No| E["Stop accessing that app"]
    D --> F["Turn ends or is cancelled. Unload tools and disconnect MCP."]
    E --> F
    F --> G["Check the menu bar and stop any remaining app sessions"]
```

## Important notes

- **The plugin cannot automatically end the native Computer Use session.** After a task finishes or is interrupted, click the ChatGPT menu bar icon, open **Computer Use**, and select **Stop Using** for each app still listed, such as **Stop Using Notes**. Disconnecting MCP alone leaves this step to you.
- Grant Accessibility and Screen Recording permissions when prompted by macOS. Choosing **Remember** on an app approval card affects future sessions.
- The agent can read the screen and operate approved apps. Set clear limits and watch for sensitive content, submissions and deletions. Screen content may be sent to your selected model provider.
- ChatGPT updates may change runtime paths or interfaces. This repository does not distribute the runtime.

## Community support

- [Linux DO forum announcement](https://linux.do/t/topic/3368208)

## License

This plugin is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only).
