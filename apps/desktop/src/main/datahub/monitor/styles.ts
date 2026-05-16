import { MONITOR_HEADER_HEIGHT } from './constants.js';

export const monitorStyles = `
html,body {
  margin: 0;
  height: 100%;
  background: #121216;
  color: #dddde7;
  font: 13px system-ui;
}

* {
  box-sizing: border-box;
}

[hidden] {
  display: none!important;
}

header {
  height: ${MONITOR_HEADER_HEIGHT}px;
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 16px 20px;
  border-bottom: 1px solid #303038;
}

#summary {
  flex: 1;
  min-width: 0;
}

#status {
  font-weight: 650;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

#detail {
  color: #a2a2b4;
  margin-top: 5px;
  line-height: 1.4;
}

body[data-phase=success] #status {
  color: #6ee7b7;
}

body[data-phase=error] #status {
  color: #fca5a5;
}

#actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  max-width: 410px;
}

button {
  border: 1px solid #454552;
  border-radius: 7px;
  background: #25252e;
  color: #eee;
  padding: 8px 12px;
  cursor: pointer;
}

button.primary {
  background: #164e38;
  border-color: #26674d;
  color: #a7f3d0;
}

button:focus-visible {
  outline: 2px solid #a5b4fc;
  outline-offset: 2px;
}

button:disabled {
  opacity: .5;
}

small {
  color: #9292a3;
}

#idle {
  padding: 64px 24px;
  text-align: center;
}

#records {
  position: absolute;
  inset: ${MONITOR_HEADER_HEIGHT}px 0 0;
  padding: 20px;
  overflow: auto;
}

table {
  border-collapse: collapse;
  width: 100%;
  font-size: 12px;
}

th,td {
  text-align: left;
  border: 1px solid #353540;
  padding: 10px;
  max-width: 400px;
  overflow-wrap: anywhere;
  vertical-align: top;
}

th {
  background: #25252d;
  position: sticky;
  top: 0;
}

h1 {
  font-size: 22px;
}

#record-caption {
  margin-bottom: 16px;
  color: #a2a2b4;
}

`;
