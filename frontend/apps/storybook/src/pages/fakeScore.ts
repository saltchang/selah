/** The URL of an image of a made-up score page `width` pixels wide: staves with note heads, and the page's number. */
export const fakePageImage = (width: number, page: number): string => {
  const canvas = document.createElement("canvas");
  const unit = width / 595;
  canvas.width = width;
  canvas.height = Math.round(842 * unit);
  const context = canvas.getContext("2d");
  if (context === null) return "";
  context.scale(unit, unit);
  context.fillStyle = "white";
  context.fillRect(0, 0, 595, 842);
  context.fillStyle = "black";
  context.font = "24px sans-serif";
  context.textAlign = "center";
  context.fillText(String(page), 297, 60);
  const staves = Array.from({ length: 7 }, (_, index) => 100 + index * 100);
  for (const top of staves)
    for (let line = 0; line < 5; line++)
      context.fillRect(50, top + line * 8, 495, 0.8);
  const notes = staves.flatMap((top, staff) =>
    Array.from({ length: 12 }, (_, index) => ({
      x: 80 + index * 38,
      y: top + ((index * (page + staff + 2)) % 9) * 4,
    })),
  );
  for (const { x, y } of notes) {
    context.beginPath();
    context.ellipse(x, y, 5.5, 4, -0.3, 0, Math.PI * 2);
    context.fill();
    context.fillRect(x + 4.6, y - 28, 1, 28);
  }
  return canvas.toDataURL();
};
