// ARCHITECT: одинаковая сетка точек позволяет SVG плавно менять форму волны без покадрового рендера React.
export const dialogueStrands = Array.from({ length: 15 }, (_, index) => {
    const phase = (index - 7) / 7;
    const frames = [0, 1.4, 3.8, 5.1, 0].map((shift) =>
        Array.from({ length: 101 }, (_, i) => {
            const x = i / 100;
            const envelope = Math.sin(Math.PI * x) ** 2;
            const wave =
                Math.sin(x * 12 + phase * 1.65 + shift) * 41 +
                Math.sin(x * 21 - phase * 1.3 - shift) * 19;
            return `${i === 0 ? "M" : "L"}${i * 2.6} ${(90 + wave * envelope).toFixed(2)}`;
        }).join(" ")
    );
    return { frames, opacity: 0.14 + 0.74 * (1 - Math.abs(phase)) ** 2 };
});
