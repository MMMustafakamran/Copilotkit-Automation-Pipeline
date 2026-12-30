# Ports

Generated from `registry.json` (`python 2-shared/qa-kit/registry.py gen`). Do not edit.

Never 3000 / 8000 (QA-RULES §4). A new repo takes a free block and is added to the registry first.

| Repo | Port | Role |
|---|---|---|
| copilotkit-openai-agents-python-angular (`openai-agents-python/angular`) | 4290 | frontend (ng serve) |
|  | 4291 | ng serve for frontend-headless/ (Headless UI page only) |
|  | 8290 | Copilot Runtime (frontend/server.ts), /threads mount |
|  | 8291 | agent server (backend/agent_server.py), one AG-UI endpoint per agent |
| copilotkit-openai-agents-python-vue (`openai-agents-python/vue`) | 5130 | frontend (Vite) |
|  | 8130 | runtime (my-copilot-app/server.openai.ts, one runtime per path prefix) |
|  | 8131 | agent for the guide pages (backend/main.py) |
|  | 8132 | page agents: chat (backend/pages_chat.py) |
|  | 8134 | page agents: generative UI (backend/genui/app.py) |
|  | 8135 | the Vue quickstart's own server.ts (quickstart route only) |
|  | 8136 | page agents: shared state, HITL, sub-agents (backend/interact/app.py) |
| copilotkit-openai-agents-python-react (`openai-agents-python/react`) | 3090 | frontend (Next.js; Copilot Runtime at /api/copilotkit) |
|  | 8091 | quickstart agent (backend/main.py) |
|  | 8092 | page agents group A: chat, look and feel, threads, frontend tools |
|  | 8093 | page agents group B: generative UI |
|  | 8094 | page agents group C: shared state, HITL, WebMCP, sub-agents |
| OpenAI-Agents-Python-React-Native (`openai-agents-python/react-native`) | 8300 | Metro (React Native dev server); the debug app reaches it at 10.0.2.2:8300 |
|  | 8301 | quickstart Copilot Runtime (MyCopilotApp/server.ts, built-in agent) |
|  | 8302 | page runtimes (MyCopilotApp/runtime/pages-server.ts), one per guide page with a Python agent |
|  | 8303 | Python agent server (backend/agent_server.py) |
|  | 8309 | device mirror (autorecorder/actions/android-mirror.ts, started by the recorder): the emulator screen as the demo window |
| copilotkit-langgraph-python-react-native (`langgraph-python/react-native`) | 8310 | Metro (React Native dev server); the debug app reaches it at 10.0.2.2:8310 |
|  | 8311 | quickstart Copilot Runtime (MyCopilotApp/server.ts) |
|  | 8312 | page runtimes (MyCopilotApp/runtime/pages-server.ts), one per guide page with a Python agent |
|  | 8313 | Python agent server (backend/agent_server.py) |
|  | 8319 | device mirror (autorecorder/actions/android-mirror.ts, started by the recorder): the emulator screen as the demo window |
| copilotkit-langgraph-python-vue (`langgraph-python/vue`) | 5300 | frontend (Vite) |
|  | 8370 | runtime (my-copilot-app/server.openai.ts, one runtime per path prefix) |
|  | 8372 | page agents: chat (backend/a, langgraph dev) |
|  | 8374 | page agents: generative UI (backend/b, langgraph dev) |
|  | 8375 | the Vue quickstart's own server.ts (quickstart route only) |
|  | 8376 | page agents: shared state, HITL, sub-agents and the guide agent for pages with no agent (backend/c, langgraph dev) |
| copilotkit-langgraph-python-angular-qa (`langgraph-python/angular`) | 4410 | frontend (ng serve) |
|  | 4411 | ng serve for frontend-headless/ (Headless UI page only) |
|  | 8380 | Copilot Runtime (frontend/server.ts), /threads mount |
|  | 8381 | quickstart agent (backend/main.py, the React LangGraph quickstart's FastAPI main.py) |
|  | 8382 | Sub-agents graph (backend/c, langgraph dev) |
| copilotkit-deepagents-python-react-native (`deepagents/react-native`) | 8320 | Metro (React Native dev server); the debug app reaches it at 10.0.2.2:8320 |
|  | 8321 | quickstart Copilot Runtime (MyCopilotApp/server.ts) |
|  | 8322 | page runtimes (MyCopilotApp/runtime/pages-server.ts, LangGraphAgent), one per guide page with an agent |
|  | 8323 | Deep Agents server (`langgraph dev`, backend/langgraph.json), one graph per agent |
|  | 8329 | device mirror (autorecorder/actions/android-mirror.ts, started by the recorder): the emulator screen as the demo window |
| copilotkit-langgraph-python-react (`langgraph-python/react`) | 3150 | frontend (Next.js; Copilot Runtime at /api/copilotkit) |
|  | 8151 | quickstart agent (backend/main.py, FastAPI tab) |
|  | 8152 | page agents group A (backend/a, langgraph dev; also the quickstart LangSmith-tab sample_agent) |
|  | 8153 | page agents group B (backend/b, langgraph dev) |
|  | 8154 | page agents group C (backend/c, langgraph dev) |
| copilotkit-langgraph-typescript-react (`langgraph-typescript/react`) | 3160 | frontend (Next.js; Copilot Runtime at /api/copilotkit) |
|  | 8161 | quickstart agent (agent/, LangGraph CLI) |
|  | 8162 | page agents group A (agent/group-a, LangGraph CLI) |
|  | 8163 | page agents group B (agent/group-b, LangGraph CLI) |
|  | 8164 | page agents group C (agent/group-c, LangGraph CLI) |
| copilotkit-ag2-react (`ag2/react`) | 3170 | frontend (Next.js; Copilot Runtime at /api/copilotkit) |
|  | 8171 | quickstart agent |
|  | 8172 | page agents group A |
|  | 8173 | page agents group B |
|  | 8174 | page agents group C |
| copilotkit-agno-react (`agno/react`) | 3180 | frontend (Next.js; Copilot Runtime at /api/copilotkit) |
|  | 8181 | quickstart agent (backend/main.py) |
|  | 8182 | page agents group A: chat, look and feel, threads, frontend tools |
|  | 8183 | page agents group B: generative UI |
|  | 8184 | page agents group C: shared state, HITL, WebMCP, sub-agents |
| Google-ADK-React (`google-adk/react`) | 3190 | frontend (Next.js; Copilot Runtime at /api/copilotkit) |
|  | 8191 | quickstart agent (backend/main.py) |
|  | 8192 | page agents group A: chat, look and feel, threads, frontend tools |
|  | 8193 | page agents group B: generative UI |
|  | 8194 | page agents group C: shared state, HITL, WebMCP, sub-agents |
| copilotkit-ag2-angular (`ag2/angular`) | 4310 | frontend (ng serve) |
|  | 4311 | ng serve for frontend-headless/ (Headless UI page only) |
|  | 4312 | ng serve for frontend-genui/ (Components and surfaces pages) |
|  | 8410 | Copilot Runtime (frontend/server.ts), /threads mount |
|  | 8411 | agent server (backend/agent_server.py, AG2) |
|  | 8412 | frontend-genui/ag2-server.ts (HttpAgent on the AG2 agent) for the Components and surfaces pages |
| copilotkit-agno-angular (`agno/angular`) | 4320 | frontend (ng serve) |
|  | 4321 | ng serve for frontend-headless/ (Headless UI page only) |
|  | 4322 | ng serve for frontend-genui/ (Components and surfaces pages) |
|  | 8420 | Copilot Runtime (frontend/server.ts), /threads mount |
|  | 8421 | agent server (backend/agent_server.py, Agno) |
|  | 8422 | frontend-genui/agno-server.ts (HttpAgent on the Agno agent) for the Components and surfaces pages |
| Google-ADK-Vue (`google-adk/vue`) | 5150 | frontend (Vite) |
|  | 8500 | runtime (my-copilot-app/server.runtime.ts, one runtime per path prefix) |
|  | 8501 | ADK quickstart agent (backend/main.py) |
|  | 8502 | page agents: frontend tools (backend/pages_tools.py) |
|  | 8504 | page agents: generative UI (backend/pages_genui.py) |
|  | 8505 | the Vue quickstart's own server.ts (BuiltInAgent; doc 8200), quickstart route only |
|  | 8506 | page agents: shared state, HITL, agent capabilities (backend/pages_interact.py) |
| Google-ADK-Angular (`google-adk/angular`) | 4760 | frontend (ng serve) |
|  | 4761 | ng serve for frontend-headless/ (Headless UI page only, if needed) |
|  | 8760 | Copilot Runtime (frontend/server.ts), /threads mount |
|  | 8761 | ADK agent server (backend/, Python), one AG-UI endpoint per agent |
| Google-ADK-React-Native (`google-adk/react-native`) | 8770 | Metro (React Native dev server); the debug app reaches it at 10.0.2.2:8770 |
|  | 8771 | quickstart Copilot Runtime (MyCopilotApp/server.ts) |
|  | 8772 | page runtimes (MyCopilotApp/runtime/pages-server.ts), one per guide page with an ADK agent |
|  | 8773 | ADK agent server (backend/, Python) |
|  | 8779 | device mirror (autorecorder/actions/android-mirror.ts, started by the recorder): the emulator screen as the demo window |
| Google-ADK-JS-Angular (`google-adk-js/angular`) | 4660 | frontend (ng serve) |
|  | 4661 | ng serve for frontend-headless/ (Headless UI page only, if needed) |
|  | 8660 | Copilot Runtime with the in-process ADK JS agent (frontend/server.ts; doc port 8200 overridden by PORT) |
| copilotkit-langgraph-typescript-vue (`langgraph-typescript/vue`) | 5160 | frontend (Vite) |
|  | 8510 | runtime (my-copilot-app/server.langgraph.ts, one CopilotRuntime per path prefix, LangGraphAgents) |
|  | 8511 | quickstart agent (agent/, LangGraph CLI, graph sample_agent) |
|  | 8512 | page agents group A (agent/group-a, LangGraph CLI: frontend tools, agent config) |
|  | 8513 | page agents group B (agent/group-b, LangGraph CLI: generative UI, shared state) |
|  | 8514 | page agents group C (agent/group-c, LangGraph CLI: HITL, WebMCP, sub-agents, LangGraph pages) |
|  | 8515 | the Vue quickstart's own server.ts (BuiltInAgent, quickstart route only) |
| copilotkit-langgraph-typescript-angular-qa (`langgraph-typescript/angular`) | 4440 | frontend (ng serve) |
|  | 4441 | ng serve for frontend-headless/ (Headless UI page only) |
|  | 8440 | Copilot Runtime (frontend/server.ts), /threads mount, LangGraphAgents |
|  | 8441 | quickstart agent (agent/, LangGraph CLI, graph sample_agent) |
|  | 8442 | page agents (agent/group-c, LangGraph CLI: frontend tools for the guide pages, sub-agents) |
| copilotkit-mastra-react (`mastra/react`) | 3210 | frontend (Next.js; guide pages' Mastra agents embedded via getLocalAgents; Copilot Runtimes at /api/copilotkit*, quickstart at /api/copilotkit-quickstart) |
|  | 8211 | quickstart agent (backend/, the doc's Mastra project, `PORT=8211 npx mastra dev`) |
| copilotkit-pydantic-ai-react (`pydantic-ai/react`) | 3220 | frontend (Next.js; Copilot Runtime at /api/copilotkit) |
|  | 8221 | quickstart agent (backend/main.py) |
|  | 8222 | page agents group A: chat, look and feel, threads, frontend tools |
|  | 8223 | page agents group B: generative UI |
|  | 8224 | page agents group C: shared state, HITL, WebMCP, sub-agents |
| copilotkit-antigravity-react (`antigravity/react`) | 3230 | frontend (Next.js; Copilot Runtime at /api/copilotkit*) |
|  | 8231 | quickstart agent (backend/main.py) |
|  | 8232 | Shared State agent (backend/shared_state_main.py; also Render agent state) |
|  | 8233 | Sub-agents supervisor (backend/subagents_main.py) |
|  | 8234 | Tool Call Rendering agent (backend/tool_rendering_main.py) |
|  | 8235 | A2UI / JSON Render / Hashbrown / Open Generative UI agents (backend/r5_main.py) |
|  | 8236 | Components as Tools, Agent Read-Only Context, Reasoning agents (backend/r6_main.py) |
| copilotkit-antigravity-vue (`antigravity/vue`) | 5170 | frontend (Vite) |
|  | 8530 | runtime my-copilot-app/server.antigravity.ts (quickstart, frontend tools, governed actions, webmcp) |
|  | 8531 | quickstart Antigravity agent (backend/main.py), also the chat pages |
|  | 8532 | genui pages agent (backend/genui_main.py: /tool-rendering, /default) |
|  | 8533 | shared-state pages agent (backend/shared_state_main.py) |
|  | 8534 | interact pages agent (backend/interact_main.py: /hitl, /interrupt, /subagents) |
|  | 8535 | chat runtime (my-copilot-app/server.chat.ts) |
|  | 8536 | genui runtime (my-copilot-app/server.genui.ts: /api, /tools, /mcp) |
|  | 8537 | shared-state runtime (my-copilot-app/server.state.ts) |
|  | 8538 | interact runtime (my-copilot-app/server.interact.ts, /<page>/api/copilotkit) |
|  | 8539 | threads runtime with CopilotKit Intelligence (my-copilot-app/server.threads.ts) |
| copilotkit-antigravity-angular (`antigravity/angular`) | 4330 | frontend (ng serve) |
|  | 4331 | ng serve for frontend-headless/ (Headless UI page only) |
|  | 8430 | Copilot Runtime (frontend/server.ts): /api/copilotkit plus /threads, /mcp, /voice, /auth mounts |
|  | 8431 | agent server (backend/agent_server.py, create_antigravity_app): /default, /interrupt, /subagents, /health |
| copilotkit-antigravity-react-native (`antigravity/react-native`) | 8330 | Metro (React Native dev server); the debug app reaches it at 10.0.2.2:8300 |
|  | 8331 | quickstart Copilot Runtime (MyCopilotApp/server.ts, built-in agent) |
|  | 8332 | page runtimes (MyCopilotApp/runtime/pages-server.ts), one per guide page with a Python agent |
|  | 8333 | Python agent server (backend/agent_server.py) |
|  | 8339 | device mirror (autorecorder/actions/android-mirror.ts, started by the recorder): the emulator screen as the demo window |
| copilotkit-llamaindex-angular (`llamaindex/angular`) | 4400 | frontend (ng serve; doc: 4200) |
|  | 4401 | ng serve for frontend-headless/ (Headless UI page only) |
|  | 8780 | Copilot Runtime (frontend/server.ts; doc: 8200), /threads mount |
|  | 8781 | LlamaIndex agent server (backend/agent_server.py; doc: 8000): /default (quickstart main.py), /state-io, /subagents |
| copilotkit-llamaindex-react (`llamaindex/react`) | 3440 | frontend (Next.js; Copilot Runtime at /api/copilotkit) |
|  | 8790 | quickstart agent (backend/main.py; doc: 8000) |
|  | 8791 | showcase agent server (backend/showcase: Code-tab agents; frontend AGENT_URL) |
|  | 8792 | page agents from the guide pages' own snippets (backend/pages: /frontend-tools, /state-io, /shared-state, /tool-rendering) |
| copilotkit-llamaindex-vue (`llamaindex/vue`) | 5660 | frontend (Vite; doc: 5173) |
|  | 8665 | the Vue quickstart's own server.ts (quickstart route only; doc: 8200) |
|  | 8820 | runtime (my-copilot-app/server.llamaindex.ts; doc: 8200), one runtime per path prefix |
|  | 8821 | LlamaIndex agent server (backend/agent_server.py; doc: 8000): /default (quickstart main.py), /tool-rendering, /hitl, /state-io, /shared-state, /subagents, each `/run` |
| copilotkit-deepagents-python-react (`deepagents/react`) | 3240 | frontend (Next.js; Copilot Runtime at /api/copilotkit) |
|  | 8241 | quickstart agent (backend/main.py, FastAPI tab) |
|  | 8242 | page agents group A (backend/a, langgraph dev; also the quickstart Deep Agent tab's sample_agent) |
|  | 8243 | page agents group B (backend/b, langgraph dev): generative UI |
|  | 8244 | page agents group C (backend/c, langgraph dev): shared state, human-in-the-loop |
| copilotkit-claude-sdk-python-react-native (`claude-sdk-python/react-native`) | 8340 | Metro (React Native dev server); the debug app reaches it at 10.0.2.2:8340 |
|  | 8341 | quickstart Copilot Runtime (MyCopilotApp/server.ts, built-in agent) |
|  | 8342 | page runtimes (MyCopilotApp/runtime/pages-server.ts), one per guide page, each with its Claude agent |
|  | 8343 | Python agent server (backend/agent_server.py), every guide page's Claude Agent SDK agent |
|  | 8349 | device mirror (autorecorder/actions/android-mirror.ts, started by the recorder): the emulator screen as the demo window |
| copilotkit-claude-sdk-typescript-react-native (`claude-sdk-typescript/react-native`) | 8350 | Metro (React Native dev server); the debug app reaches it at 10.0.2.2:8350 |
|  | 8351 | quickstart Copilot Runtime (MyCopilotApp/server.ts, built-in agent) |
|  | 8352 | page runtimes (MyCopilotApp/runtime/pages-server.ts), one per guide page with a Claude agent |
|  | 8353 | Claude Agent SDK agent server (agent/src/rn-server.ts, Node) |
|  | 8359 | device mirror (autorecorder/actions/android-mirror.ts, started by the recorder): the emulator screen as the demo window |
| copilotkit-agent-spec-react-native (`agent-spec/react-native`) | 8360 | Metro (React Native dev server); the debug app reaches it at 10.0.2.2:8360 |
|  | 8361 | quickstart Copilot Runtime (MyCopilotApp/server.ts, built-in agent) |
|  | 8362 | page runtimes (MyCopilotApp/runtime/pages-server.ts), one per guide page, each pointing at its Agent Spec agent |
|  | 8363 | Agent Spec agent server (backend/main.py): the LangGraph and WayFlow pages' backend/app.py and the page agents, one path per page |
|  | 8369 | device mirror (autorecorder/actions/android-mirror.ts, started by the recorder): the emulator screen as the demo window |
| copilotkit-built-in-agent-angular (`built-in-agent/angular`) | 4350 | frontend (ng serve) |
|  | 4351 | ng serve for frontend-headless/ (Headless UI page only) |
|  | 8450 | Copilot Runtime (frontend/server.ts): /api/copilotkit (Intelligence) and /api/copilotkit-builtin |
|  | 8451 | Express single-route sample runtime |
|  | 8452 | snippet runtime: Copilot Runtime — Setting up the runtime |
|  | 8453 | snippet runtime: Copilot Runtime — The default agent |
|  | 8454 | snippet runtime: Write your own AG-UI agent — Register it in the runtime |
|  | 8455 | snippet runtime: AgentRunner — Choosing a runner |
|  | 8456 | snippet runtime: AgentRunner — Bounding in-memory history |
|  | 8457 | snippet runtime: AgentRunner — SqliteAgentRunner |
|  | 8458 | snippet runtime: AgentRunner — onConcurrentRun: supersede |
|  | 8459 | snippet runtime: AgentRunner — MyRunner |
|  | 8460 | MCP server (mcp-server/server.ts), stand-in for the MCP Servers page's hosts |
| copilotkit-built-in-agent-react (`built-in-agent/react`) | 3360 | frontend (Next.js dev; every Copilot Runtime route at /api/copilotkit*) |
|  | 8471 | MCP reference server, Streamable HTTP (server-everything; doc/source 3001), stand-in for the MCP Servers page's hosts |
|  | 8472 | MCP reference server, SSE (server-everything; doc/source 3002) |
|  | 8473 | MCP Apps reference server (npm run mcp:apps; not used by the current doc, not started) |
| copilotkit-built-in-agent-vue (`built-in-agent/vue`) | 5180 | frontend (Vite; doc: 5173, via --port) |
|  | 8480 | Copilot Runtime (backend/server.ts; doc: 8200, via PORT): /api/copilotkit, -single, -supersede, -sqlite, local MCP stand-ins |
|  | 8481 | stand-in remote AG-UI agent (backend/harness/remote-agui-server.ts; doc: 8000), HttpAgent target |
| Strands-Typescript-Angular (`strands-typescript/angular`) | 4250 | frontend (ng serve) |
|  | 4251 | ng serve for frontend-headless/ (Headless UI page only) |
|  | 8250 | Copilot Runtime (frontend/server.ts), /threads mount |
|  | 8251 | Strands agent server (backend/main.ts, Node): / quickstart agent, /subagents |
| Strands-Typescript-Vue (`strands-typescript/vue`) | 5140 | frontend (Vite) |
|  | 8140 | runtime (my-copilot-app, one runtime per path prefix) |
|  | 8141 | agent for the quickstart and guide pages incl. chat pages (backend/main.ts, Node) |
|  | 8144 | page agents: generative UI |
|  | 8145 | the Vue quickstart's own server.ts (quickstart route only) |
|  | 8146 | page agents: shared state, HITL, sub-agents |
| Strands-Typscript-React (`strands-typescript/react`) | 3110 | frontend (Next.js; Copilot Runtime at /api/copilotkit) |
|  | 8111 | quickstart agent (backend/main.ts, Node) |
|  | 8112 | showcase agent server (backend/showcase: Code-tab agents; frontend AGENT_URL) |
|  | 8113 | page agents from the guide pages' own snippets (backend/pages) |
| Strands-Typescript-React-Native (`strands-typescript/react-native`) | 8390 | Metro (React Native dev server); the debug app reaches it at 10.0.2.2:8390 |
|  | 8391 | quickstart Copilot Runtime (MyCopilotApp/server.ts) |
|  | 8392 | page runtimes (MyCopilotApp/runtime/pages-server.ts), one per guide page with a Strands agent |
|  | 8393 | Strands agent server (backend/, Node) |
|  | 8399 | device mirror (autorecorder/actions/android-mirror.ts, started by the recorder): the emulator screen as the demo window |
| copilotkit-claude-sdk-typescript-react (`claude-sdk-typescript/react`) | 3370 | frontend (Next.js dev; every Copilot Runtime route at /api/copilotkit*) |
|  | 8490 | Claude Agent SDK agent server (backend/src/agent-server.ts, Express; doc 8000, AGENT_PORT) |
| copilotkit-claude-sdk-typescript-angular (`claude-sdk-typescript/angular`) | 4360 | frontend (ng serve) |
|  | 8540 | Copilot Runtime (frontend/server.ts): /api/copilotkit (Claude agent, Intelligence) and /api/copilotkit-builtin (Built-in Agent pages) |
|  | 8541 | Claude Agent SDK agent (backend/main.ts, Express, AG-UI over SSE) |
| copilotkit-claude-sdk-typescript-vue (`claude-sdk-typescript/vue`) | 5190 | frontend (Vite; doc: 5173, via --port / VITE_PORT); proxies /api and /harness to 8550, /agent to 8551 |
|  | 8550 | Copilot Runtime (backend/src/runtime-server.ts; doc: 8200, via PORT): /api/copilotkit and the per-page runtimes |
|  | 8551 | Claude Agent SDK agent server (backend/src/agent-server.ts; doc: 8000, via AGENT_PORT / AGENT_URL), one ClaudeAgentAdapter per agent id |
| copilotkit-claude-sdk-python-react (`claude-sdk-python/react`) | 3380 | frontend (Next.js dev; doc: 3000; every Copilot Runtime route at /api/copilotkit*) |
|  | 8560 | Claude Agent SDK agent server (backend/src/agent_server.py, FastAPI; doc: 8000, via AGENT_PORT / AGENT_URL) |
|  | 8561 | reserved: the doc's MCP server example (doc: 3101); no page runs it |
| copilotkit-claude-sdk-python-angular (`claude-sdk-python/angular`) | 4370 | frontend (ng serve) |
|  | 8570 | Copilot Runtime (frontend/server.ts): /api/copilotkit, default Claude agent plus every section's agents (frontend/runtime/agents/*.ts) |
|  | 8571 | Claude Agent SDK Python agent (backend/main.py, FastAPI/uvicorn, AG-UI over SSE; backend/agents/*.py auto-mounted) |
|  | 8572 | SQLite AgentRunner runtime (frontend/runtime/agents/backend.ts, BACKEND_SQLITE_PORT; Backend pages only) |
| copilotkit-claude-sdk-python-vue (`claude-sdk-python/vue`) | 5200 | frontend (Vite; source: 5273, via VITE_PORT / --port); proxies /api and /harness to 8580, /agent to 8581 |
|  | 8580 | Copilot Runtime (frontend/server.ts; source: 8300, via PORT): /api/copilotkit and the per-page runtimes |
|  | 8581 | Claude Agent SDK (Python) agent server (backend/src/agent_server.py; source: 8100, via AGENT_PORT / AGENT_URL), one ClaudeAgentAdapter per agent id |
| copilotkit-agent-spec-react (`agent-spec/react`) | 3390 | frontend (Next.js; Copilot Runtime at /api/copilotkit*) |
|  | 8590 | Agent Spec agent server (backend/main.py), one AG-UI path per page agent |
| copilotkit-agent-spec-vue (`agent-spec/vue`) | 5210 | frontend (Vite; doc: 5173) |
|  | 8600 | the Vue quickstart's own server.ts (BuiltInAgent, quickstart route; doc: 8200, via PORT) |
|  | 8601 | Agent Spec agent server (backend/main.py), one AG-UI path per page agent |
|  | 8602 | per-page Copilot Runtimes (my-copilot-app/server.pages.ts, /<page>/api/copilotkit) |
| copilotkit-agent-spec-angular (`agent-spec/angular`) | 4380 | frontend (ng serve; doc: 4200) |
|  | 8610 | Copilot Runtime (frontend/server.ts; doc: 8200), with the MCP Apps / Threads / Voice page runtimes under their own path |
|  | 8611 | Agent Spec agent server (backend/main.py), one AG-UI path per page agent |
| copilotkit-agno-vue (`agno/vue`) | 5220 | frontend (Vite; doc: 5173) |
|  | 8620 | runtime (my-copilot-app/server.agno.ts, one CopilotRuntime per path prefix; doc: 8200) |
|  | 8621 | Agno AgentOS (backend/agent_server.py): one AGUI interface per page agent at /<name>/agui |
|  | 8622 | the Vue quickstart's own server.ts (BuiltInAgent, quickstart route only; doc: 8200, via PORT) |
| copilotkit-ms-agent-python-react (`ms-agent-python/react`) | 3260 | frontend (Next.js; Copilot Runtime at /api/copilotkit and /api/copilotkit-pages) |
|  | 8261 | quickstart agent (backend/main.py) |
|  | 8262 | page agents group A: chat, look and feel, threads, frontend tools, readables |
|  | 8263 | page agents group B: generative UI |
|  | 8264 | page agents group C: shared state, HITL, interrupts, sub-agents |
| copilotkit-microsoft-agent-python-angular (`ms-agent-python/angular`) | 4800 | frontend (ng serve) |
|  | 4801 | ng serve for frontend-headless/ (Headless UI page only) |
|  | 4802 | ng serve for frontend-genui/ (Components and surfaces pages) |
|  | 8800 | Copilot Runtime (frontend/server.ts): /api/copilotkit plus /threads, /voice, /auth mounts |
|  | 8801 | agent server (backend/agent_server.py, Microsoft Agent Framework): /default, /subagents, /readables, /health |
|  | 8802 | Copilot Runtime for frontend-genui/ (frontend-genui/server.ts, runtime 1.91) |
| copilotkit-ms-agent-python-vue (`ms-agent-python/vue`) | 5270 | frontend (Vite) |
|  | 8270 | runtime (my-copilot-app/server.agents.ts, one CopilotRuntime per path prefix) |
|  | 8271 | quickstart agent (backend/main.py, Microsoft Agent Framework quickstart main.py) |
|  | 8272 | page agents (backend/pages.py): build with agents, shared state, HITL, readables, sub-agents and the failing pages' verbatim agents |
|  | 8275 | the Vue quickstart's own server.ts (BuiltInAgent, quickstart route only) |
| copilotkit-deepagents-angular (`deepagents/angular`) | 4390 | frontend (ng serve) |
|  | 4391 | ng serve for frontend-headless/ (Headless UI page only) |
|  | 4392 | ng serve for frontend-genui/ (Components and surfaces pages) |
|  | 8630 | Copilot Runtime (frontend/server.ts, LangGraphAgent), /threads mount |
|  | 8631 | Deep Agents server (`langgraph dev`, backend/langgraph.json), one graph per agent |
|  | 8632 | frontend-genui/server.ts, step 2 of the Components page (BuiltInAgent, verbatim; evidence for FINDINGS.md #5) |
|  | 8633 | frontend-genui/deepagents-server.ts (LangGraphAgent) for every Components and surfaces page (GENUI_GAP_FIX=1 turns on the recommended fix for FINDINGS.md #6) |
| copilotkit-deepagents-vue (`deepagents/vue`) | 5230 | frontend (Vite) |
|  | 8640 | Copilot Runtime (my-copilot-app/server.deepagents.ts, one runtime per path prefix) |
|  | 8641 | Deep Agents server (`langgraph dev`, backend/langgraph.json), one graph per agent |
|  | 8645 | the Vue quickstart's own server.ts (BuiltInAgent, quickstart route only) |
| copilotkit-ag2-vue (`ag2/vue`) | 5240 | frontend (Vite; doc: 5173) |
|  | 8650 | runtime (my-copilot-app/server.agents.ts, one CopilotRuntime per path prefix; doc: 8200) |
|  | 8651 | AG2 agent server (backend/agent_server.py): /default + each page's own agent.py at /<page>/chat |
|  | 8652 | the Vue quickstart's own server.ts (BuiltInAgent, quickstart route only; doc: 8200, via PORT) |
| copilotkit-google-adk-js-react (`google-adk-js/react`) | 3420 | frontend (Next.js); Copilot Runtime at /api/copilotkit, the ADK JS agents run inside it (@ag-ui/adk-js) |
| copilotkit-ms-agent-dotnet-react-v2 (`ms-agent-dotnet/react`) | 3400 | frontend (Next.js; Copilot Runtime at /api/copilotkit and /api/copilotkit-pages) |
|  | 8661 | quickstart agent (backend/AGUIServer, .NET, doc Program.cs) |
|  | 8662 | page agents group A (.NET): chat, look and feel, threads, frontend tools, readables |
|  | 8663 | page agents group B (.NET): generative UI |
|  | 8664 | page agents group C (.NET): shared state, HITL, interrupts, sub-agents |
| copilotkit-ms-agent-dotnet-vue (`ms-agent-dotnet/vue`) | 5280 | frontend (Vite) |
|  | 8680 | runtime (my-copilot-app/server.agents.ts, one CopilotRuntime per path prefix) |
|  | 8681 | quickstart agent (backend/AGUIServer, .NET: the main .NET quickstart's Program.cs) |
|  | 8682 | page agents (backend/PageAgents, .NET): build with agents, shared state, state rendering, tool rendering, HITL, readables, sub-agents |
|  | 8685 | the Vue quickstart's own server.ts (BuiltInAgent, quickstart route only) |
| copilotkit-ms-agent-dotnet-angular-v2 (`ms-agent-dotnet/angular`) | 4810 | frontend (ng serve) |
|  | 4811 | ng serve for frontend-headless/ (Headless UI page only) |
|  | 4812 | ng serve for frontend-genui/ (Components and surfaces pages) |
|  | 8810 | Copilot Runtime (frontend/server.ts): /api/copilotkit plus /threads, /voice, /auth mounts |
|  | 8811 | agent (backend/AGUIServer, .NET: the main .NET quickstart's Program.cs, mapped at /) |
|  | 8812 | Copilot Runtime for frontend-genui/ (frontend-genui/server.ts) |
|  | 8813 | page agents (backend/PageAgents, .NET): Sub-agents and Readables pages |
| copilotkit-ms-agent-harness-dotnet-react (`ms-agent-harness-dotnet/react`) | 3410 | frontend (Next.js; Copilot Runtime at /api/copilotkit and /api/copilotkit-pages) |
|  | 8691 | quickstart agent (backend/AGUIServer, .NET, doc Program.cs) |
|  | 8692 | page agents group A (backend/PageAgents, .NET Harness): chat, look and feel, threads, frontend tools, readables |
|  | 8693 | page agents group B (backend/PageAgents, .NET Harness): generative UI |
|  | 8694 | page agents group C (backend/PageAgents, .NET Harness): shared state, HITL, interrupts, sub-agents |
