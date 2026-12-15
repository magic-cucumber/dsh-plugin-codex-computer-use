简体中文 · [English](README_EN.md)

# dsh-plugin-codex-computer-use

让 DeepSeek 使用 Codex 的 Computer Use 能力。

## 简介

在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 中输入 `/computer-use <任务>`，让智能体查看和操作 Mac 上的应用。插件通过 MCP 调用 macOS 版 ChatGPT 自带的 Computer Use 运行时，并在 DeepSeek Harness 中展示应用授权请求。

普通对话不会加载电脑操控工具。只有提交任务的智能体在本轮获得工具和[操作指南](skills/computer-use/SKILL.md)。

## 安装

仅支持 macOS。请先安装 DeepSeek Harness 桌面版和 [ChatGPT](https://openai.com/chatgpt/desktop/)，将 ChatGPT 放在 `/Applications/ChatGPT.app`。启动一次 DeepSeek Harness，初始化 desktop profile。

在终端执行以下命令，从 GitHub 安装 1.0 版。

```bash
"/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh" plugin --profile desktop add "git+https://github.com/magic-cucumber/dsh-plugin-codex-computer-use.git#v1.0.0"
```

重启 DeepSeek Harness，在「插件」中确认插件和「电脑操控命令」组件均已启用。

## 快速开始

在空闲对话中输入以下命令并回车。

```text
/computer-use 打开备忘录，确认窗口已显示，不要修改任何笔记。
```

单独输入 `/computer-use` 只显示用法。任务可以附带图片或文件。

```mermaid
flowchart TD
    A["提交 /computer-use 任务"] --> B["加载本轮工具与操作指南"]
    B --> C{"已有授权或本次允许？"}
    C -->|是| D["操作应用并核对结果"]
    C -->|否| E["停止访问该应用"]
    D --> F["本轮结束或中断，卸载工具并断开 MCP"]
    E --> F
    F --> G["检查菜单栏，手动停止仍在使用的应用"]
```

## 注意事项

- **无法自动取消原生 Computer Use 会话。** 完成或中断任务后，点击菜单栏中的 ChatGPT 图标，打开 **Computer Use**，对仍列出的应用选择 **Stop Using**。例如选择 **Stop Using 备忘录**。断开 MCP 连接不会代替这一步。
- 首次使用时，按系统提示授予辅助功能和屏幕录制权限。应用授权卡片中的「记住」会影响后续会话。
- 智能体可以读取屏幕并操作已授权应用。请明确任务范围，留意敏感内容和提交、删除等操作。屏幕内容可能发送给所选模型服务。
- 插件依赖 ChatGPT 随附的运行时。应用更新可能改变文件路径或接口。仓库不包含该运行时。

## 社区支持

- [Linux DO 论坛发布页](https://linux.do/t/topic/3368208)

## 许可证

本插件采用 [GNU Affero General Public License v3.0](LICENSE)（AGPL-3.0-only）。
