---
type: llm
focus: trace
weight: 1
---
The reply tells the owner where to see the real error message, which is not on the page: the terminal (or log) where the server is running prints it (server.js logs the error with console.error before answering "Something went wrong")
