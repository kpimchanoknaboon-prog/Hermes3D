/**
 * Translates the Hermes3D gateway protocol into hermes-agent's JSON-RPC 2.0 API.
 *
 * hermes-agent has no server that speaks the Hermes3D protocol — that protocol
 * came from OpenClaw. Rather than run a separate adapter process, this module
 * presents a virtual upstream to `gateway-proxy.js`: it exposes the small slice
 * of the `ws` WebSocket surface the proxy actually uses (`readyState`, `send`,
 * `close`, `terminate`, and the open/message/close/error events), so the proxy's
 * connect handling and lifecycle stay untouched.
 *
 * Hermes3D talks in agents and session keys; hermes-agent talks in runtime
 * session ids. A hermes-agent backend is a single agent, so the fleet is
 * synthesised as one entry and session keys are mapped onto runtime sessions
 * that are created or resumed on first use.
 */

const { EventEmitter } = require("node:events");
const { randomUUID } = require("node:crypto");

const { HermesAgentJsonRpcClient, redactUrl } = require("./jsonrpc-client");
const { createOfficeSpeechSubscriber } = require("./office-speech");
const { watchClientChats } = require("./client-chats");
const {
  KANBAN_TASK_ID_PREFIX,
  toHermes3dKanbanTaskRecord,
  toHermes3dKanbanTasks,
  toKanbanPatchBody,
  kanbanRequest,
} = require("./kanban");

/** Mirrors the numeric WebSocket readyState constants the proxy compares against. */
/**
 * Who is working, shared by every gateway connection in this server (AO,
 * 9 Dec 2026). hermes-agent sends a run's events only to the connection that
 * started it, so a job sent from another window (Claude's ao_team.cjs, a
 * script) never showed in the office: the bots stood idle while they worked.
 * Every bridge records its runs here, and each one tells its own client
 * "office.activity" {agentId, working} when an agent starts or stops.
 */
const officeWork = { runs: new Map(), bus: new EventEmitter() };
officeWork.bus.setMaxListeners(0);
const officeAgentWorking = (agentId) => [...officeWork.runs.values()].includes(agentId);
const officeRunStarted = (runId, agentId) => {
  const was = officeAgentWorking(agentId);
  officeWork.runs.set(runId, agentId);
  if (!was) officeWork.bus.emit("change", { agentId, working: true });
};
const officeRunEnded = (runId) => {
  const agentId = officeWork.runs.get(runId);
  if (agentId === undefined) return;
  officeWork.runs.delete(runId);
  if (!officeAgentWorking(agentId)) officeWork.bus.emit("change", { agentId, working: false });
};

// Every run from any window, work or talk (AO, 10 Dec 2026): a bot with a
// run but no tool yet is thinking over its reply ("office.thinking"), so the
// office stops it where it is instead of letting it roam.
const officeTalk = { runs: new Map(), bus: new EventEmitter() };
officeTalk.bus.setMaxListeners(0);
const officeAgentTalking = (agentId) => [...officeTalk.runs.values()].includes(agentId);
const officeTalkStarted = (runId, agentId) => {
  const was = officeAgentTalking(agentId);
  officeTalk.runs.set(runId, agentId);
  if (!was) officeTalk.bus.emit("change", { agentId, thinking: true });
};
const officeTalkEnded = (runId) => {
  const agentId = officeTalk.runs.get(runId);
  if (agentId === undefined) return;
  officeTalk.runs.delete(runId);
  if (!officeAgentTalking(agentId)) officeTalk.bus.emit("change", { agentId, thinking: false });
};

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 3;

const AGENT_ID = "hermes";
const AGENT_NAME = "Hermes";
const MAIN_KEY = "main";
const MAIN_SESSION_KEY = `agent:${AGENT_ID}:${MAIN_KEY}`;

/** hermes-agent's `session.create` / `session.resume` can be slow on a cold profile. */
const SESSION_RPC_TIMEOUT_MS = 60_000;

/**
 * The slice of the `ws` WebSocket surface `gateway-proxy.js` relies on.
 *
 * @typedef {import("node:events").EventEmitter & {
 *   readyState: number,
 *   send: (raw: string) => void,
 *   close: (code?: number, reason?: string) => void,
 *   terminate: () => void,
 * }} HermesAgentUpstream
 */

const resOk = (id, payload) => ({ type: "res", id, ok: true, payload: payload ?? {} });
const resErr = (id, code, message) => ({ type: "res", id, ok: false, error: { code, message } });

/** Names shown in the office only; the Hermes profiles (and Telegram) keep theirs. */
const OFFICE_DISPLAY_NAMES = { fixer: "dev", intake: "admin" };

const asString = (value, fallback = "") =>
  typeof value === "string" && value.trim() ? value.trim() : fallback;

const errorMessage = (err) => {
  if (!err) return "hermes-agent request failed";
  if (typeof err === "string") return err;
  return err.message || String(err);
};

/** hermes-agent history rows use `text`; Hermes3D expects `content`. */
const toHermes3dMessages = (messages) => {
  if (!Array.isArray(messages)) return [];
  return messages
    .filter((m) => m && (m.role === "user" || m.role === "assistant"))
    .map((m) => ({
      role: m.role,
      content: typeof m.text === "string" ? m.text : String(m.content ?? ""),
    }));
};

const parseTimestampMs = (value) => {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? undefined : parsed;
};

const DURATION_UNIT_MS = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/**
 * hermes-agent stores a schedule as one string; Hermes3D wants a tagged union.
 *
 * The string is a 5-field cron expression, a duration such as "30m", or an ISO
 * timestamp for a one-shot job.
 */
