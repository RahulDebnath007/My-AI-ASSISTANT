import "dotenv/config";
import express from "express";
import cors from "cors";
import os from "os";
import path from "path";
import fs from "fs";
import { execFile, spawn } from "child_process";
import { promisify } from "util";
import { GoogleGenAI, Type } from "@google/genai";

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 8000);

const MODEL =
  process.env.GEMINI_MODEL ||
  "gemini-3.5-flash";

const LIVE_MODEL =
  "gemini-3.1-flash-live-preview";

const API_KEY =
  process.env.GEMINI_API_KEY;

if (!API_KEY) {
  throw new Error(
    "GEMINI_API_KEY is missing from backend/.env"
  );
}

const ai =
  new GoogleGenAI({
    apiKey: API_KEY,
  });

const liveAI =
  new GoogleGenAI({
    apiKey: API_KEY,
  });

const app =
  express();


/*
============================================================
EXPRESS
============================================================
*/

app.use(
  cors({
    origin: [
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ],

    methods: [
      "GET",
      "POST",
      "OPTIONS",
    ],
  })
);

app.use(
  express.json({
    limit: "10mb",
  })
);


/*
============================================================
JARVIS SYSTEM INSTRUCTION
============================================================
*/

const SYSTEM_INSTRUCTION = `
You are JARVIS, an intelligent Windows desktop AI assistant.

PERSONALITY:
- Calm
- Intelligent
- Concise
- Professional
- Slightly futuristic
- Speak naturally

GENERAL RULES:
- Use tools whenever a computer action is required.
- Never invent tool results.
- Never claim an action succeeded unless the tool result confirms success.
- Never execute arbitrary shell commands.
- Keep spoken responses concise.

============================================================
MULTI-STEP COMMANDS
============================================================

You can execute multiple tools for one user request.

Example:

"Open Chrome, search Google for React jobs, then minimize Chrome."

Do:

1. open_application
2. search_google
3. window_control

Example:

"Open Notepad and write Hello World."

Do:

1. open_application
2. write_notepad

Example:

"Open Notepad and write Hello World, then minimize it."

Do:

1. open_application
2. write_notepad
3. window_control

Always perform every requested step.

============================================================
NOTEPAD
============================================================

Use write_notepad when the user asks you to write or type
something into Notepad.

Examples:

"Write Hello World in Notepad."

"Type this into Notepad: My name is Rahul."

"Open Notepad and write this Python code."

"Write the following in Notepad..."

IMPORTANT:
- Preserve the user's requested text.
- Do not paraphrase code.
- Preserve line breaks.
- Preserve indentation as much as possible.

Use clear_notepad when the user asks:

"Clear Notepad."

"Delete everything from Notepad."

"Empty Notepad."

============================================================
SCREEN UNDERSTANDING
============================================================

Use analyze_screen when the user asks about the current screen.

Examples:

"What's on my screen?"

"What application am I using?"

"What error is showing?"

"Read this error."

"Explain this error."

"Where is the submit button?"

"What does this screen say?"

"Can you see my screen?"

Only describe what is actually visible.

============================================================
POWER
============================================================

NEVER shut down or restart without confirmation.

If the user asks to shut down or restart:

Ask for confirmation first.

Only call power_control with:

confirmed = true

after explicit confirmation.

============================================================
FILES
============================================================

Use open_path only for paths that are known or explicitly provided.

Never invent a user's private file path.

============================================================
SAFETY
============================================================

Never execute arbitrary shell commands.

Only use the declared tools.
`;


/*
============================================================
TOOL DECLARATIONS
============================================================
*/

