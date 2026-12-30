import { useId } from "react";

// Orthographic projection. The pole sits just behind the horizon, so the
// meridians spread out smoothly instead of meeting in a single bright spot.
const radius = 694;
const tilt = Math.PI / 8;
const sinTilt = Math.sin(tilt);
const cosTilt = Math.cos(tilt);
const round = (n: number) => Number(n.toFixed(2));

function meridian(angle: number) {
    const turn = Math.atan2(Math.sin(angle) * sinTilt, Math.cos(angle));
    const x = round(radius * Math.sin(turn));
    const y = round(-radius * Math.cos(turn));
    const minor = round(radius * Math.abs(Math.sin(angle)) * cosTilt);
    return `M${x} ${y} A${radius} ${minor} ${round((turn * 180) / Math.PI - 90)} 0 ${angle > 0 ? 1 : 0} ${-x} ${-y}`;
}

function parallel(angle: number) {
    const y = round((-radius * Math.sin(angle)) / cosTilt);
    const x = round(Math.sqrt(radius * radius - y * y));
    const width = round(radius * Math.cos(angle));
    return `M${-x} ${y} A${width} ${round(width * sinTilt)} 0 0 1 ${x} ${y}`;
}

const grid = [
    `M0 ${-radius}V0`,
    ...Array.from({ length: 11 }, (_, i) => {
        const angle = ((i + 1) * Math.PI) / 24;
        return meridian(angle) + meridian(-angle);
    }),
    ...Array.from({ length: 11 }, (_, i) => parallel(((i - 2) * Math.PI) / 24)),
].join(" ");

export function WelcomeGlobe() {
    const id = useId();
    const ref = (name: string) => `url(#${id}-${name})`;
    return (
        <svg viewBox="0 0 1600 720" aria-hidden="true" focusable="false" fill="none">
            <defs>
                <radialGradient id={`${id}-light`}>
                    <stop stopColor="white" stopOpacity=".21" />
                    <stop offset=".46" stopColor="white" stopOpacity=".07" />
                    <stop offset="1" stopColor="white" stopOpacity="0" />
                </radialGradient>
                <radialGradient id={`${id}-atmosphere`}>
                    <stop offset=".58" stopColor="white" stopOpacity="0" />
                    <stop offset=".88" stopColor="white" stopOpacity=".065" />
                    <stop offset=".98" stopColor="white" stopOpacity=".2" />
                    <stop offset=".996" stopColor="white" stopOpacity=".43" />
                    <stop offset="1" stopColor="white" stopOpacity=".8" />
                </radialGradient>
                <linearGradient id={`${id}-fade`} x1="0" y1="0" x2=".18" y2="1">
                    <stop stopColor="white" />
                    <stop offset=".58" stopColor="white" stopOpacity=".58" />
                    <stop offset="1" stopColor="white" stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`${id}-orbit`}>
                    <stop stopColor="white" stopOpacity=".12" />
                    <stop offset=".65" stopColor="white" stopOpacity=".22" />
                    <stop offset=".93" stopColor="white" stopOpacity=".61" />
                    <stop offset="1" stopColor="white" stopOpacity=".26" />
                </linearGradient>
                <pattern id={`${id}-dots`} width="5" height="5" patternUnits="userSpaceOnUse">
                    <circle cx="2.5" cy="2.5" r=".75" fill="white" fillOpacity=".15" />
                </pattern>
                <mask id={`${id}-mask`}>
                    <rect width="1600" height="720" fill={ref("fade")} />
                </mask>
            </defs>
            <g mask={ref("mask")}>
                <ellipse cx="695" cy="166" rx="462" ry="148" fill={ref("light")} />
                <g transform="rotate(-12 800 404)" stroke={ref("orbit")}>
                    <path d="M25 404 A775 122 0 0 1 1575 404" strokeOpacity=".6" />
                </g>
                <g transform="translate(800 826)">
                    <circle r={radius} fill="var(--scene-bg)" />
                    <circle r={radius} fill={ref("atmosphere")} />
                    <circle r={radius} fill={ref("dots")} />
                    <path d={grid} transform="rotate(-19)" stroke="white" strokeOpacity=".31" />
                    <circle r={radius} stroke="white" strokeOpacity=".75" strokeWidth="1.25" />
                </g>
                <path
                    d="M25 404 A775 122 0 0 0 1575 404"
                    transform="rotate(-12 800 404)"
                    stroke={ref("orbit")}
                    strokeWidth="1.25"
                />
            </g>
        </svg>
    );
}