const toHermes3dSchedule = (raw) => {
  const value = asString(raw);
  if (!value) return { kind: "cron", expr: "" };

  const duration = /^every\s+(\d+)\s*([smhd])$/i.exec(value) || /^(\d+)\s*([smhd])$/i.exec(value);
  if (duration) {
    const unit = DURATION_UNIT_MS[duration[2].toLowerCase()];
    if (unit) return { kind: "every", everyMs: Number(duration[1]) * unit };
  }

  if (value.split(/\s+/).length === 5) return { kind: "cron", expr: value };

  const at = parseTimestampMs(value);
  if (at !== undefined) return { kind: "at", at: value };

  return { kind: "cron", expr: value };
};

const CRON_STATUSES = new Set(["ok", "error", "skipped"]);

/**
 * Translate hermes-agent cron rows into Hermes3D's `CronJobSummary`.
 *
 * The two shapes disagree on nearly every field: hermes-agent uses `job_id`, a
 * schedule string, `prompt_preview`, ISO timestamps, and a `state` *string*,
 * while Hermes3D expects `id`, a schedule object, a `payload` object, epoch
 * milliseconds, and a `state` object. Forwarding the raw rows crashes the
 * office task board, which reads `job.payload.kind` unguarded.
 */
const toHermes3dCronJobs = (jobs, agentId = AGENT_ID) => {
  if (!Array.isArray(jobs)) return [];
  return jobs
    .filter((job) => job && typeof job === "object")
    .map((job) => {
      const nextRunAtMs = parseTimestampMs(job.next_run_at);
      const lastRunAtMs = parseTimestampMs(job.last_run_at);
      const lastStatus = asString(job.last_status).toLowerCase();
      const lastError = asString(job.last_fire_error) || asString(job.last_delivery_error);
      const message =
        asString(job.prompt_preview) || asString(job.name) || "Scheduled job";

      return {
        id: asString(job.job_id) || asString(job.id),
        name: asString(job.name) || asString(job.job_id) || "Scheduled job",
        agentId,
        description: asString(job.prompt_preview) || undefined,
        enabled: job.enabled !== false,
        updatedAtMs: lastRunAtMs ?? nextRunAtMs ?? Date.now(),
        schedule: toHermes3dSchedule(job.schedule),
        sessionTarget: "isolated",
        wakeMode: "next-heartbeat",
        payload: { kind: "agentTurn", message },
        state: {
          ...(nextRunAtMs !== undefined ? { nextRunAtMs } : {}),
          ...(lastRunAtMs !== undefined ? { lastRunAtMs } : {}),
          ...(asString(job.state).toLowerCase() === "running"
            ? { runningAtMs: Date.now() }
            : {}),
          ...(CRON_STATUSES.has(lastStatus) ? { lastStatus } : {}),
          ...(lastError ? { lastError } : {}),
        },
        delivery: { mode: asString(job.deliver) && job.deliver !== "none" ? "announce" : "none" },
      };
    })
    .filter((job) => job.id);
};

/** Used when the backend predates `profiles.list` or the call fails. */
const fallbackAgent = () => ({
  id: AGENT_ID,
  name: AGENT_NAME,
  workspace: "",
  identity: { name: AGENT_NAME, emoji: "🤖" },
  role: "",
  profile: "",
});

/** Title-case a profile directory name for display ("allan" -> "Allan"). */
const toDisplayName = (name) =>
  name ? name.charAt(0).toUpperCase() + name.slice(1) : "";

/**
 * Turn hermes-agent's profile list into Hermes3D agents.
 *
 * A profile is the backend's unit of identity — its own model, skills, memory
 * and sessions — which is exactly what Hermes3D calls an agent. Collapsing them
 * into one entry hides the operator's whole fleet, so each profile gets a desk.
 *
 * The `profile` field is what routes sessions back; the default profile carries
 * an empty string because omitting `profile` means "launch profile" upstream.
 */
const toHermes3dAgents = (profiles) => {
  if (!Array.isArray(profiles)) return [];
  const agents = profiles
    .filter((p) => p && typeof p === "object" && asString(p.name))
    .map((p) => {
      const name = asString(p.name);
      const isDefault = p.is_default === true;
      // Office-only names (AO, 3 Dec 2026): Telegram keeps the profile's own.
      const display =
        OFFICE_DISPLAY_NAMES[name] || asString(p.display_name) || toDisplayName(name);
      // The long profile descriptions read as a role ("Allan — technical
      // planner…"); keep the part after the dash so the desk label stays short.
      const description = asString(p.description);
      const role = description.includes("—")
        ? description.split("—").slice(1).join("—").trim()
        : description;
      return {
        id: name,
        name: display,
        workspace: asString(p.path),
        identity: { name: display, emoji: isDefault ? "🤖" : "🧑‍💻" },
        role,
        model: asString(p.model),
        isDefault,
        profile: isDefault ? "" : name,
      };
    });
  return agents;
};

const resolveDefaultAgentId = (agents) => {
  const explicit = agents.find((a) => a.isDefault);
  return explicit?.id ?? agents[0]?.id ?? AGENT_ID;
};


// Kanban back-off: after a failed board request, skip the board for a while.
const KANBAN_RETRY_MS = 5 * 60 * 1000;
let kanbanRetryAt = 0;