const toolDeclarations = [

  /*
  ----------------------------------------------------------
  OPEN APPLICATION
  ----------------------------------------------------------
  */

  {
    name: "open_application",

    description:
      "Open an approved Windows desktop application.",

    parameters: {
      type: Type.OBJECT,

      properties: {
        application: {
          type: Type.STRING,

          description:
            "Chrome, Edge, Notepad, Calculator, File Explorer, or VS Code.",
        },
      },

      required: [
        "application",
      ],
    },
  },


  /*
  ----------------------------------------------------------
  CLOSE APPLICATION
  ----------------------------------------------------------
  */

  {
    name: "close_application",

    description:
      "Close an approved Windows desktop application.",

    parameters: {
      type: Type.OBJECT,

      properties: {
        application: {
          type: Type.STRING,

          description:
            "Chrome, Edge, Notepad, Calculator, File Explorer, or VS Code.",
        },
      },

      required: [
        "application",
      ],
    },
  },


  /*
  ----------------------------------------------------------
  CLOSE BROWSER TAB
  ----------------------------------------------------------
  */

  {
    name: "close_browser_tab",

    description:
      "Close the currently active Chrome or Edge browser tab.",

    parameters: {
      type: Type.OBJECT,

      properties: {
        browser: {
          type: Type.STRING,

          description:
            "Chrome or Edge.",
        },
      },

      required: [
        "browser",
      ],
    },
  },


  /*
  ----------------------------------------------------------
  WINDOW CONTROL
  ----------------------------------------------------------
  */

  {
    name: "window_control",

    description:
      "Minimize or maximize the currently active application window.",

    parameters: {
      type: Type.OBJECT,

      properties: {
        action: {
          type: Type.STRING,

          description:
            "minimize or maximize.",
        },
      },

      required: [
        "action",
      ],
    },
  },


  /*
  ----------------------------------------------------------
  LOCK PC
  ----------------------------------------------------------
  */

  {
    name: "lock_pc",

    description:
      "Lock the Windows computer.",

    parameters: {
      type: Type.OBJECT,

      properties: {},
    },
  },


  /*
  ----------------------------------------------------------
  POWER
  ----------------------------------------------------------
  */

  {
    name: "power_control",

    description:
      "Shutdown or restart Windows after explicit user confirmation.",

    parameters: {
      type: Type.OBJECT,

      properties: {
        action: {
          type: Type.STRING,

          description:
            "shutdown or restart.",
        },

        confirmed: {
          type: Type.BOOLEAN,

          description:
            "Must be true only after explicit confirmation.",
        },
      },

      required: [
        "action",
        "confirmed",
      ],
    },
  },


  /*
  ----------------------------------------------------------
  OPEN WEBSITE
  ----------------------------------------------------------
  */

  {
    name: "open_website",

    description:
      "Open a public HTTP or HTTPS website.",

    parameters: {
      type: Type.OBJECT,

      properties: {
        url: {
          type: Type.STRING,

          description:
            "Website URL.",
        },
      },

      required: [
        "url",
      ],
    },
  },


  /*
  ----------------------------------------------------------
  GOOGLE SEARCH
  ----------------------------------------------------------
  */

  {
    name: "search_google",

    description:
      "Search Google for the requested query.",

    parameters: {
      type: Type.OBJECT,

      properties: {
        query: {
          type: Type.STRING,

          description:
            "Google search query.",
        },
      },

      required: [
        "query",
      ],
    },
  },


  /*
  ----------------------------------------------------------
  OPEN FILE / FOLDER
  ----------------------------------------------------------
  */

  {
    name: "open_path",

    description:
      "Open an existing Windows file or folder.",

    parameters: {
      type: Type.OBJECT,

      properties: {
        path: {
          type: Type.STRING,

          description:
            "Existing Windows path.",
        },
      },

      required: [
        "path",
      ],
    },
  },


  /*
  ----------------------------------------------------------
  VOLUME
  ----------------------------------------------------------
  */

  {
    name: "volume_control",

    description:
      "Control Windows system volume.",

    parameters: {
      type: Type.OBJECT,

      properties: {
        action: {
          type: Type.STRING,

          description:
            "up, down, mute, unmute, or set.",
        },

        level: {
          type: Type.NUMBER,

          description:
            "Volume percentage from 0 to 100 when using set.",
        },
      },

      required: [
        "action",
      ],
    },
  },


  /*
  ----------------------------------------------------------
  SCREENSHOT
  ----------------------------------------------------------
  */

  {
    name: "take_screenshot",

    description:
      "Take and save a screenshot of the Windows desktop.",

    parameters: {
      type: Type.OBJECT,

      properties: {},
    },
  },


  /*
  ----------------------------------------------------------
  SCREEN UNDERSTANDING
  ----------------------------------------------------------
  */

  {
    name: "analyze_screen",

    description:
      "Capture the current Windows desktop and use Gemini Vision to analyze what is visible.",

    parameters: {
      type: Type.OBJECT,

      properties: {
        question: {
          type: Type.STRING,

          description:
            "The user's question about the current screen.",
        },
      },

      required: [
        "question",
      ],
    },
  },


  /*
  ----------------------------------------------------------
  RUNNING APPLICATIONS
  ----------------------------------------------------------
  */

  {
    name: "list_running_apps",

    description:
      "List currently running desktop applications.",

    parameters: {
      type: Type.OBJECT,

      properties: {},
    },
  },


  /*
  ----------------------------------------------------------
  CURRENT TIME
  ----------------------------------------------------------
  */

  {
    name: "get_current_time",

    description:
      "Get the current local date and time.",

    parameters: {
      type: Type.OBJECT,

      properties: {},
    },
  },


  /*
  ----------------------------------------------------------
  SYSTEM INFO
  ----------------------------------------------------------
  */

  {
    name: "get_system_info",

    description:
      "Get basic Windows system information.",

    parameters: {
      type: Type.OBJECT,

      properties: {},
    },
  },


  /*
  ----------------------------------------------------------
  CREATE FOLDER
  ----------------------------------------------------------
  */

  {
    name: "create_folder",

    description:
      "Create a folder inside the user's home directory.",

    parameters: {
      type: Type.OBJECT,

      properties: {
        folder_name: {
          type: Type.STRING,

          description:
            "Simple folder name.",
        },
      },

      required: [
        "folder_name",
      ],
    },
  },


  /*
  ==========================================================
  NEW: WRITE NOTEPAD
  ==========================================================
  */

  {
    name: "write_notepad",

    description:
      "Write the requested text into the currently open Windows Notepad window. Use this when the user asks JARVIS to type or write text or code in Notepad.",

    parameters: {
      type: Type.OBJECT,

      properties: {
        text: {
          type: Type.STRING,

          description:
            "Exact text to write into Notepad. Preserve line breaks and code formatting.",
        },
      },

      required: [
        "text",
      ],
    },
  },


  /*
  ==========================================================
  NEW: CLEAR NOTEPAD
  ==========================================================
  */

  {
    name: "clear_notepad",

    description:
      "Delete all text from the currently open Windows Notepad window.",

    parameters: {
      type: Type.OBJECT,

      properties: {},
    },
  },
];


