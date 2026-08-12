import { useEffect, useMemo, useRef, useState } from "react";
import LiveVoice from "./LiveVoice";
import {
  Activity,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Clock3,
  Cpu,
  ExternalLink,
  Gauge,
  Mic,
  MicOff,
  Power,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  User,
  Volume2,
  VolumeX,
  Wifi,
  XCircle,
} from "lucide-react";

const API_BASE = "http://localhost:8000";

const starterMessages = [
  {
    role: "assistant",
    content:
      "Good evening. I am JARVIS. Gemini intelligence core is ready. How may I assist?",
    time: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
  },
];

function App() {
  const [messages, setMessages] = useState(starterMessages);
  const [input, setInput] = useState("");

  // Live API microphone state
  const [listening, setListening] = useState(false);

  const [speaking, setSpeaking] = useState(true);
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toolEvents, setToolEvents] = useState([]);
  const [cpu, setCpu] = useState("--");
  const [memory, setMemory] = useState("--");
  const [clock, setClock] = useState(new Date());

  const inputRef = useRef(null);
  const messageAreaRef = useRef(null);

  // Used to update the currently streaming JARVIS voice message.
  const liveAssistantMessageRef = useRef(null);

  const stats = useMemo(
    () => [
      {
        label: "CORE",
        value: "GEMINI",
        icon: BrainCircuit,
      },
      {
        label: "LATENCY",
        value: busy ? "ACTIVE" : "READY",
        icon: Gauge,
      },
      {
        label: "CPU",
        value: `${cpu}%`,
        icon: Cpu,
      },
      {
        label: "MEMORY",
        value: `${memory}%`,
        icon: Activity,
      },
    ],
    [busy, cpu, memory]
  );

  /*
   * Initial health check + clock + system telemetry.
   */
  useEffect(() => {
    checkHealth();

    const clockTimer = setInterval(() => {
      setClock(new Date());
    }, 1000);

    const systemTimer = setInterval(fetchSystemInfo, 5000);

    return () => {
      clearInterval(clockTimer);
      clearInterval(systemTimer);
    };
  }, []);

  /*
   * Auto-scroll ONLY the chat message area.
   * The browser/page itself will NOT be scrolled.
   */
  useEffect(() => {
    const container = messageAreaRef.current;

    if (!container) return;

    container.scrollTo({
      top: container.scrollHeight,
      behavior: "smooth",
    });
  }, [messages]);

  /*
   * Check Node backend.
   */
  async function checkHealth() {
    try {
      const res = await fetch(`${API_BASE}/api/health`);

      const data = await res.json();

      setOnline(data.status === "online");
    } catch {
      setOnline(false);
    }
  }

  /*
   * Fetch system information.
   */
  async function fetchSystemInfo() {
    try {
      const res = await fetch(`${API_BASE}/api/system`);

      if (!res.ok) return;

      const data = await res.json();

      if (data) {
        setCpu("--");
        setMemory(Math.round(data.memory_percent ?? 0));
      }
    } catch {
      // Backend may be starting.
    }
  }

  /*
   * Text-to-speech for normal text-chat responses.
   *
   * Gemini Live has its own audio output, so this function
   * is only used by the normal /api/chat pipeline.
   */
  function speak(text) {
    if (!speaking || !("speechSynthesis" in window)) {
      return;
    }

    window.speechSynthesis.cancel();

    const utterance =
      new SpeechSynthesisUtterance(text);

    utterance.rate = 0.95;
    utterance.pitch = 0.85;
    utterance.volume = 0.9;

    window.speechSynthesis.speak(utterance);
  }

  /*
   * ---------------------------------------------------------
   * GEMINI LIVE VOICE CALLBACKS
   * ---------------------------------------------------------
   */

  /*
   * User has spoken something through Gemini Live.
   */
  function handleLiveUserTranscript(text) {
    if (!text?.trim()) return;

    const cleanText = text.trim();

    setInput("");

    const userMessage = {
      role: "user",
      content: cleanText,
      time: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    setMessages((current) => [
      ...current,
      userMessage,
    ]);

    setOnline(true);
  }

  /*
   * Gemini Live is streaming JARVIS's response.
   *
   * LiveVoice sends cumulative output transcription,
   * so we update the same assistant message instead
   * of creating a new message for every audio chunk.
   */
  function handleLiveAssistantTranscript(text) {
    if (!text?.trim()) return;

    const cleanText = text.trim();

    setMessages((current) => {
      const existingIndex =
        liveAssistantMessageRef.current;

      /*
       * If there is no active streaming assistant
       * message, create one.
       */
      if (
        existingIndex === null ||
        existingIndex === undefined ||
        !current[existingIndex] ||
        current[existingIndex].role !==
          "assistant"
      ) {
        const newMessage = {
          role: "assistant",
          content: cleanText,
          time: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        };

        liveAssistantMessageRef.current =
          current.length;

        return [...current, newMessage];
      }

      /*
       * Update existing streaming message.
       */
      return current.map((message, index) =>
        index === existingIndex
          ? {
              ...message,
              content: cleanText,
            }
          : message
      );
    });
  }

  /*
   * Gemini Live status.
   */
  function handleLiveStatus(status) {
    console.log(
      "JARVIS LIVE STATUS:",
      status
    );

    if (status === "LISTENING") {
      setListening(true);
      setOnline(true);
      setBusy(false);
      return;
    }

    if (
      status === "CONNECTING" ||
      status === "CONFIGURING"
    ) {
      setListening(false);
      setBusy(true);
      return;
    }

    if (
      status === "READY" ||
      status === "ERROR" ||
      status === "DISCONNECTED" ||
      status === "MIC ERROR"
    ) {
      setListening(false);
      setBusy(false);

      if (
        status === "ERROR" ||
        status === "DISCONNECTED" ||
        status === "MIC ERROR"
      ) {
        checkHealth();
      }

      return;
    }
  }

  /*
   * Gemini Live error.
   */
  function handleLiveError(error) {
    console.error(
      "GEMINI LIVE ERROR:",
      error
    );

    setListening(false);
    setBusy(false);

    setMessages((current) => [
      ...current,
      {
        role: "assistant",
        content: `Voice system error: ${error}`,
        time: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
        error: true,
      },
    ]);
  }

  /*
   * Send normal text command to Node/Gemini.
   *
   * This remains exactly separate from Gemini Live.
   */
  async function sendMessage(forcedText) {
    const text = (
      forcedText ?? input
    ).trim();

    if (!text || busy) return;

    setInput("");

    const userMessage = {
      role: "user",
      content: text,
      time: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    const previous = messages;

    setMessages((current) => [
      ...current,
      userMessage,
    ]);

    setBusy(true);
    setToolEvents([]);

    /*
     * Reset Live streaming message tracking
     * because this is a normal text request.
     */
    liveAssistantMessageRef.current = null;

    try {
      const history = previous
        .filter(
          (m) =>
            m.role === "user" ||
            m.role === "assistant"
        )
        .slice(-20)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const res = await fetch(
        `${API_BASE}/api/chat`,
        {
          method: "POST",
          headers: {
            "Content-Type":
              "application/json",
          },
          body: JSON.stringify({
            message: text,
            history,
          }),
        }
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(
          data.detail ||
            data.error ||
            "Backend request failed."
        );
      }

      const assistantMessage = {
        role: "assistant",
        content:
          data.response ||
          "I received the request but no response was returned.",
        time: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };

      setMessages((current) => [
        ...current,
        assistantMessage,
      ]);

      setToolEvents(
        data.tool_events || []
      );

      speak(data.response);

      setOnline(true);
    } catch (error) {
      console.error(
        "Chat request error:",
        error
      );

      setOnline(false);

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: `Connection error: ${error.message}. Make sure the Node.js backend is running on port 8000.`,
          time: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          error: true,
        },
      ]);
    } finally {
      setBusy(false);

      inputRef.current?.focus();
    }
  }

  /*
   * Keyboard handling.
   */
  function handleKeyDown(event) {
    if (
      event.key === "Enter" &&
      !event.shiftKey
    ) {
      event.preventDefault();

      sendMessage();
    }
  }

  /*
   * Clear conversation.
   */
  function clearConversation() {
    window.speechSynthesis?.cancel();

    liveAssistantMessageRef.current =
      null;

    setMessages(starterMessages);
    setToolEvents([]);
    setInput("");
  }

  return (
    <div
      className="app-shell"
      style={{
        height: "100vh",
        minHeight: 0,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <div className="grid-overlay" />

      {/* =====================================================
          TOP BAR
      ====================================================== */}

      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <div className="brand-core" />
          </div>

          <div>
            <div className="brand-name">
              JARVIS
            </div>

            <div className="brand-sub">
              GEMINI INTELLIGENCE SYSTEM
            </div>
          </div>
        </div>

        <div className="top-status">
          <div
            className={`connection ${
              online
                ? "online"
                : "offline"
            }`}
          >
            <span className="status-dot" />

            {online
              ? "SYSTEM ONLINE"
              : "OFFLINE"}
          </div>

          <div className="clock">
            {clock.toLocaleTimeString(
              [],
              {
                hour: "2-digit",
                minute: "2-digit",
              }
            )}
          </div>
        </div>
      </header>

      {/* =====================================================
          MAIN DASHBOARD
      ====================================================== */}

      <main
          className="dashboard"
          style={{
            minHeight: 0,
            overflow: "hidden",
            flex: "1 1 auto",
          }}
        >

        {/* ===================================================
            LEFT PANEL
        ==================================================== */}

        <aside className="left-panel panel">

          <div className="panel-heading">
            <span>CORE STATUS</span>
            <Wifi size={15} />
          </div>

          <div className="reactor">
            <div
              className={`reactor-ring ring-a ${
                busy ? "reacting" : ""
              }`}
            />

            <div
              className={`reactor-ring ring-b ${
                busy
                  ? "reacting reverse"
                  : ""
              }`}
            />

            <div className="reactor-ring ring-c" />

            <div className="reactor-center">
              <Sparkles size={26} />

              <span>
                {busy
                  ? "THINKING"
                  : listening
                  ? "LISTENING"
                  : "READY"}
              </span>
            </div>
          </div>

          <div className="stat-stack">
            {stats.map(
              ({
                label,
                value,
                icon: Icon,
              }) => (
                <div
                  className="stat-card"
                  key={label}
                >
                  <Icon size={15} />

                  <div>
                    <span>{label}</span>
                    <strong>
                      {value}
                    </strong>
                  </div>
                </div>
              )
            )}
          </div>

          <div className="security-card">
            <ShieldCheck size={17} />

            <div>
              <strong>
                TOOL SECURITY
              </strong>

              <span>
                Restricted function access
              </span>
            </div>
          </div>
        </aside>

        {/* ===================================================
            CENTER CHAT
        ==================================================== */}

        <section
          className="chat-panel panel"
          style={{
            minHeight: 0,
            height: "100%",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >

          <div className="chat-header">
            <div>
              <div className="eyebrow">
                PRIMARY INTERFACE / 01
              </div>

              <h1>
                Neural Command Center
              </h1>
            </div>

            <button
              className="icon-btn"
              onClick={
                clearConversation
              }
              title="Clear conversation"
            >
              <XCircle size={18} />
            </button>
          </div>

          <div
            className="message-area"
            ref={messageAreaRef}
            style={{
              flex: "1 1 auto",
              minHeight: 0,
              height: 0,
              overflowY: "auto",
              overflowX: "hidden",
              overscrollBehavior: "contain",
            }}
          >
            {messages.map(
              (message, index) => (
                <div
                  className={`message-row ${
                    message.role === "user"
                      ? "user"
                      : "assistant"
                  }`}
                  key={`${index}-${message.time}`}
                >
                  <div className="avatar">
                    {message.role ===
                    "user" ? (
                      <User size={16} />
                    ) : (
                      <Bot size={17} />
                    )}
                  </div>

                  <div className="message-content">
                    <div className="message-meta">
                      <span>
                        {message.role ===
                        "user"
                          ? "YOU"
                          : "JARVIS"}
                      </span>

                      <time>
                        {message.time}
                      </time>
                    </div>

                    <div
                      className={`bubble ${
                        message.error
                          ? "error"
                          : ""
                      }`}
                    >
                      {message.content}
                    </div>
                  </div>
                </div>
              )
            )}

            {busy && (
              <div className="message-row assistant">
                <div className="avatar">
                  <Bot size={17} />
                </div>

                <div className="message-content">
                  <div className="message-meta">
                    <span>
                      JARVIS
                    </span>

                    <time>
                      PROCESSING
                    </time>
                  </div>

                  <div className="bubble thinking">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              </div>
            )}

          </div>

          {/* =================================================
              COMMAND AREA
          ================================================== */}

          <div
            className="command-area"
            style={{
              flex: "0 0 auto",
            }}
          >

            <div className="quick-actions">

              <button
                onClick={() =>
                  sendMessage(
                    "What time is it?"
                  )
                }
              >
                <Clock3 size={14} />
                Time
              </button>

              <button
                onClick={() =>
                  sendMessage(
                    "Open Google"
                  )
                }
              >
                <ExternalLink
                  size={14}
                />
                Open Google
              </button>

              <button
                onClick={() =>
                  sendMessage(
                    "Show me system information"
                  )
                }
              >
                <Cpu size={14} />
                System
              </button>

              <button
                onClick={() =>
                  sendMessage(
                    "Explain function calling in Gemini"
                  )
                }
              >
                <BrainCircuit
                  size={14}
                />
                Gemini
              </button>

            </div>

            <div className="composer">

              {/* =============================================
                  NEW GEMINI LIVE MICROPHONE
              ============================================== */}

              <LiveVoice
                className={`mic-btn ${
                  listening
                    ? "listening"
                    : ""
                }`}
                onUserTranscript={
                  handleLiveUserTranscript
                }
                onAssistantTranscript={
                  handleLiveAssistantTranscript
                }
                onStatus={
                  handleLiveStatus
                }
                onError={
                  handleLiveError
                }
              >
                {listening ? (
                  <MicOff size={20} />
                ) : (
                  <Mic size={20} />
                )}
              </LiveVoice>

              {/* =============================================
                  TEXT INPUT
              ============================================== */}

              <textarea
                ref={inputRef}
                value={input}
                onChange={(event) =>
                  setInput(
                    event.target.value
                  )
                }
                onKeyDown={
                  handleKeyDown
                }
                placeholder={
                  listening
                    ? "JARVIS is listening..."
                    : "Issue a command to JARVIS..."
                }
                rows={1}
              />

              {/* =============================================
                  VOICE OUTPUT TOGGLE

                  This controls SpeechSynthesis for normal
                  /api/chat responses.

                  Gemini Live has its own audio output.
              ============================================== */}

              <button
                className="voice-toggle"
                onClick={() =>
                  setSpeaking(
                    (value) => !value
                  )
                }
                title="Toggle normal voice output"
              >
                {speaking ? (
                  <Volume2 size={18} />
                ) : (
                  <VolumeX size={18} />
                )}
              </button>

              {/* =============================================
                  SEND TEXT
              ============================================== */}

              <button
                className="send-btn"
                onClick={() =>
                  sendMessage()
                }
              >
                <Send size={18} />
              </button>

            </div>
          </div>
        </section>

        {/* ===================================================
            RIGHT PANEL
        ==================================================== */}

        <aside
          className="right-panel"
          style={{
            minHeight: 0,
            maxHeight: "100%",
            overflowY: "auto",
            overflowX: "hidden",
          }}
        >

          {/* =================================================
              ACTIVE MODULES
          ================================================== */}

          <div className="panel mini-panel">

            <div className="panel-heading">
              <span>
                ACTIVE MODULES
              </span>

              <Activity size={15} />
            </div>

            <Module
              icon={BrainCircuit}
              name="GEMINI CORE"
              status="ACTIVE"
            />

            <Module
              icon={Mic}
              name="VOICE INPUT"
              status={
                listening
                  ? "LISTENING"
                  : "READY"
              }
            />

            <Module
              icon={Volume2}
              name="VOICE OUTPUT"
              status={
                speaking
                  ? "ACTIVE"
                  : "MUTED"
              }
            />

            <Module
              icon={Terminal}
              name="TOOL ROUTER"
              status="ARMED"
            />

          </div>

          {/* =================================================
              TOOL TELEMETRY
          ================================================== */}

          <div className="panel mini-panel tool-panel">

            <div className="panel-heading">
              <span>
                TOOL TELEMETRY
              </span>

              <Terminal size={15} />
            </div>

            {toolEvents.length === 0 ? (
              <div className="empty-tools">

                <div className="pulse-line" />

                <span>
                  No tool activity
                </span>

                <small>
                  Commands requiring local
                  actions will appear here.
                </small>

              </div>
            ) : (
              <div className="tool-list">

                {toolEvents.map(
                  (event, index) => (
                    <div
                      className="tool-event"
                      key={`${event.tool}-${index}`}
                    >
                      <CheckCircle2
                        size={15}
                      />

                      <div>
                        <strong>
                          {event.tool}
                        </strong>

                        <span>
                          {event.result
                            ?.message ||
                            "Executed"}
                        </span>
                      </div>
                    </div>
                  )
                )}

              </div>
            )}

          </div>

          {/* =================================================
              COMMAND EXAMPLES
          ================================================== */}

          <div className="panel mini-panel command-panel">

            <div className="panel-heading">
              <span>
                COMMAND EXAMPLES
              </span>

              <Sparkles size={15} />
            </div>

            <Command
              text="Open Chrome"
              onClick={() =>
                sendMessage(
                  "Open Chrome"
                )
              }
            />

            <Command
              text="Open YouTube"
              onClick={() =>
                sendMessage(
                  "Open YouTube"
                )
              }
            />

            <Command
              text="What time is it?"
              onClick={() =>
                sendMessage(
                  "What time is it?"
                )
              }
            />

            <Command
              text="Create folder JARVIS-Test"
              onClick={() =>
                sendMessage(
                  "Create a folder called JARVIS-Test"
                )
              }
            />

          </div>

          {/* =================================================
              POWER STATUS
          ================================================== */}

          <div className="power-status">
            <Power size={14} />

            <span>
              LOCAL SESSION
            </span>

            <b>
              SECURE
            </b>
          </div>

        </aside>

      </main>
    </div>
  );
}

/*
 * ============================================================
 * ACTIVE MODULE COMPONENT
 * ============================================================
 */

function Module({
  icon: Icon,
  name,
  status,
}) {
  return (
    <div className="module-row">

      <div className="module-icon">
        <Icon size={15} />
      </div>

      <span>
        {name}
      </span>

      <b>
        {status}
      </b>

    </div>
  );
}

/*
 * ============================================================
 * COMMAND COMPONENT
 * ============================================================
 */

function Command({
  text,
  onClick,
}) {
  return (
    <button
      className="command-row"
      onClick={onClick}
    >
      <span>
        {text}
      </span>

      <Send size={13} />
    </button>
  );
}

export default App;