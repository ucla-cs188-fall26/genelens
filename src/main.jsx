import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import {editorDraftHash} from "../shared/editor-draft-hash.js";
import "./styles.css";
import "./studio.css";
import "./spec2.css";
createRoot(document.getElementById("root")).render(<App />);
// Optional acceleration only: every edit remains synchronous before readiness.
void editorDraftHash.start();
