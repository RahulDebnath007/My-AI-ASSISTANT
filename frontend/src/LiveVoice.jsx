import {
  useEffect,
  useRef,
  useState,
} from "react";


const LIVE_MODEL =
  "gemini-3.1-flash-live-preview";


const LIVE_WS_URL =
  "wss://generativelanguage.googleapis.com/ws/" +
  "google.ai.generativelanguage.v1beta.GenerativeService." +
  "BidiGenerateContentConstrained";


const API_BASE =
  "http://localhost:8000";


/*
============================================================
AUDIO HELPERS
============================================================
*/

function float32ToInt16(
  float32Array
) {
  const output =
    new Int16Array(
      float32Array.length
    );


  for (
    let i = 0;
    i < float32Array.length;
    i++
  ) {

    const sample =
      Math.max(
        -1,
        Math.min(
          1,
          float32Array[i]
        )
      );


    output[i] =
      sample < 0
        ? sample * 0x8000
        : sample * 0x7fff;
  }


  return output;
}


function resampleAudio(
  input,
  inputRate,
  outputRate
) {

  if (
    inputRate ===
    outputRate
  ) {
    return input;
  }


  const ratio =
    inputRate /
    outputRate;


  const outputLength =
    Math.round(
      input.length /
        ratio
    );


  const output =
    new Float32Array(
      outputLength
    );


  for (
    let i = 0;
    i < outputLength;
    i++
  ) {

    const position =
      i * ratio;


    const index =
      Math.floor(
        position
      );


    const fraction =
      position -
      index;


    const sample1 =
      input[index] || 0;


    const sample2 =
      input[index + 1] !==
      undefined
        ? input[index + 1]
        : sample1;


    output[i] =
      sample1 +
      (sample2 - sample1) *
        fraction;
  }


  return output;
}


function int16ToBase64(
  int16Array
) {

  const bytes =
    new Uint8Array(
      int16Array.buffer,
      int16Array.byteOffset,
      int16Array.byteLength
    );


  let binary = "";


  const chunkSize =
    0x8000;


  for (
    let i = 0;
    i < bytes.length;
    i += chunkSize
  ) {

    const chunk =
      bytes.subarray(
        i,
        Math.min(
          i + chunkSize,
          bytes.length
        )
      );


    binary +=
      String.fromCharCode(
        ...chunk
      );
  }


  return btoa(
    binary
  );
}


function base64ToInt16(
  base64
) {

  const binary =
    atob(base64);


  const bytes =
    new Uint8Array(
      binary.length
    );


  for (
    let i = 0;
    i < binary.length;
    i++
  ) {

    bytes[i] =
      binary.charCodeAt(i);
  }


  return new Int16Array(
    bytes.buffer,
    bytes.byteOffset,
    Math.floor(
      bytes.byteLength / 2
    )
  );
}


/*
============================================================
COMPONENT
============================================================
*/