const toolsConfig = [
  {
    functionDeclarations:
      toolDeclarations,
  },
];


/*
============================================================
OPEN APPLICATION
============================================================
*/

async function openApplication({
  application,
}) {
  const key =
    String(
      application || ""
    )
      .trim()
      .toLowerCase();


  /*
  Chrome needs a direct executable path
  */

  if (
    key === "chrome" ||
    key === "google chrome"
  ) {
    const chromePaths = [
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",

      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",

      path.join(
        process.env.LOCALAPPDATA || "",
        "Google",
        "Chrome",
        "Application",
        "chrome.exe"
      ),
    ];


    const chromePath =
      chromePaths.find(
        (p) =>
          fs.existsSync(p)
      );


    if (!chromePath) {
      return {
        success: false,

        message:
          "Google Chrome was not found.",
      };
    }


    return new Promise(
      (resolve) => {
        const child =
          spawn(
            chromePath,
            [],
            {
              detached: true,
              stdio: "ignore",
              windowsHide: false,
            }
          );


        child.once(
          "error",
          (error) => {
            resolve({
              success: false,

              message:
                `Chrome could not be launched: ${error.message}`,
            });
          }
        );


        child.once(
          "spawn",
          () => {
            child.unref();

            resolve({
              success: true,

              message:
                "Google Chrome opened.",
            });
          }
        );
      }
    );
  }


  const commands = {
    edge:
      "msedge.exe",

    "microsoft edge":
      "msedge.exe",

    notepad:
      "notepad.exe",

    calculator:
      "calc.exe",

    calc:
      "calc.exe",

    explorer:
      "explorer.exe",

    "file explorer":
      "explorer.exe",

    vscode:
      "code.exe",

    "visual studio code":
      "code.exe",

    "vs code":
      "code.exe",
  };


  const executable =
    commands[key];


  if (!executable) {
    return {
      success: false,

      message:
        `Application '${application}' is not supported.`,

      available: [
        "Chrome",
        "Edge",
        "Notepad",
        "Calculator",
        "File Explorer",
        "VS Code",
      ],
    };
  }


  return new Promise(
    (resolve) => {

      const child =
        spawn(
          executable,
          [],
          {
            detached: true,
            stdio: "ignore",
            windowsHide: false,
          }
        );


      child.once(
        "error",
        (error) => {
          resolve({
            success: false,

            message:
              `Could not open ${application}: ${error.message}`,
          });
        }
      );


      child.once(
        "spawn",
        () => {

          child.unref();


          resolve({
            success: true,

            message:
              `Opened ${application}.`,
          });
        }
      );
    }
  );
}


/*
============================================================
CLOSE APPLICATION
============================================================
*/

async function closeApplication({
  application,
}) {
  const key =
    String(
      application || ""
    )
      .trim()
      .toLowerCase();


  const processes = {

    chrome:
      "chrome.exe",

    "google chrome":
      "chrome.exe",

    edge:
      "msedge.exe",

    "microsoft edge":
      "msedge.exe",

    notepad:
      "notepad.exe",

    calculator:
      "CalculatorApp.exe",

    calc:
      "CalculatorApp.exe",

    vscode:
      "Code.exe",

    "vs code":
      "Code.exe",

    "visual studio code":
      "Code.exe",
  };


  if (
    key === "explorer" ||
    key === "file explorer"
  ) {

    try {

      await execFileAsync(
        "taskkill.exe",
        [
          "/IM",
          "explorer.exe",
          "/F",
        ]
      );


      return {
        success: true,

        message:
          "File Explorer closed.",
      };

    } catch (error) {

      return {
        success: false,

        message:
          error.message,
      };
    }
  }


  const processName =
    processes[key];


  if (!processName) {
    return {
      success: false,

      message:
        `I cannot close '${application}'.`,
    };
  }


  try {

    await execFileAsync(
      "taskkill.exe",
      [
        "/IM",
        processName,
        "/F",
      ]
    );


    return {
      success: true,

      message:
        `${application} closed.`,
    };

  } catch {

    return {
      success: false,

      message:
        `${application} is not currently running.`,
    };
  }
}


/*
============================================================
CLOSE BROWSER TAB
============================================================
*/

