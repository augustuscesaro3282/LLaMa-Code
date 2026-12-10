# LLaMa Code — Product & Technical Specification

## 1. Overview

**Product:** LLaMa Code
**Category:** AI-native Integrated Development Environment (IDE)
**Distribution:** Open Source
**Foundation:** VS Code (Code - OSS)
**Primary AI ecosystem:** Meta LLaMa

### Description

LLaMa Code is an open-source, AI-native development environment built on top of VS Code, designed around Meta's LLaMa models.

The goal is to create a powerful coding environment where AI is a fundamental part of the development experience rather than an extension added to an existing editor.

LLaMa Code will prioritize Meta LLaMa models as its primary AI ecosystem while supporting other model providers, including OpenAI, Anthropic, Google, DeepSeek, and locally hosted models.

The IDE will also integrate Lasso, providing developers with a visual way to interact with, select, understand, and modify elements directly from their running applications.

## 2. Vision

Build an open-source AI development environment that makes building software more intuitive, intelligent, and accessible.

LLaMa Code should combine:

- The flexibility and extensibility of VS Code.
- The intelligence of Meta LLaMa models.
- The autonomous coding capabilities of modern AI agents.
- The visual development experience provided by Lasso.
- The freedom to use cloud-hosted or locally running AI models.

The long-term goal is to make LLaMa Code a complete AI-native development platform.

## 3. Core Product Principles

### 3.1 LLaMa-first, not LLaMa-only

Meta LLaMa models should receive first-class integration.

This means:
- LLaMa is the default model ecosystem.
- LLaMa-specific capabilities and optimizations should be prioritized.
- Developers can configure different LLaMa model versions.
- Other AI providers remain fully supported.
- Developers can use locally hosted models without requiring a cloud subscription.

### 3.2 AI-native experience

AI should be integrated throughout the development workflow.

It should understand the project, assist with implementation, execute development tasks, identify problems, and help developers ship software.

### 3.3 Open source

The IDE should remain open source, with transparent architecture and extensible integrations.

### 3.4 Developer control

AI-generated changes, terminal execution, file modifications, and other potentially destructive operations should have appropriate permission controls.

---

# 4. Core Features

## 4.1 AI Assistant

A native AI assistant integrated into the IDE.

Capabilities:
- Conversational coding assistance.
- Understand the currently opened file.
- Understand selected code.
- Access relevant project context.
- Explain code and architecture.
- Generate and refactor code.
- Debug errors.
- Suggest improvements.
- Apply changes directly to files.

The assistant should support streaming responses and contextual conversations.

## 4.2 AI Coding Agent

A full agentic coding environment inspired by modern coding agents.

Developers should be able to describe a task in natural language and allow the agent to work through the implementation.

Capabilities:
- Explore the project structure.
- Read and understand files.
- Create, edit, and delete files.
- Search the codebase.
- Execute terminal commands.
- Install dependencies with permission.
- Run tests and builds.
- Analyze errors.
- Fix implementation issues.
- Review changes before applying them.

The agent should support multi-step tasks and maintain task context throughout execution.

Agent execution should use a permission-based tool system, with configurable autonomy levels.

## 4.3 Code Completion

Intelligent inline code completion powered primarily by LLaMa models.

Capabilities:
- Real-time code suggestions.
- Multi-line completions.
- Context-aware suggestions.
- Function and component generation.
- Import suggestions.
- Configurable completion models.

Completion should be optimized for low latency and minimal interruption to the developer.

## 4.4 Model Hub

A centralized interface for managing AI providers and models.

Supported providers should include:

**Primary ecosystem**
- Meta LLaMa models.

**Additional providers**
- OpenAI.
- Anthropic.
- Google Gemini.
- DeepSeek.
- Other OpenAI-compatible providers.

**Local inference**
- Ollama.
- llama.cpp.
- Other compatible local inference servers.

Capabilities:
- Add and remove providers.
- Configure API keys.
- Select default models.
- Configure different models for chat, completion, and agent execution.
- Configure local inference endpoints.
- Monitor model usage and request performance.

Use a provider-independent model interface so new providers can be integrated without modifying the core IDE.