export default function LiveVoice({
  onUserTranscript,
  onAssistantTranscript,
  onStatus,
  onError,
  className = "",
  children,
}) {

  const [
    active,
    setActive,
  ] =
    useState(false);


  const [
    status,
    setStatus,
  ] =
    useState("READY");


  /*
  WebSocket
  */

  const socketRef =
    useRef(null);


  /*
  Microphone
  */

  const micStreamRef =
    useRef(null);

  const inputContextRef =
    useRef(null);

  const processorRef =
    useRef(null);

  const sourceRef =
    useRef(null);


  /*
  Output
  */

  const outputContextRef =
    useRef(null);


  /*
  Runtime
  */

  const isActiveRef =
    useRef(false);

  const setupCompleteRef =
    useRef(false);


  /*
  Audio scheduling
  */

  const nextPlayTimeRef =
    useRef(0);


  /*
  Transcript
  */

  const assistantTextRef =
    useRef("");


  /*
============================================================
STATUS
============================================================
*/

  function updateStatus(
    value
  ) {

    setStatus(
      value
    );


    if (onStatus) {
      onStatus(
        value
      );
    }
  }


  /*
============================================================
GET LIVE TOKEN
============================================================
*/

  async function getLiveToken() {

    const response =
      await fetch(
        `${API_BASE}/api/live-token`
      );


    if (!response.ok) {

      throw new Error(
        `Live token request failed: ${response.status}`
      );
    }


    const data =
      await response.json();


    if (!data.token) {

      throw new Error(
        "Backend did not return a Gemini Live token."
      );
    }


    return data.token;
  }


  /*
============================================================
PLAY GEMINI AUDIO
============================================================
*/

  function playAudioChunk(
    base64Audio
  ) {

    if (
      !outputContextRef.current
    ) {

      outputContextRef.current =
        new AudioContext({
          sampleRate:
            24000,
        });
    }


    const audioContext =
      outputContextRef.current;


    const pcm =
      base64ToInt16(
        base64Audio
      );


    const audioBuffer =
      audioContext.createBuffer(
        1,
        pcm.length,
        24000
      );


    const channel =
      audioBuffer.getChannelData(
        0
      );


    for (
      let i = 0;
      i < pcm.length;
      i++
    ) {

      channel[i] =
        pcm[i] / 32768;
    }


    const source =
      audioContext.createBufferSource();


    source.buffer =
      audioBuffer;


    source.connect(
      audioContext.destination
    );


    const now =
      audioContext.currentTime;


    if (
      nextPlayTimeRef.current <
      now
    ) {

      nextPlayTimeRef.current =
        now;
    }


    source.start(
      nextPlayTimeRef.current
    );


    nextPlayTimeRef.current +=
      audioBuffer.duration;
  }


  /*
============================================================
EXECUTE BACKEND TOOL
============================================================
*/

  async function executeBackendTool(
    name,
    args
  ) {

    console.log(
      "➡️ JARVIS TOOL:",
      name,
      args
    );


    const response =
      await fetch(
        `${API_BASE}/api/execute-tool`,
        {
          method:
            "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body:
            JSON.stringify({
              name,

              args:
                args || {},
            }),
        }
      );


    let data;


    try {

      data =
        await response.json();

    } catch {

      data = {
        success:
          false,

        message:
          "Backend returned an invalid response.",
      };
    }


    if (
      !response.ok
    ) {

      throw new Error(
        data?.message ||
          data?.detail ||
          `Tool request failed: ${response.status}`
      );
    }


    return data;
  }


  /*
============================================================
SEND TOOL RESPONSE TO GEMINI
============================================================
*/

  function sendToolResponses(
    functionResponses
  ) {

    const socket =
      socketRef.current;


    if (
      !socket ||
      socket.readyState !==
        WebSocket.OPEN
    ) {

      console.error(
        "WebSocket is not open."
      );

      return;
    }


    socket.send(
      JSON.stringify({
        toolResponse: {
          functionResponses,
        },
      })
    );
  }


  /*
============================================================
HANDLE MULTIPLE TOOL CALLS
============================================================

Example:

open_application
       ↓
write_notepad
       ↓
window_control

============================================================
*/

  async function handleLiveToolCalls(
    toolCall
  ) {

    const functionCalls =
      Array.isArray(
        toolCall?.functionCalls
      )
        ? toolCall.functionCalls
        : [];


    if (
      functionCalls.length ===
      0
    ) {

      console.warn(
        "Gemini sent an empty tool call."
      );

      return;
    }


    console.log(
      "🛠️ JARVIS requested:",
      functionCalls
    );


    const functionResponses =
      [];


    /*
    Execute tools sequentially.
    */

    for (
      const call of functionCalls
    ) {

      const name =
        String(
          call?.name || ""
        );


      const args =
        call?.args || {};


      const callId =
        call?.id;


      console.log(
        `🛠️ Executing ${name}:`,
        args
      );


      try {

        const result =
          await executeBackendTool(
            name,
            args
          );


        functionResponses.push({

          id:
            callId,

          name,

          response:
            result,
        });


        console.log(
          `✅ ${name}:`,
          result
        );

      } catch (error) {

        const result = {

          success:
            false,

          message:
            error?.message ||
            `Tool ${name} failed.`,
        };


        functionResponses.push({

          id:
            callId,

          name,

          response:
            result,
        });


        console.error(
          `❌ ${name}:`,
          error
        );
      }
    }


    /*
    Send results back.
    */

    sendToolResponses(
      functionResponses
    );
  }


  /*
============================================================
HANDLE GEMINI MESSAGE
============================================================
*/

  function handleServerMessage(
    message
  ) {

    /*
    ----------------------------------------------------------
    SETUP COMPLETE
    ----------------------------------------------------------
    */

    if (
      message.setupComplete
    ) {

      console.log(
        "✅ Gemini Live setup complete."
      );


      setupCompleteRef.current =
        true;


      startMicrophone();


      return;
    }


    /*
    ----------------------------------------------------------
    SERVER CONTENT
    ----------------------------------------------------------
    */

    if (
      message.serverContent
    ) {

      const content =
        message.serverContent;


      /*
      USER TRANSCRIPT
      */

      if (
        content
          .inputTranscription
          ?.text
      ) {

        const text =
          content
            .inputTranscription
            .text;


        console.log(
          "USER:",
          text
        );


        if (
          onUserTranscript
        ) {

          onUserTranscript(
            text
          );
        }
      }


      /*
      JARVIS TRANSCRIPT
      */

      if (
        content
          .outputTranscription
          ?.text
      ) {

        const text =
          content
            .outputTranscription
            .text;


        assistantTextRef.current +=
          text;


        console.log(
          "JARVIS:",
          assistantTextRef.current
        );


        if (
          onAssistantTranscript
        ) {

          onAssistantTranscript(
            assistantTextRef.current
          );
        }
      }


      /*
      AUDIO
      */

      if (
        content.modelTurn?.parts
      ) {

        for (
          const part of
            content.modelTurn.parts
        ) {

          if (
            part.inlineData
              ?.data
          ) {

            playAudioChunk(
              part.inlineData.data
            );
          }


          if (
            part.text &&
            !content.outputTranscription
          ) {

            assistantTextRef.current +=
              part.text;


            if (
              onAssistantTranscript
            ) {

              onAssistantTranscript(
                assistantTextRef.current
              );
            }
          }
        }
      }


      /*
      TURN COMPLETE
      */

      if (
        content.turnComplete
      ) {

        console.log(
          "Gemini turn complete."
        );


        assistantTextRef.current =
          "";
      }


      /*
      INTERRUPTION
      */

      if (
        content.interrupted
      ) {

        console.log(
          "Gemini response interrupted."
        );


        nextPlayTimeRef.current =
          0;
      }
    }


    /*
    ----------------------------------------------------------
    SESSION RESUMPTION
    ----------------------------------------------------------
    */

    if (
      message.sessionResumptionUpdate
    ) {

      console.log(
        "Session update:",
        message.sessionResumptionUpdate
      );
    }


    /*
    ----------------------------------------------------------
    TOOL CALL
    ----------------------------------------------------------
    */

    if (
      message.toolCall
    ) {

      handleLiveToolCalls(
        message.toolCall
      ).catch(
        (error) => {

          console.error(
            "Tool handling error:",
            error
          );
        }
      );
    }
  }


  /*
============================================================
START MICROPHONE
============================================================
*/

  async function startMicrophone() {

    if (
      !isActiveRef.current
    ) {
      return;
    }


    try {

      const stream =
        await navigator.mediaDevices
          .getUserMedia({
            audio: {

              channelCount:
                1,

              echoCancellation:
                true,

              noiseSuppression:
                true,

              autoGainControl:
                true,
            },
          });


      micStreamRef.current =
        stream;


      const audioContext =
        new AudioContext();


      inputContextRef.current =
        audioContext;


      await audioContext.resume();


      const source =
        audioContext
          .createMediaStreamSource(
            stream
          );


      sourceRef.current =
        source;


      const processor =
        audioContext
          .createScriptProcessor(
            4096,
            1,
            1
          );


      processorRef.current =
        processor;


      processor.onaudioprocess =
        (event) => {

          if (
            !isActiveRef.current ||
            !setupCompleteRef.current
          ) {

            return;
          }


          const socket =
            socketRef.current;


          if (
            !socket ||
            socket.readyState !==
              WebSocket.OPEN
          ) {

            return;
          }


          const input =
            event.inputBuffer
              .getChannelData(
                0
              );


          const resampled =
            resampleAudio(
              input,

              audioContext.sampleRate,

              16000
            );


          const pcm =
            float32ToInt16(
              resampled
            );


          const base64 =
            int16ToBase64(
              pcm
            );


          socket.send(
            JSON.stringify({
              realtimeInput: {

                audio: {

                  data:
                    base64,

                  mimeType:
                    "audio/pcm;rate=16000",
                },
              },
            })
          );
        };


      source.connect(
        processor
      );


      /*
      Keep processor alive
      without sending audio
      to speakers.
      */

      const silentGain =
        audioContext
          .createGain();


      silentGain.gain.value =
        0;


      processor.connect(
        silentGain
      );


      silentGain.connect(
        audioContext.destination
      );


      updateStatus(
        "LISTENING"
      );


      console.log(
        "🎤 Microphone streaming."
      );

    } catch (error) {

      console.error(
        "Microphone error:",
        error
      );


      updateStatus(
        "MIC ERROR"
      );


      if (onError) {

        onError(
          error.message ||
            "Could not access microphone."
        );
      }


      stopVoice();
    }
  }


  /*
============================================================
START GEMINI LIVE
============================================================
*/

  async function startVoice() {

    if (
      isActiveRef.current
    ) {

      return;
    }


    try {

      isActiveRef.current =
        true;


      setActive(
        true
      );


      setupCompleteRef.current =
        false;


      assistantTextRef.current =
        "";


      nextPlayTimeRef.current =
        0;


      updateStatus(
        "CONNECTING"
      );


      if (
        !navigator.mediaDevices ||
        !navigator.mediaDevices
          .getUserMedia
      ) {

        throw new Error(
          "This browser does not support microphone access."
        );
      }


      /*
      Get ephemeral token.
      */

      const token =
        await getLiveToken();


      if (
        !isActiveRef.current
      ) {

        return;
      }


      /*
      WebSocket.
      */

      const url =
        `${LIVE_WS_URL}?access_token=${encodeURIComponent(
          token
        )}`;


      const socket =
        new WebSocket(
          url
        );


      socketRef.current =
        socket;


      /*
      ========================================================
      SOCKET OPEN
      ========================================================
      */

      socket.onopen =
        () => {

          console.log(
            "🔗 Gemini Live WebSocket connected."
          );


          updateStatus(
            "CONFIGURING"
          );


          const setupMessage = {

            setup: {

              model:
                `models/${LIVE_MODEL}`,


              generationConfig: {

                responseModalities: [
                  "AUDIO",
                ],
              },


              /*
              ==================================================
              ALL JARVIS TOOLS
              ==================================================
              */

              tools: [
                {
                  functionDeclarations: [

                    /*
                    OPEN APPLICATION
                    */

                    {
                      name:
                        "open_application",

                      description:
                        "Open Chrome, Edge, Notepad, Calculator, File Explorer, or VS Code.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {

                          application: {

                            type:
                              "STRING",

                            description:
                              "Application name.",
                          },
                        },

                        required: [
                          "application",
                        ],
                      },
                    },


                    /*
                    CLOSE APPLICATION
                    */

                    {
                      name:
                        "close_application",

                      description:
                        "Close Chrome, Edge, Notepad, Calculator, File Explorer, or VS Code.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {

                          application: {

                            type:
                              "STRING",

                            description:
                              "Application name.",
                          },
                        },

                        required: [
                          "application",
                        ],
                      },
                    },


                    /*
                    CLOSE BROWSER TAB
                    */

                    {
                      name:
                        "close_browser_tab",

                      description:
                        "Close the active Chrome or Edge browser tab.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {

                          browser: {

                            type:
                              "STRING",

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
                    WINDOW CONTROL
                    */

                    {
                      name:
                        "window_control",

                      description:
                        "Minimize or maximize the active window.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {

                          action: {

                            type:
                              "STRING",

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
                    LOCK
                    */

                    {
                      name:
                        "lock_pc",

                      description:
                        "Lock Windows.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {},
                      },
                    },


                    /*
                    POWER
                    */

                    {
                      name:
                        "power_control",

                      description:
                        "Shutdown or restart Windows after explicit confirmation.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {

                          action: {

                            type:
                              "STRING",

                            description:
                              "shutdown or restart.",
                          },

                          confirmed: {

                            type:
                              "BOOLEAN",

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
                    WEBSITE
                    */

                    {
                      name:
                        "open_website",

                      description:
                        "Open a public website.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {

                          url: {

                            type:
                              "STRING",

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
                    GOOGLE
                    */

                    {
                      name:
                        "search_google",

                      description:
                        "Search Google.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {

                          query: {

                            type:
                              "STRING",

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
                    OPEN PATH
                    */

                    {
                      name:
                        "open_path",

                      description:
                        "Open an existing file or folder.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {

                          path: {

                            type:
                              "STRING",

                            description:
                              "Windows path.",
                          },
                        },

                        required: [
                          "path",
                        ],
                      },
                    },


                    /*
                    VOLUME
                    */

                    {
                      name:
                        "volume_control",

                      description:
                        "Control Windows volume.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {

                          action: {

                            type:
                              "STRING",

                            description:
                              "up, down, mute, unmute, or set.",
                          },

                          level: {

                            type:
                              "NUMBER",

                            description:
                              "0-100 when using set.",
                          },
                        },

                        required: [
                          "action",
                        ],
                      },
                    },


                    /*
                    SCREENSHOT
                    */

                    {
                      name:
                        "take_screenshot",

                      description:
                        "Save a screenshot of the desktop.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {},
                      },
                    },


                    /*
                    ==================================================
                    SCREEN UNDERSTANDING
                    ==================================================
                    */

                    {
                      name:
                        "analyze_screen",

                      description:
                        "Capture and analyze the current computer screen with Gemini Vision.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {

                          question: {

                            type:
                              "STRING",

                            description:
                              "Question about the current screen.",
                          },
                        },

                        required: [
                          "question",
                        ],
                      },
                    },


                    /*
                    RUNNING APPS
                    */

                    {
                      name:
                        "list_running_apps",

                      description:
                        "List running applications.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {},
                      },
                    },


                    /*
                    TIME
                    */

                    {
                      name:
                        "get_current_time",

                      description:
                        "Get current time.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {},
                      },
                    },


                    /*
                    SYSTEM INFO
                    */

                    {
                      name:
                        "get_system_info",

                      description:
                        "Get system information.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {},
                      },
                    },


                    /*
                    CREATE FOLDER
                    */

                    {
                      name:
                        "create_folder",

                      description:
                        "Create a folder in the user's home directory.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {

                          folder_name: {

                            type:
                              "STRING",

                            description:
                              "Folder name.",
                          },
                        },

                        required: [
                          "folder_name",
                        ],
                      },
                    },


                    /*
                    ==================================================
                    WRITE NOTEPAD
                    ==================================================
                    */

                    {
                      name:
                        "write_notepad",

                      description:
                        "Write exact text or code into Notepad. Preserve line breaks and indentation.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {

                          text: {

                            type:
                              "STRING",

                            description:
                              "Exact text to write into Notepad.",
                          },
                        },

                        required: [
                          "text",
                        ],
                      },
                    },


                    /*
                    ==================================================
                    CLEAR NOTEPAD
                    ==================================================
                    */

                    {
                      name:
                        "clear_notepad",

                      description:
                        "Delete all text from Notepad.",

                      parameters: {

                        type:
                          "OBJECT",

                        properties: {},
                      },
                    },
                  ],
                },
              ],


              /*
              ==================================================
              TRANSCRIPTION
              ==================================================
              */

              inputAudioTranscription:
                {},

              outputAudioTranscription:
                {},


              /*
              ==================================================
              JARVIS INSTRUCTIONS
              ==================================================
              */

              systemInstruction: {

                parts: [

                  {

                    text: `

You are JARVIS, an intelligent Windows desktop AI assistant.

PERSONALITY:
- Intelligent
- Calm
- Concise
- Professional
- Slightly futuristic
- Speak naturally

============================================================
MULTI-STEP COMMANDS
============================================================

You can execute multiple tools for one request.

Example:

"Open Chrome, search Google for React jobs, then minimize Chrome."

Execute:

1. open_application
2. search_google
3. window_control

Example:

"Open Notepad and write Hello World."

Execute:

1. open_application
2. write_notepad

Example:

"Open Notepad, write Hello World, and minimize it."

Execute:

1. open_application
2. write_notepad
3. window_control

Always complete every requested step.

============================================================
NOTEPAD WRITING
============================================================

Use write_notepad when the user asks you to write or type
something into Notepad.

Examples:

"Write Hello World in Notepad."

"Type this into Notepad: My name is Rahul."

"Open Notepad and write this Python program."

"Write this code in Notepad."

IMPORTANT:

- Preserve the exact requested text.
- Preserve line breaks.
- Preserve indentation.
- Do not summarize code.
- Do not modify code.
- If Notepad is not open, write_notepad can open it automatically.

============================================================
CLEAR NOTEPAD
============================================================

Use clear_notepad when the user says:

"Clear Notepad."

"Delete everything in Notepad."

"Empty Notepad."

============================================================
SCREEN UNDERSTANDING
============================================================

Use analyze_screen for:

"What's on my screen?"

"What application am I using?"

"What error is showing?"

"Read this error."

"Explain this error."

"What does this screen say?"

"Where is the submit button?"

"Can you see my screen?"

Only describe what is actually visible.

============================================================
SCREENSHOT
============================================================

Use take_screenshot when the user asks for a screenshot.

============================================================
APPLICATIONS
============================================================

Supported:

- Chrome
- Edge
- Notepad
- Calculator
- File Explorer
- VS Code

============================================================
WINDOW CONTROL
============================================================

Use window_control:

- minimize
- maximize

============================================================
WEBSITES
============================================================

Use open_website.

============================================================
GOOGLE
============================================================

Use search_google.

============================================================
FILES
============================================================

Use open_path only for known paths.

Use create_folder to create folders.

============================================================
SYSTEM
============================================================

Use:

get_current_time
get_system_info
list_running_apps

============================================================
VOLUME
============================================================

Use volume_control:

- up
- down
- mute
- unmute
- set

============================================================
LOCK
============================================================

Use lock_pc.

============================================================
POWER
============================================================

Never shut down or restart without explicit confirmation.

Ask first.

Only use:

confirmed: true

after explicit confirmation.

============================================================
CRITICAL
============================================================

Never invent tool results.

Never execute arbitrary shell commands.

Never claim an action succeeded unless the tool result confirms it.

`,
                  },
                ],
              },
            },
          };


          console.log(
            "🚀 Sending JARVIS setup with all tools..."
          );


          socket.send(
            JSON.stringify(
              setupMessage
            )
          );
        };


      /*
      ========================================================
      WEBSOCKET MESSAGE
      ========================================================
      */

      socket.onmessage =
        async (event) => {

          try {

            let rawData;


            if (
              typeof event.data ===
              "string"
            ) {

              rawData =
                event.data;

            } else if (
              event.data instanceof
              Blob
            ) {

              rawData =
                await event.data.text();

            } else if (
              event.data instanceof
              ArrayBuffer
            ) {

              rawData =
                new TextDecoder()
                  .decode(
                    new Uint8Array(
                      event.data
                    )
                  );

            } else {

              console.warn(
                "Unknown Gemini message:",
                event.data
              );

              return;
            }


            const message =
              JSON.parse(
                rawData
              );


            console.log(
              "Gemini Live:",
              message
            );


            handleServerMessage(
              message
            );

          } catch (error) {

            console.error(
              "Live message parse error:",
              error
            );
          }
        };


      /*
      ========================================================
      ERROR
      ========================================================
      */

      socket.onerror =
        (error) => {

          console.error(
            "Gemini Live WebSocket error:",
            error
          );


          updateStatus(
            "CONNECTION ERROR"
          );


          if (onError) {

            onError(
              "Gemini Live connection failed."
            );
          }
        };


      /*
      ========================================================
      CLOSE
      ========================================================
      */

      socket.onclose =
        (event) => {

          console.log(
            "Gemini Live closed:",
            event.code,
            event.reason
          );


          socketRef.current =
            null;


          setupCompleteRef.current =
            false;


          if (
            isActiveRef.current
          ) {

            updateStatus(
              "DISCONNECTED"
            );
          }
        };

    } catch (error) {

      console.error(
        "Could not start JARVIS Live:",
        error
      );


      updateStatus(
        "ERROR"
      );


      if (onError) {

        onError(
          error.message ||
            "Could not start JARVIS voice."
        );
      }


      stopVoice();
    }
  }


  /*
============================================================
STOP VOICE
============================================================
*/

  function stopVoice() {

    console.log(
      "🛑 Stopping JARVIS."
    );


    isActiveRef.current =
      false;


    setupCompleteRef.current =
      false;


    /*
    Close WebSocket.
    */

    if (
      socketRef.current
    ) {

      try {

        socketRef.current.close();

      } catch {}

      socketRef.current =
        null;
    }


    /*
    Stop microphone.
    */

    if (
      micStreamRef.current
    ) {

      micStreamRef.current
        .getTracks()
        .forEach(
          (track) => {
            track.stop();
          }
        );


      micStreamRef.current =
        null;
    }


    /*
    Processor.
    */

    if (
      processorRef.current
    ) {

      try {
        processorRef.current.disconnect();
      } catch {}

      processorRef.current =
        null;
    }


    /*
    Microphone source.
    */

    if (
      sourceRef.current
    ) {

      try {
        sourceRef.current.disconnect();
      } catch {}

      sourceRef.current =
        null;
    }


    /*
    Input audio context.
    */

    if (
      inputContextRef.current
    ) {

      inputContextRef.current
        .close()
        .catch(
          () => {}
        );


      inputContextRef.current =
        null;
    }


    /*
    Output audio context.
    */

    if (
      outputContextRef.current
    ) {

      outputContextRef.current
        .close()
        .catch(
          () => {}
        );


      outputContextRef.current =
        null;
    }


    nextPlayTimeRef.current =
      0;


    assistantTextRef.current =
      "";


    setActive(
      false
    );


    updateStatus(
      "READY"
    );
  }


  /*
============================================================
TOGGLE MICROPHONE
============================================================
*/

  function toggleVoice() {

    if (
      isActiveRef.current
    ) {

      stopVoice();

    } else {

      startVoice();
    }
  }


  /*
============================================================
CLEANUP
============================================================
*/

  useEffect(
    () => {

      return () => {
        stopVoice();
      };

    },
    []
  );


  /*
============================================================
BUTTON
============================================================
*/

  return (
    <button
      type="button"
      className={className}
      onClick={
        toggleVoice
      }
      title={
        active
          ? "Turn JARVIS microphone off"
          : "Turn JARVIS microphone on"
      }
    >

      {children || (
        <>
          🎤{" "}
          {active
            ? "MIC ON"
            : "MIC OFF"}
        </>
      )}

    </button>
  );
}