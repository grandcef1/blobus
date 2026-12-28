import { createRoot } from "react-dom/client";
import { previewLesson } from "../../scripts/practice-simulate.mjs";
import { Cafe } from "./Cafe";
import "./station.css";

createRoot(document.getElementById("root")!).render(<Cafe preview={previewLesson} />);