## 4.5 Lasso — Visual Development Tool

Lasso should be integrated as a native feature of LLaMa Code, not treated as an unrelated external application.

Lasso provides a visual development workflow that allows developers to interact directly with elements in their running applications.

The intended experience:

1. Developer starts their application.
2. Developer activates Lasso from the IDE.
3. Lasso connects to the running application through an appropriate browser integration.
4. Developer selects an element directly from the application.
5. Lasso identifies the selected element and retrieves relevant source-code context.
6. The developer can describe the desired modification.
7. The AI agent implements the change in the actual source files.
8. The developer sees the updated application.

Core capabilities:
- Select elements from a running application.
- Inspect element properties and structure.
- Identify corresponding source files and components.
- Understand relevant styles and layout.
- Modify selected elements using natural language.
- Generate and update CSS and component code.
- Preview changes in the running application.
- Support iterative visual editing.

Lasso should integrate with the AI agent and project context system.

The goal is to allow developers to work with both code and the rendered application without constantly switching between disconnected tools.

## 4.6 Codebase Intelligence

The IDE should maintain an understanding of the developer's project.

Capabilities:
- Project indexing.
- Semantic code search.
- Symbol and dependency discovery.
- File relationship mapping.
- Code navigation.
- Relevant context retrieval.
- Architecture understanding.

Use language-server information and syntax-aware indexing alongside embeddings where appropriate.

Avoid sending the entire project to the model for every request. Retrieve only relevant context.

## 4.7 Integrated Development Environment

Preserve and extend the capabilities of VS Code.

Core functionality:
- File explorer.
- Integrated terminal.
- Source control.
- Debugging.
- Extensions.
- Language support.
- Git integration.
- Workspace management.
- Multi-root workspaces.

The IDE should remain compatible with the established VS Code development workflow wherever licensing and technical compatibility permit.

---

# 5. Technical Architecture

## 5.1 Foundation

Fork Microsoft's Code - OSS repository and establish an independently branded desktop distribution.

The fork should preserve the upstream editor architecture while introducing LLaMa Code-specific capabilities.

## 5.2 Proposed Technology Stack

| Component | Technology |
|---|---|
| IDE foundation | Code - OSS |
| Desktop runtime | Electron |
| Main application | TypeScript |
| UI framework | Existing VS Code workbench |
| AI orchestration | TypeScript |
| Model integration | Provider adapters |
| Default AI models | Meta LLaMa |
| Local inference | Ollama / llama.cpp |
| Code intelligence | Language servers / Tree-sitter |
| Semantic search | Embeddings and vector indexing |
| Visual development | Lasso |
| Version control | Git |

## 5.3 High-Level Architecture

LLaMa Code should consist of the following logical components:

1. **IDE Core:** The VS Code-based editor, workbench, terminal, debugger, and extension infrastructure.
2. **AI Assistant:** Handles chat, contextual understanding, inline editing, and developer interactions.
3. **Agent Runtime:** Executes multi-step coding tasks through controlled tools.
4. **Model Gateway:** Provides a unified interface for all AI model providers.
5. **Context Engine:** Retrieves relevant project files, symbols, and code relationships.
6. **Lasso Integration:** Connects the IDE to running applications for visual inspection and editing.
7. **Permission System:** Controls file operations, terminal execution, and agent autonomy.

These should be modular components with well-defined interfaces.

## 5.4 Model Gateway

All model interactions should pass through a common abstraction.

The gateway should handle:
- Provider authentication.
- Model selection.
- Streaming.
- Tool calling.
- Request cancellation.
- Error handling.
- Model capability discovery.
- Token and context management.

Avoid coupling the agent runtime directly to individual model APIs.

Different models may have different capabilities, context limits, and tool-calling implementations. The gateway should account for these differences.

## 5.5 Agent Runtime

The agent runtime should use a tool-based architecture.

Initial tools:
- File read.
- File write.
- File edit.
- File search.
- Directory listing.
- Terminal execution.
- Git operations.
- Test execution.
- Application preview.
- Lasso element inspection.

The runtime should support:
- Tool execution tracking.
- Execution cancellation.
- Permission checks.
- Task state management.
- Context management.
- Error recovery.
- Change summaries.

