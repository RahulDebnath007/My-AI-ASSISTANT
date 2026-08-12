# JARVIS — Gemini + Node.js

A full-stack JARVIS-style desktop assistant using:

- React + Vite
- Node.js + Express
- Official Google `@google/genai` SDK
- Gemini function calling
- Browser Speech Recognition
- Browser Speech Synthesis
- Futuristic HUD interface

## Project structure

```text
JARVIS-Gemini/
├── backend/
│   ├── .env.example
│   ├── package.json
│   └── server.js
├── frontend/
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── main.jsx
│       └── styles.css
├── .gitignore
└── README.md
```

## Requirements

Install:

- Node.js 20+ recommended
- npm
- Google Gemini API key

Check Node:

```powershell
node --version
npm --version
```

## 1. Backend

Open a terminal:

```powershell
cd JARVIS-Gemini\backend
npm install
Copy-Item .env.example .env
```

Open:

```text
backend/.env
```

Set:

```env
GEMINI_API_KEY=YOUR_REAL_GEMINI_API_KEY
```

Start:

```powershell
npm run dev
```

You should see:

```text
JARVIS Gemini Backend
Runtime : Node.js
Model   : gemini-3.6-flash
Server  : http://localhost:8000
```

Test:

```text
http://localhost:8000/api/health
```

Expected:

```json
{
  "status": "online",
  "model": "gemini-3.6-flash",
  "runtime": "node"
}
```

## 2. Frontend

Open a second terminal:

```powershell
cd JARVIS-Gemini\frontend
npm install
npm run dev
```

Open:

```text
http://localhost:5173
```

## Example commands

```text
Hello JARVIS
```

```text
Explain React hooks.
```

```text
What time is it?
```

```text
Open Google
```

```text
Open Chrome
```

```text
Create a folder called JARVIS-Test
```

```text
Show me system information
```

## Security model

The Gemini API key stays in the Node backend.

Gemini does not receive arbitrary PowerShell or shell execution. It can request only declared tools:

- `open_application`
- `open_website`
- `get_current_time`
- `get_system_info`
- `create_folder`

The Node server executes those functions and sends the result back to Gemini.

This is the correct general function-calling architecture: the model proposes a structured function call; the application executes it; the result is returned to the model for the final response.

## Voice

The frontend uses the browser Web Speech API for microphone input and speech synthesis for output. Chrome/Edge are recommended.

For a truly real-time JARVIS voice experience, the next architecture upgrade is Gemini Live API with a WebSocket session and native audio. Keep the API key on the server and use an appropriate server-side session/authentication design.

## GitHub

Never commit:

```text
backend/.env
```

The root `.gitignore` already excludes it.