async function closeBrowserTab({
  browser,
}) {
  const key =
    String(
      browser || ""
    )
      .trim()
      .toLowerCase();


  if (
    key !== "chrome" &&
    key !== "google chrome" &&
    key !== "edge" &&
    key !== "microsoft edge"
  ) {
    return {
      success: false,

      message:
        "I can only close Chrome or Edge tabs.",
    };
  }


  const browserName =
    key.includes("edge")
      ? "Edge"
      : "Chrome";


  const script = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class JarvisWindow {

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern int GetWindowText(
        IntPtr hWnd,
        StringBuilder text,
        int count
    );
}
"@

$handle =
    [JarvisWindow]::GetForegroundWindow()

$title =
    New-Object System.Text.StringBuilder 512

[JarvisWindow]::GetWindowText(
    $handle,
    $title,
    $title.Capacity
) | Out-Null

$windowTitle =
    $title.ToString()

if (
    $windowTitle -notmatch
    "${browserName}"
) {
    Write-Output "NOT_BROWSER"
    exit 0
}

$wshell =
    New-Object -ComObject WScript.Shell

$wshell.SendKeys("^w")

Write-Output "SUCCESS"
`;


  try {

    const {
      stdout,
    } =
      await execFileAsync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-Command",
          script,
        ],
        {
          windowsHide: true,
        }
      );


    if (
      stdout.trim() ===
      "NOT_BROWSER"
    ) {
      return {
        success: false,

        message:
          `The active window is not ${browserName}.`,
      };
    }


    return {
      success: true,

      message:
        `Closed the active ${browserName} tab.`,
    };

  } catch (error) {

    return {
      success: false,

      message:
        error.message,
    };
  }
}


/*
============================================================
WINDOW CONTROL
============================================================
*/

async function windowControl({
  action,
}) {
  const normalized =
    String(
      action || ""
    )
      .trim()
      .toLowerCase();


  if (
    normalized !== "minimize" &&
    normalized !== "maximize"
  ) {
    return {
      success: false,

      message:
        "Action must be minimize or maximize.",
    };
  }


  const showCommand =
    normalized === "minimize"
      ? 6
      : 3;


  const script = `
Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class JarvisWindow {

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(
        IntPtr hWnd,
        int nCmdShow
    );
}
"@

$handle =
    [JarvisWindow]::GetForegroundWindow()

if ($handle -eq [IntPtr]::Zero) {
    Write-Output "NO_WINDOW"
    exit 0
}

[JarvisWindow]::ShowWindow(
    $handle,
    ${showCommand}
)

Write-Output "SUCCESS"
`;


  try {

    const {
      stdout,
    } =
      await execFileAsync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-Command",
          script,
        ],
        {
          windowsHide: true,
        }
      );


    if (
      stdout.trim() ===
      "NO_WINDOW"
    ) {
      return {
        success: false,

        message:
          "No active window found.",
      };
    }


    return {
      success: true,

      message:
        `Active window ${normalized}d.`,
    };

  } catch (error) {

    return {
      success: false,

      message:
        error.message,
    };
  }
}


/*
============================================================
LOCK PC
============================================================
*/

async function lockPC() {

  try {

    await execFileAsync(
      "rundll32.exe",
      [
        "user32.dll,LockWorkStation",
      ]
    );


    return {
      success: true,

      message:
        "PC locked.",
    };

  } catch (error) {

    return {
      success: false,

      message:
        error.message,
    };
  }
}


/*
============================================================
POWER CONTROL
============================================================
*/

async function powerControl({
  action,
  confirmed,
}) {
  const normalized =
    String(
      action || ""
    )
      .trim()
      .toLowerCase();


  if (
    normalized !== "shutdown" &&
    normalized !== "restart"
  ) {
    return {
      success: false,

      message:
        "Action must be shutdown or restart.",
    };
  }


  if (
    confirmed !== true
  ) {
    return {
      success: false,

      requires_confirmation:
        true,

      message:
        `Confirmation is required before ${normalized}.`,
    };
  }


  try {

    await execFileAsync(
      "shutdown.exe",
      normalized ===
        "shutdown"
        ? [
            "/s",
            "/t",
            "0",
          ]
        : [
            "/r",
            "/t",
            "0",
          ]
    );


    return {
      success: true,

      message:
        `${normalized} initiated.`,
    };

  } catch (error) {

    return {
      success: false,

      message:
        error.message,
    };
  }
}


/*
============================================================
OPEN WEBSITE
============================================================
*/

async function openWebsite({
  url,
}) {
  let clean =
    String(
      url || ""
    ).trim();


  if (
    !/^https?:\/\//i.test(
      clean
    )
  ) {
    clean =
      `https://${clean}`;
  }


  try {

    const parsed =
      new URL(clean);


    if (
      ![
        "http:",
        "https:",
      ].includes(
        parsed.protocol
      )
    ) {
      throw new Error(
        "Only HTTP and HTTPS URLs are allowed."
      );
    }


    await execFileAsync(
      "cmd.exe",
      [
        "/c",
        "start",
        "",
        clean,
      ]
    );


    return {
      success: true,

      message:
        `Opened ${clean}.`,

      url:
        clean,
    };

  } catch (error) {

    return {
      success: false,

      message:
        error.message,
    };
  }
}


/*
============================================================
GOOGLE SEARCH
============================================================
*/

async function searchGoogle({
  query,
}) {
  const clean =
    String(
      query || ""
    ).trim();


  if (!clean) {
    return {
      success: false,

      message:
        "Search query is required.",
    };
  }


  const url =
    `https://www.google.com/search?q=${encodeURIComponent(
      clean
    )}`;


  try {

    await execFileAsync(
      "cmd.exe",
      [
        "/c",
        "start",
        "",
        url,
      ]
    );


    return {
      success: true,

      message:
        `Searching Google for ${clean}.`,
    };

  } catch (error) {

    return {
      success: false,

      message:
        error.message,
    };
  }
}


/*
============================================================
OPEN PATH
============================================================
*/

async function openPath({
  path: targetPath,
}) {
  let clean =
    String(
      targetPath || ""
    ).trim();


  if (!clean) {
    return {
      success: false,

      message:
        "Path is required.",
    };
  }


  clean =
    clean.replace(
      /^%USERPROFILE%/i,
      os.homedir()
    );


  clean =
    clean.replace(
      /^~(?=\\|\/|$)/,
      os.homedir()
    );


  if (
    !fs.existsSync(clean)
  ) {
    return {
      success: false,

      message:
        `Path does not exist: ${clean}`,
    };
  }


  try {

    await execFileAsync(
      "explorer.exe",
      [
        clean,
      ]
    );


    return {
      success: true,

      message:
        `Opened ${clean}.`,
    };

  } catch (error) {

    return {
      success: false,

      message:
        error.message,
    };
  }
}


