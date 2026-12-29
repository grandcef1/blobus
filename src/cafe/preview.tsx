import { createRoot } from "react-dom/client";
import { previewLesson } from "../../scripts/practice-simulate.mjs";
import { primaryTutor } from "../live/profiles";
import { Cafe } from "./Cafe";
import "./station.css";

createRoot(document.getElementById("root")!).render(
    <Cafe
        preview={previewLesson}
        initialTutor={primaryTutor(new URLSearchParams(location.search).get("tutor"))}
    />
);