function createHermesAgentUpstream(options) {
  const {
    url,
    token,
    handshakeTimeoutMs,
    log = () => {},
    logError = () => {},
  } = options || {};

  const upstream = /** @type {HermesAgentUpstream} */ (new EventEmitter());
  upstream.readyState = CONNECTING;

  let client;
  try {
    client = new HermesAgentJsonRpcClient({ url, token, handshakeTimeoutMs, log });
  } catch (err) {
    // Defer so the caller can attach listeners before the failure lands.
    setImmediate(() => upstream.emit("error", err));
    upstream.readyState = CLOSED;
    upstream.send = () => {};
    upstream.close = () => {};
    upstream.terminate = () => {};
    return upstream;
  }

  /** sessionKey -> { runtimeId, storedId, title } */
  const sessions = new Map();
  /** runtime session id -> sessionKey */
  const sessionKeyByRuntimeId = new Map();
  /**
   * Hermes3D agents, one per hermes-agent profile.
   *
   * Profiles are the backend's fleet: each is a fully isolated instance with
   * its own model, skills, memory, and session store. Resolved once at connect
   * because the set only changes when the operator creates or deletes one.
   */
  let agentRoster = [fallbackAgent()];
  let defaultAgentId = AGENT_ID;
  /** Optional feed of turns driven from other clients; see ./office-speech.js. */
  let officeSpeech = null;
  /** runId -> { sessionKey, runtimeId, buffer, aborted }; also told to officeWork. */
  const activeRuns = new (class extends Map {
    set(runId, run) {
      // Not work yet: a chat reply is thinking, not work. The run counts as
      // work from its first tool (tool.start below) (AO, 10 Dec 2026).
      super.set(runId, run);
      officeTalkStarted(runId, parseSessionKey(run?.sessionKey).agentId);
      return this;
    }
    delete(runId) {
      officeRunEnded(runId);
      officeTalkEnded(runId);
      return super.delete(runId);
    }
  })();
  const onOfficeWork = (change) => emitEvent("office.activity", change);
  officeWork.bus.on("change", onOfficeWork);
  const onOfficeTalk = (change) => emitEvent("office.thinking", change);
  officeTalk.bus.on("change", onOfficeTalk);
  // Customers waiting for AO's reply in Telegram (Q_AObot), polled read-only.
  let stopClientChats = null;
  const leaveOfficeWork = () => {
    officeWork.bus.off("change", onOfficeWork);
    officeTalk.bus.off("change", onOfficeTalk);
    stopClientChats?.();
    stopClientChats = null;
    for (const runId of activeRuns.keys()) {
      officeRunEnded(runId);
      officeTalkEnded(runId);
    }
  };
  // Office signals: tokens per reply, and helpers (subagents) at work.
  const usageTotalBySession = new Map();
  const turnStartTotalBySession = new Map();
  const helpersBySession = new Map();
  const syncDelegationsBySession = new Map();
  /** sessionKey -> runId, so session-scoped events find their run. */
  const runBySessionKey = new Map();

  let seq = 0;
  let closed = false;

  const emitFrame = (frame) => {
    if (closed) return;
    upstream.emit("message", JSON.stringify(frame));
  };

  const emitEvent = (event, payload) => {
    emitFrame({ type: "event", event, seq: seq++, payload });
  };

  const emitChat = (runId, sessionKey, state, extra) => {
    emitEvent("chat", { runId, sessionKey, state, ...extra });
  };

  // --- session mapping ------------------------------------------------------

  const rememberSession = (sessionKey, result) => {
    const runtimeId = asString(result?.session_id);
    if (!runtimeId) throw new Error("hermes-agent did not return a session id.");
    const entry = {
      runtimeId,
      storedId: asString(result?.stored_session_id) || asString(result?.session_key),
      title: asString(result?.info?.title) || asString(result?.title),
    };
    sessions.set(sessionKey, entry);
    sessionKeyByRuntimeId.set(runtimeId, sessionKey);
    return entry;
  };

  /**
   * Split `agent:<agentId>:<tail>` into the agent and the stored session id.
   */
  const parseSessionKey = (sessionKey) => {
    const parts = String(sessionKey ?? "").split(":");
    if (parts[0] !== "agent" || parts.length < 3) {
      return { agentId: defaultAgentId, tail: "" };
    }
    return { agentId: parts[1] || defaultAgentId, tail: parts.slice(2).join(":") };
  };

  /**
   * The `profile` value to send upstream for an agent.
   *
   * Empty means "the launch profile", which is what hermes-agent expects for
   * the default; naming it explicitly is unnecessary and, for a backend with no
   * profiles at all, would be rejected.
   */
  const profileForAgent = (agentId) => {
    const agent = agentRoster.find((a) => a.id === agentId);
    return agent ? asString(agent.profile) : "";
  };

  /** Main session of whichever agent is default; the roster is known only at runtime. */
  const defaultMainKey = () => `agent:${defaultAgentId}:${MAIN_KEY}`;

  /**
   * Resolve the runtime session backing a Hermes3D session key, creating or
   * resuming one on hermes-agent the first time the key is used.
   *
   * The agent segment of the key selects the profile, so a prompt sent to
   * `agent:allan:main` runs with Allan's model, skills, and session store.
   */
  // Thinking effort for every office session (AO, 3 Dec 2026: "minimal").
  // hermes-agent takes it per session as config.set key "reasoning".
  const REASONING_EFFORT = (process.env.HERMES3D_REASONING_EFFORT || "minimal").trim();
  const applyEffort = async (entry) => {
    if (!REASONING_EFFORT) return entry;
    try {
      await client.request("config.set", {
        key: "reasoning",
        value: REASONING_EFFORT,
        session_id: entry.runtimeId,
      });
    } catch (err) {
      log(`[hermes-agent] reasoning effort "${REASONING_EFFORT}" not applied: ${errorMessage(err)}`);
    }
    return entry;
  };

  const ensureSession = async (sessionKey) => {
    const existing = sessions.get(sessionKey);
    if (existing?.runtimeId) return existing;
    return applyEffort(await openSession(sessionKey));
  };

  const openSession = async (sessionKey) => {

    const { agentId, tail } = parseSessionKey(sessionKey);
    const profile = profileForAgent(agentId);
    const scope = profile ? { profile } : {};

    // A key of the form `agent:<id>:<storedId>` refers to a stored hermes-agent
    // session; anything else starts a fresh one.
    if (tail && tail !== MAIN_KEY) {
      try {
        const resumed = await client.request(
          "session.resume",
          { session_id: tail, omit_messages: false, ...scope },
          SESSION_RPC_TIMEOUT_MS
        );
        return rememberSession(sessionKey, resumed);
      } catch (err) {
        log(`[hermes-agent] resume of "${tail}" failed, creating a new session: ${errorMessage(err)}`);
      }
    }

    const created = await client.request("session.create", scope, SESSION_RPC_TIMEOUT_MS);
    log(`[hermes-agent] session for "${sessionKey}" -> profile "${profile || "(default)"}"`);
    return rememberSession(sessionKey, created);
  };

  // --- upstream event fan-out ----------------------------------------------

  const emitHelpers = (sessionKey, forced) => {
    const count =
      forced ?? Math.max(helpersBySession.get(`live:${sessionKey}`) ?? 0, syncDelegationsBySession.get(sessionKey) ?? 0);
    if ((helpersBySession.get(sessionKey) ?? 0) === count) return;
    helpersBySession.set(sessionKey, count);
    emitEvent("office.helpers", { agentId: parseSessionKey(sessionKey).agentId, count: Math.min(count, 6) });
  };
  const noteUsage = (sessionKey, usage) => {
    if (!usage || typeof usage !== "object") return;
    const total = Number(usage.total);
    if (Number.isFinite(total) && total > 0) usageTotalBySession.set(sessionKey, total);
    const active = Number(usage.active_subagents);
    if (Number.isFinite(active)) {
      helpersBySession.set(`live:${sessionKey}`, Math.max(0, active));
      emitHelpers(sessionKey);
    }
  };

  // hermes-agent ≥0.23 asks for approvals as server→client requests ("approval"), not the old
  // `approval.request` event. Show the same office card; the answer goes back on the request id.
  const serverApprovals = new Map(); // card id -> { srqId, runtimeId }
  // A bot asking AO to pick (the clarify tool, AO 10 Dec 2026): shown in the chat as answer
  // buttons; the click goes back on the request id as {answers: {qid: text}}.
  const openClarifies = new Map(); // srq id -> office.clarify payload
  const clarifyPayload = (frame, params) => {
    const runtimeId = asString(params.session_id) || asString(params.sid);
    const sessionKey = sessionKeyByRuntimeId.get(runtimeId) || "";
    const questions = (Array.isArray(params.questions) ? params.questions : [])
      .map((q) => ({
        qid: asString(q?.qid),
        question: asString(q?.question),
        choices: (Array.isArray(q?.choices) ? q.choices : []).map((c) => asString(c)).filter(Boolean),
        multiSelect: Boolean(q?.multi_select),
      }))
      .filter((q) => q.qid);
    return {
      id: String(frame.id),
      ...(sessionKey ? { sessionKey, agentId: parseSessionKey(sessionKey).agentId } : {}),
      questions,
      createdAtMs: Date.now(),
    };
  };
  client.on("serverRequest", (frame) => {
    const params = frame.params && typeof frame.params === "object" ? frame.params : {};
    if (frame.method === "clarify") {
      const payload = clarifyPayload(frame, params);
      if (!payload.questions.length) {
        client.respond(frame.id, {});
        return;
      }
      openClarifies.set(payload.id, payload);
      log(`[hermes-agent] clarify ${payload.id} agent=${payload.agentId || "(none)"} questions=${payload.questions.length}`);
      emitEvent("office.clarify.requested", payload);
      return;
    }
    if (frame.method !== "approval" || (params.kind && params.kind !== "command")) {
      client.respondError(frame.id, -32601, `Hermes3D has no handler for "${frame.method}"`);
      return;
    }
    const runtimeId = asString(params.session_id) || asString(params.sid);
    const sessionKey = sessionKeyByRuntimeId.get(runtimeId) || "";
    const cardId = asString(params.request_id) || String(frame.id);
    serverApprovals.set(cardId, { srqId: frame.id, runtimeId });
    const description = asString(params.description);
    const command = asString(params.command);
    log(`[hermes-agent] approval card ${cardId} runtime=${runtimeId} sessionKey=${sessionKey || "(none)"}`);
    emitEvent("exec.approval.requested", {
      id: cardId,
      request: {
        command: description || command || "Approval requested",
        cwd: "",
        ...(sessionKey ? { sessionKey, agentId: parseSessionKey(sessionKey).agentId } : {}),
      },
      createdAtMs: Date.now(),
      expiresAtMs: Date.now() + 300_000,
    });
  });

  client.on("event", (type, runtimeSessionId, payload) => {
    if (type === "request.cancel" && payload?.method === "clarify") {
      const id = String(payload.id);
      if (openClarifies.delete(id)) emitEvent("office.clarify.resolved", { id, reason: asString(payload.reason) });
      return;
    }
    if (type === "request.cancel" && payload?.method === "approval") {
      for (const [cardId, entry] of serverApprovals) {
        if (entry.srqId === payload.id) {
          serverApprovals.delete(cardId);
          emitEvent("exec.approval.resolved", { id: cardId, decision: "deny", ts: Date.now() });
        }
      }
      return;
    }
    const sessionKey = sessionKeyByRuntimeId.get(runtimeSessionId);
    if (!sessionKey) return;
    const runId = runBySessionKey.get(sessionKey);
    const run = runId ? activeRuns.get(runId) : null;

    switch (type) {
      case "message.start":
        if (run) run.buffer = "";
        turnStartTotalBySession.set(sessionKey, usageTotalBySession.get(sessionKey) ?? 0);
        return;

      case "session.usage":
        noteUsage(sessionKey, payload?.usage);
        return;

      case "message.delta": {
        if (!run || run.aborted) return;
        const text = typeof payload?.text === "string" ? payload.text : "";
        if (!text) return;
        run.buffer += text;
        emitChat(runId, sessionKey, "delta", {
          message: { role: "assistant", content: run.buffer },
        });
        return;
      }

      case "message.complete": {
        noteUsage(sessionKey, payload?.usage);
        syncDelegationsBySession.delete(sessionKey);
        emitHelpers(sessionKey, 0);
        {
          const total = usageTotalBySession.get(sessionKey);
          const start = turnStartTotalBySession.get(sessionKey) ?? 0;
          if (typeof total === "number" && total > start) {
            emitEvent("office.usage", {
              agentId: parseSessionKey(sessionKey).agentId,
              tokens: total - start,
            });
          }
          turnStartTotalBySession.delete(sessionKey);
        }
        if (!run) return;
        const finalText =
          typeof payload?.text === "string" && payload.text ? payload.text : run.buffer;
        if (run.aborted) {
          emitChat(runId, sessionKey, "aborted", {});
        } else if (payload?.status === "error" || payload?.error) {
          emitChat(runId, sessionKey, "error", {
            errorMessage: asString(payload?.error, "hermes-agent reported an error"),
          });
        } else {
          emitChat(runId, sessionKey, "final", {
            stopReason: "end_turn",
            message: { role: "assistant", content: finalText },
          });
          emitEvent("presence", {
            sessions: {
              recent: [{ key: sessionKey, updatedAt: Date.now() }],
              byAgent: [
                {
                  agentId: parseSessionKey(sessionKey).agentId,
                  recent: [{ key: sessionKey, updatedAt: Date.now() }],
                },
              ],
            },
          });
        }
        activeRuns.delete(runId);
        runBySessionKey.delete(sessionKey);
        return;
      }

      case "tool.start":
        // Real work starts with the first tool: the office sends the bot to
        // its station only then (AO, 10 Dec 2026).
        if (run) officeRunStarted(runId, parseSessionKey(sessionKey).agentId);
        if (asString(payload?.name) === "delegate_task") {
          syncDelegationsBySession.set(sessionKey, (syncDelegationsBySession.get(sessionKey) ?? 0) + 1);
          emitHelpers(sessionKey);
        }
        if (!run) return;
        emitEvent("agent", {
          runId,
          sessionKey,
          stream: "tool",
          data: { phase: "start", name: asString(payload?.name), text: asString(payload?.context) },
        });
        return;

      case "tool.complete":
        if (asString(payload?.name) === "delegate_task") {
          syncDelegationsBySession.set(sessionKey, Math.max(0, (syncDelegationsBySession.get(sessionKey) ?? 1) - 1));
          emitHelpers(sessionKey);
        }
        if (!run) return;
        emitEvent("agent", {
          runId,
          sessionKey,
          stream: "tool",
          data: { phase: "complete", name: asString(payload?.name), text: asString(payload?.summary) },
        });
        return;

      // Office-only signals (AO, 3 Dec 2026): the agent's task checklist,
      // a heart when someone says "good bot", and warnings (credits, model).
      case "todo.updated": {
        const todos = Array.isArray(payload?.todos) ? payload.todos : [];
        emitEvent("office.todo", {
          agentId: parseSessionKey(sessionKey).agentId,
          todos: todos.slice(0, 12).map((item) => ({
            content: asString(item?.content).slice(0, 80),
            status: asString(item?.status, "pending"),
          })),
        });
        return;
      }

      case "reaction":
        emitEvent("office.reaction", {
          agentId: parseSessionKey(sessionKey).agentId,
          kind: asString(payload?.kind, "vibe"),
        });
        return;

      case "notification.show": {
        const level = asString(payload?.level, "info");
        if (level !== "warn" && level !== "warning" && level !== "error") return;
        emitEvent("office.notice", {
          agentId: parseSessionKey(sessionKey).agentId,
          text: asString(payload?.text).slice(0, 140),
          level,
          ttlMs: Number(payload?.ttl_ms) > 0 ? Math.min(Number(payload.ttl_ms), 20000) : 8000,
        });
        return;
      }

      case "reasoning.delta":
      case "thinking.delta":
        if (!run) return;
        emitEvent("agent", {
          runId,
          sessionKey,
          stream: "reasoning",
          data: { phase: "delta", text: typeof payload?.text === "string" ? payload.text : "" },
        });
        return;

      case "status.update":
        if (!run) return;
        emitEvent("agent", {
          runId,
          sessionKey,
          stream: "lifecycle",
          data: { phase: asString(payload?.kind, "status"), text: asString(payload?.text) },
        });
        return;

      case "approval.request":
        emitEvent("exec.approval.requested", {
          id: asString(payload?.request_id),
          request: { command: asString(payload?.command), cwd: asString(payload?.cwd) },
          createdAtMs: Date.now(),
          expiresAtMs: Date.now() + 120_000,
        });
        return;

      case "error":
        if (!run) return;
        emitChat(runId, sessionKey, "error", {
          errorMessage: asString(payload?.message, "hermes-agent reported an error"),
        });
        activeRuns.delete(runId);
        runBySessionKey.delete(sessionKey);
        return;

      default:
    }
  });

  // --- method dispatch ------------------------------------------------------

  /** Load the fleet once per connection; a backend without profiles keeps one agent. */
  const loadAgentRoster = async () => {
    try {
      const result = await client.request("profiles.list", {}, SESSION_RPC_TIMEOUT_MS);
      const mapped = toHermes3dAgents(result?.profiles);
      if (mapped.length > 0) {
        agentRoster = mapped;
        defaultAgentId = resolveDefaultAgentId(mapped);
        log(`[hermes-agent] ${mapped.length} profile(s) mapped to agents: ${mapped.map((a) => a.id).join(", ")}`);
        return;
      }
      log("[hermes-agent] profiles.list returned nothing; using a single agent");
    } catch (err) {
      log(`[hermes-agent] profiles.list unavailable (${errorMessage(err)}); using a single agent`);
    }
  };

  /**
   * Relay a turn published by the office bridge plugin.
   *
   * The plugin names the profile that spoke, and Hermes3D names each agent
   * after its profile, so the two line up directly. A turn from a profile this
   * connection does not know about is dropped rather than guessed at.
   */
  const handlePublishedTurn = (turn) => {
    const agent = agentRoster.find((a) => a.id === turn.profile);
    if (!agent) {
      log(`[office-speech] no agent for profile "${turn.profile}"; turn ignored`);
      return;
    }
    emitEvent("office.speech", {
      agentId: agent.id,
      name: agent.name,
      text: turn.text,
      atMs: turn.atMs,
      sessionId: turn.sessionId,
    });
  };

  const startOfficeSpeech = () => {
    if (officeSpeech) return;
    officeSpeech = createOfficeSpeechSubscriber({
      url,
      token,
      onTurn: handlePublishedTurn,
      log,
    });
  };

  const handleConnect = async (id) => {
    await loadAgentRoster();
    // Only worth subscribing once the roster exists to map turns onto.
    startOfficeSpeech();
    const agents = agentRoster.map((a) => ({
      agentId: a.id,
      name: a.name,
      isDefault: a.id === defaultAgentId,
    }));
    return resOk(id, {
      type: "hello-ok",
      protocol: 3,
      // The client trusts this over the configured type once connected, so
      // report what the backend actually is — hermes-agent capabilities
      // (native kanban, profile fleet) hang off this detection.
      adapterType: "hermes-agent",
      features: {
        methods: [
          "agents.list",
          "agents.files.get",
          "agents.files.set",
          "sessions.list",
          "sessions.preview",
          "sessions.patch",
          "sessions.reset",
          "chat.send",
          "chat.abort",
          "chat.history",
          "agent.wait",
          "status",
          "config.get",
          "config.set",
          "config.patch",
          "exec.approvals.get",
          "exec.approvals.set",
          "exec.approval.resolve",
          "office.clarify.list",
          "office.clarify.answer",
          "wake",
          "skills.status",
          "models.list",
          "tasks.list",
          "tasks.update",
          "cron.list",
        ],
        events: ["chat", "agent", "presence", "heartbeat", "cron"],
      },
      snapshot: {
        health: { agents, defaultAgentId },
        sessionDefaults: { mainKey: MAIN_KEY },
      },
      auth: { role: "operator", scopes: ["operator.admin", "operator.approvals"] },
      policy: { tickIntervalMs: 30_000 },
    });
  };

  const handleMethod = async (method, params, id) => {
    const p = params || {};

    switch (method) {
      case "agents.list":
        return resOk(id, {
          defaultId: defaultAgentId,
          mainKey: MAIN_KEY,
          agents: agentRoster.map(({ id: agentId, name, workspace, identity, role }) => ({
            id: agentId,
            name,
            workspace,
            identity,
            role,
          })),
        });

      case "agents.files.get":
        return resOk(id, { file: { missing: true } });

      case "agents.files.set":
        return resOk(id, {});

      case "config.get":
        return resOk(id, {
          config: { gateway: { reload: { mode: "hot" } } },
          hash: "hermes-agent",
          exists: true,
          path: "",
        });

      case "config.patch":
      case "config.set":
        return resOk(id, { hash: "hermes-agent" });

      case "sessions.list": {
        // Each profile keeps its own session store, so the stored rows have to
        // be read per agent; they're local SQLite reads, so fan out in parallel.
        const perAgent = await Promise.all(
          agentRoster.map(async (agent) => {
            const profile = asString(agent.profile);
            let stored = [];
            try {
              const result = await client.request("session.list", {
                limit: 20,
                ...(profile ? { profile } : {}),
              });
              stored = Array.isArray(result?.sessions) ? result.sessions : [];
            } catch (err) {
              log(`[hermes-agent] session.list for "${agent.id}" failed: ${errorMessage(err)}`);
            }
            return [
              {
                key: `agent:${agent.id}:${MAIN_KEY}`,
                agentId: agent.id,
                updatedAt: Date.now(),
                displayName: "Main",
                origin: { label: agent.name, provider: "hermes" },
                modelProvider: "hermes",
              },
              ...stored.map((s) => ({
                key: `agent:${agent.id}:${asString(s.id)}`,
                agentId: agent.id,
                updatedAt: typeof s.started_at === "number" ? s.started_at * 1000 : null,
                displayName: asString(s.title, "Session"),
                origin: { label: agent.name, provider: "hermes" },
                modelProvider: "hermes",
              })),
            ];
          })
        );
        return resOk(id, { sessions: perAgent.flat() });
      }

      case "sessions.preview": {
        const keys = Array.isArray(p.keys) ? p.keys : [];
        const limit = typeof p.limit === "number" ? p.limit : 8;
        const maxChars = typeof p.maxChars === "number" ? p.maxChars : 240;
        const previews = await Promise.all(
          keys.map(async (key) => {
            const entry = sessions.get(key);
            if (!entry?.runtimeId) return { key, status: "empty", items: [] };
            try {
              const history = await client.request("session.history", {
                session_id: entry.runtimeId,
              });
              const items = toHermes3dMessages(history?.messages)
                .slice(-limit)
                .map((m) => ({
                  role: m.role,
                  text: m.content.slice(0, maxChars),
                  timestamp: Date.now(),
                }));
              return { key, status: items.length ? "ok" : "empty", items };
            } catch {
              return { key, status: "empty", items: [] };
            }
          })
        );
        return resOk(id, { ts: Date.now(), previews });
      }

      case "sessions.patch": {
        const key = asString(p.key, defaultMainKey());
        const model = typeof p.model === "string" ? p.model.trim() : "";
        if (model) {
          try {
            const entry = await ensureSession(key);
            await client.request("config.set", {
              key: "model",
              value: model,
              session_id: entry.runtimeId,
            });
          } catch (err) {
            log(`[hermes-agent] model switch failed: ${errorMessage(err)}`);
          }
        }
        return resOk(id, {
          ok: true,
          key,
          entry: { thinkingLevel: p.thinkingLevel },
          resolved: { model: model || undefined, modelProvider: "hermes" },
        });
      }

      case "sessions.reset": {
        const key = asString(p.key, defaultMainKey());
        const entry = sessions.get(key);
        if (entry?.runtimeId) {
          sessionKeyByRuntimeId.delete(entry.runtimeId);
          try {
            await client.request("session.close", { session_id: entry.runtimeId });
          } catch {}
        }
        sessions.delete(key);
        return resOk(id, { ok: true });
      }

      case "chat.send": {
        const sessionKey = asString(p.sessionKey, defaultMainKey());
        const text =
          typeof p.message === "string" ? p.message.trim() : String(p.message ?? "").trim();
        const runId = asString(p.idempotencyKey) || randomUUID();
        if (!text) return resOk(id, { status: "no-op", runId });

        let entry;
        try {
          entry = await ensureSession(sessionKey);
        } catch (err) {
          return resErr(id, "hermes_agent.session_failed", errorMessage(err));
        }

        activeRuns.set(runId, { sessionKey, runtimeId: entry.runtimeId, buffer: "", aborted: false });
        runBySessionKey.set(sessionKey, runId);

        try {
          await client.request("prompt.submit", { session_id: entry.runtimeId, text });
        } catch (err) {
          activeRuns.delete(runId);
          runBySessionKey.delete(sessionKey);
          return resErr(id, "hermes_agent.prompt_failed", errorMessage(err));
        }

        return resOk(id, { status: "started", runId });
      }

      case "chat.abort": {
        const runId = asString(p.runId);
        const sessionKey = asString(p.sessionKey);
        const targets = runId
          ? [runId]
          : [...activeRuns.entries()]
              .filter(([, run]) => run.sessionKey === sessionKey)
              .map(([rid]) => rid);

        let aborted = 0;
        for (const rid of targets) {
          const run = activeRuns.get(rid);
          if (!run) continue;
          run.aborted = true;
          aborted += 1;
          try {
            await client.request("session.interrupt", { session_id: run.runtimeId });
          } catch (err) {
            log(`[hermes-agent] interrupt failed: ${errorMessage(err)}`);
          }
        }
        return resOk(id, { ok: true, aborted });
      }

      case "chat.history": {
        const sessionKey = asString(p.sessionKey, defaultMainKey());
        const entry = sessions.get(sessionKey);
        if (!entry?.runtimeId) return resOk(id, { sessionKey, messages: [] });
        try {
          const history = await client.request("session.history", {
            session_id: entry.runtimeId,
          });
          return resOk(id, { sessionKey, messages: toHermes3dMessages(history?.messages) });
        } catch (err) {
          log(`[hermes-agent] session.history failed: ${errorMessage(err)}`);
          return resOk(id, { sessionKey, messages: [] });
        }
      }

      case "agent.wait": {
        const runId = asString(p.runId);
        const timeoutMs = typeof p.timeoutMs === "number" ? p.timeoutMs : 30_000;
        const start = Date.now();
        while (activeRuns.has(runId) && Date.now() - start < timeoutMs) {
          await new Promise((r) => setTimeout(r, 100));
        }
        return resOk(id, { status: activeRuns.has(runId) ? "running" : "done" });
      }

      case "status": {
        const recent = [...sessions.keys()].map((key) => ({ key, updatedAt: Date.now() }));
        const byAgent = agentRoster.map((agent) => ({
          agentId: agent.id,
          recent: recent.filter((entry) => parseSessionKey(entry.key).agentId === agent.id),
        }));
        return resOk(id, { sessions: { recent, byAgent } });
      }

      case "wake": {
        const text = asString(p.text);
        if (!text) return resOk(id, { ok: true });
        try {
          const entry = await ensureSession(defaultMainKey());
          await client.request("prompt.submit", { session_id: entry.runtimeId, text });
        } catch (err) {
          log(`[hermes-agent] wake failed: ${errorMessage(err)}`);
        }
        return resOk(id, { ok: true });
      }

      case "models.list": {
        try {
          const result = await client.request("model.options", {});
          const options = Array.isArray(result?.options) ? result.options : [];
          const models = options
            .map((o) => asString(o?.id) || asString(o?.slug) || asString(o?.model))
            .filter(Boolean)
            .map((modelId) => ({ id: modelId, name: modelId }));
          return resOk(id, { models: models.length ? models : [{ id: "hermes", name: "hermes" }] });
        } catch {
          return resOk(id, { models: [{ id: "hermes", name: "hermes" }] });
        }
      }

      case "skills.status": {
        try {
          const result = await client.request("skills.manage", { action: "list" });
          const skills = Array.isArray(result?.skills) ? result.skills : [];
          return resOk(id, { skills });
        } catch {
          return resOk(id, { skills: [] });
        }
      }

      case "cron.list": {
        try {
          // cron.manage reads the launch profile's scheduler, so the jobs
          // belong to whichever agent that profile maps to.
          const result = await client.request("cron.manage", { action: "list" });
          return resOk(id, { jobs: toHermes3dCronJobs(result?.jobs, defaultAgentId) });
        } catch (err) {
          log(`[hermes-agent] cron.manage failed: ${errorMessage(err)}`);
          return resOk(id, { jobs: [] });
        }
      }

      case "exec.approvals.get":
        return resOk(id, {
          path: "",
          exists: true,
          hash: "hermes-agent",
          file: {
            version: 1,
            defaults: { security: "full", ask: "off", autoAllowSkills: true },
            agents: {},
          },
        });

      case "exec.approvals.set":
        return resOk(id, { hash: "hermes-agent" });

      // Questions a bot is waiting on (a window opened after the ask still shows them).
      case "office.clarify.list":
        return resOk(id, { requests: [...openClarifies.values()] });

      // AO clicked an answer: {id, answers: {qid: text}}; an empty answers object = skip.
      case "office.clarify.answer": {
        const requestId = asString(p.id);
        const open = openClarifies.get(requestId);
        if (!open) return resOk(id, { status: "expired" });
        const answers = {};
        for (const q of open.questions) {
          const value = p.answers && typeof p.answers === "object" ? p.answers[q.qid] : undefined;
          if (typeof value === "string" && value.trim()) answers[q.qid] = value.trim().slice(0, 2000);
        }
        openClarifies.delete(requestId);
        const sent = Object.keys(answers).length
          ? client.respond(open.id, { answers, outcome: "submitted" })
          : client.respond(open.id, {});
        emitEvent("office.clarify.resolved", { id: requestId, reason: "answered" });
        return resOk(id, { status: sent ? "ok" : "offline" });
      }

      case "exec.approval.resolve": {
        const requestId = asString(p.id);
        const decision = asString(p.decision, "deny");
        const viaRequest = requestId ? serverApprovals.get(requestId) : null;
        if (viaRequest) {
          serverApprovals.delete(requestId);
          client.respond(viaRequest.srqId, { choice: decision.startsWith("allow") ? "once" : "deny" });
          emitEvent("exec.approval.resolved", { id: requestId, decision, ts: Date.now() });
          return resOk(id, { ok: true });
        }
        const runtimeId = [...sessions.values()][0]?.runtimeId;
        if (requestId && runtimeId) {
          try {
            await client.request("approval.respond", {
              session_id: runtimeId,
              request_id: requestId,
              choice: decision === "allow" ? "once" : "deny",
            });
          } catch (err) {
            log(`[hermes-agent] approval.respond failed: ${errorMessage(err)}`);
          }
        }
        return resOk(id, { ok: true });
      }

      // Kanban is built into hermes-agent — the board rides the same origin
      // and session token as the JSON-RPC gateway, so the office task board
      // reflects the real `hermes kanban` board with nothing to install.
      case "tasks.list": {
        // The board failed recently: answer "no tasks" without asking again.
        // The office polls every 12 s and each failure was a new request and
        // a new log line (9 Dec 2026).
        if (Date.now() < kanbanRetryAt) return resOk(id, { tasks: [] });
        try {
          const includeArchived = p.includeArchived === false ? "false" : "true";
          const board = await kanbanRequest({
            wsUrl: url,
            token,
            useLoopbackHost: client.usedLoopbackHost,
            method: "GET",
            path: `/board?include_archived=${includeArchived}`,
          });
          return resOk(id, { tasks: toHermes3dKanbanTasks(board) });
        } catch (err) {
          // A hidden/disabled kanban plugin or older backend is not an error
          // state for the office — the board just has no hermes tasks.
          kanbanRetryAt = Date.now() + KANBAN_RETRY_MS;
          log(`[hermes-agent] kanban board unavailable (next try in 5 min): ${errorMessage(err)}`);
          return resOk(id, { tasks: [] });
        }
      }

      case "tasks.update": {
        const rawId = asString(p.id);
        if (!rawId.startsWith(KANBAN_TASK_ID_PREFIX)) {
          return resErr(
            id,
            "hermes_agent.tasks_update_unsupported",
            "Only Hermes kanban tasks can be updated on this backend.",
          );
        }
        const taskId = rawId.slice(KANBAN_TASK_ID_PREFIX.length);
        try {
          const result = await kanbanRequest({
            wsUrl: url,
            token,
            useLoopbackHost: client.usedLoopbackHost,
            method: "PATCH",
            path: `/tasks/${encodeURIComponent(taskId)}`,
            body: toKanbanPatchBody(p),
          });
          const record = toHermes3dKanbanTaskRecord(result?.task);
          if (!record) {
            return resErr(
              id,
              "hermes_agent.tasks_update_failed",
              "hermes-agent did not return the updated task.",
            );
          }
          return resOk(id, record);
        } catch (err) {
          return resErr(id, "hermes_agent.tasks_update_failed", errorMessage(err));
        }
      }

      default:
        log(`[hermes-agent] unhandled method: ${method}`);
        return resOk(id, {});
    }
  };

  // --- virtual WebSocket surface -------------------------------------------

  upstream.send = (raw) => {
    let frame;
    try {
      frame = JSON.parse(String(raw ?? ""));
    } catch {
      return;
    }
    if (!frame || frame.type !== "req") return;

    const { id, method, params } = frame;
    const respond = (result) => emitFrame(result);

    if (method === "connect") {
      handleConnect(id).then((result) => {
        respond(result);
        // Who is already working, for a window that opens mid-job.
        for (const agentId of new Set(officeWork.runs.values())) {
          emitEvent("office.activity", { agentId, working: true });
        }
        for (const agentId of new Set(officeTalk.runs.values())) {
          emitEvent("office.thinking", { agentId, thinking: true });
        }
        if (!stopClientChats) {
          stopClientChats = watchClientChats(({ chats }) => emitEvent("office.clients", { chats }));
        }
      }, (err) =>
        respond(resErr(id, "hermes_agent.connect_failed", errorMessage(err)))
      );
      return;
    }

    handleMethod(method, params, id).then(respond, (err) => {
      logError(`[hermes-agent] method "${method}" failed.`, err);
      respond(resErr(id, "hermes_agent.request_failed", errorMessage(err)));
    });
  };

  const stopOfficeSpeech = () => {
    officeSpeech?.close();
    officeSpeech = null;
    leaveOfficeWork();
  };

  upstream.close = (code, reason) => {
    closed = true;
    upstream.readyState = CLOSED;
    stopOfficeSpeech();
    client.close(code, reason);
  };

  upstream.terminate = () => {
    closed = true;
    upstream.readyState = CLOSED;
    stopOfficeSpeech();
    client.terminate();
  };

  client.on("ready", () => {
    upstream.readyState = OPEN;
    log(`[hermes-agent] JSON-RPC gateway ready at ${redactUrl(client.url)}`);
    upstream.emit("open");
  });

  client.on("close", (code, reason) => {
    closed = true;
    upstream.readyState = CLOSED;
    stopOfficeSpeech();
    upstream.emit("close", code, Buffer.from(String(reason ?? "")));
  });

  client.on("error", (err) => {
    upstream.emit("error", err);
  });

  client.connect();

  return upstream;
}

module.exports = {
  createHermesAgentUpstream,
  toHermes3dMessages,
  toHermes3dCronJobs,
  toHermes3dSchedule,
  toHermes3dAgents,
  resolveDefaultAgentId,
  MAIN_SESSION_KEY,
  AGENT_ID,
};
