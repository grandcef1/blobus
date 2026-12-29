import { createRoot } from "react-dom/client";
import { fullLesson } from "../../scripts/practice-simulate.mjs";
import { primaryTutor } from "../live/profiles";
import { Cafe } from "./Cafe";
import "./station.css";

createRoot(document.getElementById("root")!).render(
    <Cafe
        preview={fullLesson}
        initialTutor={primaryTutor(new URLSearchParams(location.search).get("tutor"))}
    />
);