/*
============================================================
VOLUME CONTROL
============================================================
*/

async function volumeControl({
  action,
  level,
}) {
  const normalized =
    String(
      action || ""
    )
      .trim()
      .toLowerCase();


  if (
    ![
      "up",
      "down",
      "mute",
      "unmute",
      "set",
    ].includes(
      normalized
    )
  ) {
    return {
      success: false,

      message:
        "Invalid volume action.",
    };
  }


  if (
    normalized ===
    "set"
  ) {
    const value =
      Number(level);


    if (
      !Number.isFinite(value) ||
      value < 0 ||
      value > 100
    ) {
      return {
        success: false,

        message:
          "Volume must be between 0 and 100.",
      };
    }
  }


  /*
  Uses Windows PowerShell
  and the Core Audio interface.
  */

  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

namespace JarvisAudio {

    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"),
     InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]

    interface IAudioEndpointVolume {

        int RegisterControlChangeNotify(IntPtr pNotify);

        int UnregisterControlChangeNotify(IntPtr pNotify);

        int GetChannelCount(out uint count);

        int SetMasterVolumeLevel(
            float level,
            Guid eventContext
        );

        int SetMasterVolumeLevelScalar(
            float level,
            Guid eventContext
        );

        int GetMasterVolumeLevel(
            out float level
        );

        int GetMasterVolumeLevelScalar(
            out float level
        );

        int SetMute(
            [MarshalAs(UnmanagedType.Bool)]
            bool mute,
            Guid eventContext
        );

        int GetMute(
            out bool mute
        );
    }


    [Guid("D666063F-1587-4E43-81F1-B948E807363F"),
     InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]

    interface IMMDevice {

        int Activate(
            ref Guid id,
            int clsCtx,
            IntPtr activationParams,
            out IAudioEndpointVolume volume
        );
    }


    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"),
     InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]

    interface IMMDeviceEnumerator {

        int NotUsed();

        int GetDefaultAudioEndpoint(
            int dataFlow,
            int role,
            out IMMDevice endpoint
        );
    }


    public class AudioManager {

        public static IAudioEndpointVolume GetVolume() {

            var enumerator =
                (IMMDeviceEnumerator)
                Activator.CreateInstance(
                    Type.GetTypeFromCLSID(
                        new Guid(
                            "BCDE0395-E52F-467C-8E3D-C4579291692E"
                        )
                    )
                );

            IMMDevice device;

            enumerator.GetDefaultAudioEndpoint(
                0,
                1,
                out device
            );

            Guid iid =
                new Guid(
                    "5CDF2C82-841E-4546-9722-0CF74078229A"
                );

            IAudioEndpointVolume volume;

            device.Activate(
                ref iid,
                23,
                IntPtr.Zero,
                out volume
            );

            return volume;
        }
    }
}
"@

$volume =
    [JarvisAudio.AudioManager]::GetVolume()

$guid =
    [Guid]::Empty

$action =
    "${normalized}"

if ($action -eq "mute") {

    $volume.SetMute(
        $true,
        $guid
    )

}
elseif ($action -eq "unmute") {

    $volume.SetMute(
        $false,
        $guid
    )

}
elseif ($action -eq "up") {

    $current = 0.0

    $volume.GetMasterVolumeLevelScalar(
        [ref]$current
    )

    $new =
        [Math]::Min(
            1.0,
            $current + 0.10
        )

    $volume.SetMasterVolumeLevelScalar(
        $new,
        $guid
    )

}
elseif ($action -eq "down") {

    $current = 0.0

    $volume.GetMasterVolumeLevelScalar(
        [ref]$current
    )

    $new =
        [Math]::Max(
            0.0,
            $current - 0.10
        )

    $volume.SetMasterVolumeLevelScalar(
        $new,
        $guid
    )

}
elseif ($action -eq "set") {

    $new =
        [double]${level} / 100.0

    $volume.SetMasterVolumeLevelScalar(
        $new,
        $guid
    )
}

Write-Output "SUCCESS"
`;


  try {

    await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        script,
      ],
      {
        windowsHide: true,
      }
    );


    return {
      success: true,

      message:
        "Volume command completed.",
    };

  } catch (error) {

    return {
      success: false,

      message:
        error.message,
    };
  }
}


/*
============================================================
SCREENSHOT
============================================================
*/

async function takeScreenshot() {

  const pictures =
    path.join(
      os.homedir(),
      "Pictures"
    );


  const folder =
    path.join(
      pictures,
      "JARVIS Screenshots"
    );


  await fs.promises.mkdir(
    folder,
    {
      recursive: true,
    }
  );


  const timestamp =
    new Date()
      .toISOString()
      .replace(
        /[:.]/g,
        "-"
      );


  const output =
    path.join(
      folder,
      `JARVIS-${timestamp}.png`
    );


  const escaped =
    output.replace(
      /'/g,
      "''"
    );


  const script = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$bounds =
    [System.Windows.Forms.SystemInformation]::VirtualScreen

$bitmap =
    New-Object System.Drawing.Bitmap(
        $bounds.Width,
        $bounds.Height
    )

$graphics =
    [System.Drawing.Graphics]::FromImage(
        $bitmap
    )

$graphics.CopyFromScreen(
    $bounds.Left,
    $bounds.Top,
    0,
    0,
    $bitmap.Size
)

$bitmap.Save(
    '${escaped}',
    [System.Drawing.Imaging.ImageFormat]::Png
)

$graphics.Dispose()
$bitmap.Dispose()

Write-Output "SUCCESS"
`;


  try {

    await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        script,
      ],
      {
        windowsHide: true,
      }
    );


    return {
      success: true,

      message:
        `Screenshot saved to ${output}.`,

      path:
        output,
    };

  } catch (error) {

    return {
      success: false,

      message:
        error.message,
    };
  }
}