Do not allow unrestricted shell execution by default.

## 5.6 Lasso Integration Architecture

Lasso should communicate with the IDE through a defined integration interface.

Potential components:
- Browser integration or browser extension.
- Local development server connection.
- Element selection and inspection.
- DOM metadata extraction.
- Source mapping.
- IDE communication layer.
- AI-assisted source modification.

The integration must prioritize localhost security, origin validation, and explicit authorization before modifying source files.

---

# 6. User Experience

The interface should feel like a native development environment, not a website embedded inside an editor.

Primary interface areas:

- Activity bar.
- File explorer.
- Main editor.
- Integrated AI assistant.
- Terminal panel.
- Agent task interface.
- Model selector.
- Lasso visual editing controls.

The interface should support both traditional coding and AI-assisted workflows without forcing developers to use AI for everything.

Design direction:
- Modern and minimal.
- Inspired by the Meta/LLaMa visual ecosystem without copying Meta's trademarks.
- Clean typography.
- Subtle blue and purple accents.
- Dark and light themes.
- Minimal visual distractions.

---

# 7. Security and Privacy

Security must be part of the architecture from the beginning.

Requirements:
- API keys stored securely.
- No automatic upload of entire codebases.
- Explicit permission for potentially destructive operations.
- Sandboxed or restricted agent execution where practical.
- Clear disclosure of which model provider receives project context.
- Configurable local-only inference.
- Safe handling of browser and Lasso connections.
- No collection of source code or telemetry without appropriate disclosure and consent.

---

# 8. Development Roadmap

## Phase 1 — Foundation

- Fork Code - OSS.
- Establish LLaMa Code branding.
- Build and package the desktop application.
- Preserve core VS Code functionality.
- Establish the extension and distribution strategy.

## Phase 2 — LLaMa Integration

- Build the model gateway.
- Integrate Meta LLaMa models.
- Implement provider configuration.
- Add local model support.
- Implement AI chat.
- Add contextual code assistance.

## Phase 3 — Agentic Development

- Build the agent runtime.
- Implement file tools.
- Implement terminal tools.
- Add multi-step task execution.
- Implement approval and permission controls.
- Add code review and change summaries.

## Phase 4 — Lasso Integration

- Integrate Lasso into the IDE.
- Implement running application connections.
- Add visual element selection.
- Implement source-code mapping.
- Enable AI-powered visual modifications.
- Add live preview workflows.

## Phase 5 — Intelligence and Optimization

- Implement project indexing.
- Improve context retrieval.
- Add semantic code search.
- Optimize inline completions.
- Improve agent reliability and performance.

## Phase 6 — Open Source Release

- Publish source code.
- Publish contribution guidelines.
- Document the architecture.
- Provide installation instructions.
- Establish release and update infrastructure.
- Build an open-source developer community.

---

# 9. MVP Acceptance Criteria

The first public MVP should satisfy the following:

- [ ] LLaMa Code runs as an independent desktop application.
- [ ] Core VS Code editing capabilities work.
- [ ] Meta LLaMa models can be configured and used.
- [ ] At least one additional AI provider is supported.
- [ ] Developers can chat with project context.
- [ ] AI can create and modify source files.
- [ ] An agent can execute multi-step coding tasks.
- [ ] Developers can review and approve changes.
- [ ] Integrated terminal works.
- [ ] Lasso can connect to a running application.
- [ ] Developers can select an application element and request an AI-powered modification.
- [ ] The application can be built and distributed independently.

---

# 10. Long-Term Direction

LLaMa Code should evolve beyond a traditional AI code editor.

Potential future capabilities:
- Multi-agent development workflows.
- Specialized coding agents.
- AI-powered project planning.
- Automated testing and debugging.
- Visual application generation.
- Integrated deployment workflows.
- Team collaboration.
- Model fine-tuning and customization.
- Advanced local AI development environments.

The long-term ambition is to create an open-source AI-native development platform where developers can plan, build, inspect, debug, and ship software within one environment.

**LLaMa Code: Build with LLaMa. Build with intelligence.**