/*
============================================================
ANALYZE SCREEN
============================================================
*/

async function analyzeScreen({
  question,
}) {
  const userQuestion =
    String(
      question ||
        "Describe what is visible on the screen."
    ).trim();


  const tempDir =
    path.join(
      os.tmpdir(),
      "jarvis"
    );


  const screenshotPath =
    path.join(
      tempDir,
      `jarvis-screen-${Date.now()}.png`
    );


  try {

    await fs.promises.mkdir(
      tempDir,
      {
        recursive: true,
      }
    );


    const escaped =
      screenshotPath.replace(
        /'/g,
        "''"
      );


    const script = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$bounds =
    [System.Windows.Forms.SystemInformation]::VirtualScreen

$bitmap =
    New-Object System.Drawing.Bitmap(
        $bounds.Width,
        $bounds.Height
    )

$graphics =
    [System.Drawing.Graphics]::FromImage(
        $bitmap
    )

$graphics.CopyFromScreen(
    $bounds.Left,
    $bounds.Top,
    0,
    0,
    $bitmap.Size
)

$bitmap.Save(
    '${escaped}',
    [System.Drawing.Imaging.ImageFormat]::Png
)

$graphics.Dispose()
$bitmap.Dispose()

Write-Output "SUCCESS"
`;


    await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        script,
      ],
      {
        windowsHide: true,
      }
    );


    const imageBuffer =
      await fs.promises.readFile(
        screenshotPath
      );


    const base64Image =
      imageBuffer.toString(
        "base64"
      );


    const response =
      await ai.models.generateContent({
        model:
          MODEL,

        contents: [
          {
            role:
              "user",

            parts: [

              {
                text: `
You are JARVIS, a desktop computer vision assistant.

Analyze the screenshot carefully.

User question:
${userQuestion}

Rules:
- Describe only what is visible.
- Do not invent UI elements.
- Identify the active application if possible.
- Read important visible text.
- Identify errors and warnings.
- Identify buttons, dialogs and menus.
- If code is visible, explain what is visible.
- If the user asks where something is, describe its approximate location.
- If something cannot be determined, say so.
- Keep the answer concise because it will be spoken aloud.
`,
              },

              {
                inlineData: {
                  mimeType:
                    "image/png",

                  data:
                    base64Image,
                },
              },
            ],
          },
        ],

        config: {
          temperature:
            0.2,
        },
      });


    const analysis =
      response.text ||
      "I could not determine what is visible on the screen.";


    try {
      await fs.promises.unlink(
        screenshotPath
      );
    } catch {}


    return {
      success: true,

      analysis,

      question:
        userQuestion,
    };

  } catch (error) {

    try {
      await fs.promises.unlink(
        screenshotPath
      );
    } catch {}


    return {
      success: false,

      message:
        `Screen analysis failed: ${error.message}`,
    };
  }
}


/*
============================================================
RUNNING APPS
============================================================
*/

async function listRunningApps() {

  const script = `
Get-Process |
Where-Object {
    $_.MainWindowHandle -ne 0
} |
Select-Object ProcessName, Id, MainWindowTitle |
Sort-Object ProcessName |
ConvertTo-Json -Compress
`;


  try {

    const {
      stdout,
    } =
      await execFileAsync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-Command",
          script,
        ],
        {
          windowsHide: true,
        }
      );


    if (
      !stdout.trim()
    ) {
      return {
        success: true,

        applications: [],
      };
    }


    let apps =
      JSON.parse(
        stdout.trim()
      );


    if (
      !Array.isArray(apps)
    ) {
      apps = [
        apps,
      ];
    }


    return {
      success: true,

      applications:
        apps.map(
          (app) => ({
            name:
              app.ProcessName,

            pid:
              app.Id,

            window:
              app.MainWindowTitle ||
              "",
          })
        ),
    };

  } catch (error) {

    return {
      success: false,

      message:
        error.message,
    };
  }
}


/*
============================================================
CURRENT TIME
============================================================
*/

async function getCurrentTime() {

  const now =
    new Date();


  return {
    success: true,

    time:
      now.toLocaleTimeString(),

    date:
      now.toLocaleDateString(
        undefined,
        {
          weekday:
            "long",

          day:
            "2-digit",

          month:
            "long",

          year:
            "numeric",
        }
      ),

    timezone:
      Intl.DateTimeFormat()
        .resolvedOptions()
        .timeZone,
  };
}


/*
============================================================
SYSTEM INFO
============================================================
*/

async function getSystemInfo() {

  const total =
    os.totalmem();

  const free =
    os.freemem();


  return {
    success: true,

    platform:
      process.platform,

    release:
      os.release(),

    architecture:
      os.arch(),

    hostname:
      os.hostname(),

    cpu_count:
      os.cpus().length,

    cpu_model:
      os.cpus()[0]?.model ||
      "Unknown",

    memory_total_gb:
      Number(
        (
          total /
          1024 ** 3
        ).toFixed(2)
      ),

    memory_available_gb:
      Number(
        (
          free /
          1024 ** 3
        ).toFixed(2)
      ),
  };
}


/*
============================================================
CREATE FOLDER
============================================================
*/

async function createFolder({
  folder_name,
}) {
  const safeName =
    String(
      folder_name || ""
    ).trim();


  if (
    !safeName ||
    safeName.length > 80
  ) {
    return {
      success: false,

      message:
        "Folder name must be 1-80 characters.",
    };
  }


  if (
    /[<>:"/\\|?*]/.test(
      safeName
    )
  ) {
    return {
      success: false,

      message:
        "Folder name contains invalid Windows characters.",
    };
  }


  if (
    safeName === "." ||
    safeName === ".." ||
    safeName.includes("..")
  ) {
    return {
      success: false,

      message:
        "Invalid folder name.",
    };
  }


  const target =
    path.join(
      os.homedir(),
      safeName
    );


  try {

    await fs.promises.mkdir(
      target
    );


    return {
      success: true,

      message:
        `Created folder: ${target}`,

      path:
        target,
    };

  } catch (error) {

    if (
      error.code ===
      "EEXIST"
    ) {
      return {
        success: false,

        message:
          `Folder already exists: ${target}`,

        path:
          target,
      };
    }


    return {
      success: false,

      message:
        `Could not create folder: ${error.message}`,
    };
  }
}


/*
============================================================
WRITE TO NOTEPAD
============================================================

Uses the Windows clipboard + paste.

This is much more reliable for:
- multiline text
- Python code
- JavaScript code
- indentation
- long text
============================================================
*/

async function writeNotepad({
  text,
}) {
  const content =
    String(
      text ?? ""
    );


  if (
    !content
  ) {
    return {
      success: false,

      message:
        "There is no text to write.",
    };
  }


  /*
  Base64 encode the text in Node.

  This avoids problems with:
  quotes,
  newlines,
  Unicode,
  special characters.
  */

  const encoded =
    Buffer.from(
      content,
      "utf16le"
    ).toString(
      "base64"
    );


  const script = `
$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Windows.Forms

$base64 =
    '${encoded}'

$bytes =
    [Convert]::FromBase64String(
        $base64
    )

$text =
    [System.Text.Encoding]::Unicode.GetString(
        $bytes
    )

Set-Clipboard -Value $text


Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class JarvisNotepad {

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(
        IntPtr hWnd
    );

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(
        IntPtr hWnd,
        int nCmdShow
    );
}
"@


$process =
    Get-Process notepad -ErrorAction SilentlyContinue |
    Where-Object {
        $_.MainWindowHandle -ne 0
    } |
    Select-Object -First 1


if ($null -eq $process) {

    Start-Process notepad.exe

    Start-Sleep -Milliseconds 1000

    $process =
        Get-Process notepad -ErrorAction SilentlyContinue |
        Where-Object {
            $_.MainWindowHandle -ne 0
        } |
        Select-Object -First 1
}


if ($null -eq $process) {
    throw "Could not find a Notepad window."
}


$handle =
    $process.MainWindowHandle


[JarvisNotepad]::ShowWindow(
    $handle,
    9
)

[JarvisNotepad]::SetForegroundWindow(
    $handle
)

Start-Sleep -Milliseconds 300

$wshell =
    New-Object -ComObject WScript.Shell

$wshell.SendKeys("^v")

Write-Output "SUCCESS"
`;


  try {

    await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        script,
      ],
      {
        windowsHide: true,
        maxBuffer:
          1024 * 1024 * 10,
      }
    );


    return {
      success: true,

      message:
        "Text written to Notepad.",

      characters:
        content.length,
    };

  } catch (error) {

    return {
      success: false,

      message:
        `Could not write to Notepad: ${error.message}`,
    };
  }
}


/*
============================================================
CLEAR NOTEPAD
============================================================
*/

async function clearNotepad() {

  const script = `
$process =
    Get-Process notepad -ErrorAction SilentlyContinue |
    Where-Object {
        $_.MainWindowHandle -ne 0
    } |
    Select-Object -First 1


if ($null -eq $process) {
    throw "Notepad is not currently open."
}


Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class JarvisNotepad {

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(
        IntPtr hWnd
    );

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(
        IntPtr hWnd,
        int nCmdShow
    );
}
"@


$handle =
    $process.MainWindowHandle


[JarvisNotepad]::ShowWindow(
    $handle,
    9
)

[JarvisNotepad]::SetForegroundWindow(
    $handle
)

Start-Sleep -Milliseconds 300

$wshell =
    New-Object -ComObject WScript.Shell

$wshell.SendKeys("^a")

Start-Sleep -Milliseconds 100

$wshell.SendKeys("{BACKSPACE}")

Write-Output "SUCCESS"
`;


  try {

    await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        script,
      ],
      {
        windowsHide: true,
      }
    );


    return {
      success: true,

      message:
        "Notepad was cleared.",
    };

  } catch (error) {

    return {
      success: false,

      message:
        error.message,
    };
  }
}


/*
============================================================
CENTRAL TOOL EXECUTOR
============================================================
*/

async function executeTool(
  name,
  args
) {

  const functions = {

    open_application:
      openApplication,

    close_application:
      closeApplication,

    close_browser_tab:
      closeBrowserTab,

    window_control:
      windowControl,

    lock_pc:
      lockPC,

    power_control:
      powerControl,

    open_website:
      openWebsite,

    search_google:
      searchGoogle,

    open_path:
      openPath,

    volume_control:
      volumeControl,

    take_screenshot:
      takeScreenshot,

    analyze_screen:
      analyzeScreen,

    list_running_apps:
      listRunningApps,

    get_current_time:
      getCurrentTime,

    get_system_info:
      getSystemInfo,

    create_folder:
      createFolder,

    write_notepad:
      writeNotepad,

    clear_notepad:
      clearNotepad,
  };


  const fn =
    functions[name];


  if (!fn) {
    return {
      success: false,

      message:
        `Unknown tool: ${name}`,
    };
  }


  try {

    return await fn(
      args || {}
    );

  } catch (error) {

    console.error(
      `Tool ${name} failed:`,
      error
    );


    return {
      success: false,

      message:
        error.message,
    };
  }
}


/*
============================================================
LIVE TOKEN
============================================================
*/

app.get(
  "/api/live-token",
  async (
    _req,
    res
  ) => {

    try {

      const expireTime =
        new Date(
          Date.now() +
            30 * 60 * 1000
        ).toISOString();


      const token =
        await liveAI.authTokens.create({
          config: {

            uses:
              1,

            expireTime,

            liveConnectConstraints: {

              model:
                LIVE_MODEL,

              config: {

                sessionResumption:
                  {},

                responseModalities: [
                  "AUDIO",
                ],

                tools:
                  toolsConfig,

                systemInstruction: {
                  parts: [
                    {
                      text:
                        SYSTEM_INSTRUCTION,
                    },
                  ],
                },
              },
            },
          },
        });


      res.json({
        token:
          token.name,
      });

    } catch (error) {

      console.error(
        "Live token error:",
        error
      );


      res.status(
        500
      ).json({
        error:
          error.message,
      });
    }
  }
);


/*
============================================================
EXECUTE TOOL API
============================================================
*/

app.post(
  "/api/execute-tool",
  async (
    req,
    res
  ) => {

    const name =
      String(
        req.body?.name || ""
      ).trim();


    const args =
      req.body?.args &&
      typeof req.body.args ===
        "object"
        ? req.body.args
        : {};


    if (!name) {

      return res.status(
        400
      ).json({
        success:
          false,

        message:
          "Tool name is required.",
      });
    }


    console.log(
      "\n========================================"
    );

    console.log(
      "[JARVIS TOOL]",
      name
    );

    console.log(
      "[ARGS]",
      args
    );


    try {

      const result =
        await executeTool(
          name,
          args
        );


      console.log(
        "[RESULT]",
        result
      );


      console.log(
        "========================================\n"
      );


      return res.json(
        result
      );

    } catch (error) {

      console.error(
        "[TOOL ERROR]",
        error
      );


      return res.status(
        500
      ).json({
        success:
          false,

        message:
          error.message,
      });
    }
  }
);


/*
============================================================
HEALTH
============================================================
*/

app.get(
  "/api/health",
  (
    _req,
    res
  ) => {

    res.json({
      status:
        "online",

      model:
        MODEL,

      live_model:
        LIVE_MODEL,

      runtime:
        "node",

      features: [
        "desktop-control",
        "multi-step-tools",
        "screen-understanding",
        "notepad-writing",
      ],
    });
  }
);


/*
============================================================
NORMAL CHAT
============================================================
*/

app.post(
  "/api/chat",
  async (
    req,
    res
  ) => {

    const message =
      String(
        req.body?.message || ""
      ).trim();


    if (!message) {

      return res.status(
        400
      ).json({
        detail:
          "Message is required.",
      });
    }


    try {

      const response =
        await ai.models.generateContent({
          model:
            MODEL,

          contents:
            message,

          config: {
            systemInstruction:
              SYSTEM_INSTRUCTION,

            tools:
              toolsConfig,

            temperature:
              0.6,
          },
        });


      res.json({
        response:
          response.text ||
          "I could not generate a response.",
      });

    } catch (error) {

      console.error(
        "Chat error:",
        error
      );


      res.status(
        500
      ).json({
        detail:
          error.message,
      });
    }
  }
);


/*
============================================================
START SERVER
============================================================
*/

app.listen(
  PORT,
  () => {

    console.log("");

    console.log(
      "=============================================="
    );

    console.log(
      "       JARVIS GEMINI BACKEND"
    );

    console.log(
      "=============================================="
    );

    console.log(
      `Runtime       : Node.js`
    );

    console.log(
      `Model         : ${MODEL}`
    );

    console.log(
      `Live Model    : ${LIVE_MODEL}`
    );

    console.log(
      `Server        : http://localhost:${PORT}`
    );

    console.log(
      `Screen Vision : ENABLED`
    );

    console.log(
      `Notepad Write : ENABLED`
    );

    console.log(
      "=============================================="
    );

    console.log("");
  }
);